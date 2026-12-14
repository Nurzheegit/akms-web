import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useApi, useCan, useLive } from "../hooks";
import type { Alert, Page } from "../types";
import { Badge, Pager, Risk, State, fmtTime } from "../components/ui";

export default function Alerts() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const alerts = useApi<Page<Alert>>(`/alerts?size=10&page=${page}${status && `&status=${status}`}`);
  useLive((e) => e.type === "alert" && alerts.reload());
  const can = useCan();
  const set = (id: number, next: string) => api(`/alerts/${id}`, "PATCH", { status: next }).then(alerts.reload).catch((e: Error) => setError(e.message));
  return (
    <>
      <h1>Alerts</h1>
      <div className="filters">
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status"><option value="">All alerts</option><option>open</option><option>acknowledged</option><option>resolved</option></select>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <State loading={!alerts.data} error={alerts.error} empty={alerts.data?.total === 0 && "No alerts in this view."}>
        <div className="scroll">
          <table>
            <thead><tr><th>Key</th><th>What happened</th><th>Time</th><th>Risk</th><th>Status</th><th /></tr></thead>
            <tbody>
              {alerts.data?.items.map((a) => (
                <tr key={a.id}>
                  <td><Link to={`/keys/${a.key_id}`}>{a.key_name}</Link></td>
                  <td>{a.action === "rotated" ? "Rotated automatically" : "Suspicious activity"}<small>{a.reason}</small></td>
                  <td>{fmtTime(a.created_at)}</td>
                  <td><Risk value={a.risk} /></td>
                  <td><Badge tone={a.status === "open" ? "medium" : "off"}>{a.status}</Badge></td>
                  <td className="right">
                    {can("alerts:handle") && a.status === "open" && <button className="ghost small" onClick={() => set(a.id, "acknowledged")}>Acknowledge</button>}
                    {can("alerts:handle") && a.status !== "resolved" && <button className="small" onClick={() => set(a.id, "resolved")}>Resolve</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {alerts.data && <Pager page={page} size={10} total={alerts.data.total} onPage={setPage} />}
      </State>
    </>
  );
}
