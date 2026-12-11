# 00 — Product Specification (LexiSprint)

## 1. Vision & Product Goal

**LexiSprint** is a personal English micro-learning web application (PWA) designed to help a single learner build active vocabulary and workplace/daily fluency at **CEFR B1+ → B2** in **3–5 minutes every morning**.

It synchronizes seamlessly across **3 primary devices**:
1. **Desktop Web** (mouse + optional keyboard shortcuts)
2. **iPhone 12 Pro Max** (installed as iOS PWA via *Add to Home Screen*, one-handed thumb use)
3. **iPad** (installed as iPadOS PWA, portrait & landscape support)

## 2. Core Design Pillars

1. **100% Tap-Only Interaction**
   - Open the app → tap Start → finish a sprint without ever opening the on-screen keyboard.
   - All exercises use tap targets (flashcard flips, MCQ buttons, pair matching tiles, word-tile sentence builders).
   - Desktop supports keyboard shortcuts (`1–4`, `Space`, `Enter`) as an optional speed boost.
2. **Minimalist, Low-Text Interface**
   - Calm, uncluttered layout: **1 card or 1 question per screen**.
   - Detailed explanations, grammar notes, collocations, and memory tips are hidden behind an expandable toggle ("More details / Mẹo nhớ") so the main screen stays scannable.
   - Respect iOS/iPadOS safe areas (notch, Dynamic Island, home indicator) in standalone PWA mode.
3. **Zero-Friction Automated Pipeline**
   - A scheduled Gemini job appends fresh B1+–B2 vocabulary (workplace/developer + daily life) into a Google Sheet.
   - The Go backend automatically pulls new rows **1-way** from Google Sheets into SQLite and orchestrates all SRS scheduling, sessions, and streak tracking across devices.

## 3. Target Content Domain (B1+ → B2)

- **Workplace & Developer English:** Slack async updates, PR/code reviews, sprint demos, incident triage, trade-off discussions, polite pushback, estimation.
- **Everyday Communication:** Natural idioms, phrasal verbs, connectors, nuance upgrades (moving from B1 words to crisp B2 expressions).
- **Audio Support:** Instant English pronunciation (TTS via Web Speech API) for every target word/phrase and example sentence.

## 4. Daily User Journey (3–5 Minutes)

1. **Open PWA** → See today's readiness summary (current Daily Streak, due words count, 1 primary "Start Sprint" button).
2. **Round 1 (Intro + Recognition):** Quickly preview 3 new words (with audio), then complete EN→VI recognition MCQ mixing new + unmastered + retention-check words.
3. **Round 2 (Context Fill & Pair Match):** Tap to fill blanks in short sentences and rapidly match EN–VI pairs.
4. **Round 3 (Real-World Scenarios):** Choose the most natural A/B/C/D response for realistic Slack, code review, sprint demo, or daily situations.
5. **Round 4 (Word Tiles):** Tap shuffled phrase/word tiles to assemble a complete spoken/written sentence.
6. **Mistake Review (Conditional):** Any missed items from Rounds 1–4 are immediately re-queued at the end of the sprint until answered correctly.
7. **Sprint Summary:** Show score (accuracy + elapsed time), updated Daily Streak, and Box upgrades.

## 5. Scope

### MVP (v1)
- Single-user personal deployment (optional simple passcode/token lock).
- Automated 1-way Google Sheets → SQLite ingestion + manual "Sync Now" trigger.
- Leitner SRS engine (Box 0→5) + Retention Check.
- Complete 4-round sprint engine + Mistake Review queue.
- Daily Streak & session score tracking.
- Web Speech API pronunciation for words & example sentences.
- Responsive PWA supporting Desktop, iPhone 12 Pro Max, and iPad.

### Future / Post-MVP (Out of Scope for v1)
- Multi-user accounts / OAuth.
- Custom audio uploads or paid cloud TTS APIs (can be added later as an adapter).
- Offline-first mutation sync queue (v1 assumes quick online access to the personal Go server; read caching of static shell via Service Worker is included).
- Writing/speaking free-form AI grading.
