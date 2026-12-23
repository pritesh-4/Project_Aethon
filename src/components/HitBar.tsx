/** A small count drawn as a bar of its total, with the numbers beside it. */
export function HitBar({
  count,
  total,
  tone = 'found',
}: {
  count: number;
  total: number;
  tone?: 'found' | 'false';
}) {
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <span aria-hidden className="h-2 w-24 rounded-[2px] bg-surface-hover">
        <span
          className={`block h-full rounded-[2px] ${tone === 'found' ? 'bg-scientific' : 'bg-attention'}`}
          style={{ width: `${(count / total) * 100}%` }}
        />
      </span>
      <span className="font-mono">
        {count} of {total}
      </span>
    </span>
  );
}
