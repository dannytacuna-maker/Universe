# Peak Shorts handoff for Nimbus

Secret-free snapshot of the existing Python pipeline, data, format spec, and sample renders, so Cursor can build the Peak Shorts section of Nimbus (nimbus-ops.vercel.app) and start automating videos on a schedule.

This bundle does not contain OAuth client secrets, refresh tokens, access tokens, or passwords. Put the new Web client secret in Vercel env only. Never paste it into chat.

Source machine paths in the code still say `/workspace/shorts`. Remap those, or keep the same layout on the render worker.

## 1. Channel

- Name: Peak Shorts
- Handle: @PeakShortsRanked
- Channel ID: `UCEv9XZpSwJMffYutdIY8wsw`
- Google account that owns the channel: acunaintern@gmail.com
- Time zone: Europe/Madrid

Never touch Daniel's personal channel @danielacuna3361, or the old channel `UCgp50c487-dAG6Kk1eBpLHw` (Scroll Stories). `upload.py` refuses to upload unless `channels.list(mine=true)` returns channel ID `UCEv9XZpSwJMffYutdIY8wsw` and a title containing "Peak Shorts".

## 2. Format (aura_v1)

Locked in `work/aura_study_nov21/PLAN.md` on 21 Nov 2026. Production style is `--style aura_v1`.

- 1080x1920, 30 fps, H.264 + AAC.
- Black header bar 324px tall, title starts at y=200 (below the Shorts top UI).
- Footage cover-cropped under the bar (default `frame_mode: cover`). Square or pillarboxed sources use `frame_mode: center_blur` (alias `square_blur`): the clip sits in the middle of 9:16 with a zoomed blurred copy filling the top and bottom.
- Left rank list shows slots 1 through 5 from the start. Labels fill in as each clip plays. Earlier labels stay dimmer.
- Labels are a short name or slang punchline plus one emoji, 1-3 words, not a literal description. In category JSON this is `punchline` + `emoji`. Optional `name` / `label_name` can name the subject (example: `{"name": "CJ", "emoji": "🔥"}` draws `#3 CJ 🔥`).
- Watermark: `@PeakShortsRanked` at y=1488 (above the bottom Shorts UI).
- Clip audio only. No music bed, no meme SFX, no vine boom, no hooks, no arrows, no punch zooms, no end card. Category JSON often still lists `"music": "monkeys-spinning-monkeys"` with `"music_volume": 0.0`. Sidecars may name that track even though it is not mixed in.
- Clip length: about 5-7 seconds with setup before the payoff (the daily production routine aims for 6-7s). Four clips usually land around 24-32s. Category files in this bundle set `"target_duration": [24, 32]` and `"hard_max_duration": 34`. Note: the aura_v1 code preset itself is 19-23s with a 25s hard max, but production categories override those numbers, and PLAN.md section 9 records Daniel asking for the longer window.

### Hidden #1 (default)

Standard since 21 Nov 2026: exactly 4 clips, numbered and played 5, 4, 3, 2. Slot 1 stays empty the whole video (the gold "1." number is visible, with no label). The video hard-cuts after #2. Goal: comments like "bro forgot to post #1."

`make.py --style aura_v1` auto-enables this when the category has 4 clips and no rank-1 clip. You can also pass `--leave-1-empty`, or set `"leave_one_empty": true` in the category JSON.

### shown_1 variant

To actually play a real #1 last, pass `--no-leave-1-empty`, or set `"leave_one_empty": false` and include a rank-1 clip. See `examples/categories/rockstar_theme_songs_shown_v1.json`. This is an A/B variant, not the default.

## 3. Gate

The daily production routine must not render or upload unless `work/aura_study_nov21/PLAN.md` contains the exact line:

```
FIRST VIDEO APPROVED
```

That line is present in this bundle (section at the end of PLAN.md). Daniel approved the first aura_v1 video at 08:30 Europe/Madrid on 21 Nov 2026. If the line is ever removed, only check live status and reconcile `data/uploads.json`. Do not render or upload.

## 4. Content rules

