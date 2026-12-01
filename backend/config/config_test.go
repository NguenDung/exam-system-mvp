package config

import (
	"reflect"
	"testing"
	"time"
)

func clearConfigEnv(t *testing.T) {
	t.Helper()
	keys := []string{
		"SERVER_PORT",
		"DB_DRIVER",
		"DB_PATH",
		"DB_HOST",
		"DB_PORT",
		"DB_USER",
		"DB_PASSWORD",
		"DB_NAME",
		"DB_SSLMODE",
		"DB_TIMEZONE",
		"JWT_SECRET",
		"JWT_EXPIRY_HOURS",
		"CORS_ALLOW_ORIGINS",
		"CORS_MAX_AGE_HOURS",
		"SECURITY_MAX_BODY_BYTES",
		"RATE_LIMIT_DISABLED",
		"RATE_LIMIT_LOGIN_MAX",
		"RATE_LIMIT_LOGIN_WINDOW_SECONDS",
		"RATE_LIMIT_LOOKUP_MAX",
		"RATE_LIMIT_LOOKUP_WINDOW_SECONDS",
		"AUTO_SUBMIT_INTERVAL_SECONDS",
		"LOG_LEVEL",
		"LOG_FORMAT",
	}
	for _, k := range keys {
		t.Setenv(k, "")
	}
}

func TestLoadFromEnv_Defaults(t *testing.T) {
	clearConfigEnv(t)

	cfg := LoadFromEnv()

	if cfg.Server.Port != "8081" {
		t.Errorf("Server.Port = %q, want %q", cfg.Server.Port, "8081")
	}
	if cfg.Database.Driver != "postgres" || cfg.Database.Port != "5432" || cfg.Database.TimeZone != "Asia/Ho_Chi_Minh" {
		t.Errorf("unexpected Database defaults: %+v", cfg.Database)
	}
	if cfg.JWT.Secret != defaultJWTSecret || cfg.JWT.Expiry != 24*time.Hour {
		t.Errorf("unexpected JWT defaults: %+v", cfg.JWT)
	}
	wantOrigins := []string{"http://localhost:5173", "http://localhost:3000"}
	if !reflect.DeepEqual(cfg.CORS.AllowOrigins, wantOrigins) || cfg.CORS.MaxAge != 12*time.Hour {
		t.Errorf("unexpected CORS defaults: %+v", cfg.CORS)
	}
	if cfg.Security.MaxBodyBytes != 2*1024*1024 {
		t.Errorf("Security.MaxBodyBytes = %d, want %d", cfg.Security.MaxBodyBytes, 2*1024*1024)
	}
	if cfg.RateLimit.Disabled || cfg.RateLimit.LoginMax != 15 || cfg.RateLimit.LoginWindow != time.Minute ||
		cfg.RateLimit.LookupMax != 15 || cfg.RateLimit.LookupWindow != time.Minute {
		t.Errorf("unexpected RateLimit defaults: %+v", cfg.RateLimit)
	}
	if cfg.Worker.AutoSubmitInterval != time.Second {
		t.Errorf("Worker.AutoSubmitInterval = %v, want 1s", cfg.Worker.AutoSubmitInterval)
	}
	if cfg.Log.Level != "info" || cfg.Log.Format != "json" {
		t.Errorf("unexpected Log defaults: %+v", cfg.Log)
	}
}

