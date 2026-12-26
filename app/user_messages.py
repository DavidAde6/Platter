"""What we tell the user when a scan does not work.

Every message says what went wrong and what to do about it. Problems on our
side say so, so nobody retakes a good photo because our service was down.
Photo-quality rejections live in quality_decision.py, next to the rules.
"""

from __future__ import annotations

from typing import Any

SIGNUPS_CLOSED = "Sign-ups are closed for now while we test Platter. If you already have an account, you can still sign in."

EMPTY_FILE = "That file is empty. Choose the photo again, or pick a different one."
UNSUPPORTED_TYPE = "We can't read that type of file. Use a JPG, PNG, WEBP or HEIC photo."
FILE_TOO_LARGE = "That photo is over 15 MB. Choose a smaller one, or take a screenshot of it and upload that."
UNREADABLE_PHOTO = "We couldn't open that photo, so it may be damaged. Try another photo, or take a screenshot of it and upload that."
UPLOADS_UNAVAILABLE = "Scanning is unavailable right now. This is a problem on our side, not your photo. Please try again later."
PHOTO_NOT_SAVED = "We couldn't save your photo. This is a problem on our side, not your photo. Please try again in a few minutes."
ANALYSIS_NOT_FINISHED = "Your photo was saved, but we couldn't finish analyzing it. This is a problem on our side. Please scan it again in a few minutes."

FOOD_SERVICE_DOWN = "Your photo was saved, but food recognition isn't working right now. This is a problem on our side. Please scan it again in a few minutes."
FOOD_RESULT_UNREADABLE = "Your photo was saved, but something went wrong while naming the foods. Please scan it again."
FOOD_REFUSED = "We couldn't analyze this photo. Try one that shows only your meal."
FOOD_UNCLEAR = "We couldn't tell which foods are in this photo. Try a closer, well-lit photo taken from slightly above."

_FOOD_ERRORS = {
    "model_refusal": FOOD_REFUSED,
    "invalid_response": FOOD_RESULT_UNREADABLE,
    "response_truncated": FOOD_RESULT_UNREADABLE,
    "decode_failed": UNREADABLE_PHOTO,
}


def food_analysis_message(visible_foods: dict[str, Any]) -> str | None:
    """Why an accepted photo has no foods, or None when it has some."""
    if visible_foods.get("result") == "identified":
        return None
    error = visible_foods.get("analysis_error")
    if error:
        return _FOOD_ERRORS.get(error, FOOD_SERVICE_DOWN)
    reasons = visible_foods.get("uncertainties") or []
    if reasons:
        return f"{FOOD_UNCLEAR} What made it hard: {str(reasons[0])[:160].rstrip('. ')}."
    return FOOD_UNCLEAR
