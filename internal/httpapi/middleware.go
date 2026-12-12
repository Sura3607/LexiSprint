package httpapi

import (
	"crypto/subtle"
	"net/http"
	"strings"

	"github.com/lexisprint/lexisprint/internal/auth"
	"github.com/lexisprint/lexisprint/internal/db"
)

const authCookieName = "lexisprint_token"

func isPublicAPIRoute(r *http.Request) bool {
	p := r.URL.Path
	if (r.Method == http.MethodGet || r.Method == http.MethodHead) && p == "/api/health" {
		return true
	}
	switch p {
	case "/api/auth/me", "/api/auth/google/login", "/api/auth/google/callback", "/api/auth/logout":
		return true
	}
	return false
}

// AuthMiddleware protects all /api/* routes (except public health and auth endpoints).
// When Google OAuth is enabled, it verifies the signed HttpOnly session cookie and attaches
// the user ID to r.Context(). Otherwise it falls back to optional static APP_AUTH_TOKEN.
func AuthMiddleware(token string, googleOAuth *auth.GoogleOAuth, sessions *auth.SessionManager) func(http.Handler) http.Handler {
	googleEnabled := googleOAuth != nil && googleOAuth.Enabled() && sessions != nil
	expected := []byte(token)

	return func(next http.Handler) http.Handler {
		if !googleEnabled && token == "" {
			return next
		}

		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !strings.HasPrefix(r.URL.Path, "/api/") && r.URL.Path != "/api" {
				next.ServeHTTP(w, r)
				return
			}
			if isPublicAPIRoute(r) {
				next.ServeHTTP(w, r)
				return
			}

			if googleEnabled {
				if userID, ok := sessions.VerifyRequest(r); ok {
					next.ServeHTTP(w, r.WithContext(db.WithUserID(r.Context(), userID)))
					return
				}
				writeError(w, http.StatusUnauthorized, "UNAUTHORIZED", "please sign in with Google")
				return
			}

			if hasValidToken(r, expected) {
				next.ServeHTTP(w, r)
				return
			}
			writeError(w, http.StatusUnauthorized, "UNAUTHORIZED", "missing or invalid authentication token")
		})
	}
}

func hasValidToken(r *http.Request, expected []byte) bool {
	if authHeader := r.Header.Get("Authorization"); len(authHeader) > 7 && strings.EqualFold(authHeader[:7], "Bearer ") {
		if subtle.ConstantTimeCompare([]byte(authHeader[7:]), expected) == 1 {
			return true
		}
	}
	if cookie, err := r.Cookie(authCookieName); err == nil {
		if subtle.ConstantTimeCompare([]byte(cookie.Value), expected) == 1 {
			return true
		}
	}
	return false
}