- Never use movie, TV, news, celebrity, record-label, or music-bed content.
- Never use close-up child faces.
- For GTA 6: never use official trailers, marketing, or leaks. Player gameplay and streamer footage only.
- Never reuse a clip already recorded in `data/ranking_used_clips.json` (check both `used_source_ids` and every `videos[].clips[].source_id`).
- No em-dashes (U+2014 or U+2013) in titles, descriptions, comments, or punchlines. `upload.py` and `ranking_render.py` strip them to a hyphen, and `tools/write_ranking_json.py` refuses to write a file that still contains them.
- Daniel accepted the residual risk for game footage, in-clip game soundtrack audio, streamer clips, NBA, and UFC.
- Skip a slot rather than use a weak or confusing clip. Clips should be 720p or better, show only the subject, and have no other editors' overlays, captions, webcams, arrows, logos, or REC marks, unless the streamer's reaction is itself the payoff (`cam_pip_required`).
- Do not run the same theme two days in a row. Current topic lane (23 Nov): GTA and Rockstar across all games, not only GTA 6 (GTA III, Vice City, San Andreas, IV, V, Red Dead, plus GTA 6 NPC / fails / glitches / animals).

## 5. End-to-end flow (real commands)

Run with the project venv. On the current machine that is `/workspace/shorts/.venv/bin/python`. Many tools also hardcode `/workspace/shorts/.venv/bin/yt-dlp`.

Category JSON lives at `series/ranking/<id>.json`. Clip files are paths relative to `series/ranking/` (for example `clips/gta_clips_aura_v1/yeeted.mp4`). This bundle includes the JSON definitions, not the raw clip media.

### 5.1 Hunt clips

Generic hunter (`tools/ranking_hunt.py`). YouTube Shorts search uses `sp=EgIYAQ%3D%3D`. It skips titles matching compilations, trailers, news, and also a broad list that includes `gta`, `nba`, and `ufc`, so do not use this tool as-is for the current GTA/Rockstar or sports lanes.

```bash
python tools/ranking_hunt.py search NAME QUERY
python tools/ranking_hunt.py search NAME QUERY --n=30
python tools/ranking_hunt.py search NAME QUERY --long          # ytsearch, not Shorts filter
python tools/ranking_hunt.py probe NAME id id...
```

Default filters in `filter_rows`: duration 7-58s, at least 20,000 views, not already in `ranking_used_clips.json`. Writes under `/workspace/shorts/work/ranking_batch/search/`.

Representative daily hunter for the current GTA/Rockstar lane (this is the script actually used on 1 Dec 2026). Narrower skip list (compilations, official trailers, leaks, marketing). Duration keepers: 8-180s.

```bash
python work/daily_dec01/search_clips.py
```

Queries and the skip regex are in that file. Results go to `work/daily_dec01/search/` (not included here).

### 5.2 Download keepers

```bash
python tools/ranking_download.py DEST_DIR VIDEOID:slug [VIDEOID:slug...]
```

Example:

```bash
python tools/ranking_download.py series/ranking/clips/gta_clips_aura_v1 OeUUTqtyvkA:yeeted
```

yt-dlp flags used: `-f 'bv*[height<=1080]+ba/b[height<=1080]/b'`, `--merge-output-format mp4`, `--write-info-json`, `--no-playlist`, `--js-runtimes node`. Retries once with `--extractor-args youtube:player_client=android,web`.

### 5.3 Write the category JSON

There is no CLI entry point that builds a full category from scratch (`tools/write_ranking_json.py` is a helper whose `__main__` is a no-op). Author `series/ranking/<id>.json` by hand (copy an example in `examples/categories/`). The helper can attach yt-dlp `*.info.json` metadata to each clip's `source` object and will reject em-dashes.

Three highlighted examples are in `examples/categories/`:

- `gta_loading_screens_aura_v1.json`: hidden #1, `frame_mode: center_blur`
- `gta_clips_aura_v1.json`: hidden #1, `frame_mode: center_blur`
- `rockstar_theme_songs_shown_v1.json`: shown_1 (`leave_one_empty: false`, ranks 5..1)

All 79 category definitions are under `series/ranking/*.json`.

### 5.4 Render

