# 04 — UI Design System & Spec (Approved: Style 01 — iOS 26 Capsule Glass)

> **Status:** **Approved.** Selected direction: **Style 01 — iOS 26 Pure Capsule Glass** (fresh morning sky-blue Liquid Glass, floating translucent capsules, Apple spring animations, minimalist 1-card focus).

## 1. Visual Direction & Material System

- **Theme:** Daylight Morning Sky Light Mode (optional Dark Mode follow-up later).
- **Backdrop Mesh:**
  - `background: radial-gradient(120% 85% at 20% 8%, #B6E3FF 0%, #DEF3FF 45%, #F0FAFF 80%, #E6FFFA 100%)`
  - Subtle ambient floating sky/aqua radial orbs behind glass layers (disabled under `prefers-reduced-motion: reduce`).
- **Liquid Glass Material (`.mat-ios-glass`):**
  - Translucent gradient: `linear-gradient(150deg, rgba(255,255,255,0.78) 0%, rgba(255,255,255,0.46) 100%)`
  - Blur & saturation: `backdrop-filter: blur(28px) saturate(190%)`
  - Specular rim: `border: 1px solid rgba(255,255,255,0.88)` + `inset 0 1.5px 1px rgba(255,255,255,0.96)`
  - Ambient drop shadow: `0 12px 32px -12px rgba(2, 132, 199, 0.20)`
  - Reduced-transparency fallback: solid `rgba(255, 255, 255, 0.94)`.

## 2. Color Tokens

| Token | Value | Usage |
| --- | --- | --- |
| `--color-primary` | `#007AFF` | Primary CTA, active tab, progress ring, audio accent |
| `--color-primary-light` | `#38BDF8` | Progress gradient start, soft highlights |
| `--color-cta-gradient` | `linear-gradient(180deg, #2596FF 0%, #007AFF 100%)` | Primary pill buttons |
| `--color-text-main` | `#0F172A` (`slate-900`) | Headings, terms, primary labels (contrast ≥ 4.5:1) |
| `--color-text-muted` | `#475569` (`slate-600`) | Secondary descriptions, notes |
| `--color-text-subtle` | `#64748B` (`slate-500`) | Phonetics, metadata, captions |
| `--color-success` | `#10B981` | Correct tap feedback & Box upgrade |
| `--color-error` | `#F43F5E` | Wrong tap feedback (paired with gentle shake) |

## 3. Typography & Shape Geometry

- **Font Stack:** `-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Inter", system-ui, sans-serif`
- **Tabular Numbers:** Always use `tabular-nums` for Streak, word counts, timer, and progress %.
- **Border Radii:**
  - Hero / Focus Glass Cards: `32px–36px`
  - Secondary Glass Cards: `26px`
  - Answer Option Tap Cards: `22px`
  - Primary Buttons, Nav Dock, Pills, Badges: `9999px` (`rounded-full`)
- **Icons:** Crisp inline SVG icons only (no emojis as UI icons).

## 4. Motion & Interaction (Apple Spring Physics)

- **Button Spring:** `transition: transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 220ms ease, background-color 180ms ease;`
- **Tap Feedback:** `:active { transform: scale(0.955); }`
- **Wrong Answer:** Gentle horizontal shake (`300ms ease`).
- **Word Tile Pop:** `popIn 220ms cubic-bezier(0.34, 1.56, 0.64, 1)`.
- **Audio Wave:** 3-bar equalizer pulse while `window.speechSynthesis` is speaking.
- **Accessibility:** Respect `prefers-reduced-motion: reduce`; minimum tap target `48 × 48 px`; 100% tap-only (no `<input type="text">` during sprints).

## 5. Multi-Device Layout & Navigation Chrome

Top-level navigation has **only 3 destinations**: `Hôm nay` (Home), `Kho từ` (Word Bank), `Tiến độ` (Progress). **During an active Sprint (Rounds 1–4 & Mistake Review), top-level navigation is hidden** and replaced by a single clean Sprint Progress Bar + Exit (`×`) button.

| Device | Navigation Chrome (Home) | Home Layout | Sprint Layout |
| --- | --- | --- | --- |
| **iPhone 12 Pro Max** (iOS PWA) | Detached floating glass capsule dock at bottom (above `env(safe-area-inset-bottom)`) | Single centered Hero Glass Card with radial progress ring (`10 từ`), compact 3-pill breakdown, full-width primary pill CTA | Top progress bar, centered single card, 4 full-width tap options in lower thumb zone |
| **iPad** (Landscape PWA) | Slim floating glass rail on the left (`68px` wide, `rounded-[28px]`) | Aligned 2-column grid (`items-stretch`, 7 cols Hero Ring + CTA, 5 cols Streak + Leitner B0–B5 bar card) | Centered `max-w-[660px]` stage, 2×2 grid for MCQ/Scenario choices |
| **Desktop Web** | Floating glass top capsule nav (`Hôm nay • Kho từ • Tiến độ`) | Same aligned 2-column layout (`max-w-[880px]`) | Centered `max-w-[660px]` stage, 2×2 grid + subtle keyboard shortcut chips (`1–4`, `Space`, `ESC`) |

## 6. Screen Inventory

1. **Home (`Hôm nay`)** — Radial sprint dial, queue breakdown (`mới / ôn / chống quên`), Streak capsule, Leitner B0–B5 bars (iPad/Desktop), primary CTA `Bắt đầu ngay`.
2. **Round 1A (Intro Cards)** — 3 new words, audio button (`1.0x`), collapsible `Mẹo nhớ`, single `Tiếp` pill.
3. **Round 1B (EN→VI Recognition MCQ)** — Word card + audio + collapsible `Mẹo nhớ` + 4 Vietnamese option cards.
4. **Round 2A (Tap Fill-in-the-Blank)** — Sentence with highlighted blank + 4 English word pills.
5. **Round 2B (Fast Pair Matching)** — 2-column (4 EN vs 4 VI) tap-to-match glass chips.
6. **Round 3 (Real-World Scenario)** — Context pill (`Slack`, `Code Review`, `Sprint Demo`, `Daily`) + short prompt + 4 tappable A/B/C/D cards.
7. **Round 4 (Word Tiles)** — Vietnamese prompt + audio + recessed answer tray + shuffled glass word tiles + `Kiểm tra câu` pill CTA.
8. **Mistake Review** — Replays missed items before summary.
9. **Sprint Summary** — Score, accuracy %, time, Streak update, Box upgrades, `Về trang chủ` pill CTA.
10. **Word Bank (`Kho từ`) & Progress (`Tiến độ`)** — Minimal glass list/filter by Box 0–5 + manual `Sync Google Sheet` button.
