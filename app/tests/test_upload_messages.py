"""Every way an upload can fail tells the user what happened and what to do,
and never leaks the internal cause."""

from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

import main
import user_messages as um
from auth import get_current_user_id
from meals import AnalysisNotFinishedError, PhotoNotSavedError


@pytest.fixture
def client():
    main.app.dependency_overrides[get_current_user_id] = lambda: 1
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def _jpeg() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (32, 32)).save(buf, format="JPEG")
    return buf.getvalue()


def _post(client, content, content_type="image/jpeg"):
    return client.post("/api/upload", files={"image": ("meal.jpg", content, content_type)})


@pytest.mark.parametrize("content, content_type, status, message", [
    (b"", "image/jpeg", 400, um.EMPTY_FILE),
    (b"x", "application/pdf", 400, um.UNSUPPORTED_TYPE),
    (b"not a photo", "image/jpeg", 400, um.UNREADABLE_PHOTO),
    (b"x" * (main.MAX_FILE_SIZE_BYTES + 1), "image/jpeg", 413, um.FILE_TOO_LARGE),
], ids=["empty", "wrong-type", "unreadable", "too-large"])
def test_bad_files(client, content, content_type, status, message):
    res = _post(client, content, content_type)
    assert (res.status_code, res.json()["detail"]) == (status, message)


@pytest.mark.parametrize("error, status, message", [
    (PhotoNotSavedError("secret"), 503, um.PHOTO_NOT_SAVED),
    (AnalysisNotFinishedError("secret"), 500, um.ANALYSIS_NOT_FINISHED),
    (RuntimeError("Set R2_SECRET_ACCESS_KEY"), 503, um.UPLOADS_UNAVAILABLE),
    (ValueError("secret"), 500, um.PHOTO_NOT_SAVED),
])
def test_failures_on_our_side(client, monkeypatch, error, status, message):
    def fail(*_args, **_kwargs):
        raise error

    monkeypatch.setattr(main, "create_meal_with_metadata", fail)
    res = _post(client, _jpeg())
    assert (res.status_code, res.json()["detail"]) == (status, message)


@pytest.mark.parametrize("payload, message", [
    ({"result": "identified"}, None),
    ({"analysis_error": "upstream_error"}, um.FOOD_SERVICE_DOWN),
    ({"analysis_error": "client_error"}, um.FOOD_SERVICE_DOWN),
    ({"analysis_error": "something_new"}, um.FOOD_SERVICE_DOWN),
    ({"analysis_error": "invalid_response"}, um.FOOD_RESULT_UNREADABLE),
    ({"analysis_error": "response_truncated"}, um.FOOD_RESULT_UNREADABLE),
    ({"analysis_error": "model_refusal"}, um.FOOD_REFUSED),
    ({"result": "unavailable", "uncertainties": []}, um.FOOD_UNCLEAR),
    ({"result": "unavailable", "uncertainties": ["foil covers the food."]},
     f"{um.FOOD_UNCLEAR} What made it hard: foil covers the food."),
])
def test_food_analysis_message(payload, message):
    assert um.food_analysis_message(payload) == message
