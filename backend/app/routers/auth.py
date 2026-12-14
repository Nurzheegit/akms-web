from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import audit, config, security
from ..db import get_db
from ..models import User
from ..schemas import Login, UserOut

router = APIRouter(prefix="/api/auth", tags=["auth"])
_DUMMY_HASH = security.hash_password("timing-equaliser")


@router.post("/login", response_model=UserOut)
def login(body: Login, request: Request, response: Response, db: Session = Depends(get_db)):
    bucket = f"{body.username}|{request.client.host if request.client else '?'}"
    security.limiter.check(bucket)
    user = db.scalar(select(User).where(User.username == body.username))
    ok = security.verify_password(body.password, user.password_hash if user else _DUMMY_HASH)
    if not (user and ok and user.active):
        security.limiter.fail(bucket)
        audit.record(db, body.username, "auth.failed", "login")
        raise HTTPException(401, "Wrong username or password")
    security.limiter.reset(bucket)
    response.set_cookie(security.COOKIE, security.make_token(user), httponly=True, samesite="strict",
                        secure=config.COOKIE_SECURE, max_age=config.TOKEN_MINUTES * 60)
    audit.record(db, user.username, "auth.login", "session")
    return user


@router.post("/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(security.COOKIE)


@router.get("/me")
def me(user: User = Depends(security.current_user)):
    permissions = sorted(p for p, roles in security.PERMISSIONS.items() if user.role in roles)
    return {"id": user.id, "username": user.username, "role": user.role, "permissions": permissions}
