import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Link } from "react-router-dom";
import {
  Activity,
  BookOpen,
  CalendarDays,
  CandlestickChart as CandleIcon,
  Globe2,
  Home,
  Menu,
  Moon,
  Sun,
  Target,
  X,
} from "lucide-react";
import { apiClient } from "../api/client";
import { FALLBACK_DISCLAIMER, FALLBACK_SIM_WARNING } from "../api/mockAdapter";
import type { MetaResponse } from "../api/types";
import { useTheme } from "../lib/themeContext";
import { DisclaimerBanner } from "./ui/ProvenanceBar";

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/rates", label: "Live Rates", icon: Activity, end: false },
  { to: "/tester", label: "Strategy Tester", icon: CandleIcon, end: false },
  { to: "/practice", label: "Practice Game", icon: Target, end: false },
  { to: "/learn", label: "Learn", icon: BookOpen, end: true },
  { to: "/learn?category=Market+drivers", label: "Market Drivers", icon: Globe2, end: false },
  { to: "/learn/09-economic-calendar", label: "Econ Calendar", icon: CalendarDays, end: false },
];

export function AppLayout({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [meta, setMeta] = useState<MetaResponse | null>(null);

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
        <div className="fx-shell flex h-16 items-center justify-between gap-2">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 font-bold tracking-tight no-underline"
            onClick={() => setMenuOpen(false)}
          >
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg border"
              style={{
                background: "var(--accent-soft)",
                borderColor: "var(--accent-border)",
                color: "var(--accent)",
              }}
              aria-hidden="true"
            >
              <CandleIcon size={18} />
            </span>
            <span className="text-base" style={{ color: "var(--text)" }}>
              fx-simulator
            </span>
            <span className="fx-badge fx-badge-info hidden xl:inline-flex">
              {apiClient.mode === "mock" ? "FIXTURES" : "LIVE API"}
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-0.5 lg:flex">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium no-underline transition-colors xl:text-sm " +
                  (isActive ? "font-semibold" : "opacity-85 hover:opacity-100")
                }
                style={({ isActive }) => ({
                  background: isActive ? "var(--accent-soft)" : "transparent",
                  color: isActive ? "var(--accent)" : "var(--text-soft)",
                })}
              >
                <Icon size={14} aria-hidden="true" />
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="fx-btn px-2.5 py-1.5"
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            >
              {theme === "dark" ? (
                <>
                  <Sun size={15} aria-hidden="true" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon size={15} aria-hidden="true" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <span className="lg:hidden"><button
              type="button"
              className="fx-btn px-2.5 py-1.5"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              aria-label="Toggle navigation menu"
            >
              {menuOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
            </button></span>
          </div>
        </div>

        {menuOpen && (
          <nav
            id="mobile-nav"
            aria-label="Mobile navigation"
            className="border-t px-4 py-3 lg:hidden"
            style={{ borderColor: "var(--line)", background: "var(--card)" }}
          >
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium no-underline"
                    style={({ isActive }) => ({
                      background: isActive ? "var(--accent-soft)" : "transparent",
                      color: isActive ? "var(--accent)" : "var(--text-soft)",
                    })}
                  >
                    <Icon size={16} aria-hidden="true" />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>

      <main id="main-content" className="fx-shell flex-1 py-6 sm:py-8">
        {children}
      </main>

      <footer
        className="mt-10 border-t py-6"
        style={{ borderColor: "var(--line)", background: "var(--bg-subtle)" }}
      >
        <div className="fx-shell flex flex-col gap-4">
          <DisclaimerBanner disclaimer={disclaimer} simulationWarning={simulationWarning} />
          <div
            className="flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{ color: "var(--muted)" }}
          >
            <span>
              <strong>fx-simulator</strong> · Build skill with measurable practice · Mode:{" "}
              <span className="font-mono-num">{apiClient.mode}</span>
            </span>
            <span>
              Charts powered by{" "}
              <a
                href="https://www.tradingview.com/"
                target="_blank"
                rel="noreferrer"
                className="underline decoration-dotted"
              >
                TradingView Lightweight Charts
              </a>{" "}
              (Apache-2.0) &amp; Recharts (MIT)
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
