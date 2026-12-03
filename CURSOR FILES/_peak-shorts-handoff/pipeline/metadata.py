"""Title, description and hashtags for each Short, written as a JSON sidecar."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path

from .background import BackgroundClip
from .reddit import Post
from .script import Script
from .tts import VoiceTrack

SUB_HASHTAGS = {
    "amitheasshole": ["#AITA", "#AITAstories", "#RedditAITA"],
    "tifu": ["#TIFU", "#IMessedUp", "#RedditStories"],
    "pettyrevenge": ["#PettyRevenge", "#RevengeStories", "#Karma"],
    "maliciouscompliance": ["#MaliciousCompliance", "#WorkStories", "#Karma"],
    "trueoffmychest": ["#TrueOffMyChest", "#OffMyChest", "#RedditStories"],
}

COMMON_TAGS = [
    "#shorts",
    "#youtubeshorts",
    "#redditstories",
    "#storytime",
    "#fyp",
]


_DANGLING = {"with", "at", "for", "to", "the", "a", "an", "and", "or", "my", "me", "in", "on", "of"}


def _trim_words(words: list[str], max_words: int) -> str:
    cut = list(words[:max_words])
    while cut and cut[-1].lower().strip(".,!?") in _DANGLING:
        cut.pop()
    return " ".join(cut)


def _hook_title(script: Script, post: Post) -> str:
    hook = script.hook.rstrip(".")
    hook = re.sub(
        r"^(They said I was the villain for\s+)",
        "They called me the villain for ",
        hook,
        flags=re.I,
    )
    title = hook.strip()
    if len(title) < 12:
        title = re.sub(
            r"^\s*(AITAH?|WIBTAH?|TIFU)\s*[:\-–,]?\s*",
            "",
            post.title,
            flags=re.I,
        ).strip()
    m = re.match(r"^(They called me the villain)(?: for (.+))?$", title, re.I)
    if m:
        rest = (m.group(2) or "").strip()
        if rest:
            reason = _trim_words(rest.split(), 6)
            title = f"{m.group(1)} for {reason}" if reason else m.group(1)
        else:
            title = m.group(1)
    else:
        title = _trim_words(title.split(), 10) or title
    suffix = " #Shorts"
    limit = 100 - len(suffix)
    if len(title) > limit:
        title = title[:limit].rsplit(" ", 1)[0]
        title = _trim_words(title.split(), 20) or title
    title = title.rstrip(" .")
    if "#shorts" not in title.lower():
        title = title + suffix
    return title[:100]


def _description(post: Post, script: Script, bg: BackgroundClip, voice: VoiceTrack) -> str:
    lines = [
        script.hook,
        "",
        "A dramatized retelling of a public story, rewritten and narrated for Shorts. "
        "Names and identifying details have been changed.",
        "",
        " ".join(COMMON_TAGS + SUB_HASHTAGS.get(post.subreddit.lower(), ["#RedditStories"])),
        "",
        f"Voice: {voice.voice} ({voice.engine})",
        f"Background: {bg.source}",
        f"Background license: {bg.license}",
        "",
        "This video does not use Minecraft, Subway Surfers, or other copyrighted gameplay.",
    ]
    return "\n".join(lines)


def _tags(post: Post) -> list[str]:
    tags = [
        "shorts",
        "reddit stories",
        "storytime",
        "ai narration",
        post.subreddit,
    ]
    extra = SUB_HASHTAGS.get(post.subreddit.lower(), [])
    tags.extend(t.lstrip("#") for t in extra)
    # YouTube tag limit is 500 chars total; we are well under.
    return tags


def write_sidecar(
    dest: Path,
    post: Post,
    script: Script,
    voice: VoiceTrack,
    background: BackgroundClip,
    render_info: dict,
    music_source: str | None,
    music_license: str | None,
    video_path: Path,
) -> Path:
    payload = {
        "video": str(video_path),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "title": _hook_title(script, post),
        "description": _description(post, script, background, voice),
        "hashtags": COMMON_TAGS + SUB_HASHTAGS.get(post.subreddit.lower(), []),
        "tags": _tags(post),
        "categoryId": "24",  # Entertainment
        "privacyStatus": "private",
        "madeForKids": False,
        "notifySubscribers": False,
        "source": {
            "post_id": post.id,
            "subreddit": post.subreddit,
            "url": post.url,
            "fetch_source": post.source,
            "original_title": post.title,
        },
        "script": {
            "text": script.text,
            "hook": script.hook,
            "word_count": script.word_count,
            "method": script.method,
            "anonymized_names": script.anonymized_names,
        },
        "voice": {
            "engine": voice.engine,
            "voice": voice.voice,
            "rate": voice.rate,
            "duration": voice.duration,
            "word_timings": len(voice.words),
        },
        "background": {
            "path": str(background.path),
            "style": background.style,
            "seed": background.seed,
            "source": background.source,
            "license": background.license,
        },
        "music": {
            "used": bool(music_source),
            "source": music_source,
            "license": music_license,
        },
        "render": render_info,
    }
    dest.write_text(json.dumps(payload, indent=2), "utf-8")
    return dest
