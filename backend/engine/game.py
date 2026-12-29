"""Candlestick chart-reading practice game with zero-leakage hidden cutoffs and SQLite stats."""

from __future__ import annotations

import json
import sqlite3
import uuid
from pathlib import Path
from typing import Any, Literal

import numpy as np

from backend.config import DATA_DIR, DISCLAIMER
from backend.engine.indicators import compute_indicators, detect_patterns
from backend.providers.base import utc_now_iso
from backend.schemas import (
    AnonymousBar,
    BreakdownStat,
    CalibrationBucket,
    GameHints,
    GameRevealRequest,
    GameRevealResponse,
    GameRoundRequest,
    GameRoundResponse,
    GameStatsResponse,
    OHLCBar,
    RecentGameRecord,
)


class ChartGameStore:
    """SQLite store for active hidden-cutoff rounds and completed user statistics."""

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or (DATA_DIR / "game.db")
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
                CREATE TABLE IF NOT EXISTS rounds (
                    round_id TEXT PRIMARY KEY,
                    user_id TEXT NOT NULL,
                    pair TEXT NOT NULL,
                    interval TEXT NOT NULL,
                    horizon_bars INTEGER NOT NULL,
                    cutoff_date TEXT NOT NULL,
                    entry_price REAL NOT NULL,
                    hidden_bars_json TEXT NOT NULL,
                    revealed INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL,
                    visible_dates_json TEXT,
                    proxy_json TEXT
                );
                CREATE TABLE IF NOT EXISTS plays (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    round_id TEXT UNIQUE NOT NULL,
                    user_id TEXT NOT NULL,
                    pair TEXT NOT NULL,
                    interval TEXT NOT NULL,
                    prediction TEXT NOT NULL,
                    target_price REAL,
                    confidence REAL NOT NULL,
                    evidence_json TEXT NOT NULL,
                    notes TEXT NOT NULL DEFAULT '',
                    actual_direction TEXT NOT NULL,
                    actual_return_pct REAL NOT NULL,
                    correct INTEGER NOT NULL,
                    score REAL NOT NULL,
                    played_at TEXT NOT NULL
                );
                """
            )

        with self._connect() as conn:
            columns = {r["name"] for r in conn.execute("PRAGMA table_info(rounds)")}
            for name in ("visible_dates_json", "proxy_json"):
                if name not in columns:
                    conn.execute(f"ALTER TABLE rounds ADD COLUMN {name} TEXT")

    def create_round(
        self,
        bars: list[dict[str, Any]],
        req: GameRoundRequest,
        *,
        data_source: str,
        delayed: bool,
        delay_note: str,
        as_of: str,
        is_proxy: bool = False,
        proxy_note: str | None = None,
    ) -> GameRoundResponse:
        min_needed = req.lookback_bars + req.horizon_bars
        if len(bars) < min_needed:
            raise ValueError(
                f"Need at least {min_needed} bars for lookback={req.lookback_bars} "
                f"+ horizon={req.horizon_bars}, got {len(bars)}."
            )

        rng = np.random.default_rng(req.seed)
        max_cutoff = len(bars) - req.horizon_bars
        cutoff_idx = int(rng.integers(req.lookback_bars, max_cutoff + 1))

        visible_slice = bars[cutoff_idx - req.lookback_bars : cutoff_idx]
        hidden_slice = bars[cutoff_idx : cutoff_idx + req.horizon_bars]
        cutoff_date = visible_slice[-1]["timestamp"]
        entry_price = float(visible_slice[-1]["close"])

        round_id = f"rnd-{uuid.uuid4().hex[:10]}"
        clean_pair = req.pair.upper().replace("/", "")

        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO rounds (
                    round_id, user_id, pair, interval, horizon_bars,
                    cutoff_date, entry_price, hidden_bars_json, revealed, created_at,
                    visible_dates_json, proxy_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
                """,
                (
                    round_id,
                    req.user_id,
                    clean_pair,
                    req.interval,
                    req.horizon_bars,
                    cutoff_date,
                    entry_price,
                    json.dumps(hidden_slice),
                    utc_now_iso(),
                    json.dumps([b["timestamp"] for b in visible_slice]),
                    json.dumps(
                        {"is_proxy": is_proxy, "proxy_note": proxy_note if is_proxy else None}
                    ),
                ),
            )

        # Strip ALL timestamps from visible_bars so the date cannot leak the outcome
        anon_bars = [
            AnonymousBar(
                bar_index=i,
                open=float(b["open"]),
                high=float(b["high"]),
                low=float(b["low"]),
                close=float(b["close"]),
                volume=b.get("volume"),
            )
            for i, b in enumerate(visible_slice)
        ]

        hints: GameHints | None = None
        if req.include_hints:
            # Hints computed STRICTLY on visible_slice — zero future leakage
            hints = GameHints(
                indicators=compute_indicators(visible_slice),
                patterns=detect_patterns(visible_slice),
            )

        return GameRoundResponse(
            data_source=data_source,
            delayed=delayed,
            delay_note=f"Hidden historical window ({delay_note})",
            as_of=as_of,
            simulated=False,
            round_id=round_id,
            pair=clean_pair,
            interval=req.interval,
            horizon_bars=req.horizon_bars,
            last_close=round(entry_price, 6),
            visible_bars=anon_bars,
            hints=hints,
            is_proxy=is_proxy,
            proxy_note=proxy_note if is_proxy else None,
            disclaimer=DISCLAIMER,
        )

    def reveal_round(self, req: GameRevealRequest) -> GameRevealResponse:
        if req.prediction == "target" and req.target_price is None:
            raise ValueError("target_price is required when prediction == 'target'.")

        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM rounds WHERE round_id = ?", (req.round_id,)
            ).fetchone()
            if row is None:
                raise KeyError(f"Round '{req.round_id}' not found.")
            if int(row["revealed"]) == 1:
                raise ValueError(f"Round '{req.round_id}' has already been revealed.")

            hidden_bars_raw: list[dict[str, Any]] = json.loads(row["hidden_bars_json"])
            entry_price = float(row["entry_price"])
            exit_price = float(hidden_bars_raw[-1]["close"])
            ret_pct = ((exit_price - entry_price) / entry_price * 100.0) if entry_price > 0 else 0.0

            if abs(ret_pct) < 1e-6:
                actual_dir: Literal["up", "down", "flat"] = "flat"
            elif exit_price > entry_price:
                actual_dir = "up"
            else:
                actual_dir = "down"

            # Score prediction
            conf = float(req.confidence)
            if req.prediction in ("up", "down"):
                correct = req.prediction == actual_dir
                # Brier-inspired proper score mapped to 0..100
                outcome = 1.0 if correct else 0.0
                brier = (conf - outcome) ** 2
                score = round(max(0.0, min(100.0, (1.0 - brier) * 100.0)), 1)
                if correct:
                    feedback = (
                        f"Correct {actual_dir.upper()} call ({ret_pct:+.2f}% over "
                        f"{row['horizon_bars']} bars). Calibration score: {score:.1f}/100."
                    )
                else:
                    feedback = (
                        f"Market moved {actual_dir.upper()} ({ret_pct:+.2f}% over "
                        f"{row['horizon_bars']} bars) against your {req.prediction.upper()} call."
                    )
            else:
                assert req.target_price is not None
                target = float(req.target_price)
                want_up = target >= entry_price
                highs = [float(b["high"]) for b in hidden_bars_raw]
                lows = [float(b["low"]) for b in hidden_bars_raw]
                reached = (max(highs) >= target) if want_up else (min(lows) <= target)
                dir_ok = (want_up and actual_dir == "up") or (
                    not want_up and actual_dir == "down"
                )
                correct = reached
                if reached:
                    score = round(min(100.0, 75.0 + 25.0 * conf), 1)
                    feedback = (
                        f"Target {target:.5f} was reached during the {row['horizon_bars']}-bar "
                        f"horizon (final close {exit_price:.5f}, {ret_pct:+.2f}%)."
                    )
                elif dir_ok:
                    err_pct = abs(exit_price - target) / entry_price * 100.0
                    score = round(max(25.0, 60.0 - err_pct * 10.0), 1)
                    feedback = (
                        f"Right direction ({ret_pct:+.2f}%), but target {target:.5f} was not "
                        f"reached within {row['horizon_bars']} bars."
                    )
                else:
                    score = round(max(0.0, (1.0 - conf) * 25.0), 1)
                    feedback = (
                        f"Target {target:.5f} missed; price moved {actual_dir.upper()} "
                        f"to {exit_price:.5f} ({ret_pct:+.2f}%)."
                    )

            now = utc_now_iso()
            conn.execute("UPDATE rounds SET revealed = 1 WHERE round_id = ?", (req.round_id,))
            conn.execute(
                """
                INSERT INTO plays (
                    round_id, user_id, pair, interval, prediction, target_price,
                    confidence, evidence_json, notes, actual_direction,
                    actual_return_pct, correct, score, played_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    req.round_id,
                    req.user_id,
                    row["pair"],
                    row["interval"],
                    req.prediction,
                    req.target_price,
                    conf,
                    json.dumps(list(req.evidence)),
                    req.notes,
                    actual_dir,
                    round(ret_pct, 4),
                    1 if correct else 0,
                    score,
                    now,
                ),
            )

        revealed_bars = [OHLCBar(**b) for b in hidden_bars_raw]
        proxy = json.loads(row["proxy_json"]) if row["proxy_json"] else {}
        visible_dates = (
            json.loads(row["visible_dates_json"]) if row["visible_dates_json"] else None
        )
        stats = self.get_stats(req.user_id)
        return GameRevealResponse(
            round_id=req.round_id,
            pair=row["pair"],
            interval=row["interval"],
            prediction=req.prediction,
            target_price=req.target_price,
            actual_direction=actual_dir,
            entry_price=round(entry_price, 6),
            exit_price=round(exit_price, 6),
            actual_return_pct=round(ret_pct, 2),
            correct=correct,
            score=score,
            cutoff_date=row["cutoff_date"],
            visible_dates=visible_dates,
            is_proxy=bool(proxy.get("is_proxy", False)),
            proxy_note=proxy.get("proxy_note"),
            revealed_bars=revealed_bars,
            feedback=feedback,
            stats=stats,
        )

    def get_stats(self, user_id: str) -> GameStatsResponse:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM plays WHERE user_id = ? ORDER BY id ASC", (user_id,)
            ).fetchall()

        total = len(rows)
        if total == 0:
            return GameStatsResponse(
                user_id=user_id,
                total_rounds=0,
                correct_rounds=0,
                accuracy_pct=0.0,
                current_streak=0,
                best_streak=0,
                avg_score=0.0,
                calibration=[],
                by_pair=[],
                by_evidence=[],
                recent_history=[],
            )

        correct_total = sum(int(r["correct"]) for r in rows)
        avg_score = sum(float(r["score"]) for r in rows) / total

        # Streaks
        best_streak = 0
        running = 0
        for r in rows:
            if int(r["correct"]) == 1:
                running += 1
                if running > best_streak:
                    best_streak = running
            else:
                running = 0
        current_streak = running

        # Calibration buckets
        buckets_def = [("0.0-0.5", 0.0, 0.5), ("0.5-0.75", 0.5, 0.75), ("0.75-1.0", 0.75, 1.01)]
        calibration: list[CalibrationBucket] = []
        for label, lo, hi in buckets_def:
            in_b = [r for r in rows if lo <= float(r["confidence"]) < hi]
            if in_b:
                calibration.append(
                    CalibrationBucket(
                        bucket=label,
                        count=len(in_b),
                        avg_confidence=round(
                            sum(float(r["confidence"]) for r in in_b) / len(in_b), 3
                        ),
                        actual_accuracy=round(
                            sum(int(r["correct"]) for r in in_b) / len(in_b), 3
                        ),
                    )
                )

        # Breakdown by pair
        pair_map: dict[str, list[int]] = {}
        ev_map: dict[str, list[int]] = {}
        for r in rows:
            c_int = int(r["correct"])
            pair_map.setdefault(r["pair"], []).append(c_int)
            for ev in json.loads(r["evidence_json"]):
                ev_map.setdefault(ev, []).append(c_int)

        by_pair = [
            BreakdownStat(
                key=k,
                rounds=len(v),
                correct=sum(v),
                accuracy_pct=round(sum(v) / len(v) * 100.0, 2),
            )
            for k, v in sorted(pair_map.items())
        ]
        by_evidence = [
            BreakdownStat(
                key=k,
                rounds=len(v),
                correct=sum(v),
                accuracy_pct=round(sum(v) / len(v) * 100.0, 2),
            )
            for k, v in sorted(ev_map.items())
        ]

        recent = [
            RecentGameRecord(
                round_id=r["round_id"],
                pair=r["pair"],
                interval=r["interval"],
                prediction=r["prediction"],
                actual_direction=r["actual_direction"],
                correct=bool(r["correct"]),
                score=float(r["score"]),
                played_at=r["played_at"],
            )
            for r in reversed(rows[-20:])
        ]

        return GameStatsResponse(
            user_id=user_id,
            total_rounds=total,
            correct_rounds=correct_total,
            accuracy_pct=round(correct_total / total * 100.0, 2),
            current_streak=current_streak,
            best_streak=best_streak,
            avg_score=round(avg_score, 2),
            calibration=calibration,
            by_pair=by_pair,
            by_evidence=by_evidence,
            recent_history=recent,
        )
