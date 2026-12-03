# Nimbus: 3D character kit

The Nimbus cloud as a soft, pillowy, periwinkle-violet 3D character, matched to Daniel's reference sheet (ref/daniel-reference-sheet.png), plus the two-cloud flat mark and the "Nimbus" wordmark.

**v2 (15 Nov 2026):** everything re-rendered against Daniel's sheet: brighter, softer periwinkle-violet, puffier rounded body, smaller close-set eyes, lavender floor shadow, two-cloud logo, cards rebuilt to match the sheet. `compare.png` shows sheet cells next to the new renders.
Every character file is a transparent PNG at 1024, 512 and 256 px, square, trimmed with about 5% padding.

## Folders
| Folder | Contents |
|---|---|
| expressions/ | hello, happy (sparkles), sleeping (zzz), focused (brows), thinking (eyes up + ?), surprised (motion ticks) |
| poses/ | pose-front, pose-side (3/4), pose-back |
| actions/ | action-celebrating (confetti), action-thinking (bubbles), action-working (laptop), action-relaxing (zz) |
| hero/ | hero: large floating cloud with motion ticks |
| icon/ | 3D app icon (light and white backgrounds): rounded at 1024/512/192/180/128/64/32, plus full-bleed `-square-1024` for iOS/Android masks. Flat favicon: favicon.svg, favicon-16/32/48/64.png, favicon.ico |
| logo/ | Flat vector cloud mark and "Nimbus" lockup SVGs (violet, white, ink and reverse), plus PNG previews |
| ui/ | The sheet's three cards (In the app / Empty states / Celebration): HTML/CSS source plus rendered PNGs at 2x |
| source/ | The original v2 renders on white, used as masters |
| compare.png | Sheet cells (top) vs new renders (bottom), plus logo and cards |

Naming: `nimbus-<name>-<size>.png`. A `-shadow` file is the same asset with its soft contact or floor shadow. Use it on light backgrounds only.

## Character rules
- Body: always the same puffy cloud (large centre dome, smaller soft side bumps, wide flat rounded bottom). Periwinkle-violet: midtone ≈ #685af7, lighter top ≈ #7b6cfb, shade ≈ #4f40bb. Velvety soft-touch matte, soft diffuse light. Don't recolour, outline, stretch or add a gloss. (Relaxing is the one intentionally flatter, wider variant.)
- Face: eyes only. Small tall white glossy ovals set close together, slightly low; ^ ^ arcs for happy/celebrating, soft down-curves for sleeping/relaxing, small angled brows for focused, pupils for thinking/surprised. **Never add a mouth, limbs or a trunk.**
- Props as on the sheet: flat violet (#6654fc) sparkles, zZZ, '?' and motion ticks; confetti as small violet / magenta / sky-blue rectangles; three soft lavender-blue thought bubbles; a silver laptop.
- Don't place the character on a saturated violet background, because the body disappears. Use white, the sheet's lavender-white (#fcfaff / panels #f9f7fe), a lavender tint (#e4e0ff) or dark ink #111033.
- The plain PNGs work on light and dark backgrounds. The `-shadow` PNGs carry the lavender floor shadow and are for light backgrounds.
- Don't crop through the body. Keep at least 8% of the character's width clear around it.
- Use one character per view. Don't mirror an asset that carries text-like props (zzz, ?).

## Minimum sizes
- Full character illustrations: 96 px tall on screen. Below that, the eyes and props get muddy.
- Character avatar or app icon: 48 px minimum. At 32 px and below, use the flat mark.
- **Favicon: the favicon stays the flat mark** (icon/favicon.*). Don't use the 3D cloud as a favicon or in any UI under 32 px.
- Flat cloud mark: 16 px minimum. Lockup: 20 px mark height minimum.

## Logo
- The mark is two overlapping flat clouds, as on the sheet: a small round cloud with a curled tail in front-left, a larger cloud behind-right, separated by a thin knockout gap. Violet #6654fc (sampled from the sheet).
- logo/nimbus-lockup.svg: violet mark + navy-ink (#111033, sampled from the sheet) wordmark in Plus Jakarta Sans Bold, outlined.
- -white is the all-white version for violet or dark backgrounds. -reverse is the violet mark with a white wordmark for dark backgrounds. -ink is the mark alone in #111033.

## UI cards
Open ui/*.html in a browser (fonts are bundled in ui/fonts). Re-render with `python3 ui/render.py`, which needs Playwright and Chrome.
