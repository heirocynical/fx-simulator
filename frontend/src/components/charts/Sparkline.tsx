interface SparklineProps {
  values: number[];
  positive: boolean;
  label: string;
}

export function Sparkline({ values, positive, label }: SparklineProps) {
  if (values.length < 2) return null;
  const w = 88;
  const h = 24;
  const pad = 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;

  const coords = values.map((v, idx) => {
    const x = pad + (idx / (values.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return [x.toFixed(1), y.toFixed(1)] as const;
  });

  const points = coords.map(([x, y]) => x + "," + y).join(" ");
  const area =
    points +
    " " +
    coords[coords.length - 1][0] +
    "," +
    String(h - pad) +
    " " +
    coords[0][0] +
    "," +
    String(h - pad);

  const stroke = positive ? "var(--good)" : "var(--bad)";
  const fill = positive ? "var(--good-bg)" : "var(--bad-bg)";

  return (
    <svg
      width={w}
      height={h}
      viewBox={"0 0 " + w + " " + h}
      role="img"
      aria-label={label}
      className="block shrink-0"
    >
      <polygon fill={fill} points={area} />
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}
