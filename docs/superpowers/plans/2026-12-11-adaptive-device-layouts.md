# Adaptive Device Layouts (Mobile / Tablet / Desktop) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate awkward stretched empty space on Desktop/Tablet Home cards and tangled multi-breakpoint Tailwind classes by introducing a clean Adaptive Layout architecture (`useDeviceMode` + dedicated `mobile/`, `tablet/`, `desktop/` layout components) while keeping 100% of business logic, state, API calls, i18n, and shared widgets unified.

**Architecture:** A single `useDeviceMode()` hook (`'mobile' | 'tablet' | 'desktop'`) maps viewport widths (`< 768px`, `768px–1199px`, `>= 1200px`) matching Tailwind's `md` (`48rem`) and `desktop` (`75rem`) breakpoints. Navigation chrome (`NavChrome`) delegates to `layouts/mobile/MobileDock`, `layouts/tablet/TabletRail`, and `layouts/desktop/DesktopTopBar`. `HomeScreen` delegates to `HomeMobile`, `HomeTablet`, and `HomeDesktop` (Bento Grid with horizontal Hero Sprint Banner + balanced 6/6 lower row for `MasteryChart` and `Streak + Mini Heatmap`). `ProgressScreen` and `WordBankScreen` adopt wider Desktop containers (`max-w-[1040px]`) and balanced 2-column grids on Tablet/Desktop while preserving compact 1-column ergonomics on Mobile.

**Tech Stack:** React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4, `motion` (Framer Motion v12), `lucide-react`, `i18next` / `react-i18next`, `clsx` + `tailwind-merge`, Vitest + Testing Library.

**Spec:** `specs/04-ui-design-brief.md` (Style 01: iOS 26 Pure Capsule Glass) and `AGENTS.md`.

## Global Constraints

- **Design System:** Strictly Style 01 — iOS 26 Pure Capsule Glass (`.mat-ios-glass`, `.cta-pill`, `#007AFF`, `#38BDF8`, `#0F172A`, `#475569`, `#64748B`, `#10B981`, `#F43F5E`).
- **Tap-Only & Ergonomics:** 100% tap-only; minimum tap target `48 × 48 px` (`min-h-[48px] min-w-[48px]`); zero horizontal overflow on `428×926` (iPhone), `1024×768` (iPad), and `1280×800` / `1920×1080` (Desktop).
- **i18n:** Every fixed UI string MUST live in `web/src/locales/vi.json` and be read via `useTranslation()`. No hardcoded Vietnamese strings in `.tsx`.
- **Icons & Motion:** Use `lucide-react` via `web/src/components/Icons.tsx` and `motion/react` presets from `web/src/lib/motion.ts`. Honor `prefers-reduced-motion: reduce`.
- **Single Binary & Tests:** Every task must keep `cd web && npm test && npm run build` and `go test ./...` green.

## Review Focus

1. **Missing `window.matchMedia` in jsdom/older environments:** `useDeviceMode()` must safely fall back to `'desktop'` (or `window.innerWidth` check) if `window.matchMedia` is undefined in tests, never throwing `TypeError`. (Pinned in Task 1 tests.)
2. **Breakpoint boundary off-by-one (`767px` vs `768px`, `1199px` vs `1200px`):** `767px` must resolve to `'mobile'`, `768px–1199px` to `'tablet'`, and `>= 1200px` to `'desktop'`, matching `md` (`48rem`) and `desktop` (`75rem`). (Pinned in Task 1 tests.)
3. **Hero Card stretched dead space on Desktop/Tablet:** `HomeDesktop` and `HomeTablet` must NOT stretch the Hero Sprint Card vertically to match stacked side cards; Hero Sprint Card uses compact horizontal Bento layout with 4-round mini stepper and zero dead space. (Pinned in Task 2 tests.)
4. **Empty / `< 4 words` state on all 3 Home device views:** When `total_words < 4`, `Bắt đầu ngay` must remain disabled and `Sync Google Sheet` must remain visible and clickable across `HomeMobile`, `HomeTablet`, and `HomeDesktop`. (Pinned in Task 2 tests.)
5. **Stage drill-down & filter parity across Desktop/Mobile:** Clicking `"Xem X từ ở bậc này"` from `MasteryChart` on any device must switch to `Kho từ` pre-filtered to that stage, and `ProgressScreen` / `WordBankScreen` must preserve all `aria-label`s, `role="group"`, and `motion-reduce` classes. (Pinned in Task 3 tests.)

