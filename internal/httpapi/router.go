package httpapi

import (
	"encoding/json"
	"io/fs"
	"log/slog"
	"net/http"
	"path"
	"strings"
	"time"
	_ "time/tzdata"

	"github.com/lexisprint/lexisprint/internal/auth"
	"github.com/lexisprint/lexisprint/internal/db"
)

const (
	appVersion      = "0.1.0"
	defaultTimezone = "Asia/Ho_Chi_Minh"
)

// Dependencies groups external services injected into HTTP handlers.
type Dependencies struct {
	Logger         *slog.Logger
	Timezone       string
	StaticFS       fs.FS
	Store          *db.Store
	Syncer         SyncTrigger
	AuthToken      string
	GoogleOAuth    *auth.GoogleOAuth
	SessionManager *auth.SessionManager
	Now            func() time.Time
}

// NewRouter builds the HTTP mux serving /api/* and embedded PWA static files.
func NewRouter(deps Dependencies) http.Handler {
	loc := loadLocation(deps.Timezone, deps.Logger)
	h := newAPIHandler(deps, loc)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", h.handleHealth)
	mux.HandleFunc("GET /api/auth/me", h.handleAuthMe)
	mux.HandleFunc("GET /api/auth/google/login", h.handleGoogleLogin)
	mux.HandleFunc("GET /api/auth/google/callback", h.handleGoogleCallback)
	mux.HandleFunc("POST /api/auth/logout", h.handleAuthLogout)
	mux.HandleFunc("GET /api/settings", h.handleGetSettings)
	mux.HandleFunc("PUT /api/settings", h.handleUpdateSettings)
	mux.HandleFunc("GET /api/stats/summary", h.handleStatsSummary)
	mux.HandleFunc("POST /api/session/start", h.handleSessionStart)
	mux.HandleFunc("POST /api/session/{id}/answer", h.handleSessionAnswer)
	mux.HandleFunc("POST /api/session/{id}/complete", h.handleSessionComplete)
	mux.HandleFunc("GET /api/words", h.handleListWords)
	mux.HandleFunc("POST /api/sync/trigger", h.handleSyncTrigger)
	mux.HandleFunc("/api/", handleAPINotFound)
	mux.HandleFunc("/api", handleAPINotFound)

	if deps.StaticFS != nil {
		mux.Handle("/", spaHandler(deps.StaticFS))
	}

	return AuthMiddleware(deps.AuthToken, deps.GoogleOAuth, h.sessions)(mux)
}

func spaHandler(staticFS fs.FS) http.Handler {
	fileServer := http.FileServer(http.FS(staticFS))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rel := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if rel != "" && rel != "." {
			if info, err := fs.Stat(staticFS, rel); err == nil && !info.IsDir() {
				fileServer.ServeHTTP(w, r)
				return
			}
		}

		data, err := fs.ReadFile(staticFS, "index.html")
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(data)
	})
}

func loadLocation(tz string, logger *slog.Logger) *time.Location {
	tz = strings.TrimSpace(tz)
	if tz == "" {
		tz = defaultTimezone
	}
	loc, err := time.LoadLocation(tz)
	if err == nil {
		return loc
	}
	if logger != nil {
		logger.Warn("invalid timezone; falling back to default", "timezone", tz, "fallback", defaultTimezone, "err", err)
	}
	if fb, fbErr := time.LoadLocation(defaultTimezone); fbErr == nil {
		return fb
	}
	return time.UTC
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
