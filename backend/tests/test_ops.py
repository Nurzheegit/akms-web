import asyncio
import threading
import time

from sqlalchemy import update

from app import audit, live
from app.models import AuditEvent

POLICY = {"alert_threshold": 0.2, "rotate_threshold": 0.5, "auto_rotate": True, "cooldown_windows": 8, "max_age_days": 90}


def test_health_and_security_headers(anon):
    response = anon.get("/health")
    assert response.json() == {"status": "ok"}
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "default-src 'self'" in response.headers["content-security-policy"]


def test_policy_validation_and_update(officer):
    assert officer.put("/api/policy", json={**POLICY, "rotate_threshold": 0.1}).status_code == 422
    assert officer.put("/api/policy", json={**POLICY, "alert_threshold": 0}).status_code == 422
    assert officer.put("/api/policy", json=POLICY).status_code == 200
    assert officer.get("/api/policy").json() == POLICY


def test_audit_chain_verifies_and_detects_tampering(officer, db):
    assert officer.get("/api/audit/verify").json()["valid"]
    first = officer.get("/api/audit", params={"action": "system."}).json()["items"][0]
    db.execute(update(AuditEvent).where(AuditEvent.id == first["id"]).values(detail="forged"))
    db.commit()
    result = officer.get("/api/audit/verify").json()
    assert result == {"valid": False, "checked": 0, "broken_at": first["id"]}


def test_audit_chain_detects_deleted_record(db):
    for i in range(3):
        audit.record(db, "tester", "test.event", str(i))
    db.delete(db.get(AuditEvent, 2))
    db.commit()
    assert not audit.verify(db)["valid"]


def test_audit_log_filters_and_paginates(officer):
    page = officer.get("/api/audit", params={"actor": "officer", "action": "auth.", "size": 1}).json()
    assert page["total"] == 1 and page["items"][0]["action"] == "auth.login"


def test_simulated_attack_raises_risk_rotates_and_alerts(officer):
    keys = officer.get("/api/keys?size=100").json()["items"]
    key = keys[-1]  # quietest key
    path = f"/api/keys/{key['id']}"
    versions = len(officer.get(path).json()["versions"])
    response = officer.post(f"{path}/simulate-attack")
    assert response.status_code == 200
    risks = [response.json()["risk"]]
    for _ in range(3):
        live.tick()
        risks.append(officer.get(path).json()["risk"])
    assert max(risks) > key["risk"] and max(risks) >= 0.35
    assert len(officer.get(path).json()["versions"]) > versions
    alerts = officer.get("/api/alerts?size=100").json()["items"]
    mine = next(a for a in alerts if a["key_id"] == key["id"] and a["action"] == "rotated")
    assert officer.patch(f"/api/alerts/{mine['id']}", json={"status": "resolved"}).status_code == 200
    assert officer.patch(f"/api/alerts/{mine['id']}", json={"status": "resolved"}).status_code == 409
    assert officer.patch("/api/alerts/99999", json={"status": "resolved"}).status_code == 404


def test_attack_on_key_without_telemetry_conflicts(officer, new_key):
    assert officer.post(f"/api/keys/{new_key['id']}/simulate-attack").status_code == 409


def test_dashboard_counts_match_key_list(officer):
    board = officer.get("/api/dashboard").json()
    assert board["keys"] == board["active"] == 24
    assert sum(s["keys"] for s in board["services"]) == 24


def test_event_published_from_worker_thread_wakes_subscriber_at_once():
    """Sync endpoints run in a thread pool; publish() must wake the event loop, not wait for its next timer."""
    async def scenario() -> float:
        queue = live.subscribe()
        started = time.perf_counter()
        timer = threading.Timer(0.05, live.publish, [{"type": "tick"}])
        timer.start()
        assert await asyncio.wait_for(queue.get(), timeout=2) == {"type": "tick"}
        live.unsubscribe(queue)
        return time.perf_counter() - started

    assert asyncio.run(scenario()) < 1
