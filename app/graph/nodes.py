from __future__ import annotations

import json
import logging
import math
from functools import lru_cache
from typing import Any

import anthropic

from graph.schema import (DETECTED_ISSUES_SCHEMA, SYSTEM_PROMPT, VISIBLE_FOODS_PROMPT,
                          VISIBLE_FOODS_SCHEMA)
from graph.state import MealAnalysisState

# Set separately so either stage can change model without the other. Haiku
# supports image input and structured outputs (output_config.format).
QUALITY_MODEL = "claude-haiku-5-5"
VISIBLE_FOODS_MODEL = "claude-haiku-5-5"
# US dollars per million (input, output) tokens, for prompts up to 100K tokens.
# Used only to record what each call cost; add a row when a model changes.
MODEL_PRICES = {"claude-haiku-5-5": (0.10, 0.50), "claude-sonnet-5-6": (2.00, 10.00),
                "claude-opus-5-6": (4.00, 20.00)}
# Haiku 5.5 thinks by default and thinking counts toward max_tokens, so the
# budget leaves room for both the thinking and the JSON answer.
QUALITY_EFFORT = "medium"
QUALITY_MAX_TOKENS = 8192
VISIBLE_FOODS_EFFORT = "medium"

# Per attempt. The proxy drops the whole upload request at 90 seconds.
CLAUDE_TIMEOUT_SECONDS = 25.0

logger = logging.getLogger(__name__)

# Bump on any change to SYSTEM_PROMPT or DETECTED_ISSUES_SCHEMA. Persisted
# with every artifact this node produces, so a stored payload can be traced
# to the prompt that produced it and stale ones can be found and re-run.
PROMPT_VERSION = "quality/2026-09-12.1"
VISIBLE_FOODS_PROMPT_VERSION = "visible-foods/2026-12-26.1"
# Bump when normalize_visible_foods() changes what it keeps, merges or drops.
VISIBLE_FOODS_RULES_VERSION = "visible-foods-rules/2026-12-25.2"
# Room for a large spread; there is no limit on the number of foods.
VISIBLE_FOODS_MAX_TOKENS = 16000


@lru_cache(maxsize=1)
def _client() -> anthropic.Anthropic:
    # Reads ANTHROPIC_API_KEY from the environment, like the other services.
    # Created lazily and cached so importing the graph never needs a key.
    return anthropic.Anthropic(timeout=CLAUDE_TIMEOUT_SECONDS, max_retries=1)


def _usage(response: Any) -> dict[str, Any]:
    """Tokens and cost of one call, saved with the stage's result."""
    model, usage = response.model, response.usage
    record = {"model": model, "input_tokens": usage.input_tokens, "output_tokens": usage.output_tokens}
    prices = MODEL_PRICES.get(model)
    # An unknown price is left out, never recorded as free.
    if prices:
        record["cost_usd"] = round((usage.input_tokens * prices[0] + usage.output_tokens * prices[1]) / 1e6, 6)
    return record


def image_quality_node(state: MealAnalysisState) -> dict[str, Any]:
    """Assess a meal photo's usability for calorie/macro estimation.

    Sends the image to Claude and constrains the response to
    DETECTED_ISSUES_SCHEMA. Any failure (missing API key, network, etc.) is
    captured as an ``analysis_error`` rather than raised, so a degraded vision
    stage never breaks the surrounding upload.
    """
    usage: dict[str, Any] = {}
    try:
        response = _client().messages.create(
            model=QUALITY_MODEL,
            max_tokens=QUALITY_MAX_TOKENS,
            system=SYSTEM_PROMPT,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": state["media_type"],
                                "data": state["image_b64"],
                            },
                        },
                        {
                            "type": "text",
                            "text": "Analyze this meal photo for calorie and "
                            "macronutrient estimation readiness.",
                        },
                    ],
                }
            ],
            output_config={
                "effort": QUALITY_EFFORT,
                "format": {"type": "json_schema", "schema": DETECTED_ISSUES_SCHEMA},
            },
        )

        # Failed answers are billed too, so usage is kept on every path below.
        usage = {"usage": _usage(response)}
        if response.stop_reason == "refusal":
            return {"detected_issues": {"analysis_error": "model_refusal", **usage}}
        if response.stop_reason == "max_tokens":
            return {"detected_issues": {"analysis_error": "response_truncated", **usage}}

        # output_config.format guarantees the first text block is valid JSON
        # matching the schema.
        text = next(b.text for b in response.content if b.type == "text")
        return {"detected_issues": {**json.loads(text), **usage}}
    except Exception:
        logger.exception("image_quality_failed")
        return {"detected_issues": {"analysis_error": "upstream_error", **usage}}


