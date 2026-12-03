# Nimbus foundations board

**Live Figma staple:** https://www.figma.com/design/fVWGpp8BjwTU4oU4eOxp0n  

Pages: `00 Cover` · `01 Guide`  
Variable collections: `01 Foundations` (raw gray/indigo/status) · `03 Tokens` (job names → CSS)  
Phase-A sketches (separate): https://www.figma.com/design/harvlQQPnO8L1c2KpPDZjZ  

**Source of truth in code:** `app/globals.css`

## Hierarchy

Foundations (raw) → Theme (brand violet) → Tokens (named by job) → Layers  

Layers only use Tokens / Theme — never Foundations directly.

## CSS token map

| Job | CSS |
|-----|-----|
| bg | `--bg` |
| panel | `--panel` |
| panel-soft | `--panel-soft` |
| ink / soft / muted | `--ink` `--ink-soft` `--ink-muted` |
| line | `--line` |
| brand | `--brand` / `--primary` `#5b4dff` |
| ok / warn / danger | `--ok` `--warn` `--danger` |
| radius | `--radius-md` `--radius-lg` `--radius-card` |
| type | `--text-xs` `--text-sm` `--text-lg` `--text-xl` |
| elevation | `--shadow-card` (1px ring first) |

## Rules

- Brand violet: primary buttons, active nav, links, selection, focus ring only  
- Contrast: text ≥ 4.5:1; icons/borders ≥ 3:1  
- Status never colour alone  
- Prefer hairline ring + soft elevation over chrome  
