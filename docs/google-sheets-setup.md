# Google Sheets Queue & Gemini Schedule Setup

LexiSprint uses a **1-way sync** from Google Sheets → SQLite. Gemini's scheduled task appends new B1+–B2 English vocabulary rows to the sheet, and the Go backend pulls them automatically.

## 1. Create the Google Sheet

1. Create a Google Sheet named `LexiSprint Vocabulary`.
2. Rename the first tab to `Inbox`.
3. Put these exact column headers in Row 1 (`A1:M1`):

```text
term | phonetic | part_of_speech | cefr_level | category | meaning_vi | example_en | example_vi | scenario_context | scenario_prompt | scenario_options | word_tiles | note_vi
```

## 2. Choose Read Access Method for Go Backend

### Option A: Published CSV URL (Simplest, No OAuth Setup)
1. In Google Sheets: **File → Share → Publish to web**.
2. Select sheet `Inbox` and format **Comma-separated values (.csv)**.
3. Copy the URL into `GOOGLE_SHEETS_CSV_URL` in `.env` / Fly secrets.

### Option B: Google Sheets API (Private Sheet via Service Account)
1. Create a Google Cloud Service Account with Google Sheets API enabled.
2. Share the Google Sheet (Viewer permission) with the service account email.
3. Provide the JSON key in `GOOGLE_SERVICE_ACCOUNT_JSON` and set `GOOGLE_SHEETS_SPREADSHEET_ID` and `GOOGLE_SHEETS_RANGE=Inbox!A2:M`.

## 3. Suggested Gemini Scheduled Prompt

Use a recurring Gemini prompt (e.g., daily at 05:30 AM) that appends 3–5 fresh rows:

> Generate 5 practical B1+ to B2 English vocabulary items or phrasal verbs useful for a software developer (mix of Slack, code review, sprint demo, and everyday conversation). Avoid duplicates of previously generated words.
> Output columns matching `term | phonetic | part_of_speech | cefr_level | category | meaning_vi | example_en | example_vi | scenario_context | scenario_prompt | scenario_options | word_tiles | note_vi`.
> - `meaning_vi`: concise, max 8 words.
> - `example_en`: short natural sentence (8–14 words) containing `term`.
> - `scenario_options`: 4 pipe-separated (`|`) options where the 1st option is the best/correct answer.
> - `word_tiles`: 4–7 pipe-separated (`|`) phrase chunks that form `example_en`.
> - `note_vi`: brief nuance or memory tip in Vietnamese.
