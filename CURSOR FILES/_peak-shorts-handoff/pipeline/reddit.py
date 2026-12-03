"""Fetch story posts from Reddit public endpoints, with caching and fallbacks."""

from __future__ import annotations

import html as htmlmod
import json
import re
import time
import xml.etree.ElementTree as ET
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable
from urllib.parse import urlencode

import requests

from . import config

_SESSION: requests.Session | None = None
_LAST_REDDIT_CALL = 0.0

META_TITLE_RE = re.compile(
    r"(open forum|megathread|mod announcement|quarterly|weekly thread|"
    r"monthly thread|bot hunter|roundup|rules reminder|meta:|"
    r"welcome to r/|subreddit stats|daily discussion)",
    re.I,
)

BLOCKLIST_RE = re.compile(
    r"\b("
    r"nsfw|porn|onlyfans|sexual|incest|rape|molest|bestiality|"
    r"suicide|kill myself|self[- ]harm|cut myself|"
    r"gore|decapitat|murdered|shot him|stabbed|"
    r"underage|preteen|loli|"
    r"I was attacked|attacked by my|reported (it )?to the police"
    r")\b",
    re.I,
)

# Minors in sexual or exploitative contexts are filtered above; this catches
# a few more risky combinations without dropping every story that mentions a child.
RISKY_MINOR_RE = re.compile(
    r"\b(child|kid|niece|nephew|daughter|son|12[- ]year|13[- ]year|14[- ]year|"
    r"15[- ]year|16[- ]year|17[- ]year|minor)\b.{0,80}\b("
    r"sex|sexual|naked|nude|porn|abuse|molested"
    r")\b",
    re.I,
)

# Adult strangers "hanging out" with a child, etc. Wrong tone for this channel.
ODD_MINOR_RE = re.compile(
    r"(buying a kid|bought (a|the) (kid|child)|hung out.{0,40}\b(kid|child|boy|girl)\b|"
    r"kid riding.{0,80}(ice cream|hung out))",
    re.I,
)


@dataclass
class Post:
    id: str
    subreddit: str
    title: str
    selftext: str
    url: str
    nsfw: bool
    score: int | None
    source: str
    created_utc: float | None = None

    @property
    def short_id(self) -> str:
        pid = self.id
        if pid.startswith("t3_"):
            return pid[3:]
        return pid


def _session() -> requests.Session:
    global _SESSION
    if _SESSION is None:
        s = requests.Session()
        s.headers.update(
            {
                "User-Agent": config.USER_AGENT,
                "Accept": "application/json, application/atom+xml, application/xml, text/xml, */*",
                "Accept-Language": "en-US,en;q=0.9",
            }
        )
        _SESSION = s
    return _SESSION


def _pace_reddit() -> None:
    global _LAST_REDDIT_CALL
    wait = config.REDDIT_MIN_INTERVAL_SECONDS - (time.time() - _LAST_REDDIT_CALL)
    if wait > 0:
        time.sleep(wait)
    _LAST_REDDIT_CALL = time.time()


def _get(url: str, timeout: int = 20, pace: bool = True) -> requests.Response:
    if pace:
        _pace_reddit()
    resp = _session().get(url, timeout=timeout, allow_redirects=True)
    if resp.status_code == 429:
        retry = int(resp.headers.get("Retry-After", "20"))
        time.sleep(min(max(retry, 15), 60))
        if pace:
            _pace_reddit()
        resp = _session().get(url, timeout=timeout, allow_redirects=True)
    return resp


def _cache_path(kind: str, sub: str, sort: str) -> Path:
    safe = f"{kind}_{sub}_{sort}".replace("/", "_")
    return config.CACHE_DIR / f"{safe}"


def _read_cache(path: Path, max_age: float) -> str | None:
    if not path.exists():
        return None
    age = time.time() - path.stat().st_mtime
    if age > max_age:
        return None
    return path.read_text("utf-8")


def _write_cache(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, "utf-8")


