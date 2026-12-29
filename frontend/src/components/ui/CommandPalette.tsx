import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  BookOpen,
  CalendarDays,
  CandlestickChart as CandleIcon,
  Globe2,
  Home,
  Keyboard,
  Moon,
  Newspaper,
  Search,
  Sparkles,
  Sun,
  Target,
  Wallet,
} from "lucide-react";
import { useTheme } from "../../lib/themeContext";

interface CommandItem {
  id: string;
  group: "Navigate" | "Switch Instrument" | "Workspace";
  label: string;
  hint?: string;
  keywords: string;
  icon: typeof Home;
  run: () => void;
}

const QUICK_PAIRS = [
  { pair: "EURUSD", desc: "Euro / US Dollar" },
  { pair: "GBPUSD", desc: "British Pound / US Dollar" },
  { pair: "USDJPY", desc: "US Dollar / Japanese Yen" },
  { pair: "XAUUSD", desc: "Gold Spot / USD (Metals)" },
  { pair: "XAGUSD", desc: "Silver Spot / USD (Metals)" },
  { pair: "XPTUSD", desc: "Platinum Spot / USD (Metals)" },
  { pair: "AUDUSD", desc: "Australian Dollar / USD" },
];

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenShortcuts: () => void;
}

export default function CommandPalette({
  open,
  onClose,
  onOpenShortcuts,
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const items = useMemo<CommandItem[]>(() => {
    const go = (to: string) => () => {
      navigate(to);
      onClose();
    };
    const navItems: CommandItem[] = [
      { id: "nav-home", group: "Navigate", label: "Home Overview", hint: "G H", keywords: "home overview landing", icon: Home, run: go("/") },
      { id: "nav-rates", group: "Navigate", label: "Live Rates Board (168 instruments)", hint: "FX / Metals", keywords: "rates board live quotes sparkline currency", icon: Activity, run: go("/rates") },
      { id: "nav-tester", group: "Navigate", label: "Strategy Tester · Historical Replay", hint: "Backtest", keywords: "strategy tester backtest replay sma ema rsi macd", icon: CandleIcon, run: go("/tester") },
      { id: "nav-mc", group: "Navigate", label: "Strategy Tester · Monte Carlo", hint: "SIMULATED", keywords: "monte carlo fan chart simulation distribution", icon: Sparkles, run: go("/tester?tab=montecarlo") },
      { id: "nav-paper", group: "Navigate", label: "Strategy Tester · Paper Trading", hint: "Virtual", keywords: "paper trading virtual orders portfolio", icon: Wallet, run: go("/tester?tab=paper") },
      { id: "nav-news", group: "Navigate", label: "Market News", hint: "Headlines", keywords: "news headlines events calendar impact", icon: Newspaper, run: go("/news") },
      { id: "nav-practice", group: "Navigate", label: "Chart-Reading Practice Game", hint: "Zero-leakage", keywords: "practice game drill chart reading drawing path", icon: Target, run: go("/practice") },
      { id: "nav-progress", group: "Navigate", label: "Practice Progress & Calibration", hint: "Stats", keywords: "progress stats calibration brier streak", icon: Target, run: go("/practice?view=progress") },
      { id: "nav-learn", group: "Navigate", label: "Learning Library", hint: "13 Guides", keywords: "learn docs guides education", icon: BookOpen, run: go("/learn") },
      { id: "nav-drivers", group: "Navigate", label: "Market Drivers Guides", hint: "Macro", keywords: "market drivers central banks inflation jobs", icon: Globe2, run: go("/learn?category=Market+drivers") },
      { id: "nav-cal", group: "Navigate", label: "Economic Calendar Guide", hint: "Guide 09", keywords: "economic calendar nfp cpi fomc releases", icon: CalendarDays, run: go("/learn/09-economic-calendar") },
    ];

    const pairItems: CommandItem[] = QUICK_PAIRS.map(({ pair, desc }) => ({
      id: "pair-" + pair,
      group: "Switch Instrument",
      label: "Open " + pair + " in Strategy Tester",
      hint: desc,
      keywords: pair.toLowerCase() + " " + desc.toLowerCase() + " chart pair switch",
      icon: CandleIcon,
      run: go("/tester?pair=" + pair),
    }));

    const workspaceItems: CommandItem[] = [
      {
        id: "ws-theme",
        group: "Workspace",
        label: theme === "dark" ? "Switch to Alabaster Light Theme" : "Switch to Obsidian Dark Theme",
        hint: theme === "dark" ? "Light" : "Dark",
        keywords: "theme dark light appearance obsidian alabaster",
        icon: theme === "dark" ? Sun : Moon,
        run: () => {
          toggleTheme();
          onClose();
        },
      },
      {
        id: "ws-shortcuts",
        group: "Workspace",
        label: "Open Keyboard Shortcuts Reference",
        hint: "?",
        keywords: "keyboard shortcuts help hotkeys drawing tools",
        icon: Keyboard,
        run: () => {
          onClose();
          onOpenShortcuts();
        },
      },
    ];

    return [...navItems, ...pairItems, ...workspaceItems];
  }, [navigate, onClose, onOpenShortcuts, theme, toggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  const safeActive = filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const prev = document.activeElement as HTMLElement | null;
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(id);
      prev?.focus?.();
    };
  }, [open]);

  // Focus trap + Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'input, button, [tabindex]:not([tabindex="-1"])'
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
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const groups: Array<CommandItem["group"]> = ["Navigate", "Switch Instrument", "Workspace"];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[10vh]"
      style={{ background: "rgba(0, 0, 0, 0.62)", backdropFilter: "blur(3px)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-xl overflow-hidden rounded-[var(--radius-lg)] border"
        style={{
          background: "var(--panel)",
          borderColor: "var(--line-strong)",
          boxShadow: "var(--shadow-float)",
        }}
      >
        <div
          className="flex items-center gap-2.5 border-b px-3.5 py-2.5"
          style={{ borderColor: "var(--line)" }}
        >
          <Search size={16} style={{ color: "var(--accent)" }} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="fx-command-listbox"
            aria-activedescendant={
              safeActive >= 0 && filtered[safeActive] ? "cmd-" + filtered[safeActive].id : undefined
            }
            aria-label="Search commands, routes, or instruments"
            placeholder="Jump to view, switch pair (EURUSD, XAUUSD), toggle theme..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((i) =>
                  filtered.length ? (i - 1 + filtered.length) % filtered.length : 0
                );
              } else if (e.key === "Enter" && safeActive >= 0 && filtered[safeActive]) {
                e.preventDefault();
                filtered[safeActive].run();
              }
            }}
            className="w-full border-0 bg-transparent text-sm outline-none"
            style={{ color: "var(--text)" }}
          />
          <button
            type="button"
            onClick={onClose}
            className="fx-kbd cursor-pointer"
            aria-label="Close command palette"
          >
            ESC
          </button>
        </div>

        <div
          id="fx-command-listbox"
          role="listbox"
          aria-label="Available commands"
          className="max-h-[380px] overflow-y-auto p-1.5"
        >
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs" style={{ color: "var(--muted)" }}>
              No matching commands for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            groups.map((grp) => {
              const groupItems = filtered.filter((i) => i.group === grp);
              if (groupItems.length === 0) return null;
              return (
                <div key={grp} className="mb-1.5 last:mb-0">
                  <div className="fx-eyebrow px-2.5 py-1">{grp}</div>
                  {groupItems.map((item) => {
                    const idx = filtered.indexOf(item);
                    const selected = idx === safeActive;
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.id}
                        id={"cmd-" + item.id}
                        role="option"
                        aria-selected={selected}
                        tabIndex={-1}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => item.run()}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-xs transition-colors"
                        style={{
                          background: selected ? "var(--accent-soft)" : "transparent",
                          color: selected ? "var(--text)" : "var(--text-soft)",
                        }}
                      >
                        <span className="flex items-center gap-2.5 font-medium">
                          <Icon
                            size={14}
                            aria-hidden="true"
                            style={{ color: selected ? "var(--accent)" : "var(--muted)" }}
                          />
                          {item.label}
                        </span>
                        {item.hint && (
                          <span className="font-mono-num text-[11px]" style={{ color: "var(--dim)" }}>
                            {item.hint}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t px-3.5 py-2 text-[11px]"
          style={{ borderColor: "var(--line)", background: "var(--bg-subtle)", color: "var(--dim)" }}
        >
          <span className="flex items-center gap-2">
            <span className="fx-kbd">↑↓</span> Navigate
            <span className="fx-kbd">↵</span> Run
          </span>
          <span className="flex items-center gap-1.5">
            <span className="fx-kbd">?</span> Shortcuts
          </span>
        </div>
      </div>
    </div>
  );
}
