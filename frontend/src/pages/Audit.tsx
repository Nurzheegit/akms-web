import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { api } from "../api";
import { useApi } from "../hooks";
import type { AuditEvent, Page } from "../types";
import { Pager, State, fmtTime } from "../components/ui";

export default function Audit() {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const [check, setCheck] = useState("");
  const log = useApi<Page<AuditEvent>>(`/audit?size=15&page=${page}${action && `&action=${action}`}`);
  const verify = () => api<{ valid: boolean; checked: number; broken_at: number | null }>("/audit/verify")
    .then((r) => setCheck(r.valid ? `Chain intact: ${r.checked} records verified.` : `Tampering detected at record ${r.broken_at}.`));
  return (
    <>
      <div className="title"><h1>Audit log</h1><button onClick={verify}><ShieldCheck size={16} />Verify integrity</button></div>
      {check && <p className="notice" role="status">{check}</p>}
      <div className="filters">
        <select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} aria-label="Action"><option value="">All actions</option><option value="auth.">Sign-in</option><option value="key.">Keys</option><option value="alert.">Alerts</option><option value="policy.">Policy</option><option value="user.">Users</option></select>
      </div>
      <State loading={!log.data} error={log.error} empty={log.data?.total === 0 && "No records."}>
        <div className="scroll">
          <table>
            <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Detail</th><th>Hash</th></tr></thead>
            <tbody>
              {log.data?.items.map((e) => (
                <tr key={e.id}><td>{fmtTime(e.ts)}</td><td>{e.actor}</td><td>{e.action}</td><td>{e.target}</td><td>{e.detail}</td><td><code>{e.hash.slice(0, 10)}</code></td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {log.data && <Pager page={page} size={15} total={log.data.total} onPage={setPage} />}
      </State>
    </>
  );
}
