#!/usr/bin/env python3
"""Stub uploader for YouTube Data API v3.

This script is intentionally not run by the pipeline. It is ready to use once
you have a Google Cloud OAuth desktop client and a finished video.

    python /workspace/shorts/upload.py --file out/video.mp4 --sidecar out/video.json

It will not start an upload unless --confirm is passed AND a client secret
file is present. Without those, it only validates inputs and prints the plan.

Required setup (do this later, when Daniel is ready to put the channel online):

  1. Go to https://console.cloud.google.com/ and create (or pick) a project.
  2. Enable "YouTube Data API v3" under APIs & Services > Library.
  3. Configure the OAuth consent screen (External is fine).
     Add the Google account that owns the YouTube channel as a test user
     while the app is in testing mode.
  4. APIs & Services > Credentials > Create credentials > OAuth client ID.
     Application type: Desktop app.
  5. Download the JSON and save it as:
        /workspace/shorts/secrets/client_secret.json
  6. Install the extra Python packages into the project venv:
        /workspace/shorts/.venv/bin/pip install google-api-python-client \\
            google-auth-oauthlib google-auth-httplib2
  7. First authorized run (on a machine with a browser, or with an
     out-of-band / remote-bind flow):
        python /workspace/shorts/upload.py --file out/foo.mp4 --sidecar out/foo.json --confirm
     A token is stored at /workspace/shorts/secrets/youtube_token.json
     and reused after that.
  8. Scheduled publish uses status.privacyStatus=private and status.publishAt
     as an RFC 3339 timestamp in UTC or with an offset, e.g.
        --publish-at 2026-11-12T16:00:00+01:00
     YouTube only accepts publishAt when the video is private.

OAuth scopes used: https://www.googleapis.com/auth/youtube.upload
Resumable uploads are used for anything larger than a few megabytes so a
flaky connection can resume.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV_PYTHON = ROOT / ".venv" / "bin" / "python"


def _ensure_venv() -> None:
    if not VENV_PYTHON.exists():
        return
    if Path(sys.executable).resolve() != VENV_PYTHON.resolve():
        os.execv(str(VENV_PYTHON), [str(VENV_PYTHON), *sys.argv])


_ensure_venv()

SECRETS_DIR = ROOT / "secrets"
CLIENT_SECRET = SECRETS_DIR / "client_secret.json"
TOKEN_PATH = SECRETS_DIR / "youtube_token_peak.json"  # new Peak Shorts channel (acunaintern); old Scroll Stories/odyssey token: youtube_token.json
UPLOADS_LOG = ROOT / "data" / "uploads.json"
EXPECTED_CHANNEL_ID = "UCEv9XZpSwJMffYutdIY8wsw"
EXPECTED_CHANNEL_NAME = "Peak Shorts"
SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"]
YOUTUBE_API_SERVICE = "youtube"
YOUTUBE_API_VERSION = "v3"
# Chunk size for resumable upload (64 MiB is a common default; 8 MiB is safer
# on flaky links).
CHUNK_SIZE = 8 * 1024 * 1024


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="Upload a finished Short via YouTube Data API v3 (opt-in)."
    )
    p.add_argument("--file", type=Path, required=True, help="Path to the .mp4")
    p.add_argument("--sidecar", type=Path, default=None, help="JSON sidecar from make.py")
    p.add_argument(
        "--privacy",
        default=None,
        choices=["private", "unlisted", "public"],
        help="Overrides the sidecar privacyStatus (default: private)",
    )
    p.add_argument(
        "--publish-at",
        default=None,
        help="RFC 3339 time to schedule the video. Forces privacy=private.",
    )
    p.add_argument(
        "--client-secret",
        type=Path,
        default=CLIENT_SECRET,
        help="OAuth desktop client secret JSON",
    )
    p.add_argument(
        "--token",
        type=Path,
        default=TOKEN_PATH,
        help="Where to store the user's OAuth token",
    )
    p.add_argument(
        "--confirm",
        action="store_true",
        help="Actually start the upload. Without this flag, only a dry run is done.",
    )
    return p.parse_args(argv)


def load_sidecar(path: Path | None, video: Path) -> dict:
    if path is None:
        guess = video.with_suffix(".json")
        path = guess if guess.exists() else None
    if path is None or not path.exists():
        return {
            "title": video.stem[:90] + " #Shorts",
            "description": "#shorts",
            "tags": ["shorts"],
            "categoryId": "24",
            "privacyStatus": "private",
            "madeForKids": False,
        }
    return json.loads(path.read_text("utf-8"))


def rfc3339(value: str) -> str:
    # Accept '2026-11-12T16:00:00+01:00' or '...Z'.
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    datetime.fromisoformat(text)  # validates
    return value.strip()


def _no_emdash(text: str) -> str:
    return (text or "").replace("—", "-").replace("–", "-")


def _tags_from_meta(meta: dict) -> list[str]:
    tags = list(meta.get("tags") or [])
    for h in meta.get("hashtags") or []:
        cleaned = str(h).lstrip("#").strip()
        if cleaned and cleaned not in tags and f"#{cleaned}" not in tags:
            tags.append(cleaned)
    # Unique, no empties, YouTube cap is 500 chars total.
    out = []
    for tag in tags:
        tag = _no_emdash(str(tag).lstrip("#").strip())
        if tag and tag not in out:
            out.append(tag)
    return out


def build_body(meta: dict, privacy: str, publish_at: str | None) -> dict:
    snippet = {
        "title": _no_emdash(meta.get("title") or "Short"),
        "description": _no_emdash(meta.get("description") or ""),
        "tags": _tags_from_meta(meta),
        "categoryId": str(meta.get("categoryId") or "24"),
    }
    status = {
        "privacyStatus": privacy,
        "selfDeclaredMadeForKids": bool(meta.get("madeForKids", False)),
    }
    if publish_at:
        status["privacyStatus"] = "private"
        status["publishAt"] = rfc3339(publish_at)
    return {"snippet": snippet, "status": status}


def get_youtube_service(client_secret: Path, token_path: Path):
    try:
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
    except ImportError as exc:
        raise SystemExit(
            "Missing YouTube API libraries. Install them with:\n"
            "  /workspace/shorts/.venv/bin/pip install "
            "google-api-python-client google-auth-oauthlib google-auth-httplib2\n"
            f"Original import error: {exc}"
        )

    creds = None
    if token_path.exists():
        creds = Credentials.from_authorized_user_file(str(token_path), SCOPES)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
        else:
            if not client_secret.exists():
                raise SystemExit(
                    f"No OAuth client secret at {client_secret}.\n"
                    "Create a Desktop OAuth client in Google Cloud and save the JSON there."
                )
            flow = InstalledAppFlow.from_client_secrets_file(str(client_secret), SCOPES)
            # Installed-app flow: opens a local browser (or prints a URL).
            creds = flow.run_local_server(port=0, prompt="consent")
        token_path.parent.mkdir(parents=True, exist_ok=True)
        token_path.write_text(creds.to_json(), "utf-8")
        os.chmod(token_path, 0o600)
    return build(YOUTUBE_API_SERVICE, YOUTUBE_API_VERSION, credentials=creds)


def resumable_upload(youtube, video: Path, body: dict) -> dict:
    from googleapiclient.http import MediaFileUpload

    media = MediaFileUpload(
        str(video),
        mimetype="video/mp4",
        chunksize=CHUNK_SIZE,
        resumable=True,
    )
    request = youtube.videos().insert(part="snippet,status", body=body, media_body=media)
    response = None
    while response is None:
        status, response = request.next_chunk()
        if status:
            pct = int(status.progress() * 100)
            print(f"  [upload] {pct}%")
    return response


def verify_channel(youtube) -> dict:
    """Confirm the authorized account is the Peak Shorts channel before any upload."""
    resp = youtube.channels().list(part="id,snippet", mine=True).execute()
    items = resp.get("items") or []
    if not items:
        raise SystemExit("channels.list returned no channel for this token. Aborting.")
    ch = items[0]
    ch_id = ch.get("id") or ""
    title = ((ch.get("snippet") or {}).get("title") or "").strip()
    print(f"  [upload] authorized channel: {title} / {ch_id}")
    if ch_id != EXPECTED_CHANNEL_ID:
        raise SystemExit(
            f"Refusing to upload: channel id is {ch_id}, expected {EXPECTED_CHANNEL_ID} (Peak Shorts)."
        )
    if EXPECTED_CHANNEL_NAME.lower() not in title.lower():
        raise SystemExit(
            f"Refusing to upload: channel title is {title!r}, expected {EXPECTED_CHANNEL_NAME!r}."
        )
    return {"id": ch_id, "title": title}


def log_upload(entry: dict) -> None:
    UPLOADS_LOG.parent.mkdir(parents=True, exist_ok=True)
    log = []
    if UPLOADS_LOG.exists():
        try:
            log = json.loads(UPLOADS_LOG.read_text("utf-8"))
            if not isinstance(log, list):
                log = []
        except json.JSONDecodeError:
            log = []
    log.append(entry)
    UPLOADS_LOG.write_text(json.dumps(log, indent=2) + "\n", "utf-8")
    print(f"  [upload] logged to {UPLOADS_LOG}")


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    video: Path = args.file
    if not video.exists():
        print(f"Video not found: {video}", file=sys.stderr)
        return 2
    meta = load_sidecar(args.sidecar, video)
    privacy = args.privacy or meta.get("privacyStatus") or "private"
    body = build_body(meta, privacy, args.publish_at)

    print("YouTube upload plan (not sent unless --confirm is set):")
    print(f"  file:       {video}  ({video.stat().st_size} bytes)")
    print(f"  title:      {body['snippet']['title']}")
    print(f"  privacy:    {body['status']['privacyStatus']}")
    print(f"  publishAt:  {body['status'].get('publishAt', '(immediate, once public/unlisted)')}")
    print(f"  tags:       {', '.join(body['snippet'].get('tags') or [])}")
    print(f"  client:     {args.client_secret}  exists={args.client_secret.exists()}")
    print(f"  token:      {args.token}  exists={args.token.exists()}")

    if not args.confirm:
        print("\nDry run only. Pass --confirm to start the resumable upload.")
        print("This stub will still refuse if client_secret.json is missing.")
        return 0

    if not args.client_secret.exists():
        print(
            f"Refusing to upload: no client secret at {args.client_secret}.",
            file=sys.stderr,
        )
        return 3

    youtube = get_youtube_service(args.client_secret, args.token)
    channel = verify_channel(youtube)
    print("[upload] starting resumable upload...")
    response = resumable_upload(youtube, video, body)
    video_id = response.get("id")
    watch = f"https://www.youtube.com/shorts/{video_id}" if video_id else ""
    studio = f"https://studio.youtube.com/video/{video_id}/edit" if video_id else ""
    print(f"[upload] done. video id: {video_id}")
    print(f"  {watch}")
    print(f"  {studio}")
    publish_at = body["status"].get("publishAt")
    log_upload(
        {
            "video_id": video_id,
            "title": body["snippet"]["title"],
            "privacy": body["status"]["privacyStatus"],
            "publishAt": publish_at,
            "file": str(video),
            "sidecar": str(args.sidecar) if args.sidecar else str(video.with_suffix(".json")),
            "channel_id": channel["id"],
            "channel_title": channel["title"],
            "url": watch,
            "studio_url": studio,
            "category": meta.get("category") or meta.get("id"),
            "uploaded_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        }
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
