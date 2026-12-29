import { AlertTriangle, Clock, FlaskConical, Layers } from "lucide-react";
import type { ProvenanceMeta } from "../../api/types";
import { formatAsOf } from "../../lib/format";
import { redactPracticeDates } from "../../lib/practiceTime";

interface ProvenanceBarProps {
  meta?: ProvenanceMeta | null;
  forceSimulated?: boolean;
  hideDates?: boolean;
}

export function ProvenanceBar({ meta, forceSimulated, hideDates = false }: ProvenanceBarProps) {
  if (!meta) return null;
  const safe = (text: string) => (hideDates ? redactPracticeDates(text) : text);
  const isSim = Boolean(forceSimulated || meta.simulated);

  return (
    <div
      className="flex flex-wrap items-center gap-2 text-xs"
      aria-label="Data provenance and status"
    >
      {meta.delayed && (
        <span className="fx-badge fx-badge-warn" title={safe(meta.delay_note ?? "Delayed / indicative data")}>
          <Clock size={12} aria-hidden="true" />
          Delayed / indicative
        </span>
      )}
      {isSim && (
        <span className="fx-badge fx-badge-info">
          <FlaskConical size={12} aria-hidden="true" />
          SIMULATED
        </span>
      )}
      {meta.is_proxy && (
        <span
          className="fx-badge fx-badge-warn"
          title={safe(meta.proxy_note ?? "Futures proxy used for historical metals OHLC")}
        >
          <Layers size={12} aria-hidden="true" />
          Futures Proxy
        </span>
      )}
      <span className="fx-badge">Source: {safe(meta.data_source)}</span>
      <span className="fx-badge font-mono-num">{hideDates ? "As of: shown after reveal" : "As of " + formatAsOf(meta.as_of)}</span>
      {meta.proxy_note && (
        <span className="w-full text-[11px]" style={{ color: "var(--warn)" }}>
          Proxy disclosure: {safe(meta.proxy_note)}
        </span>
      )}
      {meta.delay_note && !meta.proxy_note && (
        <span className="w-full text-[11px]" style={{ color: "var(--muted)" }}>
          {safe(meta.delay_note)}
        </span>
      )}
    </div>
  );
}

export function DisclaimerBanner({
  disclaimer,
  simulationWarning,
}: {
  disclaimer: string;
  simulationWarning?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <aside
        aria-label="Risk and education disclaimer"
        className="fx-card-subtle flex items-start gap-2.5 px-3.5 py-2.5 text-xs"
        style={{
          borderColor: "var(--warn-border)",
          background: "var(--warn-bg)",
          color: "var(--text-soft)",
        }}
      >
        <AlertTriangle
          size={16}
          aria-hidden="true"
          className="mt-0.5 shrink-0"
          style={{ color: "var(--warn)" }}
        />
        <p className="m-0 leading-relaxed">
          <strong style={{ color: "var(--text)" }}>Risk &amp; Education Notice:</strong> {disclaimer}
        </p>
      </aside>
      {simulationWarning && (
        <aside
          aria-label="Simulation warning"
          className="fx-card-subtle flex items-start gap-2.5 px-3.5 py-2 text-xs"
          style={{
            borderColor: "var(--info-border)",
            background: "var(--info-bg)",
            color: "var(--text-soft)",
          }}
        >
          <FlaskConical
            size={15}
            aria-hidden="true"
            className="mt-0.5 shrink-0"
            style={{ color: "var(--info)" }}
          />
          <p className="m-0 leading-relaxed">{simulationWarning}</p>
        </aside>
      )}
    </div>
  );
}