```bash
python make.py --ranking <id> --style aura_v1
python make.py --ranking <id> --style aura_v1 --leave-1-empty
python make.py --ranking <id> --style aura_v1 --no-leave-1-empty
python make.py --ranking <id> --style aura_v1 --suffix sample --out out --work work --preview-frames 4
```

`make.py --ranking` delegates to `pipeline/ranking_render.py`. Output:

- `out/ranking_<id>.mp4` (or `out/ranking_<id>_<suffix>.mp4`)
- `out/ranking_<id>.json` sidecar (title, description, hashtags, clip sources, duration)
- preview frames in `out/frames/`
- a copy of the finished mp4 + sidecar is also written to `archive/` (`config.publish_to_archive`)
- used clips are appended to `data/ranking_used_clips.json` as part of the render

### 5.5 QC

```bash
python tools/ranking_qc.py <name>
```

`<name>` is the part after `ranking_`. Example: `gta_loading_screens_aura_v1`. The tool reads `/workspace/shorts/out/ranking_<name>.mp4` and its sidecar, measures loudness with `ffmpeg ebur128=peak=true`, writes a 720x1280 preview to `out/ranking_<name>_preview.mp4`, and a contact sheet to `out/frames/<name>_qc_sheet.jpg`. Inspect frames before uploading. Skip the upload if the sheet shows black frames, wrong crops, overlays, or a weak payoff.

### 5.6 Scheduled upload

Dry run (validates inputs, prints the plan, does not send):

```bash
python upload.py --file out/ranking_<id>.mp4 --sidecar out/ranking_<id>.json
```

Real scheduled upload. `--publish-at` is RFC 3339 and forces `privacyStatus=private` (YouTube only accepts `publishAt` on private videos):

```bash
python upload.py --file out/ranking_<id>.mp4 --sidecar out/ranking_<id>.json \
  --publish-at 2026-12-03T16:00:00+01:00 --confirm
```

Other flags: `--privacy private|unlisted|public`, `--client-secret`, `--token`. Defaults: client secret at `secrets/client_secret.json`, token at `secrets/youtube_token_peak.json`. Those files are the old Desktop client and are not in this bundle. Nimbus must use the new Web client (section 9), not these paths.

`upload.py` appends a record to `data/uploads.json` after a successful confirm. It does not update `data/upload_queue.json`; the daily production routine maintains that file separately.

### 5.7 Record-keeping after upload

- `data/uploads.json`: source of truth for what went to YouTube (82 records as of the 2 Dec 2026, 10:48 Europe/Madrid live check).
- `data/upload_queue.json`: schedule plan, item statuses, skipped hunts. Last written 27 Nov 2026, 10:48 Europe/Madrid, so prefer `uploads.json` for live status until the queue is reconciled.
- `data/ranking_used_clips.json`: every clip already used (157 videos, 281 source IDs).
- `data/pinned_comments.json`: videos that already have a channel pinned comment.

## 6. Data file schemas

Paths below are relative to this bundle's `data/` folder. One real record is shown for each.

### 6.1 `uploads.json`

A JSON array. Early rows are Odyssey-era and have fewer fields. Ranking uploads (from `upload.py`) look like this (last record, live-checked 2 Dec 2026, 10:48 Europe/Madrid):

```json
{
  "video_id": "25iDjss7UZQ",
  "title": "Ranking Funniest GTA Clips #shorts",
  "privacy": "public",
  "publishAt": "2026-12-01T13:00:00+01:00",
  "file": "/workspace/shorts/out/ranking_gta_clips_aura_v1.mp4",
  "sidecar": "/workspace/shorts/out/ranking_gta_clips_aura_v1.json",
  "channel_id": "UCEv9XZpSwJMffYutdIY8wsw",
  "channel_title": "Peak Shorts",
  "url": "https://www.youtube.com/shorts/25iDjss7UZQ",
  "studio_url": "https://studio.youtube.com/video/25iDjss7UZQ/edit",
  "category": "gta_clips_aura_v1",
  "uploaded_at": "2026-12-01T11:04:23+01:00",
  "live_checked_at": "2026-12-02T10:48:02.064407+01:00",
  "publishedAt": "2026-12-01T12:00:32Z",
  "published_at_madrid": "1 Dec 2026, 13:00 Europe/Madrid",
  "status": "public",
  "status_updated_at": "2026-12-02T10:48:02.064407+01:00",
  "status_note": "Live check 2 Dec 2026, 10:48 Europe/Madrid: privacy=public, publishAt=None, publishedAt=2026-12-01T12:00:32Z."
}
```

