"""Platform and export presets."""
from __future__ import annotations

RESOLUTIONS = {"720p": 720, "1080p": 1080, "2k": 1440, "4k": 2160}
FPS_OPTIONS = [24, 25, 30, 50, 60]
CONTAINERS = ["mp4", "mov", "avi", "mkv", "webm"]

ASPECTS = {"16:9": (16, 9), "9:16": (9, 16), "1:1": (1, 1), "4:5": (4, 5)}

PLATFORMS = {
    "youtube": {"label": "YouTube", "aspect": "16:9", "max_duration": None, "fps": 30, "container": "mp4", "subtitle_pos": "bottom"},
    "youtube_shorts": {"label": "YouTube Shorts", "aspect": "9:16", "max_duration": 180, "fps": 30, "container": "mp4", "subtitle_pos": "bottom"},
    "instagram_reels": {"label": "Instagram Reels", "aspect": "9:16", "max_duration": 180, "fps": 30, "container": "mp4", "subtitle_pos": "bottom"},
    "facebook_reels": {"label": "Facebook Reels", "aspect": "9:16", "max_duration": 90, "fps": 30, "container": "mp4", "subtitle_pos": "bottom"},
    "facebook_feed": {"label": "Facebook Feed", "aspect": "4:5", "max_duration": None, "fps": 30, "container": "mp4", "subtitle_pos": "bottom"},
    "facebook_feed_square": {"label": "Facebook Feed (1:1)", "aspect": "1:1", "max_duration": None, "fps": 30, "container": "mp4", "subtitle_pos": "bottom"},
    "instagram_feed": {"label": "Instagram Feed (1:1)", "aspect": "1:1", "max_duration": 60, "fps": 30, "container": "mp4", "subtitle_pos": "bottom"},
    "instagram_feed_portrait": {"label": "Instagram Feed (4:5)", "aspect": "4:5", "max_duration": 60, "fps": 30, "container": "mp4", "subtitle_pos": "bottom"},
    "tiktok": {"label": "TikTok", "aspect": "9:16", "max_duration": 600, "fps": 30, "container": "mp4", "subtitle_pos": "bottom"},
    "whatsapp_status": {"label": "WhatsApp Status", "aspect": "9:16", "max_duration": 60, "fps": 30, "container": "mp4", "subtitle_pos": "bottom"},
}


def dims(aspect: str, short_side: int) -> tuple[int, int]:
    """Frame size for an aspect ratio where the *shorter* side equals the requested resolution (1080p → 1080 wide for 9:16)."""
    aw, ah = ASPECTS.get(aspect, (16, 9))
    if aw >= ah:
        h = short_side
        w = int(round(h * aw / ah / 2)) * 2
    else:
        w = short_side
        h = int(round(w * ah / aw / 2)) * 2
    return w, h
