"""The upload orchestration end to end, against a real (test) database.

R2 and the Anthropic call are monkeypatched -- this suite should not need
real credentials to run in CI -- but every database write is real, through
the actual three-transaction path in meals.py.

Each test pins one of the failure semantics the transaction split exists to
produce. Before this redesign, all four of these went through a single
transaction: a mid-pipeline failure rolled the entire upload back and the
photo was gone with no trace it was ever attempted.
"""

from __future__ import annotations

import io

import pytest
from PIL import Image, ImageDraw

import meals
from storage import ImageAsset, UploadedAssets

pytestmark = pytest.mark.usefixtures("app_db")


def _real_jpeg_bytes() -> bytes:
    """A genuinely decodable image that also clears the technical checks.

    Needed so the happy path exercises technical_quality for real rather than
    hitting one of its own rejection paths. Two failure modes to avoid, both
    discovered by running this suite against the real analyzer rather than a
    mock: unparseable bytes report {"analysis_error": ...} (making the run
    'degraded'), and a flat solid fill has ~zero Laplacian variance and trips
    the real blur heuristic (making the gate reject it) -- accurate behaviour
    in both cases, but not what a happy-path test should be asserting
    against. Striping the image gives it enough edge content to read as
    in-focus.
    """
    img = Image.new("RGB", (800, 600), (60, 120, 200))
    draw = ImageDraw.Draw(img)
    for x in range(0, 800, 40):
        draw.rectangle([x, 0, x + 20, 600], fill=(220, 200, 40))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def _fake_assets() -> UploadedAssets:
    return UploadedAssets(
        original=ImageAsset(
            role="original", object_key="users/1/meals/1/original.jpg",
            content_type="image/jpeg", byte_size=1000, sha256="a" * 64,
            image_format="JPEG", width=800, height=600,
        ),
        thumbnail=ImageAsset(
            role="thumbnail", object_key="users/1/meals/1/thumbnail.jpg",
            content_type="image/jpeg", byte_size=100, sha256="b" * 64,
            image_format="JPEG", width=256, height=192,
        ),
    )


@pytest.fixture(autouse=True)
def _stub_r2(monkeypatch):
    monkeypatch.setattr(meals, "is_r2_configured", lambda: True)


def _upload(monkeypatch, committed_user_id: int, vision_payload: dict) -> "meals.MealUploadResponse":
    monkeypatch.setattr(meals, "upload_meal_images", lambda *a, **k: _fake_assets())
    monkeypatch.setattr(
        meals,
        "run_meal_analysis_graph",
        lambda _content, _technical: {
            "vision_quality": vision_payload,
            "quality_context": {"recommended_action": vision_payload.get("recommended_action")},
            "visible_foods": (
                {"reason": "photo_rejected"}
                if vision_payload.get("recommended_action") == "reject"
                else {"result": "unavailable", "visible_foods": [], "uncertainties": []}
                if "analysis_error" not in vision_payload
                else vision_payload
            ),
        },
    )
    return meals.create_meal_with_metadata(
        committed_user_id, "web_upload", metadata={"filename": "test.jpg"},
        content=_real_jpeg_bytes(),
        content_type="image/jpeg", filename="test.jpg",
    )


ACCEPTED_VISION = {
    "food_detection": {"is_food_image": True, "food_confidence": 90},
    "recommended_action": "continue_with_high_confidence",
}
REJECTED_VISION = {
    "food_detection": {"is_food_image": False, "food_confidence": 5},
    "recommended_action": "reject",
}
DEGRADED_VISION = {"analysis_error": "connection reset"}


