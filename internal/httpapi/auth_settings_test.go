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

	// 6. GET /api/auth/me now returns Alice with her saved sheet_url.
	meReq := httptest.NewRequest(http.MethodGet, "/api/auth/me", nil)
	meReq.AddCookie(sessCookie)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, meReq)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "alice@gmail.com") {
		t.Fatalf("expected authenticated Alice in /api/auth/me, got %d %s", rec.Code, rec.Body.String())
	}
}
