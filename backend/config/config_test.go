package config

import (
	"io"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	applogger "exam-system-mvp/logger"
)

func clearConfigEnv(t *testing.T) {
	t.Helper()
	keys := []string{
		"APP_ENV",
		"SERVER_PORT",
		"SERVER_READ_HEADER_TIMEOUT_SECONDS",
		"SERVER_READ_TIMEOUT_SECONDS",
		"SERVER_WRITE_TIMEOUT_SECONDS",
		"SERVER_IDLE_TIMEOUT_SECONDS",
		"SERVER_SHUTDOWN_TIMEOUT_SECONDS",
		"DB_DRIVER",
		"DB_PATH",
		"DB_HOST",
		"DB_PORT",
		"DB_USER",
		"DB_PASSWORD",
		"DB_NAME",
		"DB_SSLMODE",
		"DB_TIMEZONE",
		"DB_BUSY_TIMEOUT_MS",
		"DB_MAX_OPEN_CONNS",
		"DB_MAX_IDLE_CONNS",
		"DB_CONN_MAX_LIFETIME_MINUTES",
		"DB_CONN_MAX_IDLE_TIME_MINUTES",
		"DB_SLOW_QUERY_THRESHOLD_MS",
		"JWT_SECRET",
		"JWT_EXPIRY_HOURS",
		"CORS_ALLOW_ORIGINS",
		"CORS_MAX_AGE_HOURS",
		"SECURITY_MAX_BODY_BYTES",
		"TRUSTED_PROXIES",
		"PRIMARY_TEACHER_EMAIL",
		"RATE_LIMIT_DISABLED",
		"RATE_LIMIT_LOGIN_MAX",
		"RATE_LIMIT_LOGIN_WINDOW_SECONDS",
		"RATE_LIMIT_LOOKUP_MAX",
		"RATE_LIMIT_LOOKUP_WINDOW_SECONDS",
		"AUTO_SUBMIT_INTERVAL_SECONDS",
		"EXAM_SAVE_GRACE_PERIOD_SECONDS",
		"EXAM_MAX_VIOLATIONS",
		"APPEAL_WINDOW_DAYS",
		"LOG_LEVEL",
		"LOG_FORMAT",
		"LOG_FILE_PATH",
		"LOG_MAX_SIZE_MB",
		"LOG_MAX_BACKUPS",
		"LOG_TO_STDOUT",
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
	if cfg.Worker.AutoSubmitInterval != 5*time.Second {
		t.Errorf("Worker.AutoSubmitInterval = %v, want 5s", cfg.Worker.AutoSubmitInterval)
	}
	if cfg.Log.Level != "info" || cfg.Log.Format != "json" || cfg.Log.ToStdout {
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
	t.Setenv("AUTO_SUBMIT_INTERVAL_SECONDS", "10")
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
	if cfg.Worker.AutoSubmitInterval != 10*time.Second {
		t.Errorf("Worker.AutoSubmitInterval = %v, want 10s", cfg.Worker.AutoSubmitInterval)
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

func TestConfig_Validate_AndNewFields(t *testing.T) {
	clearConfigEnv(t)

	// Development defaults are valid
	devCfg := LoadFromEnv()
	if err := devCfg.Validate(); err != nil {
		t.Fatalf("development default config should validate: %v", err)
	}
	if devCfg.Exam.SaveGracePeriod != 5*time.Second || devCfg.Exam.MaxViolations != 3 || devCfg.Exam.AppealWindow != 14*24*time.Hour {
		t.Errorf("unexpected Exam defaults: %+v", devCfg.Exam)
	}
	if devCfg.Server.ReadTimeout != 30*time.Second || devCfg.Server.WriteTimeout != 30*time.Second || devCfg.Server.IdleTimeout != 60*time.Second {
		t.Errorf("unexpected Server timeout defaults: %+v", devCfg.Server)
	}
	if devCfg.Database.BusyTimeoutMs != 5000 || devCfg.Database.MaxOpenConns != 25 || devCfg.Database.MaxIdleConns != 5 {
		t.Errorf("unexpected Database pool defaults: %+v", devCfg.Database)
	}

	// Production rejects default JWT_SECRET
	t.Setenv("APP_ENV", "production")
	prodDefault := LoadFromEnv()
	if err := prodDefault.Validate(); err == nil {
		t.Fatal("production config with default JWT_SECRET must fail Validate()")
	}

	// Production rejects placeholder JWT_SECRET
	t.Setenv("JWT_SECRET", "change_me_in_production")
	if err := LoadFromEnv().Validate(); err == nil {
		t.Fatal("production config with placeholder JWT_SECRET must fail Validate()")
	}

	// Production rejects short JWT_SECRET (< 32 chars)
	t.Setenv("JWT_SECRET", "short_secret_key")
	if err := LoadFromEnv().Validate(); err == nil {
		t.Fatal("production config with short JWT_SECRET must fail Validate()")
	}

	// Production rejects whitespace-padded short JWT_SECRET
	t.Setenv("JWT_SECRET", "   short_secret_key   ")
	if err := LoadFromEnv().Validate(); err == nil {
		t.Fatal("production config with whitespace-padded short JWT_SECRET must fail Validate()")
	}

	// Production accepts strong >= 32-char secret & custom exam/log/pool settings
	t.Setenv("DB_DRIVER", "SQLITE")
	t.Setenv("PRIMARY_TEACHER_EMAIL", "Admin@University.EDU")
	t.Setenv("JWT_SECRET", "super_strong_production_secret_key_2026_abcd")
	t.Setenv("EXAM_SAVE_GRACE_PERIOD_SECONDS", "10")
	t.Setenv("EXAM_MAX_VIOLATIONS", "5")
	t.Setenv("APPEAL_WINDOW_DAYS", "7")
	t.Setenv("DB_BUSY_TIMEOUT_MS", "8000")
	t.Setenv("DB_MAX_OPEN_CONNS", "40")
	t.Setenv("DB_MAX_IDLE_CONNS", "10")
	t.Setenv("LOG_FILE_PATH", "logs/prod.log")
	t.Setenv("LOG_MAX_SIZE_MB", "20")
	t.Setenv("LOG_MAX_BACKUPS", "7")
	t.Setenv("LOG_TO_STDOUT", "true")
	t.Setenv("TRUSTED_PROXIES", "127.0.0.1,10.0.0.0/8")

	prodValid := LoadFromEnv()
	if err := prodValid.Validate(); err != nil {
		t.Fatalf("valid production config failed Validate(): %v", err)
	}
	if prodValid.Database.Driver != "sqlite" {
		t.Errorf("expected DB_DRIVER=SQLITE normalized to sqlite, got %q", prodValid.Database.Driver)
	}
	if prodValid.Security.PrimaryTeacherEmail != "admin@university.edu" {
		t.Errorf("unexpected PrimaryTeacherEmail: %q", prodValid.Security.PrimaryTeacherEmail)
	}
	if !reflect.DeepEqual(prodValid.Security.TrustedProxies, []string{"127.0.0.1", "10.0.0.0/8"}) {
		t.Errorf("unexpected TrustedProxies: %+v", prodValid.Security.TrustedProxies)
	}
	if prodValid.Exam.SaveGracePeriod != 10*time.Second || prodValid.Exam.MaxViolations != 5 || prodValid.Exam.AppealWindow != 7*24*time.Hour {
		t.Errorf("unexpected custom Exam config: %+v", prodValid.Exam)
	}
	if prodValid.Log.FilePath != "logs/prod.log" || prodValid.Log.MaxSizeMB != 20 || prodValid.Log.MaxBackups != 7 || !prodValid.Log.ToStdout {
		t.Errorf("unexpected custom Log config: %+v", prodValid.Log)
	}
	if prodValid.Database.BusyTimeoutMs != 8000 || prodValid.Database.MaxOpenConns != 40 || prodValid.Database.MaxIdleConns != 10 {
		t.Errorf("unexpected custom DB pool config: %+v", prodValid.Database)
	}

	// Validate rejects non-positive ShutdownTimeout and RateLimit windows
	badShutdown := *prodValid
	badShutdown.Server.ShutdownTimeout = 0
	if err := badShutdown.Validate(); err == nil {
		t.Error("expected ShutdownTimeout <= 0 to fail Validate()")
	}
	badLoginWin := *prodValid
	badLoginWin.RateLimit.LoginWindow = 0
	if err := badLoginWin.Validate(); err == nil {
		t.Error("expected RateLimit.LoginWindow <= 0 to fail Validate()")
	}
	badLookupWin := *prodValid
	badLookupWin.RateLimit.LookupWindow = 0
	if err := badLookupWin.Validate(); err == nil {
		t.Error("expected RateLimit.LookupWindow <= 0 to fail Validate()")
	}
}

func TestConnectDatabase_SQLiteEnforcesForeignKeys(t *testing.T) {
	dbFile := filepath.Join(t.TempDir(), "fk_test.db")
	dbCfg := DatabaseConfig{
		Driver:        "sqlite",
		Path:          dbFile,
		BusyTimeoutMs: 5000,
		MaxOpenConns:  4,
		MaxIdleConns:  2,
	}
	l := applogger.NewFromWriter("error", "json", io.Discard)
	db, err := ConnectDatabase(dbCfg, l, "error")
	if err != nil {
		t.Fatalf("ConnectDatabase sqlite failed: %v", err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatalf("db.DB() failed: %v", err)
	}
	defer sqlDB.Close()

	var fkEnabled int
	if err := db.Raw("PRAGMA foreign_keys;").Scan(&fkEnabled).Error; err != nil {
		t.Fatalf("PRAGMA foreign_keys query failed: %v", err)
	}
	if fkEnabled != 1 {
		t.Fatalf("expected PRAGMA foreign_keys = 1, got %d", fkEnabled)
	}
}
