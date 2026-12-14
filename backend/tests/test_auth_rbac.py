import pytest
from conftest import PASSWORD

from app import audit, security


def test_login_sets_hardened_cookie_and_returns_permissions(anon):
    response = anon.post("/api/auth/login", json={"username": "officer", "password": PASSWORD})
    cookie = response.headers["set-cookie"].lower()
    assert response.status_code == 200
    assert "httponly" in cookie and "samesite=strict" in cookie
    assert "keys:revoke" in anon.get("/api/auth/me").json()["permissions"]


@pytest.mark.parametrize("username", ["officer", "nobody"])
def test_login_failure_is_generic_and_audited(anon, db, username):
    response = anon.post("/api/auth/login", json={"username": username, "password": "wrong"})
    assert response.status_code == 401
    assert response.json()["detail"] == "Wrong username or password"
    assert audit.verify(db)["valid"]


def test_login_is_rate_limited_after_five_failures(anon):
    for _ in range(5):
        assert anon.post("/api/auth/login", json={"username": "admin", "password": "wrong"}).status_code == 401
    assert anon.post("/api/auth/login", json={"username": "admin", "password": PASSWORD}).status_code == 429
    security.limiter.reset()
    assert anon.post("/api/auth/login", json={"username": "admin", "password": PASSWORD}).status_code == 200


def test_anonymous_and_forged_sessions_are_rejected(anon):
    for path in ("/api/keys", "/api/dashboard", "/api/audit", "/api/events"):
        assert anon.get(path).status_code == 401, path
    anon.cookies.set(security.COOKIE, "not-a-token")
    assert anon.get("/api/keys").status_code == 401


def test_unsafe_method_without_csrf_header_is_refused(operator):
    del operator.headers["X-Requested-With"]
    response = operator.post("/api/keys", json={"name": "csrf-key", "service": "web_app", "criticality": 1})
    assert response.status_code == 403
    assert "CSRF" in response.json()["detail"]


@pytest.mark.parametrize("username,method,path,body", [
    ("auditor", "post", "/api/keys", {"name": "nope-key", "service": "web_app", "criticality": 1}),
    ("auditor", "post", "/api/keys/1/rotate", None),
    ("operator", "delete", "/api/keys/1", None),
    ("operator", "get", "/api/audit", None),
    ("operator", "get", "/api/users", None),
    ("officer", "post", "/api/keys/1/encrypt", {"plaintext": "x"}),
    ("admin", "post", "/api/keys/1/encrypt", {"plaintext": "x"}),
    ("admin", "post", "/api/keys/1/revoke", {"password": PASSWORD, "reason": "not allowed"}),
])
def test_role_matrix_denies(as_user, username, method, path, body):
    response = as_user(username).request(method.upper(), path, json=body)
    assert response.status_code == 403, response.text


def test_admin_manages_users_but_cannot_disable_itself(as_user, anon):
    admin = as_user("admin")
    body = {"username": "second.operator", "password": "Long-enough-pass-1", "role": "operator"}
    created = admin.post("/api/users", json=body)
    assert created.status_code == 201
    assert admin.post("/api/users", json=body).status_code == 409
    assert admin.patch(f"/api/users/{created.json()['id']}", json={"active": False}).status_code == 200
    assert anon.post("/api/auth/login", json={"username": body["username"], "password": body["password"]}).status_code == 401
    me = admin.get("/api/auth/me").json()["id"]
    assert admin.patch(f"/api/users/{me}", json={"active": False}).status_code == 409
    assert admin.patch("/api/users/9999", json={"active": False}).status_code == 404