---

### Task 1: Adaptive Device Hook & Split Navigation Chrome (`useDeviceMode` + `layouts/{mobile,tablet,desktop}`)

**Files:**
- Create: `web/src/hooks/useDeviceMode.ts`
- Create: `web/src/hooks/useDeviceMode.test.ts`
- Create: `web/src/layouts/mobile/MobileDock.tsx`
- Create: `web/src/layouts/tablet/TabletRail.tsx`
- Create: `web/src/layouts/desktop/DesktopTopBar.tsx`
- Modify: `web/src/components/NavChrome.tsx`
- Modify: `web/src/App.tsx` (use `useDeviceMode()` for shell padding & container max-width)
- Test: `web/src/screens/HomeScreen.test.tsx` (ensure `NavChrome` tests pass with split layouts)

**Interfaces:**
- Produces:
  - `export type DeviceMode = 'mobile' | 'tablet' | 'desktop';` in `web/src/hooks/useDeviceMode.ts`
  - `export function getDeviceModeForWidth(width: number): DeviceMode` in `web/src/hooks/useDeviceMode.ts`
  - `export function useDeviceMode(): DeviceMode` in `web/src/hooks/useDeviceMode.ts`
  - `export interface NavLayoutProps { activeTab: NavTab; onSelect: (tab: NavTab) => void; }` shared by `MobileDock`, `TabletRail`, `DesktopTopBar`
  - `NavChrome` keeps its exact public signature `NavChromeProps` (`activeTab`, `onSelect`, `hidden`) and accepts optional `deviceMode?: DeviceMode` override for deterministic testing.

- [ ] **Step 1: Write failing unit tests for `useDeviceMode` and `getDeviceModeForWidth`**

