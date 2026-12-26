"""M2: match each food to USDA, estimate its grams, and calculate nutrition.

The model only chooses a USDA entry and estimates grams. Every calorie and macro
number is calculated here, on read, from the stored inputs.
"""

from __future__ import annotations

import json
import logging
import math
import time
from typing import Any

import anthropic
from pydantic import BaseModel

import usda
from graph import nodes

NUTRITION_MODEL = "claude-haiku-5-5"
NUTRITION_EFFORT = "medium"
# Every model guesses portions too heavy, by a fairly steady amount, so its grams
# are multiplied by this. Fitted on 19 weighed US cafeteria plates and checked on
# 30 others (docs/M2.md, "Portion test"). Each number belongs to one model, effort
# and prompt: refit it when any of them changes or when we have more weighed meals.
# Haiku and Sonnet were fitted at medium effort, Opus at low.
GRAMS_MULTIPLIER = {"claude-haiku-5-5": 0.76, "claude-sonnet-5-6": 0.83, "claude-opus-5-6": 0.97}
NUTRITION_MAX_TOKENS = 8192
# Bump when the prompt or schema changes.
NUTRITION_PROMPT_VERSION = "nutrition/2026-12-26.3"
# Bump when the checks on the model's answer or GRAMS_MULTIPLIER change.
NUTRITION_RULES_VERSION = "nutrition-rules/2026-12-26.4"
# The proxy drops the request at 90 seconds. Starting later than this risks
# losing the food names too, so the estimate is skipped instead.
LATEST_START_SECONDS = 40
# USDA ranks these words highly: "grilled sausage" returns 20 other grilled foods
# and no sausage. Such names are also searched without them.
COOKING_WORDS = frozenset(
    "baked barbecued bbq boiled braised breaded broiled charred cooked crispy deep fried "
    "grilled pan poached roast roasted sauteed sautéed seared smoked steamed stewed stir toasted".split()
)
PLAIN_NAME_OPTIONS = 12
# The last word is usually the food itself: "crumb-coated donut" finds chicken and
# popcorn, "donut" finds donuts.
LAST_WORD_OPTIONS = 8
COUNTED = frozenset({"matched", "substitute"})
# More than this for one food on one plate is a mistake, not a portion.
MAX_GRAMS = 5000

logger = logging.getLogger(__name__)

NUTRITION_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "foods": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "food_number": {"type": "integer"},
                    "reason": {"type": "string"},
                    "match": {"type": "string", "enum": ["exact", "substitute", "none", "included"]},
                    "usda_id": {"type": ["integer", "null"]},
                    "grams_low": {"type": "number"},
                    "grams_likely": {"type": "number"},
                    "grams_high": {"type": "number"},
                },
                "required": ["food_number", "reason", "match", "usda_id",
                             "grams_low", "grams_likely", "grams_high"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["foods"],
    "additionalProperties": False,
}

NUTRITION_PROMPT = """You match foods in a meal photo to USDA entries and estimate how much of each is
visible. You get the photo, the foods already identified in it, known limits of the
photo, and the USDA options for each food. Return one item per listed food, using
its food_number. Do not add foods.

Choosing the USDA entry (use only an id listed below; one listed under another food
is fine when it fits better):
- exact: the entry is the same food, cooked the same way. Choose cooked entries for
  cooked food, never raw, dry or powdered ones. When several fit, prefer the one
  whose fat, skin, sauce and coating match what you see.
- substitute: no entry is the same food, but one has the same main ingredient and a
  similar cooking style and richness, so its nutrition per 100 g should be close.
  Rice pilaf for jollof rice is acceptable. Rice cakes for jollof rice are not.
- none: nothing offered is close. Use null for usda_id. Sharing only a word or a
  category, such as two different soups, is not close. Prefer none to a poor match.

Count every food once. If a listed food is already part of another listed food (a
salad and its own chicken or dressing), use match included, null usda_id and 0 grams
for the parts that the bigger item already covers.

Estimating grams (always, even when the match is none):
- Estimate the weight as served of all visible pieces of that food together, not of
  one piece. Leave out bones, shells and other parts that are not eaten.
- Use the plate, cutlery and other objects of known size for scale. Consider depth
  and what is hidden under other food.
- grams_likely is your best estimate. grams_low and grams_high are the smallest and
  largest amounts that are realistic for this photo, not the extremes imaginable.

reason: one short sentence on the match and the portion."""


