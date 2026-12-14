import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { api } from "../api";
import { useApi, useCan, useLive } from "../hooks";
import type { Key, Page } from "../types";
import { Badge, Modal, Pager, Risk, State, fmtTime, human } from "../components/ui";

const SERVICES = ["web_app", "batch_etl", "ci_signing", "db_tde", "human_admin", "legacy_rare"];

export default function Keys() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get("search") ?? "");
  const [creating, setCreating] = useState(false);
  const page = Number(params.get("page") ?? 1);
  const set = (name: string, value: string) =>
    setParams((p) => { if (value) p.set(name, value); else p.delete(name); if (name !== "page") p.delete("page"); return p; }, { replace: true });
  useEffect(() => { const t = setTimeout(() => text !== (params.get("search") ?? "") && set("search", text), 250); return () => clearTimeout(t); });
  const query = new URLSearchParams(params);
  query.set("size", "10");
  const keys = useApi<Page<Key>>(`/keys?${query}`);
  useLive(() => keys.reload());
  const can = useCan();
  return (
    <>
      <div className="title"><h1>Keys</h1>{can("keys:create") && <button onClick={() => setCreating(true)}><Plus size={16} />New key</button>}</div>
      <div className="filters">
        <label className="search"><Search size={15} /><input placeholder="Search by name" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search by name" /></label>
        <select value={params.get("status") ?? ""} onChange={(e) => set("status", e.target.value)} aria-label="Status"><option value="">Any status</option><option>active</option><option>revoked</option><option>destroyed</option></select>
        <select value={params.get("criticality") ?? ""} onChange={(e) => set("criticality", e.target.value)} aria-label="Criticality"><option value="">Any criticality</option><option value="3">Critical</option><option value="2">Important</option><option value="1">Standard</option></select>
        <select value={params.get("sort") ?? "risk"} onChange={(e) => set("sort", e.target.value)} aria-label="Sort"><option value="risk">Sort by risk</option><option value="name">Sort by name</option><option value="rotated_at">Recently rotated</option></select>
      </div>
      <State loading={!keys.data} error={keys.error} empty={keys.data?.total === 0 && "No keys match these filters."}>
        <div className="scroll">
          <table>
            <thead><tr><th>Name</th><th>Service</th><th>Criticality</th><th>Status</th><th>Last rotated</th><th className="right">Risk</th></tr></thead>
            <tbody>
              {keys.data?.items.map((k) => (
                <tr key={k.id}>
                  <td><Link to={`/keys/${k.id}`}>{k.name}</Link></td>
                  <td>{human(k.service)}</td>
                  <td>{["", "Standard", "Important", "Critical"][k.criticality]}</td>
                  <td><Badge tone={k.status === "active" ? "low" : "off"}>{k.status}</Badge></td>
                  <td>{fmtTime(k.rotated_at)}</td>
                  <td className="right"><Risk value={k.risk} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {keys.data && <Pager page={page} size={10} total={keys.data.total} onPage={(p) => set("page", String(p))} />}
      </State>
      {creating && <NewKey onClose={() => setCreating(false)} />}
    </>
  );
}

function NewKey({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [service, setService] = useState(SERVICES[0]);
  const [criticality, setCriticality] = useState(2);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const key = await api<Key>("/keys", "POST", { name, service, criticality });
      navigate(`/keys/${key.id}`);
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <Modal title="New AES-256 key" onClose={onClose}>
      <form onSubmit={submit}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="billing-db-tde" pattern="[a-z0-9][a-z0-9\-]+" minLength={3} maxLength={80} required autoFocus /><small>Lowercase letters, digits and hyphens</small></label>
        <label>Service type<select value={service} onChange={(e) => setService(e.target.value)}>{SERVICES.map((s) => <option key={s} value={s}>{human(s)}</option>)}</select></label>
        <label>Criticality<select value={criticality} onChange={(e) => setCriticality(Number(e.target.value))}><option value={1}>Standard</option><option value={2}>Important</option><option value={3}>Critical</option></select></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button>Create key</button>
      </form>
    </Modal>
  );
}
