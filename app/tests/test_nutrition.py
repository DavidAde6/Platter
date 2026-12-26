"""M2 without a network: USDA search, the model stage and the maths."""

from __future__ import annotations

import contextlib
import json
from types import SimpleNamespace

import pytest
import requests

import meals
import nutrition
import usda
from graph import builder, nodes

RICE = {"fdc_id": 1, "usda_name": "Rice, white, cooked", "data_type": "SR Legacy",
        "kcal_100g": 130, "protein_100g": 2.7, "carbs_100g": 28, "fat_100g": 0.3}
PILAF = {**RICE, "fdc_id": 2, "usda_name": "Rice pilaf", "kcal_100g": 137}
FOODS = [{"label": "white rice", "possible_types": [], "possible_preparations": ["boiled"], "count": 1},
         {"label": "jollof rice", "possible_types": [], "possible_preparations": [], "count": None}]


def _answer(number, usda_id, match="exact", grams=(100, 150, 250)):
    return {"food_number": number, "reason": "", "match": match, "usda_id": usda_id,
            "grams_low": grams[0], "grams_likely": grams[1], "grams_high": grams[2]}


def _estimate(monkeypatch, answers, options=None, stop_reason="end_turn", error=None, **kwargs):
    """Run the stage with canned USDA options and a canned model reply."""
    calls = []

    def create(**request):
        calls.append(request)
        if error:
            raise error
        return SimpleNamespace(
            model="claude-haiku-5-5", stop_reason=stop_reason,
            usage=SimpleNamespace(input_tokens=3000, output_tokens=1000),
            content=[SimpleNamespace(type="thinking", thinking=""),
                     SimpleNamespace(type="text", text=json.dumps({"foods": answers}))])

    client = SimpleNamespace(messages=SimpleNamespace(create=create))
    client.with_options = lambda **_kw: client
    monkeypatch.setattr(nodes, "_client", lambda: client)
    found = options if options is not None else {"white rice": [RICE], "jollof rice": [PILAF]}
    monkeypatch.setattr(usda, "find_options", lambda names: {**dict.fromkeys(names, []), **found})
    return nutrition.estimate_nutrition("data", FOODS, {}, **kwargs), calls


def _statuses(result):
    return [food["match_status"] for food in result["foods"]]


