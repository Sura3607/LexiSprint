package httpapi

import (
	"encoding/json"
	"io/fs"
	"log/slog"
	"net/http"
	"time"
)

const appVersion = "0.1.0"

// Dependencies groups external services injected into HTTP handlers.
type Dependencies struct {
	Logger   *slog.Logger
	Timezone string
	StaticFS fs.FS
}

// NewRouter builds the HTTP mux serving /api/* and embedded PWA static files.
func NewRouter(deps Dependencies) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		loc, err := time.LoadLocation(deps.Timezone)
		if err != nil {
			loc = time.UTC
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"status":  "ok",
			"service": "lexisprint",
			"version": appVersion,
			"time":    time.Now().In(loc).Format(time.RFC3339),
		})
	})

	if deps.StaticFS != nil {
		fileServer := http.FileServer(http.FS(deps.StaticFS))
		mux.Handle("/", fileServer)
	}

	return mux
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