def html_to_text(raw: str) -> str:
    text = htmlmod.unescape(raw or "")
    text = re.sub(r"(?is)<!--.*?-->", " ", text)
    text = re.sub(r"(?i)<br\s*/?>", "\n", text)
    text = re.sub(r"(?i)</p>", "\n\n", text)
    text = re.sub(r"(?i)</div>", "\n", text)
    text = re.sub(r"(?is)<[^>]+>", " ", text)
    text = htmlmod.unescape(text)
    text = re.sub(r"(?is)\n?\s*submitted by\s*/u/\S+.*", "", text)
    text = re.sub(r"\[link\]|\s*\[comments\]", "", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _normalize_id(pid: str) -> str:
    pid = (pid or "").strip()
    if "/comments/" in pid:
        m = re.search(r"/comments/([a-z0-9]+)/", pid, re.I)
        if m:
            return f"t3_{m.group(1)}"
    if pid.startswith("t3_"):
        return pid
    if re.fullmatch(r"[a-z0-9]+", pid, re.I):
        return f"t3_{pid}"
    return pid


def load_used_ids(path: Path | None = None) -> set[str]:
    path = path or config.USED_IDS_PATH
    if not path.exists():
        return set()
    try:
        data = json.loads(path.read_text("utf-8"))
    except json.JSONDecodeError:
        return set()
    if isinstance(data, dict):
        ids = data.get("ids", [])
    else:
        ids = data
    return {_normalize_id(str(x)) for x in ids}


def save_used_ids(ids: Iterable[str], path: Path | None = None) -> None:
    path = path or config.USED_IDS_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    unique = sorted({_normalize_id(str(x)) for x in ids})
    payload = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "ids": unique,
    }
    path.write_text(json.dumps(payload, indent=2), "utf-8")


def mark_used(post_id: str, path: Path | None = None) -> None:
    ids = load_used_ids(path)
    ids.add(_normalize_id(post_id))
    save_used_ids(ids, path)


def _is_meta(post: Post) -> bool:
    if META_TITLE_RE.search(post.title or ""):
        return True
    lowered = post.title.lower()
    if "forum" in lowered and "aita" in lowered:
        return True
    # Mod/program announcements rarely start with AITA/WIBTA/TIFU.
    if post.subreddit.lower() == "amitheasshole":
        if not re.search(r"\b(aita|aitah|wibta|wibtah)\b", post.title, re.I):
            if not re.search(r"\b(aita|aitah|wibta)\b", post.selftext[:400], re.I):
                return True
    return False


def _is_blocked_content(post: Post) -> bool:
    blob = f"{post.title}\n{post.selftext}"
    if post.nsfw:
        return True
    if BLOCKLIST_RE.search(blob):
        return True
    if RISKY_MINOR_RE.search(blob):
        return True
    if ODD_MINOR_RE.search(blob):
        return True
    return False


def is_usable(post: Post, used: set[str] | None = None) -> bool:
    if used and _normalize_id(post.id) in used:
        return False
    text = (post.selftext or "").strip()
    if post.nsfw:
        return False
    if len(text) < config.MIN_STORY_CHARS or len(text) > config.MAX_STORY_CHARS:
        return False
    if text in { "[deleted]", "[removed]", "" }:
        return False
    if _is_meta(post):
        return False
    if _is_blocked_content(post):
        return False
    return True


def _posts_from_listing(payload: dict, source: str) -> list[Post]:
    children = payload.get("data", {}).get("children", [])
    posts: list[Post] = []
    for child in children:
        data = child.get("data") or {}
        if data.get("stickied") or data.get("pinned"):
            # Still parse; is_usable will drop most meta stickies.
            pass
        selftext = data.get("selftext") or ""
        if data.get("is_self") is False and not selftext.strip():
            continue
        pid = _normalize_id(str(data.get("id") or data.get("name") or ""))
        sub = data.get("subreddit") or ""
        permalink = data.get("permalink") or ""
        url = data.get("url") or ""
        if permalink and permalink.startswith("/"):
            url = "https://www.reddit.com" + permalink
        posts.append(
            Post(
                id=pid,
                subreddit=sub,
                title=data.get("title") or "",
                selftext=selftext.strip(),
                url=url,
                nsfw=bool(data.get("over_18")),
                score=data.get("score"),
                source=source,
                created_utc=data.get("created_utc"),
            )
        )
    return posts