class TestModelStage:
    def test_match_and_substitute_keep_usda_values_and_correct_grams(self, monkeypatch):
        monkeypatch.setitem(nutrition.GRAMS_MULTIPLIER, nutrition.NUTRITION_MODEL, 0.5)
        result, calls = _estimate(monkeypatch, [_answer(2, 2, "substitute"), _answer(1, 1)])
        assert _statuses(result) == ["matched", "substitute"]
        assert result["foods"][0] == {"match_status": "matched", **RICE,
                                      "grams_low": 50, "grams_likely": 75, "grams_high": 125}
        # The untouched reply and the multiplier are kept for refitting.
        assert result["grams_multiplier"] == 0.5
        assert json.loads(result["raw_response"])["foods"][1]["grams_likely"] == 150
        assert result["usage"]["input_tokens"] == 3000
        assert set(result["timings_ms"]) == {"usda", "claude"}
        assert "analysis_error" not in result
        assert "2: Rice pilaf" in calls[0]["messages"][0]["content"][1]["text"]

    def test_the_model_in_use_has_a_fitted_multiplier(self):
        assert 0 < nutrition.GRAMS_MULTIPLIER[nutrition.NUTRITION_MODEL] <= 1

    def test_none_is_no_match(self, monkeypatch):
        result, _ = _estimate(monkeypatch, [_answer(1, 1), _answer(2, None, "none")])
        assert _statuses(result) == ["matched", "no_match"]

    def test_part_of_another_food_is_not_counted_twice(self, monkeypatch):
        part = _answer(2, None, "included", (0, 0, 0))
        result, _ = _estimate(monkeypatch, [_answer(1, 1), part])
        assert _statuses(result) == ["matched", "included"]
        # Part of nothing we counted: the food must not silently disappear.
        result, _ = _estimate(monkeypatch, [_answer(1, None, "none"), part])
        assert _statuses(result) == ["no_match", "unavailable"]

    @pytest.mark.parametrize("bad", [
        _answer(2, 999), _answer(2, None),
        _answer(2, 2, grams=(200, 100, 300)), _answer(2, 2, grams=(0, 100, 300)),
        _answer(2, 2, grams=(10, 100, 9000)), _answer(7, 2),
    ])
    def test_a_bad_answer_costs_only_that_food(self, monkeypatch, bad):
        """Invented id, no id, bad grams, or an unlisted food."""
        result, _ = _estimate(monkeypatch, [_answer(1, 1), bad])
        assert _statuses(result) == ["matched", "unavailable"]

    def test_an_entry_listed_under_another_food_counts(self, monkeypatch):
        result, _ = _estimate(monkeypatch, [_answer(1, 1), _answer(2, 1, "substitute")])
        assert _statuses(result) == ["matched", "substitute"]
        assert result["foods"][1]["usda_name"] == RICE["usda_name"]

    def test_usda_down_for_one_food_is_not_called_no_match(self, monkeypatch):
        result, calls = _estimate(monkeypatch, [_answer(1, 1)], {"white rice": [RICE], "jollof rice": None})
        assert _statuses(result) == ["matched", "unavailable"]
        assert result["analysis_error"] == "usda_unavailable"
        assert "jollof" not in calls[0]["messages"][0]["content"][1]["text"]

    def test_model_is_not_called_without_options(self, monkeypatch):
        result, calls = _estimate(monkeypatch, [], {"white rice": [], "jollof rice": []})
        assert _statuses(result) == ["no_match", "no_match"]
        assert calls == []

    @pytest.mark.parametrize("change, code", [
        ({"stop_reason": "max_tokens"}, "response_truncated"),
        ({"stop_reason": "refusal"}, "model_refusal"),
        ({"stop_reason": "schema_enforcement_failed"}, "invalid_response"),
        ({"error": RuntimeError("boom")}, "client_error"),
        ({"elapsed_seconds": 41}, "out_of_time"),
    ])
    def test_failures_never_raise_and_keep_every_food(self, monkeypatch, change, code):
        result, _ = _estimate(monkeypatch, [_answer(1, 1)], **change)
        assert result["analysis_error"] == code
        assert _statuses(result) == ["unavailable", "unavailable"]


class TestSearchNames:
    @pytest.mark.parametrize("label, plain", [
        ("grilled sausage", "sausage"), ("stir-fried beef", "beef"), ("jollof rice", "jollof rice"), ("roast", "roast")])
    def test_cooking_words_are_dropped(self, label, plain):
        assert nutrition._plain_name(label) == plain

    @pytest.mark.parametrize("full, plain, expected", [
        ([RICE], [RICE, PILAF], [RICE, PILAF]), ([], [PILAF], [PILAF]), (None, [PILAF], [PILAF]),
        ([], [], []), ([], None, None), (None, None, None)])
    def test_both_searches_are_offered(self, monkeypatch, full, plain, expected):
        monkeypatch.setattr(usda, "find_options", lambda _names: {"fried rice": full, "rice": plain})
        assert nutrition._find_options(["fried rice"]) == [expected]

    def test_the_last_word_is_searched_too(self, monkeypatch):
        monkeypatch.setattr(usda, "find_options", lambda names: {n: [RICE] if n == "donut" else [] for n in names})
        assert nutrition._find_options(["crumb-coated donut"]) == [[RICE]]


def _row(label, status="matched", food=RICE, grams=(100, 150, 250)):
    base = dict.fromkeys(["usda_name", "kcal_100g", "protein_100g", "carbs_100g", "fat_100g",
                          "grams_low", "grams_likely", "grams_high"])
    if status in {"matched", "substitute"}:
        base |= {k: v for k, v in food.items() if k in base}
        base |= dict(zip(("grams_low", "grams_likely", "grams_high"), grams))
    return {"label": label, "match_status": status, **base}


