"""Jellyfish is a generative, client-side widget: the bloom is drawn
deterministically from a seed, and every jelly's place, pulse and trailing
tentacles are a closed-form function of wall-clock time, so the server only
supplies the clock (and the local hour, which sets how strongly the light
shafts come down from the surface).
"""

from __future__ import annotations

import time
from typing import Any


def fetch(
    options: dict[str, Any], settings: dict[str, Any], *, ctx: dict[str, Any]
) -> dict[str, Any]:
    try:
        now = time.time()
        local = time.localtime(now)
        return {
            "now_min": int(now // 60),
            "hour": local.tm_hour + local.tm_min / 60.0,
        }
    except Exception:
        return {"now_min": 0, "hour": 12.0}
