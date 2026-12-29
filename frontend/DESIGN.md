# fx-simulator Design System (v2 — Obsidian Desk & Alabaster Ledger)

## 1. Visual Identity & Rationale

**Direction: Swiss-Editorial Precision Terminal.**  
Rather than a generic teal-on-navy SaaS dashboard with rounded boxy cards and button-row toolbars, `fx-simulator` v2 adopts the disciplined restraint of institutional trading desks and modern developer tools:

- **Hairline-divided panes, not boxy cards:** Surfaces are separated by crisp `1px` structural hairlines (`--line`) and subtle luminance steps (`--bg` -> `--panel` -> `--surface`), maximizing chart canvas area and numeric scannability.
- **Zero teal/cyan cliché:** The primary brand and interactive focus accent is **Signal Amber / Ochre** (`#f59e0b` dark / `#b45309` light), inspired by Bloomberg terminal telemetry and Swiss precision instruments.
- **Colorblind-safe Up/Down polarity:** Directional price moves use **Cobalt Azure** (`#38bdf8` dark / `#1d4ed8` light) for Up and **Warm Vermilion** (`#fb7185` dark / `#be123c` light) for Down—avoiding red/green-only reliance—and are **always** paired with explicit directional glyphs (`▲ +` / `▼ −`) and tabular monospace numerals.
- **Dual polarity with equal craft:** **Obsidian Desk** (true neutral carbon `#0a0a0b` dark default) and **Alabaster Ledger** (warm archival paper `#f7f6f2` light mode), both verified to WCAG 2.2 AA contrast.

---

## 2. Design Research & Reference Audit

No proprietary assets, logos, or trade dress are copied. Each reference below informed specific structural or interaction decisions:

