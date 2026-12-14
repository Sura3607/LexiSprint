# 01 — Learning Engine & Algorithm Specification

## 1. Leitner Spaced Repetition System (SRS)

Every vocabulary item has an SRS state with a **Box level from 0 to 5**.

### 1.1 Box Intervals

| Box | Meaning | Next Review Interval |
| --- | --- | --- |
| **Box 0** | New / unseen word | `0 days` (eligible immediately) |
| **Box 1** | Learning / recently missed | `1 day` |
| **Box 2** | Short-term recall | `3 days` |
| **Box 3** | Familiar | `7 days` |
| **Box 4** | Strong recall | `14 days` |
| **Box 5** | Mastered | `30 days` |

### 1.2 State Transition Rules

When a word is evaluated during a sprint (evaluated once per word per sprint based on its sprint outcome, or per-attempt as defined below):

- **All graded attempts for the word in Rounds 1–4 are correct:**
  - `box = min(box + 1, 5)`
  - `next_review_at = today_local + interval(box)`
  - `correct_count += 1`
- **Any graded attempt for the word in Rounds 1–4 is wrong:**
  - `box = 1` (demoted to Box 1 so it returns tomorrow)
  - `next_review_at = today_local + 1 day`
  - `mistake_count += 1`
  - The question is pushed into the end-of-session **Mistake Review** queue.
- **Mistake Review attempts:**
  - Answering correctly in Mistake Review clears the item from the queue and awards partial recovery XP/feedback, but does **not** undo the demotion to Box 1 for that sprint (ensuring true spaced re-verification tomorrow).

### 1.3 Retention Check (Ôn chống quên)

- Purpose: Prevent long-term decay of mastered words.
- Selection rule: In each sprint, pull up to `MaxRetention` (`1`–`2`) random words where `box >= 3` AND `next_review_at <= now` (if none are due, optionally pick up to 1 oldest-reviewed word from `box >= 3` whose last review was ≥ 7 days ago).
- Tagged as `source = "retention_check"` in the session payload.

---

## 2. Daily Sprint Composition & Pace Presets

Users can configure their daily sprint pace (`low`, `medium`, `high`; default `medium`) in **Settings**.

### 2.1 Pace Presets

| Pace | Label (VI) | `MaxNew` | `MaxReview` | `MaxRetention` | Max Pool | Estimated Duration |
| --- | --- | --- | --- | --- | --- | --- |
| `low` | Nhẹ | `3` | `5` | `1` | `9` | `2–3` min |
| `medium` (default) | Vừa | `5` | `6` | `2` | `13` | `4–5` min |
| `high` | Tăng tốc | `8` | `8` | `2` | `18` | `6–8` min |

### 2.2 Pool Selection & Strict New-Word Cap

| Pool Slice | Target Count | Selection Priority |
| --- | --- | --- |
| **New Words** | Up to `MaxNew` (`3` / `5` / `8`) | `box = 0`, oldest ingested first (`id ASC`) |
| **Unmastered Due** | Up to `MaxReview` (`5` / `6` / `8`) | `box IN (1, 2)` and `next_review_at <= today`, ordered by highest `mistake_count DESC`, then oldest `next_review_at ASC`, then `id ASC` |
| **Retention Check** | Up to `MaxRetention` (`1` / `2` / `2`) | `box >= 3` and `next_review_at <= today`, randomized (fallback: up to 1 oldest-reviewed word from `box >= 3` with last review ≥ 7 days ago) |

*Strict New-Word Cap & Backfill Rules:*
- **Minimum DB requirement:** At least `4` words in the user's vocabulary bank are required to start a sprint (`ErrInsufficientWords`).
- **New words are never backfilled:** A sprint never contains more than `MaxNew` new (`box = 0`) words, even on Day 1 when no review or retention words are due.
- **Due-review backfill:** Unused slots up to the preset's max pool (`MaxNew + MaxReview + MaxRetention`) may be filled **only** from unused `Unmastered Due` words first, then unused `Retention Due` words.
- **All-caught-up fallback:** Only when the resulting pool is completely empty (`0` new words and `0` due words) does the engine pull unmastered non-due words and then mastered words (extra practice) up to the preset's max pool so a sprint can still run.

---

## 3. Four-Round Active Recall & Interleaving Flow

### Round 1 — New Word Intro + EN→VI Recognition MCQ
1. **Intro Cards (ungraded):** Show the selected **new words** (`0..MaxNew` per the active pace preset) one by one:
   - Word / phrase + phonetic (if available) + part of speech
   - Concise Vietnamese meaning
   - 1 short example sentence + TTS audio button
   - Expandable drawer: nuance, collocations, memory tip
   - Single tap button: *"Got it / Tiếp"*
2. **Recognition MCQ (graded):** Shuffle all **session pool words** (new + unmastered + retention check selected for the active pace preset).
   - Prompt: English word/phrase (+ audio button).
   - Choices: 4 Vietnamese meanings (1 correct + 3 distractors from other words in DB, preferring same category/part of speech).

### Round 2 — Tap Fill-in-the-Blank & Fast Pair Matching
1. **Fill-in-the-Blank (`min(4, len(pool))` questions, graded):**
   - Prompt: Example sentence with the target word/phrase blanked out (`_____`).
   - Choices: 4 English word/phrase tap chips (1 correct + 3 distractors from session/DB).
