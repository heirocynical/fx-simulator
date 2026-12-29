import { Suspense, lazy, useEffect, useState, type ReactNode } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import {
  Activity,
  BookOpen,
  CalendarDays,
  CandlestickChart as CandleIcon,
  Globe2,
  Home,
  Keyboard,
  Menu,
  Moon,
  Newspaper,
  Search,
  Sun,
  Target,
  X,
} from "lucide-react";
import { apiClient } from "../api/client";
import { FALLBACK_DISCLAIMER, FALLBACK_SIM_WARNING } from "../api/constants";
import type { MetaResponse } from "../api/types";
import { useTheme } from "../lib/themeContext";
import { DisclaimerBanner } from "./ui/ProvenanceBar";
import ShortcutsModal from "./ui/ShortcutsModal";

const CommandPalette = lazy(() => import("./ui/CommandPalette"));

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/rates", label: "Rates", icon: Activity, end: false },
  { to: "/tester", label: "Tester", icon: CandleIcon, end: false },
  { to: "/news", label: "News", icon: Newspaper, end: false },
  { to: "/practice", label: "Practice", icon: Target, end: false },
  { to: "/learn", label: "Learn", icon: BookOpen, end: true },
  { to: "/learn?category=Market+drivers", label: "Drivers", icon: Globe2, end: false },
  { to: "/learn/09-economic-calendar", label: "Calendar", icon: CalendarDays, end: false },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const location = useLocation();

  const isNavItemActive = (to: string, routerActive: boolean): boolean => {
    if (to === "/learn?category=Market+drivers") {
      return location.pathname === "/learn" && location.search.includes("Market");
    }
    if (to === "/learn") {
      return location.pathname === "/learn" && !location.search.includes("Market");
    }
    return routerActive;
  };

  useEffect(() => {
    let active = true;
    apiClient
      .getMeta()
      .then((res) => {
        if (active) setMeta(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Global keyboard shortcuts: Cmd/Ctrl+K for Command Palette, ? for Shortcuts Sheet
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShortcutsOpen(false);
        setPaletteOpen((v) => !v);
        return;
      }
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (!inField && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === "?") {
        e.preventDefault();
        setPaletteOpen(false);
        setShortcutsOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const disclaimer = meta?.disclaimer ?? FALLBACK_DISCLAIMER;
  const simulationWarning = meta?.simulation_warning ?? FALLBACK_SIM_WARNING;

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header
        className="sticky top-0 z-40 border-b backdrop-blur-md"
        style={{ background: "var(--header-bg)", borderColor: "var(--line)" }}
      >
        <div className="fx-shell flex h-[52px] items-center justify-between gap-2">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 font-display font-bold tracking-tight no-underline"
            onClick={() => setMenuOpen(false)}
          >
            <span
              className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border"
              style={{
                background: "var(--accent)",
                borderColor: "var(--accent)",
                color: "var(--accent-ink)",
              }}
              aria-hidden="true"
            >
              <CandleIcon size={15} strokeWidth={2.4} />
            </span>
            <span className="text-[15px]" style={{ color: "var(--text)" }}>
              fx-simulator
            </span>
            <span className="fx-badge fx-badge-accent font-mono-num hidden xl:inline-flex">
              {apiClient.mode === "mock" ? "FIXTURES" : "LIVE"}
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden h-full items-center gap-0.5 lg:flex">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) => {
                  const active = isNavItemActive(to, isActive);
                  return (
                    "relative inline-flex h-full items-center gap-1.5 px-2.5 text-xs font-medium no-underline transition-colors " +
                    (active ? "font-semibold" : "opacity-80 hover:opacity-100")
                  );
                }}
                style={({ isActive }) => {
                  const active = isNavItemActive(to, isActive);
                  return {
                    color: active ? "var(--text)" : "var(--muted)",
                    boxShadow: active ? "inset 0 -2px 0 var(--accent)" : "none",
                  };
                }}
              >
                <Icon size={13} aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="fx-btn px-2 py-1 text-xs"
              aria-label="Open command palette"
              title="Command palette (Cmd/Ctrl+K)"
            >
              <Search size={13} aria-hidden="true" />
              <span className="hidden sm:inline" style={{ color: "var(--muted)" }}>
                Command
              </span>
              <kbd className="fx-kbd hidden sm:inline-flex">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="fx-btn hidden px-2 py-1 text-xs sm:inline-flex"
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
            >
              <Keyboard size={13} aria-hidden="true" />
              <span className="font-mono-num">?</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="fx-btn px-2 py-1 text-xs"
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            >
              {theme === "dark" ? (
                <>
                  <Sun size={14} aria-hidden="true" />
                  <span className="hidden md:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon size={14} aria-hidden="true" />
                  <span className="hidden md:inline">Dark</span>
                </>
              )}
            </button>

            <span className="lg:hidden">
              <button
                type="button"
                className="fx-btn px-2 py-1"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-controls="mobile-nav"
                aria-label="Toggle navigation menu"
              >
                {menuOpen ? <X size={15} aria-hidden="true" /> : <Menu size={15} aria-hidden="true" />}
              </button>
            </span>
          </div>
        </div>

        {menuOpen && (
          <nav
            id="mobile-nav"
            aria-label="Mobile navigation"
            className="border-t px-4 py-2.5 lg:hidden"
            style={{ borderColor: "var(--line)", background: "var(--panel)" }}
          >
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-sm font-medium no-underline"
                    style={({ isActive }) => ({
                      background: isActive ? "var(--accent-soft)" : "transparent",
                      color: isActive ? "var(--accent)" : "var(--text-soft)",
                    })}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>

      <main id="main-content" className="fx-shell flex-1 py-4 sm:py-6">
        {children}
      </main>

      <footer
        className="mt-8 border-t py-5"
        style={{ borderColor: "var(--line)", background: "var(--panel)" }}
      >
        <div className="fx-shell flex flex-col gap-3">
          <DisclaimerBanner disclaimer={disclaimer} simulationWarning={simulationWarning} />
          <div
            className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
            style={{ color: "var(--muted)" }}
          >
            <span>
              <strong style={{ color: "var(--text)" }}>fx-simulator</strong> · Build skill with
              measurable practice · Mode: <span className="font-mono-num">{apiClient.mode}</span>
            </span>
            <span>
              Charts powered by{" "}
              <a
                href="https://www.tradingview.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-dotted"
              >
                TradingView Lightweight Charts
              </a>{" "}
              (Apache-2.0) &amp; Recharts (MIT)
            </span>
          </div>
        </div>
      </footer>

      {paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
            onOpenShortcuts={() => setShortcutsOpen(true)}
          />
        </Suspense>
      )}

      {shortcutsOpen && (
        <Suspense fallback={null}>
          <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
