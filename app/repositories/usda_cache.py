"""Saved USDA search results, keyed by food name."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from psycopg import Cursor
from psycopg.types.json import Jsonb


def get_many(cur: Cursor, queries: Sequence[str], *, fresh_days: int) -> dict[str, dict[str, Any]]:
    """Query -> {"foods": [...], "fresh": bool}. Old rows are returned too, so
    the caller can fall back to them when USDA is down."""
    cur.execute(
        """
        SELECT query, foods, fetched_at > NOW() - make_interval(days => %s) AS fresh
        FROM usda_search_cache
        WHERE query = ANY(%s)
        """,
        (fresh_days, list(queries)),
    )
    return {row["query"]: {"foods": row["foods"], "fresh": row["fresh"]} for row in cur.fetchall()}


def save_many(cur: Cursor, results: dict[str, list[dict[str, Any]]]) -> None:
    # Sorted so two scans saving the same foods lock rows in the same order.
    cur.executemany(
        """
        INSERT INTO usda_search_cache (query, foods) VALUES (%s, %s)
        ON CONFLICT (query) DO UPDATE SET foods = EXCLUDED.foods, fetched_at = NOW()
        """,
        [(query, Jsonb(foods)) for query, foods in sorted(results.items())],
    )
