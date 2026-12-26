"""The blur check must judge the photo, not the camera's megapixel count."""

from __future__ import annotations

import io

import cv2
import numpy as np
from PIL import Image, ImageFilter

from graph.builder import MAX_EDGE
from image_quality import BLUR_LAPLACIAN_MIN, BLUR_MAX_EDGE, analyze_image_quality


def _large_photo() -> Image.Image:
    """A 16 MP image that is sharp when viewed, but soft pixel by pixel."""
    detail = np.random.default_rng(0).integers(90, 170, (408, 616), dtype=np.uint8)
    return Image.fromarray(detail).resize((4928, 3264), Image.Resampling.BICUBIC)


def _blur(img: Image.Image) -> dict:
    buf = io.BytesIO()
    img.convert("RGB").save(buf, format="JPEG", quality=90)
    return analyze_image_quality(buf.getvalue())["blur"]


def test_sharp_high_resolution_photo_is_not_blurry():
    photo = _large_photo()
    # Guard: measured at full size, this image would fail.
    assert cv2.Laplacian(np.asarray(photo), cv2.CV_64F).var() < BLUR_LAPLACIAN_MIN
    assert _blur(photo)["issue"] is False


def test_genuinely_blurry_high_resolution_photo_is_still_rejected():
    assert _blur(_large_photo().filter(ImageFilter.GaussianBlur(15)))["issue"] is True


def test_blur_is_measured_at_the_size_the_model_sees():
    assert BLUR_MAX_EDGE == MAX_EDGE