# ---------------------------------------------------------------------------
# The model stage
# ---------------------------------------------------------------------------


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _check_answer(answer: Any, options: list[dict[str, Any]], multiplier: float) -> dict[str, Any]:
    """One food's row, or 'unavailable' when the model's answer is unusable."""
    unusable = {"match_status": "unavailable"}
    if not isinstance(answer, dict):
        return unusable
    if answer.get("match") == "none":
        return {"match_status": "no_match"}
    if answer.get("match") == "included":
        return {"match_status": "included"}
    option = next((o for o in options if o["fdc_id"] == answer.get("usda_id")), None)
    grams = [answer.get(name) for name in ("grams_low", "grams_likely", "grams_high")]
    if option is None or answer.get("match") not in {"exact", "substitute"}:
        return unusable
    if not all(_is_number(g) for g in grams) or not 0 < grams[0] <= grams[1] <= grams[2] <= MAX_GRAMS:
        return unusable
    return {
        "match_status": "matched" if answer["match"] == "exact" else "substitute",
        **option,
        "grams_low": grams[0] * multiplier,
        "grams_likely": grams[1] * multiplier,
        "grams_high": grams[2] * multiplier,
    }


def _plain_name(label: str) -> str:
    """The label without cooking words, or unchanged when nothing else is left."""
    return " ".join(w for w in label.replace("-", " ").split() if w not in COOKING_WORDS) or label


def _find_options(labels: list[str]) -> list[list[dict[str, Any]] | None]:
    """USDA options per label. [] means USDA has none; None means it failed."""
    def names(label: str) -> tuple[str, str, str]:
        plain = _plain_name(label)
        return label, plain, plain.split()[-1]

    found = usda.find_options([name for label in labels for name in names(label)])
    merged: list[list[dict[str, Any]] | None] = []
    for label in labels:
        full, plain, last = (found[name] for name in names(label))
        options = {o["fdc_id"]: o for o in [
            *(full or []), *(plain or [])[:PLAIN_NAME_OPTIONS], *(last or [])[:LAST_WORD_OPTIONS]]}
        merged.append(list(options.values()) or (None if None in (full, plain, last) else []))
    return merged


def _describe(number: int, food: dict[str, Any], options: list[dict[str, Any]]) -> str:
    known = {key: food.get(key) for key in ("label", "possible_types", "possible_preparations", "count")}
    lines = [f"Food {number}: {json.dumps(known)}", "USDA options (id: name):"]
    lines += [f"{o['fdc_id']}: {o['usda_name']}" for o in options]
    return "\n".join(lines)


