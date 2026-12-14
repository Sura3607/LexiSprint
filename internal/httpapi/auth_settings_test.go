package httpapi_test

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/lexisprint/lexisprint/internal/auth"
	"github.com/lexisprint/lexisprint/internal/db"
	"github.com/lexisprint/lexisprint/internal/httpapi"
)

func TestGoogleAuthFlowAndUserSettings(t *testing.T) {
	store, err := db.Open(filepath.Join(t.TempDir(), "auth.db"))
	if err != nil {
		t.Fatalf("db.Open: %v", err)
	}
	defer func() { _ = store.Close() }()

	// Mock Google OAuth token & userinfo endpoints
	googleSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/token":
			_ = json.NewEncoder(w).Encode(map[string]string{"access_token": "google-tok"})
		case "/userinfo":
			_ = json.NewEncoder(w).Encode(auth.GoogleUserInfo{
				Sub:     "sub-alice",
				Email:   "alice@gmail.com",
				Name:    "Alice",
				Picture: "https://example.com/a.png",
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer googleSrv.Close()

	provider := auth.NewGoogleOAuth("client-id", "client-secret", "https://lexisprint.fly.dev", "")
	provider.TokenEndpoint = googleSrv.URL + "/token"
	provider.UserInfoEndpoint = googleSrv.URL + "/userinfo"
	sessions := auth.NewSessionManager("test-secret", func() time.Time {
		return time.Date(2026, 12, 13, 10, 0, 0, 0, time.UTC)
	})

	router := httpapi.NewRouter(httpapi.Dependencies{
		Store:          store,
		Timezone:       "Asia/Ho_Chi_Minh",
		GoogleOAuth:    provider,
		SessionManager: sessions,
	})

	// 1. Unauthenticated /api/auth/me returns auth_mode=google, authenticated=false.
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/auth/me", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/auth/me status=%d", rec.Code)
	}
	var meResp struct {
		AuthMode      string `json:"auth_mode"`
		Authenticated bool   `json:"authenticated"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &meResp)
	if meResp.AuthMode != "google" || meResp.Authenticated {
		t.Fatalf("unexpected unauth /api/auth/me: %+v", meResp)
	}

	// 2. Protected route returns 401 before login.
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/stats/summary", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 before login, got %d", rec.Code)
	}

	// 3. Start Google login -> capture state cookie and redirect state param.
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/auth/google/login", nil))
	if rec.Code != http.StatusFound {
		t.Fatalf("expected 302 from login, got %d", rec.Code)
	}
	var stateCookie *http.Cookie
	for _, c := range rec.Result().Cookies() {
		if c.Name == auth.OAuthStateCookieName {
			stateCookie = c
		}
	}
	if stateCookie == nil || stateCookie.Value == "" {
		t.Fatal("missing OAuth state cookie")
	}

	// 4. Complete Google callback -> sets session cookie.
	cbReq := httptest.NewRequest(http.MethodGet, "/api/auth/google/callback?code=abc&state="+stateCookie.Value, nil)
	cbReq.AddCookie(stateCookie)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, cbReq)
	if rec.Code != http.StatusFound || rec.Header().Get("Location") != "/" {
		t.Fatalf("expected redirect to /, got status=%d loc=%q", rec.Code, rec.Header().Get("Location"))
	}
	var sessCookie *http.Cookie
	for _, c := range rec.Result().Cookies() {
		if c.Name == auth.SessionCookieName {
			sessCookie = c
		}
	}
	if sessCookie == nil || sessCookie.Value == "" {
		t.Fatal("missing session cookie after callback")
	}

	// 5. PUT /api/settings validates Google Sheet URL and persists for Alice.
	badReq := httptest.NewRequest(http.MethodPut, "/api/settings", bytes.NewBufferString(`{"sheet_url":"http://127.0.0.1/evil"}`))
	badReq.AddCookie(sessCookie)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, badReq)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for non-google url, got %d", rec.Code)
	}

	goodBody := `{"sheet_url":"https://docs.google.com/spreadsheets/d/1JjxeEodq1MczRdn0aIOUQNjHUkQpCbtRRLZXiyTRC2Y/edit?usp=sharing","sheet_tab":"Inbox"}`
	goodReq := httptest.NewRequest(http.MethodPut, "/api/settings", bytes.NewBufferString(goodBody))
	goodReq.AddCookie(sessCookie)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, goodReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 saving settings, got %d body=%s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "gviz/tq") {
		t.Fatalf("expected normalized gviz/tq url in response, got %s", rec.Body.String())
	}

	// 6. GET /api/auth/me now returns Alice with her saved sheet_url and default daily_pace.
	meReq := httptest.NewRequest(http.MethodGet, "/api/auth/me", nil)
	meReq.AddCookie(sessCookie)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, meReq)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "alice@gmail.com") {
		t.Fatalf("expected authenticated Alice in /api/auth/me, got %d %s", rec.Code, rec.Body.String())
	}
	var meAfter struct {
		User struct {
			DailyPace string `json:"daily_pace"`
			SheetURL  string `json:"sheet_url"`
		} `json:"user"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &meAfter); err != nil {
		t.Fatalf("unmarshal /api/auth/me: %v", err)
	}
	if meAfter.User.DailyPace != "medium" {
		t.Fatalf("default user daily_pace = %q, want medium", meAfter.User.DailyPace)
	}

	// 7. GET /api/settings returns daily_pace=medium.
	getSetReq := httptest.NewRequest(http.MethodGet, "/api/settings", nil)
	getSetReq.AddCookie(sessCookie)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, getSetReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /api/settings status=%d body=%s", rec.Code, rec.Body.String())
	}
	var settingsBody struct {
		SheetURL  string `json:"sheet_url"`
		SheetTab  string `json:"sheet_tab"`
		DailyPace string `json:"daily_pace"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &settingsBody); err != nil {
		t.Fatalf("unmarshal GET /api/settings: %v", err)
	}
	if settingsBody.DailyPace != "medium" {
		t.Fatalf("GET /api/settings daily_pace = %q, want medium", settingsBody.DailyPace)
	}

	// 8. Invalid daily_pace returns 400 INVALID_DAILY_PACE.
	for _, invalidBody := range []string{`{"daily_pace":"turbo"}`, `{"daily_pace":""}`} {
		badPaceReq := httptest.NewRequest(http.MethodPut, "/api/settings", bytes.NewBufferString(invalidBody))
		badPaceReq.AddCookie(sessCookie)
		rec = httptest.NewRecorder()
		router.ServeHTTP(rec, badPaceReq)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("PUT %s status=%d, want 400 body=%s", invalidBody, rec.Code, rec.Body.String())
		}
		var errEnv struct {
			Error struct {
				Code string `json:"code"`
			} `json:"error"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &errEnv); err != nil {
			t.Fatalf("invalid error json: %v", err)
		}
		if errEnv.Error.Code != "INVALID_DAILY_PACE" {
			t.Fatalf("PUT %s error.code=%q, want INVALID_DAILY_PACE", invalidBody, errEnv.Error.Code)
		}
	}

	// 9. Pace-only update (omitted sheet_url OR empty sheet_url with daily_pace set) preserves sheet_url and sync_state.
	alice, err := store.GetUserByGoogleSub(t.Context(), "sub-alice")
	if err != nil {
		t.Fatalf("GetUserByGoogleSub: %v", err)
	}
	ctxAlice := db.WithUserID(t.Context(), alice.ID)
	if err := store.SaveSyncState(ctxAlice, db.SyncState{LastCSVHash: "keep-my-hash"}); err != nil {
		t.Fatalf("SaveSyncState: %v", err)
	}

	paceOnlyReq := httptest.NewRequest(http.MethodPut, "/api/settings", bytes.NewBufferString(`{"daily_pace":"low"}`))
	paceOnlyReq.AddCookie(sessCookie)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, paceOnlyReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("PUT pace-only status=%d body=%s", rec.Code, rec.Body.String())
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &settingsBody)
	if settingsBody.DailyPace != "low" || settingsBody.SheetURL == "" {
		t.Fatalf("pace-only update unexpected body: %+v", settingsBody)
	}
	stAfterPace, err := store.GetSyncState(ctxAlice)
	if err != nil || stAfterPace.LastCSVHash != "keep-my-hash" {
		t.Fatalf("pace-only update wiped sync_state: %+v err=%v", stAfterPace, err)
	}

	// Empty sheet_url + daily_pace set is also treated as pace-only update leaving sheet fields & sync_state untouched.
	emptySheetPaceReq := httptest.NewRequest(http.MethodPut, "/api/settings", bytes.NewBufferString(`{"sheet_url":"","daily_pace":"high"}`))
	emptySheetPaceReq.AddCookie(sessCookie)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, emptySheetPaceReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("PUT empty sheet + pace status=%d body=%s", rec.Code, rec.Body.String())
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &settingsBody)
	if settingsBody.DailyPace != "high" || settingsBody.SheetURL == "" {
		t.Fatalf("empty sheet + pace unexpected body: %+v", settingsBody)
	}
	stAfterEmptySheetPace, err := store.GetSyncState(ctxAlice)
	if err != nil || stAfterEmptySheetPace.LastCSVHash != "keep-my-hash" {
		t.Fatalf("empty sheet + pace wiped sync_state: %+v err=%v", stAfterEmptySheetPace, err)
	}

	// Sheet-only update (daily_pace omitted) leaves daily_pace unchanged.
	sheetOnlyReq := httptest.NewRequest(http.MethodPut, "/api/settings", bytes.NewBufferString(`{"sheet_url":"https://docs.google.com/spreadsheets/d/1JjxeEodq1MczRdn0aIOUQNjHUkQpCbtRRLZXiyTRC2Y/edit?usp=sharing","sheet_tab":"Work"}`))
	sheetOnlyReq.AddCookie(sessCookie)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, sheetOnlyReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("PUT sheet-only status=%d body=%s", rec.Code, rec.Body.String())
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &settingsBody)
	if settingsBody.DailyPace != "high" || settingsBody.SheetTab != "Work" {
		t.Fatalf("sheet-only update unexpected body: %+v", settingsBody)
	}
}
