"""Application configuration and constants."""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("FX_SIM_DATA_DIR", str(BASE_DIR / "data")))
CACHE_DIR = Path(os.environ.get("FX_SIM_CACHE_DIR", str(BASE_DIR / ".cache")))
DOCS_DIR = BASE_DIR / "docs"
FIXTURES_DIR = BASE_DIR / "backend" / "fixtures"

APP_NAME = "FX Simulator API"
APP_VERSION = "0.1.0"

DISCLAIMER = (
    "Educational only, not financial advice. Trading forex and leveraged products "
    "carries a high risk of loss. Most retail forex and CFD accounts lose money. "
    "Structured practice does not guarantee profitability or trading proficiency."
)

SIMULATION_WARNING = (
    "SIMULATED OUTPUT — NOT A FORECAST. Monte Carlo paths are mathematical "
    "simulations based on historical return properties and assumptions; real "
    "markets experience regime shifts, gaps, and tail events."
)

CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

HTTP_TIMEOUT_SECONDS = 12.0
MAX_RETRIES = 3
BACKOFF_BASE_SECONDS = 0.5

# Disk cache TTLs in seconds
TTL_LATEST_RATES = 120
TTL_INTRADAY_HISTORY = 300
TTL_DAILY_HISTORY = 3600
TTL_CURRENCIES = 86400