def estimate_nutrition(
    image_b64: str,
    foods: list[dict[str, Any]],
    quality_context: dict[str, Any] | None,
    *,
    elapsed_seconds: float = 0,
) -> dict[str, Any]:
    """Match and portion every food. Never raises.

    ``foods`` in the result lines up with the input list, whatever happens, so
    one bad answer costs one food and a failure never costs the meal.
    """
    rows: list[dict[str, Any]] = [{"match_status": "unavailable"} for _ in foods]
    extra: dict[str, Any] = {}
    timings: dict[str, int] = {}

    def result(error: str | None = None) -> dict[str, Any]:
        failed = {"analysis_error": error} if error else {}
        return {**failed, "foods": rows, "timings_ms": timings, **extra}

    try:
        if elapsed_seconds > LATEST_START_SECONDS:
            return result("out_of_time")

        started = time.perf_counter()
        options = _find_options([food["label"] for food in foods])
        timings["usda"] = int((time.perf_counter() - started) * 1000)
        # IDs only: the names and nutrients are in usda_search_cache.
        extra["usda_options"] = [None if o is None else [food["fdc_id"] for food in o] for o in options]
        for index, choices in enumerate(options):
            if choices == []:
                rows[index] = {"match_status": "no_match"}
        askable = [index for index, choices in enumerate(options) if choices]
        usda_error = "usda_unavailable" if None in options else None
        if not askable:
            return result(usda_error)

        text = "\n\n".join(
            ["Photo limits: " + json.dumps(quality_context or {})]
            + [_describe(index + 1, foods[index], options[index]) for index in askable]
        )
        started = time.perf_counter()
        try:
            # No retry: a second attempt could outlast the proxy.
            response = nodes._client().with_options(max_retries=0).messages.create(
                model=NUTRITION_MODEL, max_tokens=NUTRITION_MAX_TOKENS, system=NUTRITION_PROMPT,
                messages=[{"role": "user", "content": [
                    {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": image_b64}},
                    {"type": "text", "text": text},
                ]}],
                output_config={
                    "effort": NUTRITION_EFFORT,
                    "format": {"type": "json_schema", "schema": NUTRITION_SCHEMA},
                },
            )
        finally:
            timings["claude"] = int((time.perf_counter() - started) * 1000)
        extra["usage"] = nodes._usage(response)
        # Saved with the untouched reply below, so old scans can be used to refit it.
        multiplier = extra["grams_multiplier"] = GRAMS_MULTIPLIER.get(NUTRITION_MODEL, 1.0)
        extra["raw_response"] = "".join(b.text for b in response.content if b.type == "text")
        if response.stop_reason == "refusal":
            return result("model_refusal")
        if response.stop_reason == "max_tokens":
            return result("response_truncated")
        if response.stop_reason != "end_turn":
            return result("invalid_response")

        answers: dict[Any, Any] = {}
        for item in json.loads(extra["raw_response"])["foods"]:
            answers.setdefault(item["food_number"], item)
        # Any entry offered for this meal is real USDA data. With similar foods, such
        # as three donuts, the model may pick one listed under a different food.
        offered = [option for index in askable for option in options[index]]
        for index in askable:
            rows[index] = _check_answer(answers.get(index + 1), offered, multiplier)
        # "Included" only makes sense when something else was counted.
        if not any(row["match_status"] in COUNTED for row in rows):
            rows = [{"match_status": "unavailable"} if row["match_status"] == "included" else row for row in rows]
        if all(rows[index]["match_status"] == "unavailable" for index in askable):
            return result("invalid_response")
        return result(usda_error)
    except (json.JSONDecodeError, KeyError, TypeError):
        logger.exception("nutrition_invalid_response")
        return result("invalid_response")
    except anthropic.APIError as exc:
        logger.warning("nutrition_provider_error: %s", type(exc).__name__)
        return result("upstream_error")
    except Exception:
        logger.exception("nutrition_failed")
        return result("client_error")


# ---------------------------------------------------------------------------
# The maths
# ---------------------------------------------------------------------------


class Estimate(BaseModel):
    low: float
    likely: float
    high: float


class Nutrients(BaseModel):
    kcal: Estimate
    protein_g: Estimate
    carbs_g: Estimate
    fat_g: Estimate


class FoodNutrition(BaseModel):
    label: str
    # matched, substitute, included (part of another food), no_match or unavailable.
    match_status: str
    usda_name: str | None = None
    grams: Estimate | None = None
    nutrients: Nutrients | None = None


class MealNutrition(BaseModel):
    # available: every food counted. partial: some left out. unavailable: none.
    status: str
    total: Nutrients | None = None
    foods: list[FoodNutrition]
    # Foods left out of the total.
    excluded: list[str]


_PER_100G = {"kcal": "kcal_100g", "protein_g": "protein_100g", "carbs_g": "carbs_100g", "fat_g": "fat_100g"}


def grams_range(low: float, likely: float, high: float) -> tuple[float, float, float]:
    """Temporary range rule (docs/M2.md): pull each end halfway to the likely value."""
    return (low + likely) / 2, likely, (high + likely) / 2


def _estimate(values: tuple[float, ...], digits: int) -> Estimate:
    low, likely, high = (round(v, digits) for v in values)
    return Estimate(low=low, likely=likely, high=high)


def _nutrients(values: dict[str, tuple[float, ...]]) -> Nutrients:
    return Nutrients(**{name: _estimate(v, 0 if name == "kcal" else 1) for name, v in values.items()})


def summarize(rows: list[dict[str, Any]] | None) -> MealNutrition | None:
    """Per-food and meal numbers from the stored rows. None without any rows."""
    if not rows:
        return None
    foods: list[FoodNutrition] = []
    counted: list[dict[str, tuple[float, ...]]] = []
    for row in rows:
        food = FoodNutrition(label=row["label"], match_status=row["match_status"], usda_name=row["usda_name"])
        if row["match_status"] in COUNTED:
            grams = grams_range(row["grams_low"], row["grams_likely"], row["grams_high"])
            values = {name: tuple(g * row[column] / 100 for g in grams) for name, column in _PER_100G.items()}
            food.grams = _estimate(grams, 0)
            food.nutrients = _nutrients(values)
            counted.append(values)
        foods.append(food)
    # Summed before rounding, so rounding errors do not add up.
    total = _nutrients({
        name: tuple(sum(values[name][i] for values in counted) for i in range(3)) for name in _PER_100G
    }) if counted else None
    excluded = [f.label for f in foods if f.nutrients is None and f.match_status != "included"]
    status = "unavailable" if not counted else "partial" if excluded else "available"
    return MealNutrition(status=status, total=total, foods=foods, excluded=excluded)
