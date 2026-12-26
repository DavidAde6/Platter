import json
from types import SimpleNamespace

import anthropic
import httpx
import pytest

import meals
import nutrition
from graph import builder, nodes
from graph.builder import build_quality_context
from graph.nodes import normalize_visible_foods
from graph.schema import VISIBLE_FOODS_SCHEMA


def _food(label="rice", types=(), preparations=(), count=None, confidence=0.8):
    return {"label": label, "possible_types": list(types), "possible_preparations": list(preparations), "count": count, "confidence": confidence}


def _identified(*foods):
    return normalize_visible_foods({"result": "identified", "visible_foods": list(foods), "uncertainties": []})


def test_specific_names_survive_normalization():
    result = _identified(_food("  Jollof  Rice ", types=["Jollof rice", "Fried rice"]), _food("fried chicken"))
    assert [f["label"] for f in result["visible_foods"]] == ["jollof rice", "fried chicken"]
    # The label itself is not an alternative to itself.
    assert result["visible_foods"][0]["possible_types"] == ["fried rice"]


def test_vague_label_is_replaced_by_the_specific_name_m1_offered():
    food = _identified(_food("rice", types=["Jollof rice", "fried rice"], confidence=0.9))["visible_foods"][0]
    assert food["label"] == "jollof rice"
    assert food["possible_types"] == ["fried rice"]
    # High confidence in "rice" is not high confidence in "jollof rice".
    assert food["confidence"] == 0.5


def test_unrelated_or_partial_word_alternatives_do_not_replace_the_label():
    for label, types in (("chicken", ["turkey"]), ("jollof rice", ["fried rice"]), ("rice", ["licorice"])):
        food = _identified(_food(label, types=types))["visible_foods"][0]
        assert (food["label"], food["possible_types"], food["confidence"]) == (label, types, 0.8)


def test_true_repeats_merge_and_sum_counts():
    foods = _identified(
        _food("egg", preparations=["fried"], count=1, confidence=0.6),
        _food("Egg", preparations=["Fried"], count=2, confidence=0.9),
    )["visible_foods"]
    assert foods == [_food("egg", preparations=["fried"], count=3, confidence=0.9)]


def test_unknown_count_makes_merged_count_unknown():
    foods = _identified(_food("egg", count=2), _food("egg"), _food("egg", count=1))["visible_foods"]
    assert [f["count"] for f in foods] == [None]


def test_different_preparations_or_types_stay_separate():
    foods = _identified(
        _food("chicken", preparations=["grilled"]), _food("chicken", preparations=["fried"]),
        _food("chicken", types=["turkey"]),
    )["visible_foods"]
    assert len(foods) == 3


def test_large_meals_keep_every_food():
    result = _identified(*[_food(f"food {i}") for i in range(40)])
    assert len(result["visible_foods"]) == 40


def test_one_malformed_food_does_not_lose_the_rest():
    result = _identified(_food("rice"), _food("egg", confidence=2), {"label": "x"}, _food("plantain"))
    assert [f["label"] for f in result["visible_foods"]] == ["rice", "plantain"]
    assert result["skipped_items"] == 2


def test_invalid_count_keeps_the_food():
    for count in (0, -1, True, "two", 1.5):
        assert _identified(_food("egg", count=count))["visible_foods"][0]["count"] is None


def test_unavailable_requires_a_reason_and_all_invalid_foods_is_rejected():
    assert normalize_visible_foods({"result": "unavailable", "visible_foods": [], "uncertainties": []}) is None
    assert _identified(_food(confidence=2)) is None


VISION = {
    "food_detection": {"is_food_image": True, "food_confidence": 99},
    "visibility": {"plate_visible": {"value": True, "confidence": 0.9, "severity": "none"}},
    "geometry": {"depth_unclear": {"value": True, "confidence": 0.8, "severity": "medium"}},
    "portion_estimation": {"portion_difficulty": {"value": "medium", "confidence": 0.7, "reasons": ["rice depth unclear"]}},
    "recommended_action": "accept",
}


def test_quality_context_keeps_signal_detail_and_excludes_food_detection():
    assert build_quality_context(VISION) == {
        "plate_visible": {"value": True, "confidence": 0.9, "severity": "none"},
        "depth_unclear": {"value": True, "confidence": 0.8, "severity": "medium"},
        "portion_difficulty": {"value": "medium", "confidence": 0.7, "reasons": ["rice depth unclear"]},
        "recommended_action": "accept",
    }
    assert build_quality_context({"analysis_error": "upstream_error"}) == {}


def test_portion_difficulty_is_stored_for_m2_but_not_sent_to_m1(monkeypatch):
    seen = {}

    def fake_m1(state):
        seen.update(state["quality_context"])
        return {"visible_foods": {"result": "identified"}}

    monkeypatch.setattr(builder, "_to_jpeg_b64", lambda _content: "data")
    monkeypatch.setattr(builder, "build_meal_analysis_graph", lambda: SimpleNamespace(invoke=lambda _state: {"detected_issues": VISION}))
    monkeypatch.setattr(builder, "visual_understanding_node", fake_m1)
    result = builder.run_meal_analysis_graph(b"image", {"has_issues": False})

    assert "portion_difficulty" in result["quality_context"]
    assert "portion_difficulty" not in seen
    assert seen["depth_unclear"]["severity"] == "medium"


USAGE = {"model": "claude-haiku-5-5", "input_tokens": 3000, "output_tokens": 1000, "cost_usd": 0.0008}


