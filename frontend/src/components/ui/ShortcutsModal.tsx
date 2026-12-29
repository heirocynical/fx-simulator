import { useEffect, useRef } from "react";
import { Keyboard, X } from "lucide-react";

const SHORTCUT_GROUPS = [
  {
    title: "Global Workspace",
    rows: [
      { keys: ["⌘", "K"], alt: "Ctrl + K", desc: "Open command palette (routes, pairs, theme)" },
      { keys: ["?"], desc: "Toggle keyboard shortcuts reference" },
      { keys: ["Esc"], desc: "Close dialog or return to Select tool" },
    ],
  },
  {
    title: "Chart Drawing Dock",
    rows: [
      { keys: ["V"], desc: "Select / Move tool (pan & zoom chart)" },
      { keys: ["T"], desc: "Trend Line" },
      { keys: ["H"], desc: "Horizontal Support / Resistance" },
      { keys: ["R"], desc: "Ray" },
      { keys: ["Z"], desc: "Zone (rectangle)" },
      { keys: ["F"], desc: "Fibonacci Retracement" },
      { keys: ["P"], desc: "Predicted Path (Practice Game)" },
      { keys: ["⌘", "Z"], alt: "Ctrl + Z", desc: "Undo last drawing action" },
      { keys: ["Del"], alt: "Backspace", desc: "Delete selected drawing" },
    ],
  },
];

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export default function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const id = window.requestAnimationFrame(() => closeBtnRef.current?.focus());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "Tab" && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(id);
      window.removeEventListener("keydown", onKeyDown);
      prev?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-3"
      style={{ background: "rgba(0, 0, 0, 0.62)", backdropFilter: "blur(3px)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="w-full max-w-lg overflow-hidden rounded-[var(--radius-lg)] border"
        style={{
          background: "var(--panel)",
          borderColor: "var(--line-strong)",
          boxShadow: "var(--shadow-float)",
        }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: "var(--line)" }}
        >
          <div className="flex items-center gap-2 font-display text-sm font-bold">
            <Keyboard size={15} style={{ color: "var(--accent)" }} aria-hidden="true" />
            Keyboard Shortcuts
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            className="fx-btn px-2 py-1 text-xs"
            aria-label="Close keyboard shortcuts"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="grid max-h-[70vh] grid-cols-1 gap-4 overflow-y-auto p-4">
          {SHORTCUT_GROUPS.map((grp) => (
            <div key={grp.title}>
              <div className="fx-eyebrow mb-2">{grp.title}</div>
              <div
                className="divide-y rounded-[var(--radius-sm)] border"
                style={{ borderColor: "var(--line)" }}
              >
                {grp.rows.map((row) => (
                  <div
                    key={row.desc}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <span style={{ color: "var(--text-soft)" }}>{row.desc}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {row.keys.map((k) => (
                        <kbd key={k} className="fx-kbd">
                          {k}
                        </kbd>
                      ))}
                      {row.alt && (
                        <span className="ml-1 text-[10px]" style={{ color: "var(--dim)" }}>
                          / {row.alt}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