def _unique_strings(values: Any, limit: int) -> list[str]:
    result: list[str] = []
    for value in values if isinstance(values, list) else []:
        text = str(value).strip().lower()
        if text and text not in result:
            result.append(text)
        if len(result) == limit:
            break
    return result


_FOOD_FIELDS = {"label", "possible_types", "possible_preparations", "count", "confidence"}


# A promoted name is a hypothesis; the model's confidence was in the vaguer one.
PROMOTED_LABEL_MAX_CONFIDENCE = 0.5


def _more_specific_type(label: str, types: list[str]) -> str | None:
    """The first alternative that is a fuller name for ``label``.

    "jollof rice" is a fuller "rice"; "turkey" is not a fuller "chicken".
    """
    return next((t for t in types if t.endswith(f" {label}")), None)


def _normalize_food(item: Any) -> dict[str, Any] | None:
    """One cleaned food, or None when the item cannot be used."""
    if not isinstance(item, dict) or set(item) != _FOOD_FIELDS:
        return None
    label, confidence, count = item["label"], item["confidence"], item["count"]
    if not isinstance(label, str) or not isinstance(item["possible_types"], list) or not isinstance(item["possible_preparations"], list):
        return None
    label = " ".join(label.lower().split())
    if not label or len(label) > 80:
        return None
    if not isinstance(confidence, (int, float)) or isinstance(confidence, bool) or not math.isfinite(confidence) or not 0 <= confidence <= 1:
        return None
    # A bad count is only a lost hint, not a reason to lose the food.
    if not isinstance(count, int) or isinstance(count, bool) or count < 1:
        count = None
    types = [t for t in _unique_strings(item["possible_types"], 4) if t != label]
    # Backstop for the prompt: never keep "rice" when M1 also said "jollof rice".
    specific = _more_specific_type(label, types)
    if specific:
        label = specific
        types.remove(specific)
        confidence = min(confidence, PROMOTED_LABEL_MAX_CONFIDENCE)
    return {
        "label": label,
        "possible_types": types,
        "possible_preparations": _unique_strings(item["possible_preparations"], 4),
        "count": count,
        "confidence": float(confidence),
    }


def normalize_visible_foods(payload: Any) -> dict[str, Any] | None:
    """Clean M1's response without discarding detail M2 needs.

    Labels keep their full name. Only true repeats (same label, types and
    preparations) merge. An unusable item is skipped and counted in
    ``skipped_items`` instead of costing the user the whole list.
    """
    if not isinstance(payload, dict) or set(payload) != {"result", "visible_foods", "uncertainties"}:
        return None
    result, foods = payload.get("result"), payload.get("visible_foods")
    uncertainties = _unique_strings(payload.get("uncertainties"), 8)
    if result not in {"identified", "unavailable"} or not isinstance(foods, list):
        return None
    merged: dict[tuple, dict[str, Any]] = {}
    skipped = 0
    for item in foods:
        food = _normalize_food(item)
        if food is None:
            skipped += 1
            continue
        key = (food["label"], frozenset(food["possible_types"]), frozenset(food["possible_preparations"]))
        seen = merged.get(key)
        if seen is None:
            merged[key] = food
            continue
        # An unknown count on either side makes the total unknown.
        seen["count"] = seen["count"] + food["count"] if seen["count"] and food["count"] else None
        seen["confidence"] = max(seen["confidence"], food["confidence"])
    if skipped:
        logger.warning("visible_foods_items_skipped", extra={"skipped_items": skipped})
    normalized = list(merged.values())
    if (result == "identified" and not normalized) or (result == "unavailable" and (foods or not uncertainties)):
        return None
    return {"result": result, "visible_foods": normalized, "uncertainties": uncertainties, "skipped_items": skipped}


