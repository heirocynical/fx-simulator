# Open-Source References & License Audit

All third-party libraries and design references used in `fx-simulator/web` are permissively licensed. No proprietary code or assets are included.

## Runtime Libraries
| Package | Version | License | Purpose & Attribution |
| --- | --- | --- | --- |
| [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) | `^5.0.7` | Apache-2.0 | High-performance HTML5 canvas candlestick & price-line charts for Strategy Tester replay and Chart-Reading Practice Game. Attribution link rendered on chart surfaces and full notice included in `web/NOTICE`. |
| [Recharts](https://github.com/recharts/recharts) | `^3.1.0` | MIT | Declarative React SVG charts for equity curves, drawdown areas, Monte Carlo percentile fan charts, and P&L histograms. |
| [React](https://github.com/facebook/react) & React DOM | `^19.1.0` | MIT | Component UI runtime. |
| [React Router](https://github.com/remix-run/react-router) | `^7.6.0` | MIT | Client-side hash routing (`createHashRouter`) with route-level code splitting. |
| [react-markdown](https://github.com/remarkjs/react-markdown) | `^10.1.0` | MIT | Safe React Markdown renderer for Learning Library guides. |
| [remark-gfm](https://github.com/remarkjs/remark-gfm) | `^4.0.1` | MIT | GitHub Flavored Markdown plugin (tables, strikethrough, autolinks) for guides. |
| [Lucide React](https://github.com/lucide-icons/lucide) | `^0.511.0` | ISC | Crisp, accessible 1.5px stroke icons. |

## Build & Quality Tooling (Dev Dependencies)
| Package | License | Purpose |
| --- | --- | --- |
| [Vite](https://github.com/vitejs/vite) | MIT | Fast ESM bundler and `/api` dev proxy. |
| [Tailwind CSS v4](https://github.com/tailwindlabs/tailwindcss) | MIT | Utility CSS layer paired with custom-property design tokens. |
| [TypeScript](https://github.com/microsoft/TypeScript) | Apache-2.0 | Strict static typing. |
| [Vitest](https://github.com/vitest-dev/vitest) | MIT | Fast unit testing for math, percentiles, game scoring, and mock adapter. |
| [Playwright](https://github.com/microsoft/playwright) | Apache-2.0 | Headless browser E2E smoke testing and deterministic screenshot capture. |
| [oxlint](https://github.com/oxc-project/oxc) | MIT | High-speed static linting for React + TypeScript. |

## UI & Architecture Inspirations
- **TradingView Lightweight Charts Official Demos** (Apache-2.0): Clean dark/light financial canvas palettes, tabular numeric formatting, and non-cluttered crosshair + price-line markers for entry/SL/TP levels.
- **OpenBB Platform / Terminal Web Patterns** (AGPL/MIT docs & layout concepts — visual inspiration only, zero code copied): Dense yet scannable market watchlists with asset-class pills, inline sparklines, and clear data-source/delay provenance badges.
- **Shadcn/UI & Addy Osmani's Agent Skills** (MIT): Semantic token layering (`--bg`, `--card`, `--line`, `--accent`), keyboard-first focus rings, and disciplined WCAG 2.2 AA contrast across dark and light modes.