def _fetch_json(sub: str, sort: str = "hot", limit: int = 25, t: str | None = None) -> list[Post] | None:
    params = {"limit": str(limit), "raw_json": "1"}
    if sort == "top":
        params["t"] = t or "week"
    url = config.REDDIT_JSON_URL.format(sub=sub, sort=sort) + "?" + urlencode(params)
    cache = _cache_path("json", sub, f"{sort}_{params.get('t', 'now')}").with_suffix(".json")
    cached = _read_cache(cache, config.FEED_CACHE_SECONDS)
    if cached:
        try:
            return _posts_from_listing(json.loads(cached), "reddit-json-cache")
        except json.JSONDecodeError:
            pass
    try:
        resp = _get(url)
    except requests.RequestException as exc:
        print(f"  [reddit] JSON request failed for r/{sub}: {exc}")
        return None
    ctype = resp.headers.get("content-type", "")
    if resp.status_code != 200 or "json" not in ctype:
        print(f"  [reddit] JSON {resp.status_code} for r/{sub}/{sort}")
        return None
    try:
        payload = resp.json()
    except ValueError:
        return None
    _write_cache(cache, resp.text)
    return _posts_from_listing(payload, "reddit-json")


def _parse_rss(xml_text: str, default_sub: str, source: str) -> list[Post]:
    root = ET.fromstring(xml_text)
    posts: list[Post] = []
    for entry in root:
        if not entry.tag.endswith("entry"):
            continue
        title = ""
        eid = ""
        link = ""
        content = ""
        published = None
        sub = default_sub
        nsfw = False
        for child in entry:
            tag = child.tag.rsplit("}", 1)[-1]
            if tag == "title":
                title = child.text or ""
            elif tag == "id":
                eid = child.text or ""
            elif tag == "link":
                link = child.attrib.get("href") or link
            elif tag == "content":
                content = child.text or ""
            elif tag == "published":
                published = child.text
            elif tag == "category":
                label = child.attrib.get("label") or ""
                term = child.attrib.get("term") or ""
                if label.startswith("r/"):
                    sub = label[2:]
                elif term and term.lower() not in {"nsfw", "spoiler"}:
                    # reddit uses term=subreddit name
                    if term.lower() not in {default_sub.lower()} and " " not in term:
                        # keep default unless it looks like the subreddit
                        if re.fullmatch(r"[A-Za-z0-9_]+", term):
                            sub = term
                if term.lower() == "nsfw" or "nsfw" in label.lower():
                    nsfw = True
        selftext = html_to_text(content)
        created = None
        if published:
            try:
                created = datetime.fromisoformat(published.replace("Z", "+00:00")).timestamp()
            except ValueError:
                created = None
        posts.append(
            Post(
                id=_normalize_id(eid or link),
                subreddit=sub,
                title=title,
                selftext=selftext,
                url=link,
                nsfw=nsfw,
                score=None,
                source=source,
                created_utc=created,
            )
        )
    return posts


def _fetch_rss(sub: str, sort: str = "hot", limit: int = 25, t: str | None = None) -> list[Post] | None:
    params = {"limit": str(limit)}
    if sort == "top":
        params["t"] = t or "week"
    url = config.REDDIT_RSS_URL.format(sub=sub, sort=sort) + "?" + urlencode(params)
    cache = _cache_path("rss", sub, f"{sort}_{params.get('t', 'now')}").with_suffix(".rss")
    # Also accept the simpler cache name used for a preseeded feed.
    alt = config.CACHE_DIR / f"rss_{sub}_{sort}.rss"
    cached = _read_cache(cache, config.FEED_CACHE_SECONDS) or _read_cache(alt, config.FEED_CACHE_SECONDS)
    if cached:
        try:
            return _parse_rss(cached, sub, "reddit-rss-cache")
        except ET.ParseError:
            pass
    try:
        resp = _get(url)
    except requests.RequestException as exc:
        print(f"  [reddit] RSS request failed for r/{sub}: {exc}")
        return None
    if resp.status_code != 200:
        print(f"  [reddit] RSS {resp.status_code} for r/{sub}/{sort}")
        return None
    text = resp.text or ""
    if "<entry" not in text and "<item" not in text:
        print(f"  [reddit] RSS empty/non-feed for r/{sub}/{sort}")
        return None
    _write_cache(cache, text)
    try:
        return _parse_rss(text, sub, "reddit-rss")
    except ET.ParseError as exc:
        print(f"  [reddit] RSS parse error for r/{sub}: {exc}")
        return None


