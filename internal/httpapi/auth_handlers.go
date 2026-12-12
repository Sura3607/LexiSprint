package httpapi

import (
	"database/sql"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/lexisprint/lexisprint/internal/auth"
	"github.com/lexisprint/lexisprint/internal/db"
	sheetsync "github.com/lexisprint/lexisprint/internal/sync"
)

type authUserPayload struct {
	ID        int64  `json:"id"`
	Email     string `json:"email"`
	Name      string `json:"name"`
	AvatarURL string `json:"avatar_url"`
	SheetURL  string `json:"sheet_url"`
	SheetTab  string `json:"sheet_tab"`
}

func toAuthUserPayload(u *db.User) *authUserPayload {
	if u == nil {
		return nil
	}
	return &authUserPayload{
		ID:        u.ID,
		Email:     u.Email,
		Name:      u.Name,
		AvatarURL: u.AvatarURL,
		SheetURL:  u.SheetURL,
		SheetTab:  u.SheetTab,
	}
}

func (h *apiHandler) authMode() string {
	if h.googleOAuth != nil && h.googleOAuth.Enabled() {
		return "google"
	}
	if h.authToken != "" {
		return "token"
	}
	return "local"
}

func (h *apiHandler) handleAuthMe(w http.ResponseWriter, r *http.Request) {
	mode := h.authMode()
	switch mode {
	case "google":
		userID, ok := h.sessions.VerifyRequest(r)
		if !ok {
			writeJSON(w, http.StatusOK, map[string]any{
				"auth_mode":     mode,
				"authenticated": false,
				"user":          nil,
			})
			return
		}
		user, err := h.store.GetUserByID(r.Context(), userID)
		if err != nil {
			writeJSON(w, http.StatusOK, map[string]any{
				"auth_mode":     mode,
				"authenticated": false,
				"user":          nil,
			})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"auth_mode":     mode,
			"authenticated": true,
			"user":          toAuthUserPayload(user),
		})
	case "token":
		authed := hasValidToken(r, []byte(h.authToken))
		var userPayload *authUserPayload
		if authed {
			if u, err := h.store.GetUserByID(r.Context(), db.DefaultLocalUserID); err == nil {
				userPayload = toAuthUserPayload(u)
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"auth_mode":     mode,
			"authenticated": authed,
			"user":          userPayload,
		})
	default:
		u, _ := h.store.GetUserByID(r.Context(), db.DefaultLocalUserID)
		writeJSON(w, http.StatusOK, map[string]any{
			"auth_mode":     mode,
			"authenticated": true,
			"user":          toAuthUserPayload(u),
		})
	}
}

func (h *apiHandler) handleGoogleLogin(w http.ResponseWriter, r *http.Request) {
	if h.googleOAuth == nil || !h.googleOAuth.Enabled() {
		writeError(w, http.StatusServiceUnavailable, "GOOGLE_AUTH_DISABLED", "Google OAuth is not configured")
		return
	}
	state, err := auth.RandomState()
	if err != nil {
		h.logger.Error("generate oauth state failed", "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to start Google sign-in")
		return
	}
	auth.SetOAuthStateCookie(w, r, state, h.googleOAuth.PublicURL)
	redirectURI := h.googleOAuth.RedirectURI(r)
	http.Redirect(w, r, h.googleOAuth.AuthURL(redirectURI, state), http.StatusFound)
}