class TestMaths:
    def test_range_is_pulled_halfway(self):
        # The worked example in docs/M2.md.
        assert nutrition.grams_range(225, 350, 665) == (287.5, 350, 507.5)

    def test_food_and_meal_numbers(self):
        meal = nutrition.summarize([_row("white rice"), _row("jollof rice", "substitute", PILAF, (100, 100, 100))])
        rice = meal.foods[0]
        assert (rice.grams.low, rice.grams.likely, rice.grams.high) == (125, 150, 200)
        assert rice.nutrients.kcal.likely == 195
        # 162.5 + 137, 195 + 137, 260 + 137: summed before rounding.
        assert (meal.total.kcal.low, meal.total.kcal.likely, meal.total.kcal.high) == (300, 332, 397)
        assert meal.total.protein_g.likely == 6.8
        assert meal.status == "available" and meal.excluded == []

    @pytest.mark.parametrize("status", ["no_match", "unavailable"])
    def test_uncounted_food_is_named_and_left_out(self, status):
        meal = nutrition.summarize([_row("white rice"), _row("egusi soup", status)])
        assert meal.status == "partial" and meal.excluded == ["egusi soup"]
        assert meal.total.kcal.likely == 195

    def test_included_food_does_not_make_the_total_partial(self):
        meal = nutrition.summarize([_row("chicken salad"), _row("diced chicken", "included")])
        assert meal.status == "available" and meal.excluded == []

    def test_no_counted_food_means_no_total(self):
        meal = nutrition.summarize([_row("egusi soup", "no_match")])
        assert meal.status == "unavailable" and meal.total is None

    def test_meal_from_before_m2_has_no_nutrition(self):
        assert nutrition.summarize(None) is None


def _usda_food(fdc_id=1, **nutrients):
    values = {"208": 130, "203": 2.7, "205": 28, "204": 0.3, **nutrients}
    return {"fdcId": fdc_id, "description": "Rice, white, cooked", "dataType": "SR Legacy",
            "foodNutrients": [{"nutrientNumber": k, "value": v} for k, v in values.items() if v is not None]}


