import base64

import pytest
from conftest import PASSWORD

REVOKE = {"password": PASSWORD, "reason": "suspected compromise"}


def _encrypt(client, key_id, text="payload"):
    response = client.post(f"/api/keys/{key_id}/encrypt", json={"plaintext": text})
    assert response.status_code == 200, response.text
    return response.json()["ciphertext"]


def _decrypt(client, key_id, ciphertext):
    return client.post(f"/api/keys/{key_id}/decrypt", json={"ciphertext": ciphertext})


@pytest.mark.parametrize("body", [
    {"name": "Bad Name", "service": "web_app", "criticality": 1},
    {"name": "good-name", "service": "unknown", "criticality": 1},
    {"name": "good-name", "service": "web_app", "criticality": 4},
])
def test_invalid_key_input_returns_field_errors(operator, body):
    response = operator.post("/api/keys", json=body)
    assert response.status_code == 422
    assert response.json()["errors"][0]["field"]


def test_duplicate_name_conflicts_and_unknown_key_is_404(operator, new_key):
    body = {"name": new_key["name"], "service": "web_app", "criticality": 2}
    assert operator.post("/api/keys", json=body).status_code == 409
    for path in ("/api/keys/9999", "/api/keys/9999/risk"):
        assert operator.get(path).status_code == 404


def test_pagination_search_and_filters(officer):
    first = officer.get("/api/keys?size=10&sort=name").json()
    third = officer.get("/api/keys?size=10&page=3&sort=name").json()
    assert first["total"] == 24 and len(first["items"]) == 10 and len(third["items"]) == 4
    name = first["items"][0]["name"]
    assert [k["name"] for k in officer.get("/api/keys", params={"search": name.upper()}).json()["items"]] == [name]
    assert officer.get("/api/keys", params={"search": "%"}).json()["total"] == 0  # wildcard is escaped
    assert all(k["criticality"] == 3 for k in officer.get("/api/keys?criticality=3&size=100").json()["items"])
    assert officer.get("/api/keys?status=revoked").json()["total"] == 0
    assert officer.get("/api/keys?size=101").status_code == 422
    risks = [k["risk"] for k in officer.get("/api/keys?size=100").json()["items"]]
    assert risks == sorted(risks, reverse=True)


def test_lifecycle_create_rotate_revoke_destroy(operator, officer, new_key):
    path = f"/api/keys/{new_key['id']}"
    assert [v["state"] for v in new_key["versions"]] == ["active"]
    assert officer.delete(path).status_code == 409  # destroy needs revoke first
    rotated = operator.post(f"{path}/rotate").json()
    assert [v["state"] for v in rotated["versions"]] == ["decrypt_only", "active"]
    assert officer.post(f"{path}/revoke", json=REVOKE).json()["status"] == "revoked"
    assert officer.post(f"{path}/revoke", json=REVOKE).status_code == 409
    assert operator.post(f"{path}/rotate").status_code == 409
    destroyed = officer.delete(path).json()
    assert destroyed["status"] == "destroyed"
    assert {v["state"] for v in destroyed["versions"]} == {"destroyed"}


def test_old_ciphertext_still_decrypts_after_rotation(operator, new_key):
    old = _encrypt(operator, new_key["id"], "before rotation")
    operator.post(f"/api/keys/{new_key['id']}/rotate")
    result = _decrypt(operator, new_key["id"], old).json()
    assert result == {"plaintext": "before rotation", "version": 1, "version_state": "decrypt_only"}
    assert _encrypt(operator, new_key["id"]).startswith("akms:v2:")


def test_tampered_foreign_or_malformed_ciphertext_is_rejected(operator, new_key):
    prefix, version, payload = _encrypt(operator, new_key["id"]).split(":")
    blob = bytearray(base64.b64decode(payload))
    blob[-1] ^= 1
    tampered = f"{prefix}:{version}:{base64.b64encode(bytes(blob)).decode()}"
    assert _decrypt(operator, new_key["id"], tampered).status_code == 422
    assert _decrypt(operator, 1, f"{prefix}:{version}:{payload}").status_code == 422
    assert _decrypt(operator, new_key["id"], "akms:v1:!!!not-base64").status_code == 422
    assert _decrypt(operator, new_key["id"], f"{prefix}:v9:{payload}").status_code == 422


def test_revoked_key_refuses_to_encrypt_and_decrypt(operator, officer, new_key):
    token = _encrypt(operator, new_key["id"])
    officer.post(f"/api/keys/{new_key['id']}/revoke", json=REVOKE)
    assert operator.post(f"/api/keys/{new_key['id']}/encrypt", json={"plaintext": "x"}).status_code == 409
    assert _decrypt(operator, new_key["id"], token).status_code == 422


def test_revoke_requires_correct_password(officer, new_key):
    path = f"/api/keys/{new_key['id']}"
    assert officer.post(f"{path}/revoke", json={**REVOKE, "password": "wrong"}).status_code == 403
    assert officer.get(path).json()["status"] == "active"


def test_key_material_is_stored_only_wrapped(db, new_key):
    from app.models import CryptoKey

    version = db.get(CryptoKey, new_key["id"]).versions[0]
    assert len(version.wrapped_material) == 12 + 32 + 16  # nonce, data key, GCM tag
