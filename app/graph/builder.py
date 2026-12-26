from __future__ import annotations

import base64
import io
import time
from functools import lru_cache
from typing import Any

from langgraph.graph import END, START, StateGraph
from PIL import Image

from graph.nodes import image_quality_node, visual_understanding_node
from graph.state import MealAnalysisState
from quality_decision import evaluate_quality

try:
    import pillow_heif

    pillow_heif.register_heif_opener()
except ImportError:
    pass

# Longest edge (px) we send to the model. The standard vision tier is ~1568px;
# quality assessment doesn't need more, and downscaling caps image-token cost.
MAX_EDGE = 1568

# Which assembly of stages the graph currently represents. Recorded on
# analysis_runs so runs from different graph shapes stay comparable.
# Bump when a node or edge is added, removed or reordered.
# deploy/remote-deploy.sh checks for this exact value.
PIPELINE_VERSION = "m2-nutrition"


@lru_cache(maxsize=1)
def build_meal_analysis_graph():
    """Compile the image-analysis graph once and reuse it.

    A single image-quality node for now; future stages (food identification,
    portion sizing, calorie/macro estimation) become additional nodes and edges
    on this same graph.
    """
    builder = StateGraph(MealAnalysisState)
    builder.add_node("image_quality", image_quality_node)
    builder.add_edge(START, "image_quality")
    builder.add_edge("image_quality", END)
    return builder.compile()


# Kept for callers that only need the quality graph API.
build_image_quality_graph = build_meal_analysis_graph


def _to_jpeg_b64(content: bytes) -> str:
    """Decode any supported upload (incl. HEIC) and re-encode as a downscaled
    JPEG, so the model always receives a supported, reasonably-sized image."""
    with Image.open(io.BytesIO(content)) as img:
        img = img.convert("RGB")
        img.thumbnail((MAX_EDGE, MAX_EDGE))
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=85)
    return base64.standard_b64encode(buf.getvalue()).decode("ascii")


def run_image_quality_graph(content: bytes) -> dict[str, Any]:
    """Run the graph on raw image bytes and return the detected_issues payload.

    Returns an ``analysis_error`` payload (never raises) if the image can't be
    decoded, so callers can persist the result unconditionally.
    """
    try:
        image_b64 = _to_jpeg_b64(content)
    except Exception as exc:
        return {"analysis_error": f"decode_failed: {exc}"}

    result = build_meal_analysis_graph().invoke(
        {"image_b64": image_b64, "media_type": "image/jpeg"}
    )
    return result.get("detected_issues", {"analysis_error": "no_result"})


def build_quality_context(vision: dict[str, Any]) -> dict[str, Any]:
    """Distil the photo limitations later stages need.

    Each signal keeps its value, confidence and severity (portion_difficulty
    has reasons instead of severity). The gate's food detection fields never
    appear: they decided routing, and are not evidence for a food label.
    OpenCV checks are absent because any tripped check rejects the photo
    before this runs.
    """
    context: dict[str, Any] = {}
    paths = {
        "plate_visible": ("visibility", "plate_visible"),
        "cropped_food": ("visibility", "cropped_food"),
        "bad_angle": ("geometry", "bad_angle"),
        "depth_unclear": ("geometry", "depth_unclear"),
        "food_overlap_level": ("occlusion", "food_overlap_level"),
        "sauce_hiding_food": ("occlusion", "sauce_hiding_food"),
        "portion_difficulty": ("portion_estimation", "portion_difficulty"),
    }
    for name, (section, key) in paths.items():
        signal = vision.get(section, {}).get(key) if isinstance(vision, dict) else None
        if isinstance(signal, dict) and "value" in signal:
            context[name] = dict(signal)
    action = vision.get("recommended_action") if isinstance(vision, dict) else None
    if action:
        context["recommended_action"] = action
    return context


def food_identification_context(context: dict[str, Any]) -> dict[str, Any]:
    """What M1 sees. Portion difficulty is stored for M2; M1 only names foods."""
    return {key: value for key, value in context.items() if key != "portion_difficulty"}


def _elapsed_ms(started: float) -> int:
    return int((time.perf_counter() - started) * 1000)


def run_meal_analysis_graph(content: bytes, technical_quality: dict[str, Any]) -> dict[str, Any]:
    """Normalize once, then run quality and conditionally visible-foods.

    ``latency_ms`` times each model call on its own. ``image_b64`` is the photo
    as the models saw it, handed on to the nutrition stage.
    """
    try:
        image_b64 = _to_jpeg_b64(content)
    except Exception:
        error = {"analysis_error": "decode_failed"}
        return {"vision_quality": error, "visible_foods": error, "quality_context": None}
    started = time.perf_counter()
    result = build_meal_analysis_graph().invoke({"image_b64": image_b64, "media_type": "image/jpeg"})
    latency = {"vision_quality": _elapsed_ms(started)}
    vision = result.get("detected_issues", {"analysis_error": "no_result"})
    decision = evaluate_quality({"technical": technical_quality, "vision": vision})
    if not decision.accepted:
        return {"vision_quality": vision, "visible_foods": {"reason": "photo_rejected"}, "quality_context": None, "latency_ms": latency}
    context = build_quality_context(vision)
    started = time.perf_counter()
    visible = visual_understanding_node({"image_b64": image_b64, "media_type": "image/jpeg", "quality_context": food_identification_context(context)}).get("visible_foods", {"analysis_error": "no_result"})
    latency["visible_foods"] = _elapsed_ms(started)
    return {"vision_quality": vision, "visible_foods": visible, "quality_context": context,
            "latency_ms": latency, "image_b64": image_b64}