func TestLoadFromEnv_CustomValues(t *testing.T) {
	clearConfigEnv(t)

	t.Setenv("SERVER_PORT", "9090")
	t.Setenv("DB_DRIVER", "sqlite")
	t.Setenv("DB_PATH", "custom.db")
	t.Setenv("JWT_SECRET", "my_custom_secret")
	t.Setenv("JWT_EXPIRY_HOURS", "48")
	t.Setenv("CORS_ALLOW_ORIGINS", " https://a.example.com , https://b.example.com , ")
	t.Setenv("CORS_MAX_AGE_HOURS", "6")
	t.Setenv("SECURITY_MAX_BODY_BYTES", "5242880")
	t.Setenv("RATE_LIMIT_DISABLED", "true")
	t.Setenv("RATE_LIMIT_LOGIN_MAX", "25")
	t.Setenv("RATE_LIMIT_LOGIN_WINDOW_SECONDS", "120")
	t.Setenv("RATE_LIMIT_LOOKUP_MAX", "30")
	t.Setenv("RATE_LIMIT_LOOKUP_WINDOW_SECONDS", "90")
	t.Setenv("AUTO_SUBMIT_INTERVAL_SECONDS", "5")
	t.Setenv("LOG_LEVEL", "DEBUG")
	t.Setenv("LOG_FORMAT", "TEXT")

	cfg := LoadFromEnv()

	if cfg.Server.Port != "9090" {
		t.Errorf("Server.Port = %q, want 9090", cfg.Server.Port)
	}
	if cfg.Database.Driver != "sqlite" || cfg.Database.Path != "custom.db" {
		t.Errorf("unexpected Database config: %+v", cfg.Database)
	}
	if cfg.JWT.Secret != "my_custom_secret" || cfg.JWT.Expiry != 48*time.Hour {
		t.Errorf("unexpected JWT config: %+v", cfg.JWT)
	}
	wantOrigins := []string{"https://a.example.com", "https://b.example.com"}
	if !reflect.DeepEqual(cfg.CORS.AllowOrigins, wantOrigins) || cfg.CORS.MaxAge != 6*time.Hour {
		t.Errorf("unexpected CORS config: %+v", cfg.CORS)
	}
	if cfg.Security.MaxBodyBytes != 5242880 {
		t.Errorf("Security.MaxBodyBytes = %d, want 5242880", cfg.Security.MaxBodyBytes)
	}
	if !cfg.RateLimit.Disabled || cfg.RateLimit.LoginMax != 25 || cfg.RateLimit.LoginWindow != 2*time.Minute ||
		cfg.RateLimit.LookupMax != 30 || cfg.RateLimit.LookupWindow != 90*time.Second {
		t.Errorf("unexpected RateLimit config: %+v", cfg.RateLimit)
	}
	if cfg.Worker.AutoSubmitInterval != 5*time.Second {
		t.Errorf("Worker.AutoSubmitInterval = %v, want 5s", cfg.Worker.AutoSubmitInterval)
	}
	if cfg.Log.Level != "debug" || cfg.Log.Format != "text" {
		t.Errorf("unexpected Log config: %+v", cfg.Log)
	}
}

func TestLoadFromEnv_InvalidValuesFallbackToDefaults(t *testing.T) {
	clearConfigEnv(t)

	t.Setenv("JWT_EXPIRY_HOURS", "-5")
	t.Setenv("SECURITY_MAX_BODY_BYTES", "not_a_number")
	t.Setenv("RATE_LIMIT_DISABLED", "invalid_bool")
	t.Setenv("RATE_LIMIT_LOGIN_MAX", "0")
	t.Setenv("CORS_ALLOW_ORIGINS", " , , ")
	t.Setenv("LOG_LEVEL", "verbose")
	t.Setenv("LOG_FORMAT", "xml")

	cfg := LoadFromEnv()

	if cfg.JWT.Expiry != 24*time.Hour {
		t.Errorf("JWT.Expiry = %v, want 24h", cfg.JWT.Expiry)
	}
	if cfg.Security.MaxBodyBytes != 2*1024*1024 {
		t.Errorf("Security.MaxBodyBytes = %d, want 2MB", cfg.Security.MaxBodyBytes)
	}
	if cfg.RateLimit.Disabled {
		t.Errorf("RateLimit.Disabled = true, want false")
	}
	if cfg.RateLimit.LoginMax != 15 {
		t.Errorf("RateLimit.LoginMax = %d, want 15", cfg.RateLimit.LoginMax)
	}
	wantOrigins := []string{"http://localhost:5173", "http://localhost:3000"}
	if !reflect.DeepEqual(cfg.CORS.AllowOrigins, wantOrigins) {
		t.Errorf("CORS.AllowOrigins = %v, want %v", cfg.CORS.AllowOrigins, wantOrigins)
	}
	if cfg.Log.Level != "info" || cfg.Log.Format != "json" {
		t.Errorf("invalid Log values should fallback to info/json, got %+v", cfg.Log)
	}
}