`publishAt` is the scheduled local-offset time. `publishedAt` is YouTube's actual go-live time (UTC, Z). After a video is public, YouTube clears `publishAt`.

### 6.2 `upload_queue.json`

A JSON object:

- `timezone`: `Europe/Madrid`
- `channel` / `channel_handle`: `@PeakShortsRanked`
- `channel_id`: `UCEv9XZpSwJMffYutdIY8wsw`
- `schedule_plan.slots_local`: `["11:00", "13:00", "16:00", "18:00", "21:00"]`
- `items`: uploaded or scheduled videos
- `skipped`: hunts that did not produce a video, each with a `reason`
- `pending`: currently an empty list
- `do_not_upload` / `do_not_upload_until_quota_resets`: flags used when the channel hits a daily upload limit

Item statuses seen in this snapshot: `public`, `scheduled`, `dropped`, `uploaded`, `deleted`. Example item:

```json
{
  "category": "gta6_fails_aura_v1",
  "title": "Ranking Craziest GTA 6 Fails #shorts",
  "style": "aura_v1",
  "file": "/workspace/shorts/out/ranking_gta6_fails_aura_v1.mp4",
  "sidecar": "/workspace/shorts/out/ranking_gta6_fails_aura_v1.json",
  "privacy": "private",
  "publishAt": "2026-11-22T13:00:00+01:00",
  "publishAt_madrid": "22 Nov 2026, 13:00 Europe/Madrid",
  "publishAt_rfc3339": "2026-11-22T12:00:00Z",
  "watermark": "@PeakShortsRanked",
  "status": "scheduled",
  "video_id": "y-hg-aSYGII",
  "url": "https://www.youtube.com/shorts/y-hg-aSYGII",
  "studio_url": "https://studio.youtube.com/video/y-hg-aSYGII/edit",
  "uploaded_at_madrid": "22 Nov 2026, 11:13 Europe/Madrid",
  "status_note": "Daily 22 Nov run. aura_v1, 4 clips 5-2 with #1 empty. Scheduled 22 Nov 2026, 13:00 Europe/Madrid on Peak Shorts."
}
```

### 6.3 `ranking_used_clips.json`

Object with two keys: `videos` (array, 157 entries) and `used_source_ids` (array, 281 entries, including older Mixkit ids like `"Mixkit:15933"` and YouTube video IDs). One video record (trimmed to the first clip):

```json
{
  "output": "/workspace/shorts/out/ranking_gta_clips_aura_v1.mp4",
  "category": "gta_clips_aura_v1",
  "title": "Ranking Funniest GTA Clips #shorts",
  "hook": "",
  "style": "aura_v1",
  "created_at": "2026-12-01T10:02:46.732411+00:00",
  "music": {
    "title": "Monkeys Spinning Monkeys",
    "license": "CC BY 4.0",
    "attribution": "Monkeys Spinning Monkeys Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0 https://creativecommons.org/licenses/by/4.0/",
    "source_url": "https://incompetech.com/music/royalty-free/music.html?isrc=USUAN1400011"
  },
  "clips": [
    {
      "rank": 5,
      "punchline": "yeeted 💀",
      "source_url": "https://www.youtube.com/watch?v=OeUUTqtyvkA",
      "source_id": "OeUUTqtyvkA",
      "provider": "YouTube",
      "title": "GTA6 - Ragdoll Physics Showcase 2 - (Grand Theft Auto 6)",
      "download_url": null,
      "uploader": "DiigitalApex",
      "view_count": 48861,
      "channel_id": "UCr7u50G90EfWniM8p-6hl4Q",
      "upload_date": null,
      "license": "UGC (repost risk accepted)",
      "license_url": null,
      "attribution_required": false,
      "file": "/workspace/shorts/series/ranking/clips/gta_clips_aura_v1/yeeted.mp4",
      "duration_used": 7.0,
      "src_start": 0
    }
  ]
}
```

