package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
)

const (
	// SessionCookieName is the HttpOnly signed session cookie for Google-authenticated users.
	SessionCookieName = "lexisprint_session"
	// OAuthStateCookieName stores the short-lived CSRF state token during Google OAuth login.
	OAuthStateCookieName = "lexisprint_oauth_state"

	defaultSessionTTL = 30 * 24 * time.Hour
	oauthStateTTL     = 10 * time.Minute
)

type sessionPayload struct {
	UserID int64 `json:"uid"`
	Exp    int64 `json:"exp"`
}

// SessionManager signs and verifies stateless HMAC-SHA256 session cookies.
type SessionManager struct {
	secret []byte
	ttl    time.Duration
	now    func() time.Time
}

// NewSessionManager creates a SessionManager using secret.
// If secret is empty, a random ephemeral 32-byte key is generated for the process lifetime.
func NewSessionManager(secret string, now func() time.Time) *SessionManager {
	key := []byte(strings.TrimSpace(secret))
	if len(key) == 0 {
		key = make([]byte, 32)
		_, _ = rand.Read(key)
	}
	if now == nil {
		now = time.Now
	}
	return &SessionManager{
		secret: key,
		ttl:    defaultSessionTTL,
		now:    now,
	}
}

// Sign produces a compact signed token encoding userID and expiration.
func (m *SessionManager) Sign(userID int64) (string, error) {
	if userID <= 0 {
		return "", errors.New("auth: invalid user id")
	}
	raw, err := json.Marshal(sessionPayload{
		UserID: userID,
		Exp:    m.now().Add(m.ttl).Unix(),
	})
	if err != nil {
		return "", err
	}
	payloadB64 := base64.RawURLEncoding.EncodeToString(raw)
	sig := m.mac(payloadB64)
	return "v1." + payloadB64 + "." + sig, nil
}

// Verify checks the HMAC signature and expiration, returning the embedded user ID.
func (m *SessionManager) Verify(token string) (int64, bool) {
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) != 3 || parts[0] != "v1" {
		return 0, false
	}
	expectedSig := m.mac(parts[1])
	if !hmac.Equal([]byte(parts[2]), []byte(expectedSig)) {
		return 0, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return 0, false
	}
	var payload sessionPayload
	if err := json.Unmarshal(raw, &payload); err != nil {
		return 0, false
	}
	if payload.UserID <= 0 || m.now().Unix() >= payload.Exp {
		return 0, false
	}
	return payload.UserID, true
}

// SetCookie writes the signed HttpOnly session cookie onto w.
func (m *SessionManager) SetCookie(w http.ResponseWriter, r *http.Request, userID int64, publicURL string) error {
	tok, err := m.Sign(userID)
	if err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    tok,
		Path:     "/",
		MaxAge:   int(m.ttl.Seconds()),
		HttpOnly: true,
		Secure:   isSecureRequest(r, publicURL),
		SameSite: http.SameSiteLaxMode,
	})
	return nil
}

// ClearCookie removes the session cookie.
func (m *SessionManager) ClearCookie(w http.ResponseWriter, r *http.Request, publicURL string) {
	http.SetCookie(w, &http.Cookie{
		Name:     SessionCookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   isSecureRequest(r, publicURL),
		SameSite: http.SameSiteLaxMode,
	})
}

// VerifyRequest extracts and verifies the session cookie from r.
func (m *SessionManager) VerifyRequest(r *http.Request) (int64, bool) {
	c, err := r.Cookie(SessionCookieName)
	if err != nil || c == nil {
		return 0, false
	}
	return m.Verify(c.Value)
}

// RandomState generates a URL-safe random CSRF state token.
func RandomState() (string, error) {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// SetOAuthStateCookie stores the OAuth CSRF state in an HttpOnly cookie.
func SetOAuthStateCookie(w http.ResponseWriter, r *http.Request, state, publicURL string) {
	http.SetCookie(w, &http.Cookie{
		Name:     OAuthStateCookieName,
		Value:    state,
		Path:     "/",
		MaxAge:   int(oauthStateTTL.Seconds()),
		HttpOnly: true,
		Secure:   isSecureRequest(r, publicURL),
		SameSite: http.SameSiteLaxMode,
	})
}

// ClearOAuthStateCookie removes the temporary OAuth CSRF state cookie.
func ClearOAuthStateCookie(w http.ResponseWriter, r *http.Request, publicURL string) {
	http.SetCookie(w, &http.Cookie{
		Name:     OAuthStateCookieName,
		Value:    "",
		Path:     "/",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   isSecureRequest(r, publicURL),
		SameSite: http.SameSiteLaxMode,
	})
}

func (m *SessionManager) mac(payloadB64 string) string {
	h := hmac.New(sha256.New, m.secret)
	_, _ = h.Write([]byte(payloadB64))
	return base64.RawURLEncoding.EncodeToString(h.Sum(nil))
}

func isSecureRequest(r *http.Request, publicURL string) bool {
	if strings.HasPrefix(strings.ToLower(strings.TrimSpace(publicURL)), "https://") {
		return true
	}
	if r == nil {
		return false
	}
	if r.TLS != nil {
		return true
	}
	return strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Forwarded-Proto")), "https")
}
