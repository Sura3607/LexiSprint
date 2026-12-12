package auth

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	defaultGoogleAuthEndpoint     = "https://accounts.google.com/o/oauth2/v2/auth"
	defaultGoogleTokenEndpoint    = "https://oauth2.googleapis.com/token"
	defaultGoogleUserInfoEndpoint = "https://openidconnect.googleapis.com/v1/userinfo"
)

// GoogleUserInfo holds minimal profile fields returned by Google's OIDC userinfo endpoint.
type GoogleUserInfo struct {
	Sub     string `json:"sub"`
	Email   string `json:"email"`
	Name    string `json:"name"`
	Picture string `json:"picture"`
}

// GoogleOAuth implements standard OAuth 2.0 Authorization Code flow with Google using net/http.
type GoogleOAuth struct {
	ClientID         string
	ClientSecret     string
	PublicURL        string
	AllowedEmails    []string
	AuthEndpoint     string
	TokenEndpoint    string
	UserInfoEndpoint string
	HTTPClient       *http.Client
}

// NewGoogleOAuth constructs a GoogleOAuth provider from config strings.
func NewGoogleOAuth(clientID, clientSecret, publicURL, allowedEmailsCSV string) *GoogleOAuth {
	var allowed []string
	for _, raw := range strings.Split(allowedEmailsCSV, ",") {
		if email := strings.ToLower(strings.TrimSpace(raw)); email != "" {
			allowed = append(allowed, email)
		}
	}
	return &GoogleOAuth{
		ClientID:         strings.TrimSpace(clientID),
		ClientSecret:     strings.TrimSpace(clientSecret),
		PublicURL:        strings.TrimRight(strings.TrimSpace(publicURL), "/"),
		AllowedEmails:    allowed,
		AuthEndpoint:     defaultGoogleAuthEndpoint,
		TokenEndpoint:    defaultGoogleTokenEndpoint,
		UserInfoEndpoint: defaultGoogleUserInfoEndpoint,
		HTTPClient:       &http.Client{Timeout: 15 * time.Second},
	}
}

// Enabled reports whether Google OAuth credentials are configured.
func (g *GoogleOAuth) Enabled() bool {
	return g != nil && g.ClientID != "" && g.ClientSecret != ""
}

// RedirectURI returns the callback URL registered in Google Cloud Console.
func (g *GoogleOAuth) RedirectURI(r *http.Request) string {
	if g.PublicURL != "" {
		return g.PublicURL + "/api/auth/google/callback"
	}
	scheme := "http"
	if isSecureRequest(r, "") {
		scheme = "https"
	}
	host := "localhost:8080"
	if r != nil && r.Host != "" {
		host = r.Host
	}
	return fmt.Sprintf("%s://%s/api/auth/google/callback", scheme, host)
}

// AuthURL builds the Google OAuth consent redirect URL.
func (g *GoogleOAuth) AuthURL(redirectURI, state string) string {
	endpoint := g.AuthEndpoint
	if endpoint == "" {
		endpoint = defaultGoogleAuthEndpoint
	}
	q := url.Values{}
	q.Set("client_id", g.ClientID)
	q.Set("redirect_uri", redirectURI)
	q.Set("response_type", "code")
	q.Set("scope", "openid email profile")
	q.Set("state", state)
	q.Set("prompt", "select_account")
	return endpoint + "?" + q.Encode()
}

// IsEmailAllowed checks whether email is permitted (all emails allowed when AllowedEmails is empty).
func (g *GoogleOAuth) IsEmailAllowed(email string) bool {
	if len(g.AllowedEmails) == 0 {
		return true
	}
	target := strings.ToLower(strings.TrimSpace(email))
	for _, allowed := range g.AllowedEmails {
		if target == allowed {
			return true
		}
	}
	return false
}

// ExchangeAndFetchUser exchanges an authorization code for an access token and fetches the user's Google profile.
func (g *GoogleOAuth) ExchangeAndFetchUser(ctx context.Context, code, redirectURI string) (*GoogleUserInfo, error) {
	if strings.TrimSpace(code) == "" {
		return nil, errors.New("google oauth: empty code")
	}
	client := g.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}

	tokenEndpoint := g.TokenEndpoint
	if tokenEndpoint == "" {
		tokenEndpoint = defaultGoogleTokenEndpoint
	}

	form := url.Values{}
	form.Set("code", code)
	form.Set("client_id", g.ClientID)
	form.Set("client_secret", g.ClientSecret)
	form.Set("redirect_uri", redirectURI)
	form.Set("grant_type", "authorization_code")

	tokenReq, err := http.NewRequestWithContext(ctx, http.MethodPost, tokenEndpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, fmt.Errorf("google oauth: build token request: %w", err)
	}
	tokenReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	tokenResp, err := client.Do(tokenReq)
	if err != nil {
		return nil, fmt.Errorf("google oauth: token exchange failed: %w", err)
	}
	defer func() { _ = tokenResp.Body.Close() }()

	if tokenResp.StatusCode < 200 || tokenResp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(tokenResp.Body, 512))
		return nil, fmt.Errorf("google oauth: token endpoint HTTP %d: %s", tokenResp.StatusCode, strings.TrimSpace(string(body)))
	}

	var tokenPayload struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(tokenResp.Body).Decode(&tokenPayload); err != nil {
		return nil, fmt.Errorf("google oauth: decode token response: %w", err)
	}
	if tokenPayload.AccessToken == "" {
		return nil, errors.New("google oauth: empty access_token")
	}

	userInfoEndpoint := g.UserInfoEndpoint
	if userInfoEndpoint == "" {
		userInfoEndpoint = defaultGoogleUserInfoEndpoint
	}
	userReq, err := http.NewRequestWithContext(ctx, http.MethodGet, userInfoEndpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("google oauth: build userinfo request: %w", err)
	}
	userReq.Header.Set("Authorization", "Bearer "+tokenPayload.AccessToken)

	userResp, err := client.Do(userReq)
	if err != nil {
		return nil, fmt.Errorf("google oauth: fetch userinfo failed: %w", err)
	}
	defer func() { _ = userResp.Body.Close() }()

	if userResp.StatusCode < 200 || userResp.StatusCode >= 300 {
		return nil, fmt.Errorf("google oauth: userinfo HTTP %d", userResp.StatusCode)
	}

	var info GoogleUserInfo
	if err := json.NewDecoder(userResp.Body).Decode(&info); err != nil {
		return nil, fmt.Errorf("google oauth: decode userinfo: %w", err)
	}
	if strings.TrimSpace(info.Sub) == "" {
		return nil, errors.New("google oauth: missing sub claim")
	}
	return &info, nil
}