Create `web/src/hooks/useDeviceMode.test.ts` testing:
- `getDeviceModeForWidth(428) === 'mobile'`
- `getDeviceModeForWidth(767) === 'mobile'`
- `getDeviceModeForWidth(768) === 'tablet'`
- `getDeviceModeForWidth(1024) === 'tablet'`
- `getDeviceModeForWidth(1199) === 'tablet'`
- `getDeviceModeForWidth(1200) === 'desktop'`
- `getDeviceModeForWidth(1920) === 'desktop'`
- `useDeviceMode()` safely falls back using `window.innerWidth` when `window.matchMedia` is undefined and updates when a `resize` event fires.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run src/hooks/useDeviceMode.test.ts`
Expected: FAIL because `web/src/hooks/useDeviceMode.ts` does not exist yet.

- [ ] **Step 3: Implement `useDeviceMode.ts` and split `MobileDock`, `TabletRail`, `DesktopTopBar`**

- Implement `getDeviceModeForWidth(width: number): DeviceMode` and `useDeviceMode(): DeviceMode` in `web/src/hooks/useDeviceMode.ts` using `matchMedia` listeners (`(min-width: 1200px)` and `(min-width: 768px)`) with graceful fallback to `window.innerWidth` + `resize` listener.
- Create `web/src/layouts/mobile/MobileDock.tsx` (bottom floating capsule dock above `env(safe-area-inset-bottom)` with `layoutId="lexisprint-nav-pill"`).
- Create `web/src/layouts/tablet/TabletRail.tsx` (left floating 68px glass rail `rounded-[28px]` with `layoutId="lexisprint-nav-pill"` and `sr-only` labels).
- Create `web/src/layouts/desktop/DesktopTopBar.tsx` (top centered floating glass capsule `top-5` with `layoutId="lexisprint-nav-pill"`).
- Update `web/src/components/NavChrome.tsx` to render the matching layout via `useDeviceMode()` (or optional `deviceMode` prop).
- Update `web/src/App.tsx` to compute `shellClassName` and `<main>` container width (`max-w-[1040px]` on desktop, `max-w-[920px]` on tablet, full width on mobile) cleanly from `useDeviceMode()`.

- [ ] **Step 4: Run Vitest suite to verify Task 1 passes**

Run: `cd web && npm test`
Expected: All unit tests PASS (including `useDeviceMode.test.ts` and `HomeScreen.test.tsx`).

- [ ] **Step 5: Commit Task 1**

```bash
git add web/src/hooks/ web/src/layouts/ web/src/components/NavChrome.tsx web/src/App.tsx web/src/screens/HomeScreen.test.tsx
git commit -m "feat(ui): add useDeviceMode hook and split NavChrome into mobile/tablet/desktop layouts"
```

---

### Task 2: Redesign `HomeScreen` per Device (`HomeMobile`, `HomeTablet`, `HomeDesktop`) with Bento Grid

**Files:**
- Modify: `web/src/locales/vi.json` (add 4-round mini stepper labels & estimated duration `~3–5 phút`)
- Create: `web/src/screens/home/HomeMobile.tsx`
- Create: `web/src/screens/home/HomeTablet.tsx`
- Create: `web/src/screens/home/HomeDesktop.tsx`
- Create: `web/src/screens/home/SprintHeroParts.tsx` (shared radial ring, 3 queue pills, 4-round mini stepper, insufficient-words banner, and CTA button — zero duplicated logic!)
- Modify: `web/src/screens/HomeScreen.tsx` (thin orchestrator computing derived metrics once and delegating to `HomeMobile` / `HomeTablet` / `HomeDesktop` via `useDeviceMode()`)
- Modify: `web/src/screens/HomeScreen.test.tsx` (test all 3 device views + `< 4 words` state + 4-round mini stepper + `onInspectStage`)

**Interfaces:**
- Consumes: `useDeviceMode` / `DeviceMode` from `web/src/hooks/useDeviceMode.ts`, `MasteryChart`, `StreakHeatmap`
- Produces:
  - `HomeScreen` keeps its exact `HomeScreenProps` (plus optional `deviceMode?: DeviceMode` for deterministic tests)
  - `HomeViewModel` in `web/src/screens/home/SprintHeroParts.tsx` carrying pre-computed counts, ring ratio, streak, and callbacks to `HomeMobile`, `HomeTablet`, `HomeDesktop`.

- [ ] **Step 1: Write failing tests in `web/src/screens/HomeScreen.test.tsx`**

Add tests verifying:
- `HomeScreen` with `deviceMode="desktop"` renders the horizontal Bento Hero Banner, the 4-round mini stepper (`Nhận diện`, `Điền từ`, `Tình huống`, `Ghép câu`), the 6-stage `MasteryChart`, and the Streak + compact `StreakHeatmap` card.
- `HomeScreen` with `deviceMode="mobile"` renders the compact vertical stack with `Bắt đầu ngay` CTA, `Chuỗi ngày học`, and `MasteryChart`.
- `HomeScreen` with `deviceMode="tablet"` renders the balanced 2-row tablet layout with disabled CTA and visible `Sync Google Sheet` button when `total_words < 4`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run src/screens/HomeScreen.test.tsx`
Expected: FAIL because `deviceMode` prop and 4-round mini stepper do not exist yet.

- [ ] **Step 3: Implement `SprintHeroParts.tsx`, `HomeMobile.tsx`, `HomeTablet.tsx`, `HomeDesktop.tsx`, and update `HomeScreen.tsx` & `vi.json`**

- Add `home.sprintSteps` (`["Nhận diện", "Điền từ", "Tình huống", "Ghép câu"]`) and `home.estimatedTime` (`"~3–5 phút"`) to `web/src/locales/vi.json`.
- Extract shared Hero sub-parts (`SprintRing`, `QueuePills`, `SprintMiniStepper`, `InsufficientWordsCard`, `StartSprintButton`, `StreakSummaryCard`) into `web/src/screens/home/SprintHeroParts.tsx`.
- Implement `HomeDesktop.tsx`:
  - Top row: full-width horizontal Hero Glass Banner (`grid-cols-[auto_1fr_auto] items-center gap-7 p-7`) — Ring on left, Title + Queue Pills + 4-round Mini Stepper in middle, primary CTA + `~3–5 phút` on right. Zero dead vertical space!
  - Bottom row: balanced 2-column grid (`grid-cols-12 gap-5 items-start`): left 7 cols = `MasteryChart` (spacious, full labels, zero truncation), right 5 cols = `Chuỗi ngày học` + compact 4-week `StreakHeatmap` (`weeks={4}`).
- Implement `HomeTablet.tsx`:
  - Top row: compact horizontal Hero Banner (`flex-row items-center justify-between gap-6 p-6`).
  - Bottom row: balanced `grid-cols-2 gap-4 items-start` (`MasteryChart` + `Chuỗi ngày học` & compact 4-week `StreakHeatmap`).