class TestUsda:
    @pytest.fixture(autouse=True)
    def _setup(self, monkeypatch):
        self.cache, self.saved, self.sent = {}, {}, []
        monkeypatch.setenv("USDA_API_KEY", "secret-key")
        monkeypatch.setattr(usda, "_paused_until", 0.0)
        monkeypatch.setattr(usda, "RETRY_DELAYS_SECONDS", (0, 0, 0))
        monkeypatch.setattr(usda, "tx", lambda: contextlib.nullcontext())
        monkeypatch.setattr(usda.usda_cache, "get_many", lambda _cur, _queries, fresh_days: self.cache)
        monkeypatch.setattr(usda.usda_cache, "save_many", lambda _cur, results: self.saved.update(results))

    def _respond(self, monkeypatch, status=200, body=None, error=None):
        def post(url, **kwargs):
            self.sent.append((url, kwargs))
            if error:
                raise error
            return SimpleNamespace(status_code=status, json=lambda: body)
        monkeypatch.setattr(usda.requests, "post", post)

    def test_search_is_parsed_saved_and_keeps_the_key_out_of_the_url(self, monkeypatch):
        self._respond(monkeypatch, body={"foods": [_usda_food()]})
        assert usda.find_options(["white rice", "white rice"]) == {"white rice": [RICE]}
        assert self.saved == {"white rice": [RICE]}
        [(url, request)] = self.sent
        assert "secret-key" not in url and request["headers"] == {"X-Api-Key": "secret-key"}

    def test_energy_falls_back_and_incomplete_foods_are_dropped(self, monkeypatch):
        self._respond(monkeypatch, body={"foods": [
            _usda_food(1, **{"208": None, "957": 371}), _usda_food(2, **{"204": None})]})
        [food] = usda.find_options(["rice"])["rice"]
        assert (food["fdc_id"], food["kcal_100g"]) == (1, 371)

    def test_nothing_found_is_remembered(self, monkeypatch):
        self._respond(monkeypatch, body={"foods": []})
        assert usda.find_options(["egusi"]) == {"egusi": []}
        assert self.saved == {"egusi": []}

    def test_fresh_cache_skips_the_search(self, monkeypatch):
        self.cache = {"rice": {"foods": [RICE], "fresh": True}}
        self._respond(monkeypatch, error=AssertionError("searched"))
        assert usda.find_options(["rice"]) == {"rice": [RICE]}

    @pytest.mark.parametrize("failure", [
        {"error": requests.Timeout()}, {"status": 500}, {"status": 403}, {"status": 429}, {"body": {"oops": 1}}])
    def test_failure_uses_old_results_and_is_never_saved(self, monkeypatch, failure):
        self.cache = {"rice": {"foods": [RICE], "fresh": False}}
        self._respond(monkeypatch, **failure)
        assert usda.find_options(["rice", "egusi"]) == {"rice": [RICE], "egusi": None}
        assert self.saved == {}

    @pytest.mark.parametrize("failure, failures, tries, found", [
        (requests.ConnectionError(), 3, 4, [RICE]), (requests.ConnectionError(), 9, 4, None),
        (requests.Timeout(), 1, 2, [RICE]), (500, 1, 2, [RICE]), (403, 1, 1, None)])
    def test_only_temporary_failures_are_retried(self, monkeypatch, failure, failures, tries, found):
        def post(url, **_kwargs):
            self.sent.append(url)
            failing = len(self.sent) <= failures
            if failing and isinstance(failure, Exception):
                raise failure
            return SimpleNamespace(status_code=failure if failing else 200, json=lambda: {"foods": [_usda_food()]})
        monkeypatch.setattr(usda.requests, "post", post)
        assert usda.find_options(["rice"]) == {"rice": found}
        assert len(self.sent) == tries

    def test_no_new_try_once_time_is_up(self, monkeypatch):
        monkeypatch.setattr(usda, "LAST_TRY_SECONDS", -1)
        self._respond(monkeypatch, error=requests.ConnectionError())
        assert usda.find_options(["rice"]) == {"rice": None}
        assert len(self.sent) == 1

    def test_rate_limit_pauses_further_searches(self, monkeypatch):
        self._respond(monkeypatch, status=429)
        usda.find_options(["rice"])
        usda.find_options(["beans"])
        assert len(self.sent) == 1


VISION = {"food_detection": {"is_food_image": True, "food_confidence": 90}, "recommended_action": "continue"}


class TestPipeline:
    def test_each_model_call_is_timed_on_its_own(self, monkeypatch):
        monkeypatch.setattr(builder, "_to_jpeg_b64", lambda _content: "data")
        monkeypatch.setattr(builder, "build_meal_analysis_graph",
                            lambda: SimpleNamespace(invoke=lambda _state: {"detected_issues": VISION}))
        monkeypatch.setattr(builder, "visual_understanding_node", lambda _state: {"visible_foods": {}})
        clock = iter([0, 2, 2, 5])
        monkeypatch.setattr(builder.time, "perf_counter", lambda: next(clock))
        result = builder.run_meal_analysis_graph(b"image", {"has_issues": False})
        assert result["latency_ms"] == {"vision_quality": 2000, "visible_foods": 3000}

    @pytest.mark.parametrize("vision, runs", [(VISION, True), ({"analysis_error": "upstream_error"}, False)])
    def test_nutrition_runs_only_when_the_gate_allows_it(self, monkeypatch, vision, runs):
        monkeypatch.setattr(meals, "analyze_image_quality", lambda _content: {"has_issues": False})
        monkeypatch.setattr(meals, "run_meal_analysis_graph", lambda _content, _technical: {
            "vision_quality": vision, "quality_context": {}, "image_b64": "data",
            "visible_foods": {"result": "identified", "visible_foods": FOODS}})
        monkeypatch.setattr(meals.nutrition, "estimate_nutrition", lambda *_a, **_k: {"foods": []})
        stages = [s.stage for s in meals.run_meal_analysis(b"image").stages]
        assert ("nutrition" in stages) is runs