Treat every `source_id` as used forever. Hunt scripts also split `used_source_ids` on `:` and keep the last segment, so `Mixkit:15933` and `15933` both count as used.

### 6.4 `pinned_comments.json`

A map of YouTube video ID to a small record. Example:

```json
{
  "25iDjss7UZQ": {
    "pinned": true,
    "date": "2026-12-02"
  }
}
```

`date` is the day the pin was confirmed, not necessarily the publish day.

### 6.5 Render sidecar (`samples/*.json`, also written next to each mp4)

Written by `pipeline/ranking_render.py`. `upload.py` reads `title`, `description`, `hashtags` / `tags`, `categoryId`, `privacyStatus`, `madeForKids`. Example fields from `samples/ranking_gta_loading_screens_aura_v1.json`:

- `title`, `description`, `hashtags`, `privacyStatus` (private until scheduled)
- `category`, `format: "ranking"`, `duration`, `width`, `height`, `fps`
- `watermark`, `clips` (rank, punchline, duration, src_start, source_url, uploader, view_count, source)
- `hook` is empty on aura_v1
- `loudness_target_lufs` may still say -13 even though the aura_v1 style preset targets -10 LUFS and -0.5 dB true peak. Trust a fresh `ranking_qc.py` measurement over the sidecar target.

### 6.6 Category JSON (`series/ranking/<id>.json`)

Required by `--ranking <id>`. Important keys: `id`, `style`, `leave_one_empty`, `ranks`, `play_order`, `target_duration`, `hard_max_duration`, `frame_mode`, `title`, `title_lines` (colored header words), `youtube_title`, `youtube_description`, `hashtags`, `watermark`, `music_volume` (0 for aura_v1), `clips[]`.

Each clip: `rank`, `punchline`, `emoji`, `file`, `src_start`, `duration`, `focus_x`, `focus_y`, `zoom`, `volume`, `source` (provider, id, title, page_url, uploader, channel_id, view_count, license), optional `frame_mode`, optional `src_crop`.

## 7. Schedule

Current production rules (daily routine, `routines/daily-production.md`):

- Slots: 11:00, 13:00, 16:00, 18:00, 21:00 Europe/Madrid
- At most 5 uploads per run / per day
- Keep at least 4 future scheduled videos (a buffer)
- At most 1 NBA/UFC video per day
- Upload already-approved aura_v1 renders sitting in `upload_queue.json` first
- Copy every render to `archive/`

The daily production routine has been holding new production pending a clip-strategy decision from Daniel (1 Dec 2026 growth review). It still reconciles live status when the gate is open.

### Pending proposal (not approved, do not ship this yet)

From Daniel's 1 Dec 2026 growth review. He asked to talk through the plan first and has not decided whether to change clip sources or cadence. Proposed, awaiting his decision:

- 1-2 strong videos per day instead of filling all 5 slots
- Target runtime 18-25s
- Strict clip checklist: motion within 0.5s, payoff by 2s, no static art, no watermarks
- Skip the day if fewer than 4 clips pass

Until he signs off, keep the current 5-slot cadence and 5-7s clips described above.

## 8. Pinned comments

Routine: `routines/pinned-comments.md`, currently around 22:00 Europe/Madrid.

`commentThreads.insert` can post a channel comment when the OAuth token has the `youtube.force-ssl` scope. The YouTube Data API cannot pin a comment. Pinning is Studio / browser only.

Workflow today: find public Peak Shorts videos with no record in `pinned_comments.json`, post a short question if the channel has not already commented (example: "Which one deserves #1? Drop your pick below 👇"), pin it in Studio, then record the video ID. Never comment or pin as @danielacuna3361 or the old Scroll Stories channel. No em-dashes. Do not reply to other people's comments. If a Peak Shorts comment already exists, pin that one and do not post a duplicate.

## 9. OAuth for Nimbus

Nimbus uses the new Web application client, created 2 Dec 2026 in project `scroll-stories-uploader` (project number 604277353553). That GCP project is owned by danny.tacuna@gmail.com, not the channel account. The channel itself stays on acunaintern@gmail.com.