2. **Fast Pair Matching (flexible board count, graded):**
   - `len(pool) < 2`: empty (0 boards).
   - `2 <= len(pool) < 4`: **1 board** with `len(pool)` pairs (e.g., 3 pairs when a Day-1 `low` pace pool has 3 words).
   - `4 <= len(pool) <= 7`: **1 board** of 4 pairs.
   - `len(pool) >= 8`: **2 boards** of 4 pairs each.
   - Left column: English words/phrases.
   - Right column: shuffled Vietnamese meanings.
   - User taps one EN tile and one VI tile to clear the pair. Wrong match briefly shakes/highlights and logs a mistake on that word.

### Round 3 — Real-World Scenario MCQ (A/B/C/D)
- **3–4 questions (graded):**
- Context badge: e.g., `Slack`, `Code Review`, `Sprint Demo`, `Daily Life`.
- Prompt: Short realistic situation (1–2 sentences) asking which phrasing is most natural/accurate.
- Choices: 4 options (`A`, `B`, `C`, `D`) — 100% tap-only.
- Post-answer: Brief 1-line feedback + expandable explanation.

### Round 4 — Word Tiles Sentence Assembly (Duolingo Style)
- **2–3 questions (graded):**
- Prompt: Vietnamese meaning (or context cue) + optional audio hint.
- Interactive Bank: 5–8 shuffled phrase chunks / word tiles (grouped into meaningful chunks rather than 15 tiny single words so it stays fast and thumb-friendly on iPhone).
- Interaction: Tap a tile in the bank to append it to the answer tray; tap a tile in the answer tray to remove it; tap "Check".

### End-of-Session — Mistake Review Queue
- Collects every graded question missed in Rounds 1–4.
- Presented one by one after Round 4 until each missed question is answered correctly once.
- If zero mistakes were made, skip directly to the **Sprint Summary**.

---

## 4. Scoring & Daily Streak

### 4.1 Sprint Score
- **Accuracy Score:** `round((first_try_correct / total_graded_questions) * 100)` (0–100%).
- **Speed Bonus / Points:**
  - Base: `+10 pts` per first-try correct answer.
  - Mistake recovery: `+3 pts` per cleared Mistake Review item.
  - Time bonus: `+20 pts` if sprint completed in ≤ 5 minutes (300s) with ≥ 80% accuracy; `+10 pts` if ≤ 7 minutes.
- Store `total_questions`, `correct_count`, `mistake_count`, `duration_seconds`, and `score` per session.

### 4.2 Daily Streak & Automatic Streak Freeze (`giữ chuỗi`)
- Computed using the configured local timezone (`APP_TIMEZONE`, default `Asia/Ho_Chi_Minh`).
- Completing at least **1 sprint** on a calendar day marks that day as completed.
- **Streak counting (`CalculateStreakWithFreezes`):**
  - Completed days contribute `+1` to `current_streak` and `longest_streak`.
  - Frozen-only days (recorded in `streak_freeze_days` and not completed) contribute `+0` to the streak count but bridge the chain so consecutive completed days remain connected.
  - `current_streak` walks backward from today (or yesterday when today is neither completed nor frozen) while each day is either completed or frozen, counting completed days.
  - If today is already completed → `current_streak` stays unchanged (additional sprints still count toward total sprints/XP).
  - If neither today nor yesterday is completed or frozen → `current_streak` resets to `1` upon completing today's sprint.
  - Track both `current_streak` and `longest_streak`.
- **Automatic Streak Freeze Rules:**
  - **Starting balance & cap:** Users start with `0` freezes (no starter freeze). Maximum balance is `2` (`MaxStreakFreezes = 2`).
  - **Earning freezes (`EvaluateFreezeMilestone`):** Every time `current_streak` reaches a new multiple of `7` (`7`, `14`, `21`, …) upon completing a sprint, `+1` freeze is awarded if `streak_freezes < 2`. Each milestone (`last_freeze_milestone`) is recorded and awarded at most once per streak run (if already at the cap of `2`, the milestone is still recorded without exceeding `2`). When a streak breaks, `last_freeze_milestone` resets to `0`.
  - **Automatic consumption & settlement (`SettleStreakFreezes`):**
    - No manual toggle — freezes are consumed automatically.
    - Settlement cutoff is `04:00` local time (`FreezeSettlementHour = 4`): at or after `04:00`, days are settled through yesterday; before `04:00`, days are settled through the day before yesterday.
    - Settlement is idempotent using `last_streak_settled_date` (no-op if `settledThrough <= last_streak_settled_date`) and runs both lazily on `GET /api/stats/summary`, `POST /api/session/start`, and `POST /api/session/{id}/complete`, and periodically every 30 minutes via a background loop.
    - Walking day-by-day after `max(last_streak_settled_date, first_completed_date)` through `settledThrough`:
      - Completed or already-frozen days keep the chain active.
      - Each missed day while the chain is active and `streak_freezes > 0` consumes `1` freeze sequentially and records that date in `streak_freeze_days`.
      - When `streak_freezes == 0` and another day is missed while the chain is active, the streak breaks (`current_streak` becomes `0`, `last_freeze_milestone` resets to `0`, and `streak_freezes` stays `0`).

## 5. Audio / Pronunciation (Web Speech API)
- Use `window.speechSynthesis` with preferred English voices (`en-US` or `en-GB`, preferring enhanced/natural voices on iOS/macOS/Chrome).
- Cancel any in-flight utterance before speaking a new word/sentence so rapid taps stay crisp.
- Provide a normal speed (`1.0x`) tap and optional slow (`0.8x`) tap on intro/sentence cards.
