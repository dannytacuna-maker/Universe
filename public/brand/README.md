# dat. — brand kit (Daniel Acuña Torres)

**Mark:** front-view kabuto. The dome is a D lying on its flat side, the face opening is a
letter A (continuous legs, first plate row = crossbar), crowned by one violet crescent.
**Wordmark:** `dat.`: lowercase initials, period in violet.

## Colours
| name   | hex       | RGB          | use                                   |
|--------|-----------|--------------|---------------------------------------|
| Ink    | `#1a1a1f` | 26 26 31     | helmet, wordmark                      |
| Violet | `#5b4dff` | 91 77 255    | crescent + period only, never more    |
| White  | `#ffffff` | 255 255 255  | reversed mark on ink                  |
| Field  | `#f2f2f4` | 242 242 244  | light backgrounds, light avatar       |

Max two colours + transparent per use. Violet always sits on the crescent and the period, nothing else.

## Type
- `dat.`: **Archivo Black (wght 900)**, lowercase, tracking −3.5 %, outlined (no font needed).
- Secondary line `daniel acuña torres`: **IBM Plex Mono Medium**, +6 % tracking, 70 % ink.
- Both fonts are SIL Open Font License.

## Files
- `dat-glyph-{primary,ink,white}.svg` / `-512.png`: transparent glyph
- `dat-glyph-accent-on-ink-tile.svg` / `-512.png`: white helmet, violet crescent on an ink square
- `dat-lockup-{primary,ink,white-on-ink,white}.svg` / `@2x.png`: glyph + `dat.` (transparent;
  `white-on-ink` = white + violet period/crescent, meant for ink backgrounds)
- `dat-lockup-name-{primary,white-on-ink}.svg` / `@2x.png`: with the `daniel acuña torres` line
- `dat-avatar-ink` (ink field, white helmet, violet crescent; default) and `dat-avatar-light`
  (#f2f2f4 field): `.svg`, `-1024.png`, `-1024-circle.png` (pre-cropped). Fits a circle crop.
- `favicon.svg` (32+ cut), `favicon-16.svg` (simplified cut), `favicon-{16,32,48}.png`,
  `favicon.ico` (16/32/48), `apple-touch-icon-180.png`

```html
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">
```

## Rules
- **Clear space:** half the mark's height on every side, for both the glyph and the lockup.
- **Minimum size:** glyph 24 px with the full cut; 16 px uses the simplified cut (one plate row,
  heavier crescent: `favicon-16`). Lockup 24 px tall; lockup with name line 72 px tall.
- Primary on white/#f2f2f4; white-on-ink or all-white on dark. One-colour use: ink-only or white-only
  (the period goes ink/white too).
- Don't recolour the helmet violet, add outlines/shadows/gradients, stretch, or rotate the mark.
- The glyph sits on a 48-unit grid; all gaps are 3 units so it stays open down to 16 px.

Source: `/workspace/daniel-brand/dat-final/build.py` (geometry in `kabuto_final_geo.py`).
