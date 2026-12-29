export function formatUsd(value: number, signed = false): string {
  const abs = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (value < 0) return "-$" + abs;
  if (signed && value > 0) return "+$" + abs;
  return "$" + abs;
}

export function formatPct(value: number, signed = true): string {
  const abs = Math.abs(value).toFixed(2);
  if (value < 0) return "-" + abs + "%";
  if (signed && value > 0) return "+" + abs + "%";
  return abs + "%";
}

export function formatRate(value: number, decimals: number): string {
  return value.toFixed(decimals);
}

export function formatPips(value: number, signed = true): string {
  const abs = Math.abs(value).toFixed(1);
  if (value < 0) return "-" + abs + " pips";
  if (signed && value > 0) return "+" + abs + " pips";
  return abs + " pips";
}

export function formatAsOf(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "short",
    });
  } catch {
    return iso;
  }
}

export function prefersReducedMotion(): boolean {
  try {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch {
    return false;
  }
}
