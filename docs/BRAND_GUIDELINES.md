# Croaghunt Brand Guidelines

## Logo Concept

The **Croaghunt** mark is a crisp, geometric vector emblem inspired by Croagunk&apos;s focused detective expression combined with a forensic inspection lens reticle. All official assets are authored on a **transparent canvas (zero background fill)** and tested for legibility down to `16x16px` favicon and window-titlebar scale.

## Official Transparent SVG Lockups

All vector source files are stored in [`/public/brand/`](../public/brand/) (with programmatic React SVG rendering in [`src/components/CroaghuntLogo.tsx`](../src/components/CroaghuntLogo.tsx)):

| Asset | File | Recommended Usage |
| --- | --- | --- |
| **Logo Only (Mark)** | `public/brand/croaghunt-mark.svg` | Desktop window title bar, app icon, favicon, compact watermarks |
| **Horizontal Lockup** | `public/brand/croaghunt-horizontal.svg` | README header, documentation mastheads, release banners |
| **Vertical Lockup** | `public/brand/croaghunt-vertical.svg` | Launch splash screen, desktop installer artwork |
| **Monochrome Lockup** | `public/brand/croaghunt-mono.svg` | Single-ink print, laser/embossed badges |

## Color System (60-30-10 Investigation Palette)

| Token | Hex | Role |
| --- | --- | --- |
| `--bg-workbench` | `#080C16` | 60% Primary optical inspection desk canvas (with whisper-subtle `<2.5%` dot grid) |
| `--bg-titlebar` | `#070B14` | Frameless desktop window title bar chrome |
| `--bg-surface` | `#0B101E` | 30% recessed inspection wells &amp; anchored Focus Dock |
| `--border-subtle` | `#1C263E` | Hairline `1px` structural pane dividers |
| `--accent-indigo` | `#4F7CFF` | 10% primary interactive actions &amp; active Focus Dock tab |
| `--mark-indigo` | `#3B6CF6` | Primary Croaghunt emblem body |
| `--accent-amber` | `#F5B82E` | Detective eye reticle, credits, `Variant Mismatch`, `User-Annotated`, macOS minimize |
| `--accent-coral` | `#E85D4A` | Cheek-sac accent, `Missing`, tamper alerts, window close hover &amp; macOS close |
| `--accent-emerald` | `#22C55E` | `Matched`, valid Ed25519 signatures, macOS maximize |

## Cross-Platform Window Title Bar Personality

Croaghunt&apos;s frameless desktop title bar (`src/components/DesktopShell.tsx`) adapts native OS window ergonomics to the Investigation palette:

- **Windows**: Left Croaghunt emblem + contextual trail; right flush `44x40px` caption glyphs with Coral (`#E85D4A`) close hover.
- **macOS**: Left Coral (`#E85D4A`), Amber (`#F5B82E`), and Emerald (`#22C55E`) traffic-light controls with precision micro-glyphs on hover; centered Croaghunt emblem + contextual trail.
- **Linux**: Left Croaghunt emblem + contextual trail; right circular `24px` dark-slate headerbar buttons (`#10172B`) with `#344875` ring hover and Coral close hover.

## Typography

- **Display / Headings**: `Plus Jakarta Sans` (Weights 600–700)
- **Interface Copy**: `DM Sans` (Weights 400–600)
- **Telemetry / Timestamps / Hashes**: `JetBrains Mono` (`font-variant-numeric: tabular-nums`)

## Clearspace &amp; Usage Rules

- Maintain clearspace equal to at least 25% of the mark&apos;s height around all four edges.
- Never place a solid colored box behind transparent lockups unless compositing over busy video frames.
- Do not stretch, skew, rotate, or add neon drop shadows to the logo geometry.