def _response(stop_reason, text):
    # Haiku 5.5 thinks by default, so a thinking block can come first.
    return SimpleNamespace(
        model="claude-haiku-5-5", stop_reason=stop_reason,
        usage=SimpleNamespace(input_tokens=3000, output_tokens=1000),
        content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text=text)])


def _m1_call(monkeypatch, stop_reason, text):
    client = SimpleNamespace(messages=SimpleNamespace(create=lambda **_kwargs: _response(stop_reason, text)))
    monkeypatch.setattr(nodes, "_client", lambda: client)
    return nodes.visual_understanding_node(
        {"image_b64": "data", "media_type": "image/jpeg", "quality_context": {}})["visible_foods"]


def test_truncated_response_has_its_own_error(monkeypatch):
    result = _m1_call(monkeypatch, "max_tokens", "{")
    # The call was billed, so its usage is kept with the error.
    assert result == {"analysis_error": "response_truncated", "usage": USAGE, "raw_response": "{"}


def test_m1_keeps_the_exact_reply_next_to_the_cleaned_foods(monkeypatch):
    raw = json.dumps({"result": "identified", "uncertainties": [],
                      "visible_foods": [_food("rice", types=["fried rice"], confidence=0.9)]})
    result = _m1_call(monkeypatch, "end_turn", raw)
    assert result["visible_foods"][0]["label"] == "fried rice"
    assert result["raw_response"] == raw
    assert result["usage"] == USAGE


def test_unusable_m1_reply_is_kept_for_diagnosis(monkeypatch):
    for text in ("not json", "", json.dumps({"result": "identified"})):
        result = _m1_call(monkeypatch, "end_turn", text)
        assert result == {"analysis_error": "invalid_response", "usage": USAGE, "raw_response": text}


@pytest.mark.parametrize("model", [nodes.QUALITY_MODEL, nodes.VISIBLE_FOODS_MODEL, nutrition.NUTRITION_MODEL])
def test_models_in_use_have_a_price(model):
    assert model in nodes.MODEL_PRICES


def test_unknown_price_is_left_out_not_recorded_as_free():
    usage = nodes._usage(SimpleNamespace(model="other", usage=SimpleNamespace(input_tokens=5, output_tokens=1)))
    assert usage == {"model": "other", "input_tokens": 5, "output_tokens": 1}


def _quality_call(monkeypatch, stop_reason, text):
    sent = {}

    def create(**kwargs):
        sent.update(kwargs)
        return _response(stop_reason, text)

    monkeypatch.setattr(nodes, "_client", lambda: SimpleNamespace(messages=SimpleNamespace(create=create)))
    return sent, nodes.image_quality_node({"image_b64": "data", "media_type": "image/jpeg"})


def test_quality_check_runs_on_haiku_and_reads_past_thinking(monkeypatch):
    sent, result = _quality_call(monkeypatch, "end_turn", json.dumps(VISION))
    assert sent["model"] == "claude-haiku-5-5"
    assert result == {"detected_issues": {**VISION, "usage": USAGE}}


def test_truncated_quality_check_has_its_own_error(monkeypatch):
    _, result = _quality_call(monkeypatch, "max_tokens", "{")
    assert result == {"detected_issues": {"analysis_error": "response_truncated", "usage": USAGE}}


def test_each_stage_records_the_model_that_produced_it(monkeypatch):
    monkeypatch.setattr(meals, "analyze_image_quality", lambda _content: {"has_issues": False})
    monkeypatch.setattr(meals, "run_meal_analysis_graph", lambda _content, _technical: {
        "vision_quality": VISION, "quality_context": {}, "visible_foods": {"result": "identified"}})
    stages = {s.stage: s.model_id for s in meals.run_meal_analysis(b"image").stages}
    assert stages["vision_quality"] == nodes.QUALITY_MODEL
    assert stages["visible_foods"] == nodes.VISIBLE_FOODS_MODEL


def test_visible_foods_persists_safe_provider_error_details(monkeypatch):
    request = httpx.Request("POST", "https://api.anthropic.com/v1/messages")
    response = httpx.Response(400, headers={"request-id": "req_m1_schema"}, request=request)
    error = anthropic.BadRequestError(
        "invalid request",
        response=response,
        body={"error": {"type": "invalid_request_error", "message": "schema rejected"}},
    )

    class FailingMessages:
        def create(self, **_kwargs):
            raise error

    class FailingClient:
        messages = FailingMessages()

    monkeypatch.setattr(nodes, "_client", lambda: FailingClient())
    result = nodes.visual_understanding_node(
        {"image_b64": "data", "media_type": "image/jpeg", "quality_context": {}}
    )

    assert result == {"visible_foods": {
        "analysis_error": "upstream_error",
        "provider_error": {
            "exception_type": "BadRequestError",
            "status_code": 400,
            "request_id": "req_m1_schema",
            "provider_error_type": "invalid_request_error",
            "provider_message": "schema rejected",
        },
    }}


def test_visible_foods_schema_avoids_anthropic_unsupported_bounds():
    """Length and numeric bounds are enforced by normalize_visible_foods()."""
    forbidden = {"maxItems", "minItems", "minLength", "maxLength", "minimum", "maximum"}

    def keywords(value):
        if isinstance(value, dict):
            yield from value
            for child in value.values():
                yield from keywords(child)
        elif isinstance(value, list):
            for child in value:
                yield from keywords(child)

    assert forbidden.isdisjoint(keywords(VISIBLE_FOODS_SCHEMA))
