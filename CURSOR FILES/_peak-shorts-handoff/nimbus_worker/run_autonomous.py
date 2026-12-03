#!/usr/bin/env python3
"""Nimbus Peak Shorts producer loop — autonomous hunt/render/publish.

Runs on the always-on shorts machine (not Vercel). Claims jobs from Nimbus,
runs the existing pipeline for one Madrid slot, syncs upload_queue, marks done.

Env:
  PEAK_SHORTS_WORKER_SECRET
  NIMBUS_JOBS_URL=https://nimbus-ops.vercel.app/api/admin/peak-shorts/jobs
  NIMBUS_QUEUE_URL=https://nimbus-ops.vercel.app/api/admin/peak-shorts/queue
  NIMBUS_ASSET_BASE_URL=  (optional HTTPS CDN prefix for MP4s)

This script shells to make.py / upload.py when available; if the full
clip hunt isn't wired on this host yet, it still claims/completes with a
clear fail message so the desk shows producer health.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SYNC = ROOT / "nimbus_worker" / "sync_queue_to_nimbus.py"


def _request(url: str, secret: str, payload: dict | None = None) -> dict:
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    method = "GET" if payload is None else "POST"
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {secret}",
            "Content-Type": "application/json",
            "User-Agent": "peak-shorts-nimbus-producer/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=120) as response:
        return json.loads(response.read().decode("utf-8"))


def claim(jobs_url: str, secret: str) -> dict | None:
    result = _request(jobs_url, secret, {"action": "claim"})
    job = result.get("job")
    return job if isinstance(job, dict) else None


def complete(jobs_url: str, secret: str, job_id: str, ok: bool, error: str | None = None) -> None:
    action = "complete" if ok else "fail"
    body: dict = {"action": action, "jobId": job_id}
    if error:
        body["error"] = error
    _request(jobs_url, secret, body)


def sync_queue(secret: str) -> None:
    env = os.environ.copy()
    env["PEAK_SHORTS_WORKER_SECRET"] = secret
    subprocess.run([sys.executable, str(SYNC)], cwd=str(ROOT), env=env, check=False)


def produce_one(job: dict) -> None:
    """Run one slot through the local pipeline when tools exist."""
    publish_at = job.get("publishAt") or ""
    slot = job.get("slotLocal") or ""
    py = ROOT / ".venv" / "bin" / "python"
    python = str(py) if py.exists() else sys.executable
    make_py = ROOT / "make.py"
    upload_py = ROOT / "upload.py"

    # Prefer a small set of ranking categories that exist in series/ranking.
    ranking_dir = ROOT / "series" / "ranking"
    categories = sorted(p.stem for p in ranking_dir.glob("*.json") if p.is_file())
    if not categories:
        raise RuntimeError("No series/ranking/*.json categories on producer.")

    # Deterministic pick from job id so retries stay stable.
    job_id = str(job.get("id") or "x")
    idx = sum(ord(ch) for ch in job_id) % len(categories)
    category = categories[idx]

    if not make_py.exists():
        raise RuntimeError("make.py missing — install handoff on producer host.")

    # Render (clips must already be on disk for that category JSON).
    subprocess.run(
        [python, str(make_py), "--ranking", category, "--style", "aura_v1", "--leave-1-empty"],
        cwd=str(ROOT),
        check=True,
    )

    out_mp4 = ROOT / "out" / f"ranking_{category}.mp4"
    out_json = ROOT / "out" / f"ranking_{category}.json"
    if not out_mp4.is_file():
        raise RuntimeError(f"Render missing: {out_mp4}")

    if upload_py.exists() and publish_at:
        subprocess.run(
            [
                python,
                str(upload_py),
                "--file",
                str(out_mp4),
                "--sidecar",
                str(out_json),
                "--publish-at",
                publish_at,
                "--confirm",
            ],
            cwd=str(ROOT),
            check=True,
        )
    print(f"Produced {category} for slot {slot} publishAt={publish_at}")


def main() -> int:
    secret = os.environ.get("PEAK_SHORTS_WORKER_SECRET", "").strip()
    jobs_url = os.environ.get(
        "NIMBUS_JOBS_URL",
        "https://nimbus-ops.vercel.app/api/admin/peak-shorts/jobs",
    ).strip()
    if not secret:
        print("PEAK_SHORTS_WORKER_SECRET required", file=sys.stderr)
        return 2

    loop = "--loop" in sys.argv
    while True:
        try:
            job = claim(jobs_url, secret)
            if not job:
                if not loop:
                    print("No queued jobs.")
                    return 0
                time.sleep(45)
                continue
            job_id = str(job["id"])
            print(f"Claimed {job_id} slot={job.get('slotLocal')}")
            try:
                produce_one(job)
                sync_queue(secret)
                complete(jobs_url, secret, job_id, True)
            except Exception as exc:  # noqa: BLE001 — surface to Nimbus desk
                complete(jobs_url, secret, job_id, False, str(exc)[:500])
                print(f"Failed {job_id}: {exc}", file=sys.stderr)
        except urllib.error.HTTPError as exc:
            print(f"HTTP {exc.code}: {exc.read().decode('utf-8', errors='replace')}", file=sys.stderr)
            if not loop:
                return 1
            time.sleep(60)
        except Exception as exc:  # noqa: BLE001
            print(f"Producer error: {exc}", file=sys.stderr)
            if not loop:
                return 1
            time.sleep(60)

        if not loop:
            return 0


if __name__ == "__main__":
    raise SystemExit(main())
