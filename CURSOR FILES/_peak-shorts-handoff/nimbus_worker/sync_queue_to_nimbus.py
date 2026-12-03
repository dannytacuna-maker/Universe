#!/usr/bin/env python3
"""Push data/upload_queue.json to Nimbus Peak Shorts desk.

Usage (from /workspace/shorts or this handoff root):

  export NIMBUS_QUEUE_URL=https://nimbus-ops.vercel.app/api/admin/peak-shorts/queue
  export PEAK_SHORTS_WORKER_SECRET=...
  python nimbus_worker/sync_queue_to_nimbus.py

Optional: set asset_base_url so each item gets HTTPS assetUrl = base + basename(file)
  export NIMBUS_ASSET_BASE_URL=https://your-cdn.example/peak-shorts/
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
QUEUE_PATH = ROOT / "data" / "upload_queue.json"


def main() -> int:
    url = os.environ.get(
        "NIMBUS_QUEUE_URL",
        "https://nimbus-ops.vercel.app/api/admin/peak-shorts/queue",
    ).strip()
    secret = os.environ.get("PEAK_SHORTS_WORKER_SECRET", "").strip()
    if not secret:
        print("PEAK_SHORTS_WORKER_SECRET is required.", file=sys.stderr)
        return 2
    if not QUEUE_PATH.is_file():
        print(f"Missing {QUEUE_PATH}", file=sys.stderr)
        return 2

    payload = json.loads(QUEUE_PATH.read_text(encoding="utf-8"))
    if not isinstance(payload, dict) or not isinstance(payload.get("items"), list):
        print("upload_queue.json must be an object with an items array.", file=sys.stderr)
        return 2

    asset_base = os.environ.get("NIMBUS_ASSET_BASE_URL", "").strip().rstrip("/")
    if asset_base:
        for item in payload["items"]:
            if not isinstance(item, dict):
                continue
            if item.get("assetUrl"):
                continue
            file_path = item.get("file") or item.get("preview")
            if not file_path:
                continue
            name = Path(str(file_path)).name
            if name:
                item["assetUrl"] = f"{asset_base}/{name}"

    body = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {secret}",
            "Content-Type": "application/json",
            "User-Agent": "peak-shorts-nimbus-worker/1.0",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read().decode("utf-8", errors="replace")
            print(raw)
            return 0
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        print(f"HTTP {error.code}: {detail}", file=sys.stderr)
        return 1
    except urllib.error.URLError as error:
        print(f"Request failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