def _provider_error_payload(exc: anthropic.APIError) -> dict[str, Any]:
    """Return operator-safe provider diagnostics without exposing them to clients.

    The stable ``analysis_error`` value remains the public pipeline contract.
    The nested data is persisted only in the raw artifact and logged, so an
    HTTP 400 (bad request/schema) can be distinguished from rate limits and
    provider outages after the upload has completed.
    """
    status_code = getattr(exc, "status_code", None)
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", None)
    request_id = headers.get("request-id") if headers else None
    detail: dict[str, Any] = {"exception_type": type(exc).__name__}
    body = getattr(exc, "body", None)
    error = body.get("error") if isinstance(body, dict) else None
    if isinstance(error, dict):
        error_type = error.get("type")
        message = error.get("message")
        if isinstance(error_type, str) and error_type:
            detail["provider_error_type"] = error_type
        # Provider validation messages describe the request, not the image.
        # Bound the value so diagnostics stay useful without becoming a log sink.
        if isinstance(message, str) and message:
            detail["provider_message"] = message[:500]
    if isinstance(status_code, int):
        detail["status_code"] = status_code
    if isinstance(request_id, str) and request_id:
        detail["request_id"] = request_id

    logger.warning("visible_foods_provider_error", extra={"provider_error": detail})
    return {"analysis_error": "upstream_error", "provider_error": detail}


def visual_understanding_node(state: MealAnalysisState) -> dict[str, Any]:
    """Never-raise M1 vision stage with stable, client-safe error codes.

    ``raw_response`` keeps the model's exact reply next to the cleaned foods, so
    nothing normalize_visible_foods() changes or drops is lost.
    """
    extra: dict[str, Any] = {}
    try:
        response = _client().messages.create(
            model=VISIBLE_FOODS_MODEL, max_tokens=VISIBLE_FOODS_MAX_TOKENS, system=VISIBLE_FOODS_PROMPT,
            messages=[{"role": "user", "content": [
                {"type": "image", "source": {"type": "base64", "media_type": state["media_type"], "data": state["image_b64"]}},
                {"type": "text", "text": "Quality limitations: " + json.dumps(state.get("quality_context", {}))},
            ]}],
            output_config={
                "effort": VISIBLE_FOODS_EFFORT,
                "format": {"type": "json_schema", "schema": VISIBLE_FOODS_SCHEMA},
            },
        )
        extra["usage"] = _usage(response)
        extra["raw_response"] = "".join(block.text for block in response.content if block.type == "text")
        if response.stop_reason == "refusal":
            return {"visible_foods": {"analysis_error": "model_refusal", **extra}}
        if response.stop_reason == "max_tokens":
            return {"visible_foods": {"analysis_error": "response_truncated", **extra}}
        normalized = normalize_visible_foods(json.loads(extra["raw_response"]))
        return {"visible_foods": {**(normalized or {"analysis_error": "invalid_response"}), **extra}}
    except (json.JSONDecodeError, KeyError, TypeError):
        return {"visible_foods": {"analysis_error": "invalid_response", **extra}}
    except anthropic.APIError as exc:
        return {"visible_foods": _provider_error_payload(exc)}
    except Exception:
        logger.exception("visible_foods_failed")
        return {"visible_foods": {"analysis_error": "client_error", **extra}}