def _posts_from_arctic(items: list[dict]) -> list[Post]:
    posts: list[Post] = []
    for data in items:
        selftext = (data.get("selftext") or "").strip()
        permalink = data.get("permalink") or ""
        url = data.get("url") or ""
        if permalink and permalink.startswith("/"):
            url = "https://www.reddit.com" + permalink
        posts.append(
            Post(
                id=_normalize_id(str(data.get("id") or data.get("name") or "")),
                subreddit=data.get("subreddit") or "",
                title=data.get("title") or "",
                selftext=selftext,
                url=url,
                nsfw=bool(data.get("over_18")),
                score=data.get("score"),
                source="arctic-shift",
                created_utc=data.get("created_utc"),
            )
        )
    return posts


def _fetch_arctic(sub: str, limit: int = 50) -> list[Post] | None:
    """Fallback archive of Reddit posts when official endpoints are blocked."""
    cache = _cache_path("arctic", sub, "recent").with_suffix(".json")
    cached = _read_cache(cache, config.FEED_CACHE_SECONDS)
    if cached:
        try:
            payload = json.loads(cached)
            return _posts_from_arctic(payload.get("data") or [])
        except json.JSONDecodeError:
            pass
    params = {
        "subreddit": sub,
        "limit": str(limit),
        "sort": "desc",
        "fields": "id,name,title,selftext,over_18,score,subreddit,created_utc,permalink,url,stickied",
    }
    url = config.ARCTIC_SHIFT_URL + "?" + urlencode(params)
    try:
        # Do not count this against the Reddit rate limiter.
        resp = _session().get(url, timeout=30)
    except requests.RequestException as exc:
        print(f"  [reddit] Arctic Shift failed for r/{sub}: {exc}")
        return None
    if resp.status_code != 200:
        print(f"  [reddit] Arctic Shift {resp.status_code} for r/{sub}")
        return None
    try:
        payload = resp.json()
    except ValueError:
        return None
    items = payload.get("data") or []
    if not items:
        return None
    _write_cache(cache, resp.text)
    return _posts_from_arctic(items)


def fetch_subreddit(sub: str, sort: str = "hot") -> list[Post]:
    posts = _fetch_json(sub, sort=sort)
    if posts:
        return posts
    posts = _fetch_rss(sub, sort=sort)
    if posts:
        return posts
    posts = _fetch_arctic(sub)
    return posts or []


def fetch_candidate_posts(
    used: set[str] | None = None,
    subreddits: list[str] | None = None,
    needed: int = 8,
) -> list[Post]:
    """Collect usable, unused stories from the configured subreddits."""
    used = used if used is not None else load_used_ids()
    subs = subreddits or list(config.SUBREDDITS)
    found: list[Post] = []
    seen: set[str] = set()

    def absorb(batch: list[Post]) -> None:
        for post in batch:
            pid = _normalize_id(post.id)
            if not pid or pid in seen:
                continue
            seen.add(pid)
            if is_usable(post, used):
                found.append(post)

    # Prefer cached official feeds first so we do not burn the rate limit.
    for sub in subs:
        if len(found) >= needed:
            break
        # Check caches without hitting the network by calling fetch which
        # reads cache first.
        batch = fetch_subreddit(sub, sort="hot")
        print(f"  [reddit] r/{sub}: {len(batch)} raw posts")
        absorb(batch)

    # If we still need more, try the archive fallback for remaining subs.
    if len(found) < needed:
        for sub in subs:
            if len(found) >= needed:
                break
            batch = _fetch_arctic(sub) or []
            absorb(batch)

    # Prefer mid-length stories: they condense into a coherent 50s script.
    def _rank(p: Post) -> tuple:
        n = len(p.selftext)
        if 800 <= n <= 2200:
            dist = 0
        else:
            dist = min(abs(n - 800), abs(n - 2200))
        return (dist, -(p.score or 0), -min(n, 3000))

    found.sort(key=_rank)
    return found


def post_to_dict(post: Post) -> dict:
    return asdict(post)
