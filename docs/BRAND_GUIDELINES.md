# Croaghunt Brand Guidelines

## Logo Concept

The **Croaghunt** mark is a crisp, geometric vector emblem inspired by Croagunk&apos;s amphibian petrol-teal silhouette, obsidian mask visor, twin venom-amber slit eyes, and vermilion cheek sacs—combined with a forensic inspection lens reticle. All official assets are authored on a **transparent canvas (zero background fill)**, adapt wordmarks cleanly across Light and Dark surfaces, and maintain legibility down to `16x16px` favicon and window-titlebar scale.

## Official Transparent SVG Lockups

All vector source files are stored in [`/public/brand/`](../public/brand/) (with programmatic React SVG rendering in [`src/components/CroaghuntLogo.tsx`](../src/components/CroaghuntLogo.tsx)):

| Asset | File | Recommended Usage |
| --- | --- | --- |
| **Logo Only (Mark)** | `public/brand/croaghunt-mark.svg` | Desktop window title bar, app icon, favicon, compact watermarks |
| **Horizontal Lockup** | `public/brand/croaghunt-horizontal.svg` | README header, documentation mastheads, release banners |
| **Vertical Lockup** | `public/brand/croaghunt-vertical.svg` | Launch splash screen, desktop installer artwork |
| **Monochrome Lockup** | `public/brand/croaghunt-mono.svg` | Single-ink print, laser/embossed badges |

## Color System (60-30-10 Dual-Theme Croagunk Investigation Palette)

Croaghunt ships native **Desktop Light Mode** (*Mineral Daylight Lab*) and **Desktop Dark Mode** (*Nocturnal Optical Darkroom*), plus OS `System` sync:

| Semantic Token | Light Mode | Dark Mode | Role |
| --- | --- | --- | --- |
| `--color-ch-canvas` | `#F3F6F7` | `#080E12` | 60% primary optical inspection desk canvas (`<3%` dot texture) |
| `--color-ch-chrome` | `#E6EEF0` | `#060B0E` | Frameless desktop window title bar chrome |
| `--color-ch-surface` | `#FFFFFF` | `#0D161C` | 30% structural panels, dialogs &amp; anchored Focus Dock |
| `--color-ch-well` | `#EAF0F2` | `#0A1217` | Recessed inputs, code blocks &amp; segmented control tracks |
| `--color-ch-border` | `#C9D8DE` | `#1C2E3A` | Hairline `1px` structural pane dividers |
| `--color-ch-ink` | `#0B1920` | `#ECF4F7` | Primary headings &amp; high-contrast tabular values |
| `--color-ch-accent` | `#0B6E80` | `#0D7F94` | 10% primary **Croagunk Petrol-Teal** CTAs &amp; active Focus Dock tab |
| `--color-ch-accent-text` | `#086272` | `#3ED0E6` | Accessible petrol-cyan links, `Extra` &amp; `AI-Verified` text |
| `--color-ch-sac` | `#C93E24` | `#D4452A` | **Cheek-Sac Vermilion**: `Missing`, tamper alerts &amp; close hover |
| `--color-ch-amber` | `#C9820A` | `#F0B429` | **Venom Slit-Eye Amber**: detective reticle, credits, `Variant Mismatch`, `User-Annotated` |
| `--color-ch-emerald` | `#15803D` | `#1F9D55` | **Forensic Emerald**: `Matched`, valid Ed25519 signatures &amp; SHA-256 checks |

## Cross-Platform Window Title Bar Personality

Croaghunt&apos;s frameless desktop title bar (`src/components/DesktopShell.tsx`) adapts native OS window ergonomics across both Light and Dark desktop themes:

- **Windows**: Left Croaghunt emblem + contextual trail; right quick Light/Dark toggle, Verification Credits badge, and flush `44x40px` caption glyphs with Cheek-Sac Vermilion close hover.
- **macOS**: Left Vermilion, Venom Amber, and Emerald traffic-light controls with precision micro-glyphs on hover; centered Croaghunt emblem + contextual trail; right quick Light/Dark toggle + Credits badge.
- **Linux**: Left Croaghunt emblem + contextual trail; right quick Light/Dark toggle, Credits badge, and circular `24px` headerbar buttons with Cheek-Sac Vermilion close hover.

## Typography

- **Display / Headings**: `Geist Mono` (Weights 600–700, `-0.02em` tracking)
- **Interface Copy**: `Instrument Sans` (Weights 400–700)
- **Telemetry / Timestamps / Hashes**: `Geist Mono` (`font-variant-numeric: tabular-nums`)

## Clearspace &amp; Usage Rules

- Maintain clearspace equal to at least 25% of the mark&apos;s height around all four edges.
- Never place a solid colored box behind transparent lockups unless compositing over busy video frames.
- Do not stretch, skew, rotate, or add neon drop shadows to the logo geometry.
