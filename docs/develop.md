# Development Workflow & TDD Guide (`docs/develop.md`)

LexiSprint follows **Test-Driven Development (TDD)** — specifically **Red → Green → Refactor** and **Outside-In TDD** — for both Backend services and Frontend UI.

## 1. Core Loop: Red → Green → Refactor

For every new feature, service, API endpoint, UI screen, or bug fix:

1. **Red:** Write the failing test first based on the relevant spec (`specs/*`). Run the test to confirm it fails for the right reason.
2. **Green:** Write the **smallest complete implementation** needed to make the test pass (avoid over-engineering or speculative code).
3. **Refactor:** Clean up structure/naming while keeping all tests green.

## 2. Backend TDD Workflow (Go)

Order of implementation for any backend slice:

1. **Domain / Service (`internal/srs`, `internal/sync`, `internal/db`):**
   - Write table-driven tests (`*_test.go`) covering happy paths, edge cases, and error handling.
   - Use deterministic clocks (`func() time.Time`) and temporary SQLite databases (`t.TempDir()`) so tests are fast and isolated.
2. **HTTP API (`internal/httpapi`):**
   - Write `httptest` contract tests matching `specs/03-api-contract.md` (status codes, JSON payload shape, validation errors).
   - Implement the handler to turn the tests green.
3. **Local Verification:**
   ```bash
   go vet ./...
   go test -race -cover ./...
   go build ./...
   ```

## 3. Frontend TDD Workflow (PWA + 3-Device E2E)

Follow **Outside-In TDD** for UI work (Style 01: iOS 26 Pure Capsule Glass per `specs/04-ui-design-brief.md`):

1. **E2E / Acceptance Tests (`e2e/tests/*.spec.ts`):**
   - Write Playwright tests first for the user flow (100% tap-only, zero typing, zero horizontal overflow, expected feedback states) across all 3 device projects:
     - `web` — Desktop Web (`1280×800`, mouse + optional keyboard shortcuts)
     - `iphone` — iPhone 12 Pro Max (`428×926`, touch + thumb-zone ergonomics + safe-area)
     - `ipad` — iPad Landscape (`1024×768`, touch + aligned 2-column layout)
2. **Unit / Component Tests (when needed):**
   - For non-trivial UI state (e.g., Word Tiles tray ordering, Pair Matching board state, Web Speech wrapper), write unit tests before implementing the module.
3. **Implement & Verify:**
   - Build the UI to satisfy the tests, rebuild `web/dist`, and verify with Go embedded assets + Playwright.

## 4. CI Pipeline Gate

Every push / PR to `main` runs `.github/workflows/ci.yml`:

```text
Build (Go Binary) ──▶ Unit Test (Go) ──┬──▶ E2E — Desktop Web
                                       ├──▶ E2E — iPhone
                                       └──▶ E2E — iPad Landscape
```

- Never push code that breaks `go test ./...` or any of the 3 device E2E checks.
- Keep commits small, scoped to one vertical slice (tests + implementation together).
