"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const AXIS = { fontSize: 11, fill: "#5b6763" };

function TipBox({ active, payload, label, unit }: { active?: boolean; payload?: { value: number }[]; label?: string; unit?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-pop">
      <p className="font-medium text-ink">{label}</p>
      <p className="mt-0.5 tabular text-ink-muted">
        {payload[0].value.toLocaleString("en-IN")}
        {unit ? ` ${unit}` : ""}
      </p>
    </div>
  );
}

/** Single-series horizontal bar. Optional per-bar colours are only used for status-type data. */
export function HBar({
  data,
  unit,
  colors,
  height,
}: {
  data: { name: string; value: number }[];
  unit?: string;
  colors?: Record<string, string>;
  height?: number;
}) {
  const h = height ?? Math.max(140, data.length * 40 + 30);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ left: 4, right: 24, top: 4, bottom: 4 }} barCategoryGap={8}>
        <CartesianGrid horizontal={false} stroke="#E9EFEB" />
        <XAxis type="number" tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => Number(v).toLocaleString("en-IN")} />
        <YAxis type="category" dataKey="name" tick={AXIS} axisLine={false} tickLine={false} width={150} />
        <Tooltip cursor={{ fill: "#F7F9F6" }} content={<TipBox unit={unit} />} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={22} fill="#16A36A">
          {colors && data.map((d) => <Cell key={d.name} fill={colors[d.name] ?? "#16A36A"} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function VBar({ data, unit, height = 220 }: { data: { name: string; value: number }[]; unit?: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ left: -8, right: 8, top: 8, bottom: 4 }} barCategoryGap="28%">
        <CartesianGrid vertical={false} stroke="#E9EFEB" />
        <XAxis dataKey="name" tick={AXIS} axisLine={false} tickLine={false} interval={0} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} />
        <Tooltip cursor={{ fill: "#F7F9F6" }} content={<TipBox unit={unit} />} />
        <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={40} fill="#16A36A" />
      </BarChart>
    </ResponsiveContainer>
  );
}
