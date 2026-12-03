# Shorts pipeline

Automated YouTube Shorts in the "Reddit story, AI voice, satisfying background" format.

Produces 1080x1920 videos under 60 seconds, plus a JSON sidecar with title, description and hashtags. Uploading is a separate stub and is never run by `make.py`.

## Produce videos

```bash
python /workspace/shorts/make.py --count 2
```

The script hops into `/workspace/shorts/.venv` automatically if that venv exists. Videos land in `/workspace/shorts/out/`. Preview frames from the first video go in `/workspace/shorts/out/frames/`.

Useful flags:

- `--count N` number of finished videos
- `--no-music` skip the original procedural music bed
- `--subreddit AmItheAsshole` (repeatable) limit sources
- `--voice en-US-JennyNeural` pick an edge-tts voice

Used Reddit post IDs are stored in `data/used_ids.json` so the same story is not remade.

## How a video is built

1. **Story.** Official Reddit JSON (`/r/{sub}/hot.json`) is tried first, with a proper User-Agent. If JSON is blocked (common from datacenter IPs), the official public RSS/Atom feed is used instead. If both fail, the public Arctic Shift archive of Reddit submissions is the last resort. NSFW, mega-threads, too-short and too-long posts are dropped.
2. **Script.** Each post is rewritten into a ~45-58 second narration with a first-line hook, names and contact details changed, and a closer. No LLM key is configured on this box, so the default is a deterministic condense + hook template. If `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` is later set in the environment, that path is tried first.
3. **Voice.** `edge-tts` (Microsoft neural voices) with word-level timings. `gTTS` is the fallback; timings are then estimated from word length.
4. **Background.** Original procedural animation generated locally with numpy and ffmpeg (neon balls, gravity beads, or an orbit swirl). No Minecraft, Subway Surfers, or other gameplay is downloaded. Source and license are written into the sidecar.
5. **Music.** Reddit shorts still use an original procedural pad generated with numpy. Series episodes default to a procedural cinematic underscore, or `--music A|B|C` (or a file path) to use a licensed Kevin MacLeod track from `assets/music/` (CC BY 4.0, attribution written into the sidecar). The final mix is loudness-normalized to -14 LUFS, true peak -1.5 dB. No copyrighted film or game soundtracks.
6. **Render.** 1080x1920, 30 fps, H.264 + AAC, bold centered Anton captions with the current word highlighted.


## Series mode

Serialized Shorts (mythology sagas and similar) are a separate path. They do not fetch Reddit or use the neon-ball backgrounds.

```bash
python /workspace/shorts/make.py --series odyssey --part 1
python /workspace/shorts/make.py --series odyssey --part 1 --v2
# or
python /workspace/shorts/series.py --series odyssey --part 1 --v2
```

Useful flags:

- `--series odyssey` which series outline to load from `series/<id>/outline.json`
- `--part 1` which episode to render (Part 1 of the Odyssey is written; later parts need a script in the outline)
- `--voice en-US-ChristopherNeural` (default for series)
- `--rate 25` edge-tts rate in percent (`+25%` on v1, `-5` is the v2 default)
- `--v2` slower cinematic cut. Writes `out/odyssey_part1_v2.mp4` and leaves v1 in place.
- `--no-music` skip the procedural cinematic underscore
- `--music A` (or `B`, `C`, a slug, or a file path) use a licensed catalog track from `assets/music/` instead of the procedural score. Attribution is copied into the sidecar description.
- `--music-start 123.1` optional start offset in seconds inside that track. Defaults to the catalog alignment (the Odyssey Part 1 climax is pre-aligned).

Output lands at `out/odyssey_part1.mp4` plus a JSON sidecar (`privacyStatus: private`) and three preview frames in `out/frames/`. Nothing is uploaded.

The Odyssey season outline and Part 1 script live at `series/odyssey/outline.json`. Stills are in `series/odyssey/stills/`. Voice, caption, and ffmpeg render pieces are reused from `pipeline/`; Ken Burns animation, the PART badge, and the series sidecar are in `pipeline/series_render.py`.

## Upload (later)

`upload.py` is a stub for the YouTube Data API v3 (installed-app OAuth, resumable upload, optional `publishAt`). It will not upload unless you pass `--confirm` and provide a client secret.

```bash
python /workspace/shorts/upload.py --file out/foo.mp4 --sidecar out/foo.json
# dry run only

python /workspace/shorts/upload.py --file out/foo.mp4 --sidecar out/foo.json \
  --publish-at 2026-11-12T16:00:00+01:00 --confirm
```

Setup:

1. Create a project in Google Cloud Console.
2. Enable **YouTube Data API v3**.
3. Configure the OAuth consent screen. Add the channel's Google account as a test user while the app is in testing.
4. Create an OAuth client ID, application type **Desktop app**.
5. Save the JSON as `/workspace/shorts/secrets/client_secret.json`.
6. Install API libraries into the venv:

   ```bash
   /workspace/shorts/.venv/bin/pip install google-api-python-client google-auth-oauthlib google-auth-httplib2
   ```

7. First `--confirm` run opens a browser (or prints a URL) to authorize. The token is stored at `/workspace/shorts/secrets/youtube_token.json`.
8. Scheduled publish requires `privacyStatus=private` and a future `publishAt` timestamp. The stub enforces that.

The channel itself still has to be created in YouTube, with phone verification, before anything can go live. This pipeline does not create accounts.

## Layout

```
make.py              entry point (Reddit, or --series for a saga episode)
series.py            thin wrapper for series mode
upload.py            YouTube Data API stub (opt-in)
pipeline/            sourcing, script, tts, background, captions, render, series_render
series/odyssey/      season outline, Part 1 script, cinematic stills
assets/music/        licensed CC BY tracks plus licenses.json (attribution)
data/used_ids.json   stories already produced
data/cache/          cached Reddit feeds and background loops
out/                 finished mp4 + json sidecars
work/                per-story scratch audio and caption frames
secrets/             OAuth client and token (not created by make.py)
```