- Client name: Nimbus Peak Shorts
- Client ID: `604277353553-v1a6o0hh7ihfcg7tkks4qu7ihck51d7t.apps.googleusercontent.com`
- Authorized JavaScript origin: `https://nimbus-ops.vercel.app`
- Authorized redirect URI: `https://nimbus-ops.vercel.app/api/admin/peak-shorts/youtube/callback`
- Scopes to request:
  - `https://www.googleapis.com/auth/youtube`
  - `https://www.googleapis.com/auth/youtube.upload`
  - `https://www.googleapis.com/auth/youtube.force-ssl`
  - `https://www.googleapis.com/auth/yt-analytics.readonly`
- Request offline access with `prompt=consent` so you receive a refresh token. Store the refresh token server-side only.
- Suggested Vercel env names: `GOOGLE_YT_CLIENT_ID`, `GOOGLE_YT_CLIENT_SECRET` (rename if the Nimbus code already expects other names, and tell Daniel).
- The client secret is not in this bundle. Daniel adds it to Vercel env himself. Never put it in chat or in the repo.
- Connect in Nimbus must be signed in as acunaintern@gmail.com. If the consent screen is in Production but unverified, the first Connect will show "Google hasn't verified this app". Use Advanced, then continue.
- Confirm on your side (open questions below): YouTube Analytics API enabled, the four scopes saved, consent screen published, acunaintern@gmail.com listed as a test user.

Do not edit or delete the existing Desktop OAuth client (`604277353553-gs9lja9gdt38rqq4fi0u08n818naaj1g.apps.googleusercontent.com`). The current Python uploader still uses it. Do not reuse its refresh token in Nimbus (wrong client type, incomplete scopes, and it has already expired).

`upload.py` in this bundle still speaks the installed-app flow and only requests `youtube.upload` + `youtube.readonly`. Nimbus should implement its own Web OAuth and YouTube calls, not copy that Desktop flow.

## 10. Deployment (rendering will not fit Vercel serverless)

The pipeline needs ffmpeg, ffprobe, Python 3, yt-dlp, Pillow, numpy, and the fonts in `fonts/`. A typical render also downloads source clips. That will not run reliably inside a Vercel serverless function (time, size, binary deps, and disk).

Options, in plain language:

1. A always-on worker VM or container (Cloud Run, Fly, a small VPS) that has ffmpeg + yt-dlp and runs `make.py` / `upload.py` or their Nimbus equivalents.
2. Vercel Sandbox, if you can install those binaries and tolerate multi-minute jobs.
3. Keep rendering on the Shorts Channel bot's machine (`/workspace/shorts`), and let Nimbus own review, scheduling, and analytics. This is the lowest-risk first step.

### Proposal: sync contract (not built, please review)

If Nimbus owns the desk and a worker (or the existing bot machine) owns hunt / render / optional upload, a small HTTP contract could be:

Worker to Nimbus (after a successful render and QC):

- `POST /api/admin/peak-shorts/renders` multipart or signed URL: mp4, sidecar JSON, QC contact sheet, preview mp4, and metadata (`category`, `title`, `duration`, `style`, `leave_one_empty`, clip `source_id`s, suggested `publishAt`).
- `POST /api/admin/peak-shorts/uploads` after a YouTube upload: `video_id`, `publishAt`, `privacy`, `title`, `category`, URLs. Nimbus upserts its database (equivalent of `uploads.json`).

Nimbus to worker:

- `GET /api/admin/peak-shorts/approvals?status=pending` or a webhook / poll: each item is `approved` (with a `publishAt` in Europe/Madrid), `rejected` (with a reason), or `needs_revision`.
- `GET /api/admin/peak-shorts/used-clips` returns the current used YouTube IDs so a hunt never repeats `ranking_used_clips.json`.
- `GET /api/admin/peak-shorts/schedule` returns open slots and the "keep 4 future scheduled" / "max 1 NBA/UFC per day" constraints.

