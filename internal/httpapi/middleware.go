package httpapi

import (
	"crypto/subtle"
	"net/http"
	"strings"
)

const authCookieName = "lexisprint_token"

// AuthMiddleware protects all /api/* routes (except GET/HEAD /api/health) when token is non-empty.
// Accepted credentials are Authorization: Bearer <token> or the lexisprint_token cookie.
func AuthMiddleware(token string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		if token == "" {
			return next
		}
		expected := []byte(token)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !strings.HasPrefix(r.URL.Path, "/api/") && r.URL.Path != "/api" {
				next.ServeHTTP(w, r)
				return
			}
			if (r.Method == http.MethodGet || r.Method == http.MethodHead) && r.URL.Path == "/api/health" {
				next.ServeHTTP(w, r)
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
	if auth := r.Header.Get("Authorization"); len(auth) > 7 && strings.EqualFold(auth[:7], "Bearer ") {
		if subtle.ConstantTimeCompare([]byte(auth[7:]), expected) == 1 {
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