class TestHappyPath:
    def test_accepted_meal_is_committed_with_full_analysis(self, monkeypatch, cur, committed_user_id):
        resp = _upload(monkeypatch, committed_user_id, ACCEPTED_VISION)

        assert resp.status == "completed"
        assert resp.nutrition_ready is True
        assert resp.image_url is not None
        assert resp.thumbnail_url is not None

        cur.execute("SELECT lifecycle FROM meals WHERE meal_id = %s", (resp.meal_id,))
        assert cur.fetchone()["lifecycle"] == "stored"

        cur.execute(
            "SELECT count(*) AS n FROM meal_images WHERE meal_id = %s", (resp.meal_id,)
        )
        assert cur.fetchone()["n"] == 2

        cur.execute(
            "SELECT count(*) AS n FROM analysis_artifacts WHERE meal_id = %s",
            (resp.meal_id,),
        )
        assert cur.fetchone()["n"] == 4

        cur.execute(
            "SELECT status FROM analysis_runs WHERE meal_id = %s", (resp.meal_id,)
        )
        assert cur.fetchone()["status"] == "succeeded"

    def test_rejected_meal_has_a_message_and_no_nutrition(self, monkeypatch, committed_user_id):
        resp = _upload(monkeypatch, committed_user_id, REJECTED_VISION)
        assert resp.status == "rejected"
        assert resp.nutrition_ready is False
        assert resp.message


RICE = {
    "match_status": "matched", "fdc_id": 1, "usda_name": "Rice, white, cooked", "data_type": "SR Legacy",
    "kcal_100g": 130, "protein_100g": 2.7, "carbs_100g": 28, "fat_100g": 0.3,
    "grams_low": 100, "grams_likely": 150, "grams_high": 250,
}


class TestNutrition:
    def _scan(self, monkeypatch, user_id, estimate):
        foods = [{"label": "white rice"}, {"label": "egusi soup"}]
        monkeypatch.setattr(meals, "upload_meal_images", lambda *a, **k: _fake_assets())
        monkeypatch.setattr(meals, "run_meal_analysis_graph", lambda _content, _technical: {
            "vision_quality": ACCEPTED_VISION, "quality_context": {}, "image_b64": "data",
            "visible_foods": {"result": "identified", "visible_foods": foods, "uncertainties": []}})
        monkeypatch.setattr(meals.nutrition, "estimate_nutrition", lambda *a, **k: estimate)
        resp = meals.create_meal_with_metadata(
            user_id, "web_upload", metadata={}, content=_real_jpeg_bytes(),
            content_type="image/jpeg", filename="test.jpg")
        return resp, meals.get_meal_for_user(user_id, resp.meal_id)

    def test_saved_estimate_reads_back_the_same_in_list_and_detail(self, monkeypatch, committed_user_id):
        _, detail = self._scan(monkeypatch, committed_user_id, {"foods": [RICE, {"match_status": "no_match"}]})
        assert detail.nutrition.status == "partial"
        assert detail.nutrition.total.kcal.likely == 195
        assert detail.nutrition.excluded == ["egusi soup"]
        [listed] = meals.list_meals_for_user(committed_user_id)
        assert listed.nutrition == detail.nutrition

    def test_failed_estimate_keeps_the_meal_and_its_foods(self, monkeypatch, cur, committed_user_id):
        failed = {"analysis_error": "upstream_error", "foods": [{"match_status": "unavailable"}] * 2}
        resp, detail = self._scan(monkeypatch, committed_user_id, failed)
        assert resp.status == "completed"
        assert detail.food_labels == ["white rice", "egusi soup"]
        assert detail.nutrition.status == "unavailable" and detail.nutrition.total is None
        cur.execute("SELECT status FROM analysis_runs WHERE meal_id = %s", (resp.meal_id,))
        assert cur.fetchone()["status"] == "degraded"

    def test_search_cache_round_trip(self, app_db):
        from repositories import usda_cache
        from repositories.base import tx

        with tx() as cur:
            usda_cache.save_many(cur, {"rice": [{"fdc_id": 1}], "egusi": []})
            usda_cache.save_many(cur, {"rice": [{"fdc_id": 2}]})
            cur.execute("UPDATE usda_search_cache SET fetched_at = NOW() - INTERVAL '31 days' WHERE query = 'egusi'")
            assert usda_cache.get_many(cur, ["rice", "egusi", "beans"], fresh_days=30) == {
                "rice": {"foods": [{"fdc_id": 2}], "fresh": True}, "egusi": {"foods": [], "fresh": False}}
            cur.execute("DELETE FROM usda_search_cache")