func (h *apiHandler) handleGoogleCallback(w http.ResponseWriter, r *http.Request) {
	if h.googleOAuth == nil || !h.googleOAuth.Enabled() {
		http.Redirect(w, r, "/?auth_error=oauth_disabled", http.StatusFound)
		return
	}

	if oauthErr := strings.TrimSpace(r.URL.Query().Get("error")); oauthErr != "" {
		auth.ClearOAuthStateCookie(w, r, h.googleOAuth.PublicURL)
		http.Redirect(w, r, "/?auth_error="+url.QueryEscape(oauthErr), http.StatusFound)
		return
	}

	stateCookie, err := r.Cookie(auth.OAuthStateCookieName)
	stateParam := strings.TrimSpace(r.URL.Query().Get("state"))
	auth.ClearOAuthStateCookie(w, r, h.googleOAuth.PublicURL)
	if err != nil || stateCookie == nil || stateParam == "" || stateCookie.Value != stateParam {
		http.Redirect(w, r, "/?auth_error=invalid_state", http.StatusFound)
		return
	}

	code := strings.TrimSpace(r.URL.Query().Get("code"))
	redirectURI := h.googleOAuth.RedirectURI(r)
	info, err := h.googleOAuth.ExchangeAndFetchUser(r.Context(), code, redirectURI)
	if err != nil {
		h.logger.Error("google oauth callback exchange failed", "err", err)
		http.Redirect(w, r, "/?auth_error=exchange_failed", http.StatusFound)
		return
	}

	if !h.googleOAuth.IsEmailAllowed(info.Email) {
		http.Redirect(w, r, "/?auth_error=email_not_allowed", http.StatusFound)
		return
	}

	user, err := h.store.UpsertGoogleUser(r.Context(), info.Sub, info.Email, info.Name, info.Picture)
	if err != nil {
		h.logger.Error("upsert google user failed", "err", err)
		http.Redirect(w, r, "/?auth_error=user_save_failed", http.StatusFound)
		return
	}

	if err := h.sessions.SetCookie(w, r, user.ID, h.googleOAuth.PublicURL); err != nil {
		h.logger.Error("set session cookie failed", "err", err)
		http.Redirect(w, r, "/?auth_error=session_failed", http.StatusFound)
		return
	}

	http.Redirect(w, r, "/", http.StatusFound)
}

func (h *apiHandler) handleAuthLogout(w http.ResponseWriter, r *http.Request) {
	publicURL := ""
	if h.googleOAuth != nil {
		publicURL = h.googleOAuth.PublicURL
	}
	if h.sessions != nil {
		h.sessions.ClearCookie(w, r, publicURL)
	}
	writeJSON(w, http.StatusOK, map[string]any{"logged_out": true})
}

func (h *apiHandler) handleGetSettings(w http.ResponseWriter, r *http.Request) {
	userID := db.UserIDFromContext(r.Context())
	user, err := h.store.GetUserByID(r.Context(), userID)
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, http.StatusNotFound, "USER_NOT_FOUND", "user not found")
		return
	}
	if err != nil {
		h.logger.Error("get user settings failed", "user_id", userID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load settings")
		return
	}

	normalized, _ := sheetsync.NormalizeSheetURL(user.SheetURL, user.SheetTab)
	lastSync, _ := h.store.GetLastSyncRun(r.Context())

	writeJSON(w, http.StatusOK, map[string]any{
		"sheet_url":          user.SheetURL,
		"sheet_tab":          user.SheetTab,
		"normalized_csv_url": normalized,
		"last_sync":          lastSync,
	})
}

type updateSettingsRequest struct {
	SheetURL string `json:"sheet_url"`
	SheetTab string `json:"sheet_tab"`
}

func (h *apiHandler) handleUpdateSettings(w http.ResponseWriter, r *http.Request) {
	var req updateSettingsRequest
	if err := decodeStrictJSON(r.Body, &req); err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_JSON", "invalid request body")
		return
	}

	tab := strings.TrimSpace(req.SheetTab)
	if tab == "" {
		tab = "Inbox"
	}
	normalized, err := sheetsync.NormalizeSheetURL(req.SheetURL, tab)
	if err != nil {
		writeError(w, http.StatusBadRequest, "INVALID_SHEET_URL", err.Error())
		return
	}

	userID := db.UserIDFromContext(r.Context())
	updated, err := h.store.UpdateUserSheetSettings(r.Context(), userID, strings.TrimSpace(req.SheetURL), tab)
	if err != nil {
		h.logger.Error("update user settings failed", "user_id", userID, "err", err)
		writeError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to save settings")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"sheet_url":          updated.SheetURL,
		"sheet_tab":          updated.SheetTab,
		"normalized_csv_url": normalized,
	})
}
