# Fonts required to render aura_v1

The pipeline loads these from hardcoded system paths. Copy them into place on a render machine, or change the paths in `pipeline/aura_v1_style.py`, `pipeline/config.py`, `pipeline/ranking_render.py`, and `tools/ranking_qc.py`.

| File in this folder | Code path | Used for |
|---|---|---|
| Anton-Regular.ttf | `/usr/share/fonts/truetype/sand-box/google/Anton/Anton-Regular.ttf` | Ranking title (aura_v1), story captions |
| Lato-Bold.ttf | `/usr/share/fonts/truetype/sand-box/google/Lato/Lato-Bold.ttf` | `@PeakShortsRanked` watermark |
| DejaVuSans-Bold.ttf | `/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf` | Fallback font, QC contact sheets |
| NotoColorEmoji.ttf | `/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf` | Color emoji in rank labels |

Example install (needs write access to `/usr/share/fonts`):

```bash
sudo mkdir -p /usr/share/fonts/truetype/sand-box/google/Anton \
              /usr/share/fonts/truetype/sand-box/google/Lato \
              /usr/share/fonts/truetype/dejavu \
              /usr/share/fonts/truetype/noto
sudo cp fonts/Anton-Regular.ttf /usr/share/fonts/truetype/sand-box/google/Anton/
sudo cp fonts/Lato-Bold.ttf /usr/share/fonts/truetype/sand-box/google/Lato/
sudo cp fonts/DejaVuSans-Bold.ttf /usr/share/fonts/truetype/dejavu/
sudo cp fonts/NotoColorEmoji.ttf /usr/share/fonts/truetype/noto/
```
