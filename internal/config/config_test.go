package config

import "testing"

func TestLoadDefaultsAndOverrides(t *testing.T) {
	t.Setenv("PORT", "")
	t.Setenv("APP_TIMEZONE", "")
	t.Setenv("SYNC_INTERVAL_MINUTES", "")

	cfg := Load()
	if cfg.Port != "8080" {
		t.Errorf("default Port = %q, want 8080", cfg.Port)
	}
	if cfg.Timezone != "Asia/Ho_Chi_Minh" {
		t.Errorf("default Timezone = %q, want Asia/Ho_Chi_Minh", cfg.Timezone)
	}
	if cfg.SyncIntervalMinutes != 60 {
		t.Errorf("default SyncIntervalMinutes = %d, want 60", cfg.SyncIntervalMinutes)
	}

	t.Setenv("PORT", "9090")
	t.Setenv("SYNC_INTERVAL_MINUTES", "30")
	t.Setenv("SYNC_ON_STARTUP", "false")

	cfg = Load()
	if cfg.Port != "9090" || cfg.SyncIntervalMinutes != 30 || cfg.SyncOnStartup {
		t.Errorf("unexpected override config: %+v", cfg)
	}
}
