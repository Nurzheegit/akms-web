import { t } from "../i18n";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { RiskPoint } from "../types";
import { fmtTime } from "./ui";

/** Risk (line) and operation volume (bars) per 6-hour window; shaded = simulator ground truth. */
export default function RiskChart({ points, alert, rotate }: { points: RiskPoint[]; alert: number; rotate: number }) {
  const data = points.map((p, i) => ({ i, ...p, percent: Math.round(p.risk * 1000) / 10, time: fmtTime(p.ts).slice(0, 6) }));
  const attacks: [number, number][] = [];
  data.forEach((d) => {
    if (!d.attack) return;
    const last = attacks[attacks.length - 1];
    if (last && last[1] === d.i - 1) last[1] = d.i;
    else attacks.push([d.i, d.i]);
  });
  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart data={data} margin={{ top: 8, right: 0, left: -12, bottom: 0 }}>
        <CartesianGrid stroke="var(--mantine-color-gray-2)" vertical={false} />
        <XAxis dataKey="i" tickFormatter={(i: number) => data[i]?.time ?? ""} interval={7} tick={{ fontSize: 11 }} tickLine={false} />
        <YAxis yAxisId="risk" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis yAxisId="ops" orientation="right" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
        {attacks.map(([a, b]) => <ReferenceArea key={a} yAxisId="risk" x1={a} x2={b} fill="var(--mantine-color-red-1)" fillOpacity={0.6} />)}
        <Bar yAxisId="ops" dataKey="ops" name={t("Operations")} fill="var(--mantine-color-gray-4)" isAnimationActive={false} />
        <Line yAxisId="risk" dataKey="percent" name={t("Risk, %")} stroke="var(--mantine-color-blue-7)" strokeWidth={2} dot={false} isAnimationActive={false} />
        <ReferenceLine yAxisId="risk" y={rotate * 100} stroke="var(--mantine-color-red-6)" strokeDasharray="4 4" />
        <ReferenceLine yAxisId="risk" y={alert * 100} stroke="var(--mantine-color-yellow-6)" strokeDasharray="4 4" />
        <Tooltip labelFormatter={(i: number) => (data[i] ? fmtTime(data[i].ts) : "")} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
