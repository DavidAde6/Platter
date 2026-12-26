"""USDA FoodData Central search, with a database cache.

The search response already carries nutrients per 100 g, so one request per food
is enough. Backend only: the key goes in a header and is never logged.
"""

from __future__ import annotations

import logging
import math
import os
import time
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import requests

from repositories import usda_cache
from repositories.base import tx

SEARCH_URL = "https://api.nal.usda.gov/fdc/v1/foods/search"
# Generic foods only; branded products would crowd out plain dishes.
DATA_TYPES = ["Foundation", "SR Legacy", "Survey (FNDDS)"]
# "Rice, white, cooked" is only 7th for "white rice", so a short list misses it.
MAX_OPTIONS = 20
TIMEOUT_SECONDS = 5
# Waits between tries. Network dropouts can last a few seconds.
RETRY_DELAYS_SECONDS = (1, 2, 4)
# No new try after this, so the scan still finishes before the proxy gives up.
LAST_TRY_SECONDS = 8
CACHE_DAYS = 30
MAX_PARALLEL_SEARCHES = 8
# The hourly limit is shared by everything on this server's IP address.
COOLDOWN_SECONDS = 60

# USDA nutrient numbers. Some Foundation foods list energy only as Atwater
# values (958 specific, 957 general) instead of 208.
_NUTRIENTS = {
    "kcal_100g": ("208", "958", "957"),
    "protein_100g": ("203",),
    "carbs_100g": ("205",),
    "fat_100g": ("204",),
}

logger = logging.getLogger(__name__)
_paused_until = 0.0


class UsdaError(RuntimeError):
    """USDA could not answer. Different from answering with no results."""

    def __init__(self, reason: str, *, temporary: bool = False) -> None:
        super().__init__(reason)
        # A dropped connection or a server error usually works on a second try.
        self.temporary = temporary


def _parse_food(food: dict[str, Any]) -> dict[str, Any] | None:
    """The fields we use, or None when a nutrient is missing."""
    values = {str(n.get("nutrientNumber")): n.get("value") for n in food.get("foodNutrients") or []}
    parsed = {"fdc_id": food["fdcId"], "usda_name": food["description"], "data_type": food["dataType"]}
    for name, numbers in _NUTRIENTS.items():
        value = next((values[n] for n in numbers if values.get(n) is not None), None)
        if not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
            return None
        parsed[name] = value
    return parsed


def _search(query: str) -> list[dict[str, Any]]:
    """One live search. Raises UsdaError on any failure."""
    global _paused_until
    if time.monotonic() < _paused_until:
        raise UsdaError("rate_limited")
    key = os.environ.get("USDA_API_KEY")
    if not key:
        raise UsdaError("missing_key")
    try:
        response = requests.post(
            SEARCH_URL,
            headers={"X-Api-Key": key},
            json={"query": query, "dataType": DATA_TYPES, "pageSize": MAX_OPTIONS},
            timeout=TIMEOUT_SECONDS,
        )
        if response.status_code == 429:
            _paused_until = time.monotonic() + COOLDOWN_SECONDS
            raise UsdaError("rate_limited")
        if response.status_code != 200:
            raise UsdaError(f"http_{response.status_code}", temporary=response.status_code >= 500)
        parsed = [_parse_food(food) for food in response.json()["foods"]]
    except requests.RequestException as exc:
        raise UsdaError(type(exc).__name__, temporary=True) from exc
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise UsdaError("invalid_response") from exc
    return [food for food in parsed if food]


def _search_or_none(query: str) -> list[dict[str, Any]] | None:
    """Retries temporary failures, or one dropped connection costs a food."""
    started = time.monotonic()
    for attempt, delay in enumerate((*RETRY_DELAYS_SECONDS, None), start=1):
        try:
            return _search(query)
        except UsdaError as exc:
            # The cause names the host and network error; the key is only in a header.
            logger.warning("usda_search_failed (try %d): %s %s", attempt, exc, str(exc.__cause__ or "")[-200:])
            if not exc.temporary or delay is None or time.monotonic() - started + delay > LAST_TRY_SECONDS:
                break
            time.sleep(delay)
    return None


def find_options(labels: Sequence[str]) -> dict[str, list[dict[str, Any]] | None]:
    """USDA options per label. [] means USDA has none; None means it failed.

    No database connection is held while waiting for USDA.
    """
    queries = list(dict.fromkeys(labels))
    try:
        with tx() as cur:
            cached = usda_cache.get_many(cur, queries, fresh_days=CACHE_DAYS)
    except Exception:
        logger.exception("usda_cache_read_failed")
        cached = {}

    missing = [q for q in queries if not (q in cached and cached[q]["fresh"])]
    found: dict[str, list[dict[str, Any]]] = {}
    if missing:
        with ThreadPoolExecutor(max_workers=MAX_PARALLEL_SEARCHES) as pool:
            results = zip(missing, pool.map(_search_or_none, missing))
            found = {query: foods for query, foods in results if foods is not None}
    if found:
        try:
            with tx() as cur:
                usda_cache.save_many(cur, found)
        except Exception:
            logger.exception("usda_cache_write_failed")

    old = {query: entry["foods"] for query, entry in cached.items()}
    return {query: found.get(query, old.get(query)) for query in queries}
