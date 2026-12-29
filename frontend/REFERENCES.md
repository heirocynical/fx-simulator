# Open-Source References & License Audit

All third-party libraries, self-hosted fonts, and design references used in `fx-simulator/frontend` are permissively licensed. No proprietary code, logos, or trade dress are included.

## Runtime Libraries
| Package | Version | License | Purpose & Attribution |
| --- | --- | --- | --- |
| [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) | `^5.0.7` | Apache-2.0 | HTML5 canvas candlestick & price-line charts for Strategy Tester replay and Chart-Reading Practice Game. Attribution link rendered on chart surfaces and full notice included in `frontend/NOTICE`. |
| [Recharts](https://github.com/recharts/recharts) | `^3.1.0` | MIT | Declarative React SVG charts for equity curves, drawdown areas, Monte Carlo percentile fan charts, and P&L histograms. |
| [React](https://github.com/facebook/react) & React DOM | `^19.1.0` | MIT | Component UI runtime. |
| [React Router](https://github.com/remix-run/react-router) | `^7.6.0` | MIT | Client-side hash routing (`createHashRouter`) with route-level code splitting. |
| [react-markdown](https://github.com/remarkjs/react-markdown) | `^10.1.0` | MIT | Safe React Markdown renderer for Learning Library guides. |
| [remark-gfm](https://github.com/remarkjs/remark-gfm) | `^4.0.1` | MIT | GitHub Flavored Markdown tables, strikethrough, and task lists for Learning Library guides. |
| [Lucide React](https://github.com/lucide-icons/lucide) | `^0.511.0` | ISC | Crisp open-source UI and drawing-toolbar iconography. |
| [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) | `^4.1.0` | MIT | Utility CSS compiler layered over semantic design tokens in `src/index.css`. |

## Self-Hosted Fonts (Zero External Requests)
| Package | Version | License | Purpose |
| --- | --- | --- | --- |
| [@fontsource/space-grotesk](https://github.com/fontsource/font-files) | `^6.0.1` | OFL-1.1 | Geometric Swiss-editorial display typeface for headings and hero typography (weights 500, 700). |
| [@fontsource/jetbrains-mono](https://github.com/fontsource/font-files) | `^6.0.1` | OFL-1.1 | Tabular monospace typeface for rates, prices, pips, timestamps, and keyboard shortcut badges (weights 400, 500, 600). |

## Tooling & QA Dependencies
| Package | License | Purpose |
| --- | --- | --- |
| TypeScript | Apache-2.0 | Static type checking |
| Vite & `@vitejs/plugin-react` | MIT | Fast dev server and production bundler |
| Vitest | MIT | Unit tests for mock adapter, drawing geometry, and practice time labels |
| Playwright | Apache-2.0 | End-to-end verification, command palette, shortcuts, date-privacy, and live screenshot capture |
| Oxlint | MIT | Fast JavaScript/TypeScript linter |
| `openapi-typescript` | MIT | Generates `src/api/openapi.generated.ts` from `../backend/openapi.json` |

## Design & Open-Source UI References
See `frontend/DESIGN.md` for the full research breakdown (TradingView, Linear, Vercel/Geist, Stripe, Raycast, Robinhood Legend, Kraken Pro, Bloomberg Terminal, Awwwards/Dribbble fintech, OpenBB Workspace, Freqtrade FreqUI, Vardhan).
