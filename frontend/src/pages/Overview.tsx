import { Link } from "react-router-dom";
import { useApi, useLive } from "../hooks";
import type { Alert, Dashboard, Key, ModelInfo, Page } from "../types";
import { Badge, Risk, State, fmtTime, human } from "../components/ui";

export default function Overview() {
  const dash = useApi<Dashboard>("/dashboard");
  const top = useApi<Page<Key>>("/keys?sort=risk&size=6");
  const alerts = useApi<Page<Alert>>("/alerts?size=5");
  const model = useApi<ModelInfo>("/model");
  useLive(() => { dash.reload(); top.reload(); alerts.reload(); });
  const d = dash.data;
  const max = Math.max(...(model.data?.importance.map((i) => i.value) ?? [1]));
  return (
    <>
      <h1>Overview</h1>
      <State loading={!d} error={dash.error}>
        {d && (
          <dl className="stats">
            <div><dt>Active keys</dt><dd>{d.active}<small> / {d.keys}</small></dd></div>
            <div className={d.high_risk ? "warn" : ""}><dt>Keys above alert threshold</dt><dd>{d.high_risk}</dd></div>
            <div><dt>Open alerts</dt><dd>{d.open_alerts}</dd></div>
            <div><dt>Rotations</dt><dd>{d.rotations}</dd></div>
          </dl>
        )}
      </State>
      <div className="split">
        <section>
          <h2>Highest risk now</h2>
          <State loading={!top.data} error={top.error}>
            <table><tbody>
              {top.data?.items.map((k) => (
                <tr key={k.id}>
                  <td><Link to={`/keys/${k.id}`}>{k.name}</Link><small>{human(k.service)}</small></td>
                  <td className="right"><Risk value={k.risk} /></td>
                </tr>
              ))}
            </tbody></table>
          </State>
        </section>
        <section>
          <h2>Recent alerts</h2>
          <State loading={!alerts.data} error={alerts.error} empty={alerts.data?.total === 0 && "No alerts yet. Open a key and simulate an attack."}>
            <table><tbody>
              {alerts.data?.items.map((a) => (
                <tr key={a.id}>
                  <td><Link to={`/keys/${a.key_id}`}>{a.key_name}</Link><small>{fmtTime(a.created_at)}</small></td>
                  <td className="right"><Badge tone={a.action === "rotated" ? "high" : "medium"}>{a.action === "rotated" ? "rotated" : "alert"}</Badge></td>
                </tr>
              ))}
            </tbody></table>
          </State>
        </section>
      </div>
      {model.data && (
        <section>
          <h2>What the model looks at</h2>
          <p className="muted">{model.data.algorithm}, {model.data.features} behavioural features. Top signals by permutation importance:</p>
          <ul className="bars">
            {model.data.importance.map((i) => (
              <li key={i.feature}><span>{human(i.feature)}</span><span className="bar"><span style={{ width: `${(i.value / max) * 100}%` }} /></span></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
