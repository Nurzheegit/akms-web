"""Key lifecycle and envelope encryption (AES-256-GCM).

Data keys are stored only wrapped by the master key. Rotation keeps old versions as decrypt-only,
so data encrypted earlier stays readable (continuity of secure exchange during rotation).
"""
import base64
import os

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy.orm import Session

from . import config
from .models import CryptoKey, KeyVersion, utcnow


class CryptoError(ValueError):
    pass


def _wrap(material: bytes, aad: bytes) -> bytes:
    nonce = os.urandom(12)
    return nonce + AESGCM(config.MASTER_KEY).encrypt(nonce, material, aad)


def _unwrap(blob: bytes, aad: bytes) -> bytes:
    try:
        return AESGCM(config.MASTER_KEY).decrypt(blob[:12], blob[12:], aad)
    except InvalidTag:
        raise CryptoError("Key material cannot be unwrapped: wrong master key")


def _aad(key: CryptoKey, version: int) -> bytes:
    return f"akms:{key.id}:{version}".encode()


def new_version(db: Session, key: CryptoKey) -> KeyVersion:
    for v in key.versions:
        if v.state == "active":
            v.state = "decrypt_only"
    db.flush()  # release the single-active slot before inserting
    number = max((v.version for v in key.versions), default=0) + 1
    version = KeyVersion(version=number, state="active", wrapped_material=_wrap(os.urandom(32), _aad(key, number)))
    key.versions.append(version)
    key.rotated_at = utcnow()
    return version


def destroy(key: CryptoKey) -> None:
    for v in key.versions:
        v.wrapped_material, v.state = None, "destroyed"
    key.status = "destroyed"


def encrypt(key: CryptoKey, plaintext: str) -> str:
    if key.status != "active":
        raise CryptoError(f"A {key.status} key cannot encrypt")
    v = next(v for v in key.versions if v.state == "active")
    nonce = os.urandom(12)
    data = AESGCM(_unwrap(v.wrapped_material, _aad(key, v.version))).encrypt(nonce, plaintext.encode(), _aad(key, v.version))
    return f"akms:v{v.version}:{base64.b64encode(nonce + data).decode()}"


def decrypt(key: CryptoKey, token: str) -> dict:
    if key.status != "active":
        raise CryptoError(f"A {key.status} key cannot decrypt")
    try:
        prefix, ver, payload = token.split(":", 2)
        number, blob = int(ver.lstrip("v")), base64.b64decode(payload, validate=True)
        if prefix != "akms":
            raise ValueError
    except ValueError:
        raise CryptoError("Malformed ciphertext")
    v = next((v for v in key.versions if v.version == number and v.wrapped_material), None)
    if v is None:
        raise CryptoError("This key version does not exist or was destroyed")
    try:
        text = AESGCM(_unwrap(v.wrapped_material, _aad(key, number))).decrypt(blob[:12], blob[12:], _aad(key, number))
    except InvalidTag:
        raise CryptoError("Ciphertext was modified or belongs to another key")
    return {"plaintext": text.decode(), "version": number, "version_state": v.state}
