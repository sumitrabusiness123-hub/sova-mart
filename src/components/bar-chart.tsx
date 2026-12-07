/** Single-series bar chart (server-rendered SVG). Native tooltips on generous hit targets; data table fallback for screen readers. */
export function BarChart({ data, format, height = 180, label }: { data: { label: string; value: number }[]; format: (v: number) => string; height?: number; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 720, padL = 8, padB = 22, plotH = height - padB - 8;
  const slot = (w - padL) / Math.max(1, data.length);
  const bw = Math.max(2, slot - 2); // 2px gap between bars
  const ticks = [0.5, 1].map((f) => max * f);
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${height}`} className="h-auto w-full" role="img" aria-label={label}>
        {ticks.map((t) => {
          const y = 8 + plotH - (t / max) * plotH;
          return <g key={t}><line x1={padL} x2={w} y1={y} y2={y} stroke="#e2e8f0" strokeWidth="1" /><text x={w} y={y - 3} textAnchor="end" fontSize="10" fill="#64748b">{format(t)}</text></g>;
        })}
        <line x1={padL} x2={w} y1={8 + plotH} y2={8 + plotH} stroke="#cbd5e1" strokeWidth="1" />
        {data.map((d, i) => {
          const h = (d.value / max) * plotH;
          const x = padL + i * slot + 1;
          const y = 8 + plotH - h;
          const r = Math.min(4, bw / 2, h);
          return (
            <g key={d.label}>
              <title>{`${d.label}: ${format(d.value)}`}</title>
              <rect x={padL + i * slot} y={8} width={slot} height={plotH} fill="transparent" />
              {h > 0 && <path d={`M${x},${8 + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${8 + plotH} Z`} fill="var(--brand)" />}
              {(i % Math.ceil(data.length / 8) === 0 || i === data.length - 1) && <text x={x + bw / 2} y={height - 6} textAnchor="middle" fontSize="10" fill="#64748b">{d.label}</text>}
            </g>
          );
        })}
      </svg>
      <details className="mt-1 text-xs text-slate-500"><summary className="cursor-pointer">View as table</summary>
        <table className="mt-1 w-full"><tbody>{data.map((d) => <tr key={d.label}><td>{d.label}</td><td className="text-right">{format(d.value)}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}
