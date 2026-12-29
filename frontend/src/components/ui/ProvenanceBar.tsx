import { AlertTriangle, Clock, FlaskConical } from "lucide-react";
import type { ProvenanceMeta } from "../../api/types";
import { formatAsOf } from "../../lib/format";

interface ProvenanceBarProps {
  meta?: ProvenanceMeta | null;
  forceSimulated?: boolean;
}

export function ProvenanceBar({ meta, forceSimulated }: ProvenanceBarProps) {
  if (!meta) return null;
  const isSim = Boolean(forceSimulated || meta.simulated);

  return (
    <div
      className="flex flex-wrap items-center gap-2 text-xs"
      aria-label="Data provenance and status"
    >
      {meta.delayed && (
        <span className="fx-badge fx-badge-warn" title={meta.delay_note ?? "Delayed / indicative data"}>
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
      <span className="fx-badge">Source: {meta.data_source}</span>
      <span className="fx-badge font-mono-num">As of {formatAsOf(meta.as_of)}</span>
    </div>
  );
}

export function DisclaimerBanner({ text }: { text: string }) {
  return (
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
        <strong style={{ color: "var(--text)" }}>Risk &amp; Education Notice:</strong> {text}
      </p>
    </aside>
  );
}
