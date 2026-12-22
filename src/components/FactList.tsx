export function FactList({ rows }: { rows: [label: string, value: string][] }) {
  return (
    <dl className="divide-y divide-[#D6D2C9] text-xs font-sans">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-[#56616A]">{label}</dt>
          <dd className="font-mono text-[#17202A] text-right tabular-nums break-words min-w-0">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
