import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Ban, RefreshCw, Trash2, Zap } from "lucide-react";
import { api } from "../api";
import { useApi, useCan, useLive } from "../hooks";
import type { KeyDetail, Policy, RiskPoint } from "../types";
import RiskChart from "../components/RiskChart";
import { Badge, Modal, Risk, State, fmtTime, human } from "../components/ui";

export default function KeyPage() {
  const { id } = useParams();
  const key = useApi<KeyDetail>(`/keys/${id}`);
  const points = useApi<RiskPoint[]>(`/keys/${id}/risk?limit=60`);
  const policy = useApi<Policy>("/policy");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [revoking, setRevoking] = useState(false);
  const can = useCan();
  const reload = () => { key.reload(); points.reload(); };
  useLive(reload);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMessage("");
    try {
      await action();
      setMessage(done);
      reload();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const k = key.data;
  return (
    <State loading={!k} error={key.error}>
      {k && (
        <>
          <Link to="/keys" className="back"><ArrowLeft size={15} />Keys</Link>
          <div className="title">
            <div>
              <h1>{k.name}</h1>
              <p className="muted">{human(k.service)} · criticality {k.criticality} · rotated {fmtTime(k.rotated_at)}</p>
            </div>
            <Badge tone={k.status === "active" ? "low" : "off"}>{k.status}</Badge>
            <Risk value={k.risk} />
          </div>
          <div className="actions">
            {k.status === "active" && can("demo:attack") && <button className="danger" disabled={busy} onClick={() => run(() => api(`/keys/${id}/simulate-attack`, "POST"), "Synthetic attack injected. Watch the risk score.")}><Zap size={15} />Simulate attack</button>}
            {k.status === "active" && can("keys:rotate") && <button disabled={busy} onClick={() => run(() => api(`/keys/${id}/rotate`, "POST"), "Rotated. Old versions stay available for decryption.")}><RefreshCw size={15} />Rotate now</button>}
            {k.status === "active" && can("keys:revoke") && <button className="ghost" onClick={() => setRevoking(true)}><Ban size={15} />Revoke</button>}
            {k.status === "revoked" && can("keys:destroy") && <button className="ghost" disabled={busy} onClick={() => window.confirm("Erase the key material? Data encrypted with this key can never be read again.") && run(() => api(`/keys/${id}`, "DELETE"), "Key material destroyed.")}><Trash2 size={15} />Destroy</button>}
          </div>
          {message && <p className="notice" role="status">{message}</p>}
          <section>
            <h2>Risk over the last 15 days</h2>
            <State loading={!points.data || !policy.data} error={points.error} empty={points.data?.length === 0 && "No telemetry for this key yet."}>
              {points.data && policy.data && <RiskChart points={points.data} alert={policy.data.alert_threshold} rotate={policy.data.rotate_threshold} />}
            </State>
          </section>
          <div className="split">
            <section>
              <h2>Versions</h2>
              <table><tbody>
                {[...k.versions].reverse().map((v) => (
                  <tr key={v.version}><td>Version {v.version}<small>{fmtTime(v.created_at)}</small></td><td className="right"><Badge tone={v.state === "active" ? "low" : "off"}>{human(v.state)}</Badge></td></tr>
                ))}
              </tbody></table>
            </section>
            {can("keys:use") && k.status === "active" ? <Sandbox id={k.id} /> : <section><h2>Encrypt and decrypt</h2><p className="muted">Only an operator can use an active key (separation of duties).</p></section>}
          </div>
          {revoking && <Revoke onClose={() => setRevoking(false)} onSubmit={(password, reason) => api(`/keys/${id}/revoke`, "POST", { password, reason }).then(() => { setRevoking(false); reload(); })} />}
        </>
      )}
    </State>
  );
}

function Sandbox({ id }: { id: number }) {
  const [text, setText] = useState("Salary report Q4");
  const [cipher, setCipher] = useState("");
  const [result, setResult] = useState("");
  const fail = (e: Error) => setResult(e.message);
  return (
    <section>
      <h2>Encrypt and decrypt</h2>
      <form onSubmit={(e) => { e.preventDefault(); api<{ ciphertext: string }>(`/keys/${id}/encrypt`, "POST", { plaintext: text }).then((r) => { setCipher(r.ciphertext); setResult(""); }).catch(fail); }}>
        <label>Plaintext<input value={text} onChange={(e) => setText(e.target.value)} required maxLength={4000} /></label>
        <button>Encrypt</button>
      </form>
      <form onSubmit={(e) => { e.preventDefault(); api<{ plaintext: string; version: number; version_state: string }>(`/keys/${id}/decrypt`, "POST", { ciphertext: cipher }).then((r) => setResult(`“${r.plaintext}” — version ${r.version} (${human(r.version_state)})`)).catch(fail); }}>
        <label>Ciphertext<textarea value={cipher} onChange={(e) => setCipher(e.target.value)} rows={3} placeholder="Encrypt something, rotate the key, then decrypt it" required /></label>
        <button className="ghost">Decrypt</button>
      </form>
      {result && <p className="notice" role="status">{result}</p>}
    </section>
  );
}

function Revoke({ onClose, onSubmit }: { onClose: () => void; onSubmit: (password: string, reason: string) => Promise<unknown> }) {
  const [password, setPassword] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const submit = (e: FormEvent) => { e.preventDefault(); onSubmit(password, reason).catch((err: Error) => setError(err.message)); };
  return (
    <Modal title="Revoke key" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted">A revoked key can no longer encrypt or decrypt. Confirm your identity to continue.</p>
        <label>Reason<input value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={200} required autoFocus /></label>
        <label>Your password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="danger">Revoke key</button>
      </form>
    </Modal>
  );
}
