package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/lexisprint/lexisprint/web"
)

func TestHealthEndpoint(t *testing.T) {
	router := NewRouter(Dependencies{Timezone: "Asia/Ho_Chi_Minh"})
	req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	rec := httptest.NewRecorder()

	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", rec.Code, http.StatusOK)
	}

	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("invalid json response: %v", err)
	}
	if body["status"] != "ok" {
		t.Errorf("status = %v, want ok", body["status"])
	}
	if body["service"] != "lexisprint" {
		t.Errorf("service = %v, want lexisprint", body["service"])
	}
}

func TestEmbeddedPWAAssets(t *testing.T) {
	distFS, err := web.DistFS()
	if err != nil {
		t.Fatalf("web.DistFS() error: %v", err)
	}
	router := NewRouter(Dependencies{
		Timezone: "Asia/Ho_Chi_Minh",
		StaticFS: distFS,
	})

	t.Run("serves index.html with iOS PWA safe-area meta", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", rec.Code)
		}
		html := rec.Body.String()
		for _, want := range []string{"viewport-fit=cover", "apple-mobile-web-app-capable", "manifest.webmanifest"} {
			if !strings.Contains(html, want) {
				t.Errorf("index.html missing %q", want)
			}
		}
	})

	t.Run("serves valid standalone manifest.webmanifest", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/manifest.webmanifest", nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", rec.Code)
		}
		var manifest map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &manifest); err != nil {
			t.Fatalf("invalid manifest json: %v", err)
		}
		if manifest["display"] != "standalone" {
			t.Errorf("manifest display = %v, want standalone", manifest["display"])
		}
	})
}