class TestDegradedAnalysis:
    def test_vision_failure_still_produces_a_stored_meal(self, monkeypatch, cur, committed_user_id):
        """Fails open at the storage gate; fails closed at the nutrition gate.

        Both must be true simultaneously: the meal is still usable (an
        Anthropic outage must not reject every upload), but it must not claim
        to be nutrition_ready off the strength of an analyzer that never ran.
        """
        resp = _upload(monkeypatch, committed_user_id, DEGRADED_VISION)

        assert resp.status == "completed"
        assert resp.nutrition_ready is False

        cur.execute(
            "SELECT status FROM analysis_runs WHERE meal_id = %s", (resp.meal_id,)
        )
        assert cur.fetchone()["status"] == "degraded"

        cur.execute(
            "SELECT status, error_code FROM analysis_artifacts "
            "WHERE meal_id = %s AND stage = 'vision_quality'",
            (resp.meal_id,),
        )
        row = cur.fetchone()
        assert row["status"] == "error"
        assert "connection reset" in row["error_code"]


class TestFailureMessages:
    def test_accepted_photo_without_foods_explains_why(self, monkeypatch, committed_user_id):
        assert "our side" in _upload(monkeypatch, committed_user_id, DEGRADED_VISION).message
        assert "which foods" in _upload(monkeypatch, committed_user_id, ACCEPTED_VISION).message

    def test_analysis_crash_keeps_the_photo(self, monkeypatch, cur, committed_user_id):
        def _boom(*_args, **_kwargs):
            raise ValueError("no such column")

        monkeypatch.setattr(meals.analysis_repo, "start_run", _boom)
        with pytest.raises(meals.AnalysisNotFinishedError):
            _upload(monkeypatch, committed_user_id, ACCEPTED_VISION)
        cur.execute(
            "SELECT lifecycle FROM meals WHERE user_id = %s ORDER BY meal_id DESC LIMIT 1",
            (committed_user_id,),
        )
        assert cur.fetchone()["lifecycle"] == "stored"


class TestStorageFailure:
    def test_r2_failure_leaves_a_recorded_failed_meal(self, monkeypatch, cur, committed_user_id):
        """The regression this redesign exists to prevent.

        Before the transaction split, an R2 failure rolled back the entire
        INSERT and the meal vanished without a trace. Now the meal row
        (committed in its own transaction before R2 is touched) survives,
        carrying the reason, instead of disappearing.
        """

        def _boom(*a, **k):
            raise RuntimeError("R2 upload failed (SimulatedOutage): test")

        monkeypatch.setattr(meals, "upload_meal_images", _boom)

        with pytest.raises(RuntimeError, match="SimulatedOutage"):
            meals.create_meal_with_metadata(
                committed_user_id, "web_upload", metadata={},
                content=b"x", content_type="image/jpeg", filename="x.jpg",
            )

        cur.execute(
            "SELECT lifecycle, failure_reason FROM meals WHERE user_id = %s "
            "ORDER BY meal_id DESC LIMIT 1",
            (committed_user_id,),
        )
        row = cur.fetchone()
        assert row["lifecycle"] == "failed"
        assert "SimulatedOutage" in row["failure_reason"]

    def test_missing_r2_config_creates_no_meal(self, monkeypatch, cur, committed_user_id):
        """Checked before any row is written, so a bad deploy leaves nothing
        half-created."""
        monkeypatch.setattr(meals, "is_r2_configured", lambda: False)

        cur.execute("SELECT count(*) AS n FROM meals WHERE user_id = %s", (committed_user_id,))
        before = cur.fetchone()["n"]

        with pytest.raises(RuntimeError, match="R2 is not configured"):
            meals.create_meal_with_metadata(
                committed_user_id, "web_upload", metadata={},
                content=b"x", content_type="image/jpeg", filename="x.jpg",
            )

        cur.execute("SELECT count(*) AS n FROM meals WHERE user_id = %s", (committed_user_id,))
        assert cur.fetchone()["n"] == before
