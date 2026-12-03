# Peak Shorts worker → Nimbus queue sync

Nimbus is the control plane. The Python pipeline runs on a separate worker and POSTs `upload_queue.json` so **Waiting** stays live. Past `publishAt` times are reconciled to **Live** — they never appear as upcoming.

## Endpoint

`POST https://nimbus-ops.vercel.app/api/admin/peak-shorts/queue`

Header: `Authorization: Bearer $PEAK_SHORTS_WORKER_SECRET`  
Body: full `upload_queue.json` (must include `items` array).

**Required for drawer playback:** each Waiting item should include an HTTPS `assetUrl` pointing at the rendered `out/ranking_*.mp4` on Blob/CDN. Bundled sample paths are ignored in the product UI.

## Desk filters

- **Waiting** — future `publishAt`, or unfinished pipeline (draft / needs sound / approved)
- **Live** — YouTube channel uploads + reconciled past schedules

## Worker checklist

1. After `make.py` / `upload.py`, POST the queue.
2. Upload MP4s and set `assetUrl`.
3. Keep cadence `11:00 13:00 16:00 18:00 21:00` Europe/Madrid.
