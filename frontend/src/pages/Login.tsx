import { useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { api } from "../api";

export default function Login({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/auth/login", "POST", { username, password });
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login">
      <section>
        <div className="brand"><KeyRound size={22} /> AKMS</div>
        <h1>Keys that rotate when the risk says so.</h1>
        <p>Adaptive key management: a machine-learning model watches how every key is used and reacts to anomalies.</p>
      </section>
      <form onSubmit={submit}>
        <h2>Sign in</h2>
        <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required autoFocus /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <small>Demo accounts: officer, operator, auditor, admin</small>
      </form>
    </div>
  );
}