- Implement `HomeMobile.tsx`:
  - Compact single-column stack (`flex-col gap-4`) with zero artificial `items-stretch` gaps: Hero Card (`p-5`, Ring + 3 pills + compact stepper + full-width `Bắt đầu ngay` CTA), followed by compact `Chuỗi ngày học` card and `MasteryChart`.
- Update `web/src/screens/HomeScreen.tsx` to build `HomeViewModel` and render the active device view.

- [ ] **Step 4: Run Vitest suite to verify Task 2 passes**

Run: `cd web && npm test`
Expected: All tests PASS.

- [ ] **Step 5: Commit Task 2**

```bash
git add web/src/locales/vi.json web/src/screens/home/ web/src/screens/HomeScreen.tsx web/src/screens/HomeScreen.test.tsx
git commit -m "feat(home): redesign HomeScreen with adaptive Mobile/Tablet/Desktop Bento layouts"
```

---

### Task 3: Adaptive Desktop/Tablet/Mobile Layouts for `ProgressScreen` & `WordBankScreen` + Full Verification

**Files:**
- Modify: `web/src/screens/ProgressScreen.tsx` (use `useDeviceMode()` for balanced 2-column `MasteryChart` + `StreakHeatmap` on Desktop/Tablet, 1-column on Mobile; container `max-w-[1040px]` on Desktop)
- Modify: `web/src/screens/WordBankScreen.tsx` (use `useDeviceMode()` for 2-column glass word card grid on Desktop, 1-column on Mobile/Tablet; container `max-w-[1040px]` on Desktop)
- Modify: `web/src/screens/WordBankProgress.test.tsx` (verify Desktop 2-column grid & Mobile 1-column stack + `initialBox` drill-down)
- Rebuild: `web/dist` + `bin/lexisprint.exe`

**Interfaces:**
- Consumes: `useDeviceMode` / `DeviceMode` from `web/src/hooks/useDeviceMode.ts`.
- Produces: Optional `deviceMode?: DeviceMode` prop on `ProgressScreenProps` and `WordBankScreenProps` for deterministic testing.

- [ ] **Step 1: Write failing tests in `web/src/screens/WordBankProgress.test.tsx`**

Add tests verifying:
- `WordBankScreen` with `deviceMode="desktop"` renders the word list in a 2-column grid (`grid-cols-2`), while `deviceMode="mobile"` renders a single-column stack.
- `WordBankScreen` honors `initialBox={1}` by pre-selecting `1 · Chớm nhớ` and querying `listWordsFn` with `box: 1`.
- `ProgressScreen` with `deviceMode="desktop"` renders `MasteryChart` and `StreakHeatmap` in a side-by-side 2-column layout (`grid-cols-2`).

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npx vitest run src/screens/WordBankProgress.test.tsx`
Expected: FAIL because `deviceMode` prop and 2-column Desktop grids are not implemented yet.

- [ ] **Step 3: Update `ProgressScreen.tsx` and `WordBankScreen.tsx`**

- In `ProgressScreen.tsx`: accept optional `deviceMode?: DeviceMode` (default `useDeviceMode()`). On `desktop` / `tablet`, place `MasteryChart` and `StreakHeatmap` side-by-side in `grid grid-cols-2 gap-5 items-stretch`; on `mobile`, keep single-column vertical stack. Widen outer section to `max-w-[1040px]`.
- In `WordBankScreen.tsx`: accept optional `deviceMode?: DeviceMode` (default `useDeviceMode()`). On `desktop`, render the word cards `<ul>` as `grid grid-cols-2 gap-4`; on `mobile` / `tablet`, keep `flex flex-col gap-3.5`. Widen outer section to `max-w-[1040px]`.

- [ ] **Step 4: Run full frontend + backend verification and rebuild**

Run:
```bash
cd web && npm test && npm run build
cd .. && go vet ./... && go test ./... && go build -o bin/lexisprint.exe ./cmd/lexisprint
```
Expected: All Vitest tests PASS, `tsc --noEmit && vite build` succeeds, `go vet` & `go test ./...` PASS, Go binary builds cleanly.

- [ ] **Step 5: Commit Task 3**

```bash
git add web/src/screens/ProgressScreen.tsx web/src/screens/WordBankScreen.tsx web/src/screens/WordBankProgress.test.tsx web/dist/
git commit -m "feat(ui): add adaptive Desktop/Tablet/Mobile grids for Progress and WordBank screens"
```