Nimbus should also be able to trigger a hunt+render job and to hold publishing until Daniel (or an approved reviewer) signs off in the desk. This is a proposal only. Send Daniel a short plan (pages, data model, env vars, and which of the three deploy options you recommend) and wait for his OK before building.

## 11. What is in this zip

```
HANDOFF.md                 this file
README.md                  original pipeline README (Reddit/series-era, slightly stale)
.gitignore
requirements.txt           original unpinned file from the repo (incomplete)
requirements-lock.txt      pip freeze of the current .venv (use this to install)
make.py                    entry point; ranking mode is --ranking
upload.py                  YouTube Data API uploader (Desktop flow; dry-run unless --confirm)
pipeline/                  renderer and helpers, including ranking_render.py and aura_v1_style.py
tools/                     ranking_hunt.py, ranking_download.py, ranking_qc.py, write_ranking_json.py
work/daily_dec01/search_clips.py
work/aura_study_nov21/PLAN.md
data/                      uploads.json, upload_queue.json, ranking_used_clips.json, pinned_comments.json
series/ranking/*.json      79 category definitions, no raw clip media
examples/categories/       three highlighted category JSONs (hidden #1, center_blur, shown_1)
fonts/                     Anton, Lato Bold, DejaVu Sans Bold, Noto Color Emoji, plus install notes
samples/                   two finished aura_v1 Shorts + sidecars (see below)
routines/daily-production.md
routines/pinned-comments.md
```

Sample renders (hidden #1, clip audio only):

- `samples/ranking_gta_loading_screens_aura_v1.mp4` (4.6 MB, 26.7s, `center_blur`)
- `samples/ranking_rockstar_theme_songs_aura_v1.mp4` (12 MB, 26.8s, `cover`)

Install Python deps from `requirements-lock.txt` (includes yt-dlp 2026.11.23 and the Google API libraries). The original `requirements.txt` only lists edge-tts, gTTS, numpy, pillow, and requests.

## 12. What was excluded, and why

- `secrets/` entirely: OAuth client secrets and tokens.
- `.venv/`, `__pycache__/`, `data/cache/`, `*.bak*` files.
- Raw clip downloads: `series/ranking/clips/` (about 20 GB).
- Scratch and hunt output under `work/` except the two files listed above.
- `out/` working renders (finished copies live in `archive/` on the source machine).
- The rest of `archive/` (other styles, previews, contact sheets, large masters).
- Render assets that aura_v1 does not mix in, all over the 50 MB include cap when taken together:
  - `/workspace/shorts/assets/music/` (30 MB, CC BY tracks; volume is 0 on aura_v1)
  - `/workspace/shorts/assets/sfx/` (11 MB)
  - `/workspace/shorts/assets/transitions/` (67 MB)
  - `/workspace/shorts/assets/branding/` (1.3 MB, channel pfp; watermark is text)
  - `/workspace/shorts/brand/avatar/` (11 MB)
- `tools/reauth_peak.py`: Desktop-client token helper, not for Nimbus.
- Older Reddit/series-only drivers that are not required to automate ranking Shorts (`series.py`, `autopost_odyssey.py`, `series/odyssey/`).

## 13. Open questions

1. Daniel has not decided on the 1 Dec 2026 growth proposal (1-2 videos/day, 18-25s, stricter checklist, skip the day if fewer than 4 clips pass). Confirm before changing cadence or clip rules.
2. Please confirm Google Cloud follow-through: YouTube Analytics API enabled, the four scopes saved, consent screen published to Production, acunaintern@gmail.com is a test user.
3. Where should rendering run for v1 of the Nimbus desk: worker VM/container, Vercel Sandbox, or stay on the Shorts Channel bot machine?
4. Confirm Vercel env var names for the Web client ID and secret.
5. The weekly views summary routine was requested earlier and has not been created yet. Should Nimbus own that digest?
6. Should Nimbus track the hidden-#1 vs shown_1 A/B, and who decides the default going forward?
7. `upload_queue.json` is stale relative to `uploads.json`. OK to treat `uploads.json` plus live YouTube as the source of truth and rebuild the queue in Nimbus?
8. Daily production is currently holding new renders pending the clip plan. When Nimbus goes live, who is allowed to approve the first automated upload?
