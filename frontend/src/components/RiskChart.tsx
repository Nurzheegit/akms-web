import { useState } from "react";
import type { RiskPoint } from "../types";
import { fmtTime } from "./ui";

const W = 900, H = 260, PAD = { l: 40, r: 12, t: 12, b: 22 };

/** Risk (line) and operation volume (bars) per 6-hour window; shaded = simulator ground truth. */
export default function RiskChart({ points, alert, rotate }: { points: RiskPoint[]; alert: number; rotate: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const step = (W - PAD.l - PAD.r) / Math.max(points.length, 1);
  const x = (i: number) => PAD.l + i * step + step / 2;
  const y = (v: number) => PAD.t + (1 - v) * (H - PAD.t - PAD.b);
  const maxOps = Math.max(...points.map((p) => p.ops), 1);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.risk).toFixed(1)}`).join("");
  const h = hover === null ? null : points[hover];
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Risk score over time" onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((v) => (
          <g key={v}><line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="grid" /><text x={PAD.l - 8} y={y(v) + 4} textAnchor="end">{v * 100}%</text></g>
        ))}
        {points.map((p, i) => (
          <g key={p.window_idx} onMouseEnter={() => setHover(i)}>
            <rect x={PAD.l + i * step} y={PAD.t} width={step} height={H - PAD.t - PAD.b} className={p.attack ? "attack" : "hit"} />
            <rect x={x(i) - step * 0.3} width={step * 0.6} y={H - PAD.b - (p.ops / maxOps) * 70} height={(p.ops / maxOps) * 70} className="ops" />
          </g>
        ))}
        <line x1={PAD.l} x2={W - PAD.r} y1={y(rotate)} y2={y(rotate)} className="limit rotate" />
        <line x1={PAD.l} x2={W - PAD.r} y1={y(alert)} y2={y(alert)} className="limit alert" />
        <path d={line} className="line" />
        {hover !== null && <circle cx={x(hover)} cy={y(points[hover].risk)} r="4.5" className="dot" />}
      </svg>
      <figcaption>
        {h ? `${fmtTime(h.ts)} · risk ${(h.risk * 100).toFixed(1)}% · ${h.ops} operations · ${(h.failed_ratio * 100).toFixed(1)}% failed · ${h.unique_ips} IPs`
           : "Line: model risk. Bars: operations per 6-hour window. Shaded: simulated attack (ground truth)."}
      </figcaption>
    </figure>
  );
}
