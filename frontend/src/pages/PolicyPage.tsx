import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { useApi, useCan } from "../hooks";
import type { Policy } from "../types";
import { State } from "../components/ui";

export default function PolicyPage() {
  const policy = useApi<Policy>("/policy");
  const [form, setForm] = useState<Policy>();
  const [message, setMessage] = useState("");
  const editable = useCan()("policy:write");
  useEffect(() => setForm(policy.data), [policy.data]);
  const save = (e: FormEvent) => {
    e.preventDefault();
    api<Policy>("/policy", "PUT", form).then(() => setMessage("Policy saved.")).catch((err: Error) => setMessage(err.message));
  };
  const range = (field: "alert_threshold" | "rotate_threshold", label: string, hint: string) => form && (
    <label>{label}: <b>{Math.round(form[field] * 100)}%</b>
      <input type="range" min={0.02} max={0.95} step={0.01} value={form[field]} disabled={!editable} onChange={(e) => setForm({ ...form, [field]: Number(e.target.value) })} />
      <small>{hint}</small>
    </label>
  );
  return (
    <>
      <h1>Rotation policy</h1>
      <p className="muted">How the system reacts to the model's risk score. {!editable && "Only a security officer can change it."}</p>
      <State loading={!form} error={policy.error}>
        {form && (
          <form onSubmit={save} className="narrow">
            {range("alert_threshold", "Raise an alert from", "Lower: more attacks caught, more false alarms.")}
            {range("rotate_threshold", "Rotate automatically from", "Must not be below the alert threshold.")}
            <label className="check"><input type="checkbox" checked={form.auto_rotate} disabled={!editable} onChange={(e) => setForm({ ...form, auto_rotate: e.target.checked })} />Rotate automatically</label>
            <label>Cooldown, telemetry windows<input type="number" min={1} max={100} value={form.cooldown_windows} disabled={!editable} onChange={(e) => setForm({ ...form, cooldown_windows: Number(e.target.value) })} /><small>Prevents repeated rotation during one incident.</small></label>
            <label>Maximum key age, days<input type="number" min={1} max={730} value={form.max_age_days} disabled={!editable} onChange={(e) => setForm({ ...form, max_age_days: Number(e.target.value) })} /><small>Hard cryptoperiod limit (NIST SP 800-57).</small></label>
            {editable && <button>Save policy</button>}
            {message && <p className="notice" role="status">{message}</p>}
          </form>
        )}
      </State>
    </>
  );
}
