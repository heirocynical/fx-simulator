"""SQLite-persisted forward paper trading store marked to market on live feeds."""

from __future__ import annotations

import sqlite3
import uuid
from pathlib import Path

from backend.config import DATA_DIR, DISCLAIMER
from backend.engine.backtest import compute_pnl_usd, notional_usd
from backend.providers.base import utc_now_iso
from backend.providers.registry import MarketDataService, normalize_pair
from backend.schemas import (
    PaperClosedTrade,
    PaperOpenRequest,
    PaperPortfolioResponse,
    PaperPosition,
)


class PaperTradingStore:
    """Local SQLite store for forward paper trading portfolios."""

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or (DATA_DIR / "paper.db")
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS accounts (
                    account_id TEXT PRIMARY KEY,
                    starting_balance REAL NOT NULL,
                    cash_balance REAL NOT NULL,
                    realized_pnl REAL NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS open_positions (
                    position_id TEXT PRIMARY KEY,
                    account_id TEXT NOT NULL,
                    pair TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    units REAL NOT NULL,
                    leverage REAL NOT NULL,
                    entry_price REAL NOT NULL,
                    margin_required REAL NOT NULL,
                    stop_loss REAL,
                    take_profit REAL,
                    opened_at TEXT NOT NULL,
                    note TEXT NOT NULL DEFAULT ''
                );
                CREATE TABLE IF NOT EXISTS closed_trades (
                    position_id TEXT PRIMARY KEY,
                    account_id TEXT NOT NULL,
                    pair TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    units REAL NOT NULL,
                    leverage REAL NOT NULL,
                    entry_price REAL NOT NULL,
                    exit_price REAL NOT NULL,
                    realized_pnl REAL NOT NULL,
                    return_pct REAL NOT NULL,
                    opened_at TEXT NOT NULL,
                    closed_at TEXT NOT NULL,
                    note TEXT NOT NULL DEFAULT ''
                );
                """
            )

    def _ensure_account(
        self, conn: sqlite3.Connection, account_id: str, starting_balance: float = 10000.0
    ) -> sqlite3.Row:
        row = conn.execute(
            "SELECT * FROM accounts WHERE account_id = ?", (account_id,)
        ).fetchone()
        if row is None:
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO accounts (
                    account_id, starting_balance, cash_balance, realized_pnl, updated_at
                ) VALUES (?, ?, ?, 0.0, ?)
                """,
                (account_id, starting_balance, starting_balance, now),
            )
            row = conn.execute(
                "SELECT * FROM accounts WHERE account_id = ?", (account_id,)
            ).fetchone()
        assert row is not None
        return row

    async def reset_account(
        self,
        account_id: str,
        starting_balance: float,
        market: MarketDataService,
    ) -> PaperPortfolioResponse:
        now = utc_now_iso()
        with self._connect() as conn:
            conn.execute("DELETE FROM open_positions WHERE account_id = ?", (account_id,))
            conn.execute("DELETE FROM closed_trades WHERE account_id = ?", (account_id,))
            conn.execute(
                """
                INSERT INTO accounts (
                    account_id, starting_balance, cash_balance, realized_pnl, updated_at
                ) VALUES (?, ?, ?, 0.0, ?)
                ON CONFLICT(account_id) DO UPDATE SET
                    starting_balance = excluded.starting_balance,
                    cash_balance = excluded.cash_balance,
                    realized_pnl = 0.0,
                    updated_at = excluded.updated_at
                """,
                (account_id, starting_balance, starting_balance, now),
            )
        return await self.get_portfolio(account_id, market)

    async def open_position(
        self, req: PaperOpenRequest, market: MarketDataService
    ) -> PaperPortfolioResponse:
        clean_pair, _, _ = normalize_pair(req.pair)
        spot_price, _, _ = await market.get_pair_spot(clean_pair)
        notional = notional_usd(clean_pair, spot_price, req.units)
        margin_req = notional / req.leverage

        with self._connect() as conn:
            acct = self._ensure_account(conn, req.account_id)
            used_row = conn.execute(
                "SELECT COALESCE(SUM(margin_required), 0.0) AS m "
                "FROM open_positions WHERE account_id = ?",
                (req.account_id,),
            ).fetchone()
            margin_used = float(used_row["m"]) if used_row else 0.0
            free_margin = float(acct["cash_balance"]) - margin_used
            if margin_req > free_margin:
                raise ValueError(
                    f"Insufficient free margin (USD {free_margin:.2f}) "
                    f"for required margin (USD {margin_req:.2f})."
                )
            pos_id = f"pos-{uuid.uuid4().hex[:10]}"
            conn.execute(
                """
                INSERT INTO open_positions (
                    position_id, account_id, pair, direction, units, leverage,
                    entry_price, margin_required, stop_loss, take_profit, opened_at, note
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    pos_id,
                    req.account_id,
                    clean_pair,
                    req.direction,
                    req.units,
                    req.leverage,
                    spot_price,
                    round(margin_req, 4),
                    req.stop_loss,
                    req.take_profit,
                    utc_now_iso(),
                    req.note,
                ),
            )
        return await self.get_portfolio(req.account_id, market)

    async def close_position(
        self, account_id: str, position_id: str, market: MarketDataService
    ) -> PaperPortfolioResponse:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM open_positions WHERE position_id = ? AND account_id = ?",
                (position_id, account_id),
            ).fetchone()
            if row is None:
                raise KeyError(
                    f"Open position '{position_id}' not found for account '{account_id}'."
                )

        exit_price, _, _ = await market.get_pair_spot(row["pair"])
        realized = compute_pnl_usd(
            row["pair"],
            row["direction"],
            float(row["entry_price"]),
            exit_price,
            float(row["units"]),
        )
        margin_req = float(row["margin_required"])
        ret_pct = (realized / margin_req * 100.0) if margin_req > 0 else 0.0
        now = utc_now_iso()

        with self._connect() as conn:
            acct = self._ensure_account(conn, account_id)
            new_cash = float(acct["cash_balance"]) + realized
            new_realized = float(acct["realized_pnl"]) + realized
            conn.execute(
                "UPDATE accounts SET cash_balance = ?, realized_pnl = ?, updated_at = ? "
                "WHERE account_id = ?",
                (round(new_cash, 4), round(new_realized, 4), now, account_id),
            )
            conn.execute("DELETE FROM open_positions WHERE position_id = ?", (position_id,))
            conn.execute(
                """
                INSERT INTO closed_trades (
                    position_id, account_id, pair, direction, units, leverage,
                    entry_price, exit_price, realized_pnl, return_pct, opened_at, closed_at, note
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    row["position_id"],
                    account_id,
                    row["pair"],
                    row["direction"],
                    row["units"],
                    row["leverage"],
                    row["entry_price"],
                    exit_price,
                    round(realized, 4),
                    round(ret_pct, 2),
                    row["opened_at"],
                    now,
                    row["note"],
                ),
            )
        return await self.get_portfolio(account_id, market)

    async def get_portfolio(
        self, account_id: str, market: MarketDataService
    ) -> PaperPortfolioResponse:
        with self._connect() as conn:
            acct = self._ensure_account(conn, account_id)
            open_rows = conn.execute(
                "SELECT * FROM open_positions WHERE account_id = ? ORDER BY opened_at DESC",
                (account_id,),
            ).fetchall()
            closed_rows = conn.execute(
                "SELECT * FROM closed_trades WHERE account_id = ? "
                "ORDER BY closed_at DESC LIMIT 100",
                (account_id,),
            ).fetchall()

        open_positions: list[PaperPosition] = []
        total_unrealized = 0.0
        margin_used = 0.0
        sources: list[str] = []
        latest_as_of = utc_now_iso()

        for row in open_rows:
            try:
                curr_price, src, as_of = await market.get_pair_spot(row["pair"])
                if src not in sources:
                    sources.append(src)
                latest_as_of = as_of
            except Exception:
                curr_price = float(row["entry_price"])
                src = "cached_entry"
            unrealized = compute_pnl_usd(
                row["pair"],
                row["direction"],
                float(row["entry_price"]),
                curr_price,
                float(row["units"]),
            )
            margin_req = float(row["margin_required"])
            upct = (unrealized / margin_req * 100.0) if margin_req > 0 else 0.0
            total_unrealized += unrealized
            margin_used += margin_req
            open_positions.append(
                PaperPosition(
                    position_id=row["position_id"],
                    account_id=row["account_id"],
                    pair=row["pair"],
                    direction=row["direction"],
                    units=float(row["units"]),
                    leverage=float(row["leverage"]),
                    entry_price=round(float(row["entry_price"]), 6),
                    current_price=round(curr_price, 6),
                    margin_required=round(margin_req, 2),
                    unrealized_pnl=round(unrealized, 2),
                    unrealized_pnl_pct=round(upct, 2),
                    stop_loss=row["stop_loss"],
                    take_profit=row["take_profit"],
                    opened_at=row["opened_at"],
                    note=row["note"],
                    data_source=src,
                )
            )

        closed_trades = [
            PaperClosedTrade(
                position_id=r["position_id"],
                account_id=r["account_id"],
                pair=r["pair"],
                direction=r["direction"],
                units=float(r["units"]),
                leverage=float(r["leverage"]),
                entry_price=round(float(r["entry_price"]), 6),
                exit_price=round(float(r["exit_price"]), 6),
                realized_pnl=round(float(r["realized_pnl"]), 2),
                return_pct=round(float(r["return_pct"]), 2),
                opened_at=r["opened_at"],
                closed_at=r["closed_at"],
                note=r["note"],
            )
            for r in closed_rows
        ]

        cash_balance = float(acct["cash_balance"])
        equity = cash_balance + total_unrealized
        free_margin = equity - margin_used

        return PaperPortfolioResponse(
            data_source="+".join(sources) if sources else "paper_store",
            delayed=True,
            delay_note="Forward paper portfolio marked to market on delayed keyless feeds.",
            as_of=latest_as_of,
            simulated=False,
            account_id=account_id,
            starting_balance=round(float(acct["starting_balance"]), 2),
            cash_balance=round(cash_balance, 2),
            equity=round(equity, 2),
            unrealized_pnl=round(total_unrealized, 2),
            realized_pnl=round(float(acct["realized_pnl"]), 2),
            margin_used=round(margin_used, 2),
            free_margin=round(free_margin, 2),
            open_positions=open_positions,
            closed_trades=closed_trades,
            disclaimer=DISCLAIMER,
        )
