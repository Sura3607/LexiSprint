package config

import (
	"os"
	"strconv"
)

// Config holds runtime settings loaded from environment variables.
type Config struct {
	Port                    string
	Env                     string
	Timezone                string
	AuthToken               string
	PublicURL               string
	SessionSecret           string
	GoogleOAuthClientID     string
	GoogleOAuthClientSecret string
	AllowedEmails           string
	SQLitePath              string
	GoogleSheetsCSVURL      string
	GoogleSheetsID          string
	GoogleSheetsRange       string
	SyncIntervalMinutes     int
	SyncOnStartup           bool
}

// Load reads configuration from environment variables with safe local defaults.
func Load() Config {
	return Config{
		Port:                    getEnv("PORT", "8080"),
		Env:                     getEnv("APP_ENV", "development"),
		Timezone:                getEnv("APP_TIMEZONE", "Asia/Ho_Chi_Minh"),
		AuthToken:               os.Getenv("APP_AUTH_TOKEN"),
		PublicURL:               os.Getenv("APP_PUBLIC_URL"),
		SessionSecret:           os.Getenv("SESSION_SECRET"),
		GoogleOAuthClientID:     os.Getenv("GOOGLE_OAUTH_CLIENT_ID"),
		GoogleOAuthClientSecret: os.Getenv("GOOGLE_OAUTH_CLIENT_SECRET"),
		AllowedEmails:           os.Getenv("ALLOWED_EMAILS"),
		SQLitePath:              getEnv("SQLITE_PATH", "./data/lexisprint.db"),
		GoogleSheetsCSVURL:      os.Getenv("GOOGLE_SHEETS_CSV_URL"),
		GoogleSheetsID:          os.Getenv("GOOGLE_SHEETS_SPREADSHEET_ID"),
		GoogleSheetsRange:       getEnv("GOOGLE_SHEETS_RANGE", "Inbox!A2:N"),
		SyncIntervalMinutes:     getEnvInt("SYNC_INTERVAL_MINUTES", 60),
		SyncOnStartup:           getEnvBool("SYNC_ON_STARTUP", true),
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return fallback
}

func getEnvBool(key string, fallback bool) bool {
	if v := os.Getenv(key); v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
	}
	return fallback
}
