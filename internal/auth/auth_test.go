package auth_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/lexisprint/lexisprint/internal/auth"
)

func TestSessionManagerSignVerifyAndExpiry(t *testing.T) {
	now := time.Date(2026, 12, 13, 0, 0, 0, 0, time.UTC)
	mgr := auth.NewSessionManager("super-secret-key", func() time.Time { return now })

	token, err := mgr.Sign(42)
	if err != nil {
		t.Fatalf("Sign: %v", err)
	}
	uid, ok := mgr.Verify(token)
	if !ok || uid != 42 {
		t.Fatalf("Verify valid token: got uid=%d ok=%v", uid, ok)
	}

	// Tampered token must fail.
	if _, ok := mgr.Verify(token + "x"); ok {
		t.Fatal("expected tampered token to be rejected")
	}

	// Expired token must fail.
	now = now.Add(31 * 24 * time.Hour)
	if _, ok := mgr.Verify(token); ok {
		t.Fatal("expected expired token to be rejected")
	}
}

func TestGoogleOAuthExchangeAndAllowlist(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/token":
			_ = json.NewEncoder(w).Encode(map[string]string{"access_token": "tok-123"})
		case "/userinfo":
			if r.Header.Get("Authorization") != "Bearer tok-123" {
				http.Error(w, "unauthorized", http.StatusUnauthorized)
				return
			}
			_ = json.NewEncoder(w).Encode(auth.GoogleUserInfo{
				Sub:     "google-sub-99",
				Email:   "Alice@Example.com",
				Name:    "Alice Nguyen",
				Picture: "https://example.com/alice.png",
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	provider := auth.NewGoogleOAuth("cid", "csecret", "https://lexisprint.fly.dev", "")
	provider.TokenEndpoint = srv.URL + "/token"
	provider.UserInfoEndpoint = srv.URL + "/userinfo"

	if !provider.Enabled() {
		t.Fatal("expected provider to be enabled")
	}
	authURL := provider.AuthURL("https://lexisprint.fly.dev/api/auth/google/callback", "state-1")
	if !strings.Contains(authURL, "client_id=cid") || !strings.Contains(authURL, "state=state-1") {
		t.Fatalf("unexpected auth URL: %s", authURL)
	}

	info, err := provider.ExchangeAndFetchUser(context.Background(), "code-abc", "https://lexisprint.fly.dev/api/auth/google/callback")
	if err != nil {
		t.Fatalf("ExchangeAndFetchUser: %v", err)
	}
	if info.Sub != "google-sub-99" || info.Email != "Alice@Example.com" {
		t.Fatalf("unexpected userinfo: %+v", info)
	}
	if !provider.IsEmailAllowed("anyone@gmail.com") {
		t.Fatal("empty allowlist should allow any Google account")
	}

	restricted := auth.NewGoogleOAuth("cid", "csecret", "", "alice@example.com, bob@example.com")
	if !restricted.IsEmailAllowed("Alice@Example.com") {
		t.Fatal("expected case-insensitive allowlist match")
	}
	if restricted.IsEmailAllowed("stranger@gmail.com") {
		t.Fatal("expected stranger email to be rejected")
	}
}