| Reference | What Makes It Great | What We Took for `fx-simulator` v2 |
| --- | --- | --- |
| **TradingView** | Unobstructed candlestick canvas with a slim vertical left drawing dock, single-key tool shortcuts, and on-demand style/color popovers instead of sprawling button rows. | Floating vertical left drawing dock on desktop (44px wide), single-key shortcuts (`V`/`Esc`, `T`, `H`, `R`, `Z`, `F`, `P`), compact style/color popover, and horizontal scroll strip on mobile. |
| **Linear** | Monochrome dark restraint, sub-pixel hairline dividers, keyboard-first `Cmd+K` navigation, and ultra-snappy 120ms cubic-bezier transitions without visual noise. | Hairline workspace layout, `Cmd/Ctrl+K` command palette with listbox semantics, restrained neutral surfaces, and reduced-motion-safe micro-transitions. |
| **Vercel / Geist** | Razor-sharp typographic hierarchy, crisp neutral carbon/paper polarity, tabular monospace data badges, and zero decorative blur/glow clutter. | High-contrast neutral surface ramp (`#0a0a0b` / `#f7f6f2`), `1px` grid borders, compact `kbd` keycap styling, and disciplined typographic scale. |
| **Stripe** | Scannable financial tables, effortless light-mode legibility, and clear, honest micro-copy around data provenance and states. | Clean Alabaster Ledger light theme, scannable rate tables with aligned tabular columns, and unobtrusive yet unmistakable risk/proxy disclosures. |
| **Raycast** | Instant keyboard-driven command palette with grouped actions, shortcut hints, and effortless keyboard-only workflows. | Grouped `Cmd/Ctrl+K` command palette (Navigate, Switch Instrument, Appearance, Shortcuts) plus `?` keyboard shortcuts reference sheet. |
| **Robinhood Legend** | Modular chart-centric workspace where the prediction/order rail sits flush beside an expansive chart rather than competing with it. | Flush 2-pane hairline workspace on Practice Game and Strategy Tester: expansive chart canvas left, compact structured rail right. |
| **Kraken Pro** | High-density instrument tape and market table with inline sparklines, aligned bid/ask/change figures, and zero wasted padding. | Live Rates Board displaying all 168 instruments with compact rows, `1d Change` directional pills, and inline 30-day SVG sparklines with proxy tags. |
| **Bloomberg Terminal** | Unmistakable amber-on-carbon signal accent, uppercase tracked micro-labels, and high information density designed for rapid scanning. | Signal Amber (`#f59e0b` / `#b45309`) focus/active accent, `10px–11px` tracked uppercase table headers, and dense KPI telemetry strips. |
| **Awwwards / Dribbble Fintech** | Strong editorial display typography paired with quiet, disciplined data surfaces and intentional whitespace in landing heroes. | Editorial `Space Grotesk` landing hero with live market ticker strip and clean 2x2 capability grid. |
| **Open-Source GitHub Trading UIs** ([OpenBB Workspace](https://github.com/OpenBB-finance/OpenBB), [Freqtrade FreqUI](https://github.com/freqtrade/frequi), [Vardhan](https://github.com/sumedhkumar/vardhan), [Lightweight Charts](https://github.com/tradingview/lightweight-charts)) | Clean separation between charting canvas and React state, dark/light chart synchronization, and pragmatic local-first persistence. | Time/price-anchored SVG overlay synchronized with Lightweight Charts logical coordinates, theme-reactive canvas colors, and `localStorage` drawing persistence. |

---

## 3. Design Token Specification

### 3.1 Typography (Self-Hosted OFL-1.1 — Zero External Requests)
- **Display & Headings (`--font-display`):** `Space Grotesk` (`@fontsource/space-grotesk`, weights `500`, `700`, OFL-1.1), tight tracking `-0.025em`.
- **Numeric & Code (`--font-mono`):** `JetBrains Mono` (`@fontsource/jetbrains-mono`, weights `400`, `500`, `600`, OFL-1.1), `font-variant-numeric: tabular-nums lining-nums`.
- **UI Body (`--font-sans`):** System UI sans stack (`ui-sans-serif, system-ui, -apple-system, sans-serif`) for crisp 12px–14px density without extra font bytes.

### 3.2 Color Tokens (WCAG 2.2 AA Verified)
| Token | Obsidian Desk (Dark) | Alabaster Ledger (Light) | Role |
| --- | --- | --- | --- |
| `--bg` | `#0a0a0b` | `#f7f6f2` | Application canvas |
| `--panel` | `#111113` | `#ffffff` | Primary workspace pane |
| `--bg-subtle` | `#161619` | `#f0eee8` | Secondary strip / table header |
| `--card-elevated` | `#1c1c21` | `#e7e4dc` | Popover / hover surface |
| `--line` | `#242429` | `#e0ddd4` | Hairline structural divider |
| `--line-strong` | `#36363f` | `#c7c3b7` | Interactive border / focus edge |
| `--text` | `#f4f4f6` | `#141416` | Primary ink |
| `--text-soft` | `#c8c8d0` | `#333338` | Secondary body copy |
| `--muted` | `#9898a6` | `#55555e` | Table headers / captions |
| `--dim` | `#7c7c8a` | `#666670` | Micro-metadata |
| `--accent` | `#f59e0b` | `#b45309` | Signal Amber interactive accent |
| `--good` (Up) | `#38bdf8` | `#1d4ed8` | Bullish / Up (always paired with `▲ +`) |
| `--bad` (Down) | `#fb7185` | `#be123c` | Bearish / Down (always paired with `▼ −`) |
| `--warn` | `#fbbf24` | `#92400e` | Proxy / delay / risk notice |
| `--info` | `#a78bfa` | `#6d28d9` | Simulated / Monte Carlo / Path badge |

### 3.3 Spacing, Radius, Elevation, Motion & Density Scales
- **Spacing scale:** `4px` base unit (`4 / 8 / 12 / 16 / 24 / 32px`), tight workspace gutters (`1px` hairlines between panes, `12px–16px` internal pane padding).
- **Radius scale:** Sharp precision geometry — `--radius-xs: 4px` (keycaps, badges), `--radius-sm: 6px` (buttons, inputs), `--radius-md: 8px` (panes, popovers), `--radius-lg: 10px` (dialogs).
- **Elevation:** Flat hairline hierarchy for all workspace panes; elevation reserved exclusively for floating overlays (drawing popover, `Cmd+K` dialog, shortcuts sheet) using `--shadow-float`.
- **Motion:** `--dur-fast: 110ms`, `--dur-base: 180ms`, `--ease-out: cubic-bezier(0.16, 1, 0.3, 1)`. Disabled automatically under `@media (prefers-reduced-motion: reduce)`.
- **Density:** Compact terminal density (`52px` topbar, `36px` table rows, `44px` desktop vertical drawing dock).
