package config

import (
	"errors"
	"fmt"
	"log/slog"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

const (
	defaultAppEnv                     = "development"
	defaultServerPort                 = "8081"
	defaultServerReadHeaderTimeoutSec = 10
	defaultServerReadTimeoutSec       = 30
	defaultServerWriteTimeoutSec      = 30
	defaultServerIdleTimeoutSec       = 60
	defaultServerShutdownTimeoutSec   = 5
	defaultDBDriver                   = "postgres"
	defaultDBPath                     = "exam_mvp.db"
	defaultDBHost                     = "localhost"
	defaultDBPort                     = "5432"
	defaultDBUser                     = "postgres"
	defaultDBPassword                 = "postgres"
	defaultDBName                     = "exam_mvp"
	defaultDBSSLMode                  = "disable"
	defaultDBTimeZone                 = "Asia/Ho_Chi_Minh"
	defaultDBBusyTimeoutMs            = 5000
	defaultDBMaxOpenConns             = 25
	defaultDBMaxIdleConns             = 5
	defaultDBConnMaxLifetimeMinutes   = 30
	defaultDBConnMaxIdleTimeMinutes   = 5
	defaultDBSlowQueryThresholdMs     = 200
	defaultJWTSecret                  = "exam_mvp_super_secret_key_2026"
	defaultJWTExpiryHours             = 24
	defaultJWTRefreshExpiryDays       = 7
	defaultCORSMaxAgeHours            = 12
	defaultSecurityMaxBodyBytes       = int64(2 * 1024 * 1024)
	defaultPrimaryTeacherEmail        = "teacher@test.com"
	defaultRateLimitLoginMax          = 15
	defaultRateLimitLoginWindowSec    = 60
	defaultRateLimitLookupMax         = 15
	defaultRateLimitLookupWindowSec   = 60
	defaultAutoSubmitIntervalSeconds  = 5
	defaultExamSaveGracePeriodSeconds = 5
	defaultExamMaxViolations          = 3
	defaultAppealWindowDays           = 14
	defaultLogLevel                   = "info"
	defaultLogFormat                  = "json"
	defaultLogFilePath                = ""
	defaultLogMaxSizeMB               = 10
	defaultLogMaxBackups              = 5
	defaultLogMaxAgeDays              = 14
	defaultLogDailySplit              = true
	defaultLogToStdout                = false
	minProductionJWTSecretLength      = 32
)

var insecureProductionSecrets = map[string]struct{}{
	defaultJWTSecret:          {},
	"change_me_in_production": {},
	"changeme":                {},
	"secret":                  {},
}

// Config holds all application configuration loaded once at startup.
type Config struct {
	Env           string
	EnvFileLoaded bool
	Server        ServerConfig
	Database  DatabaseConfig
	JWT       JWTConfig
	CORS      CORSConfig
	Security  SecurityConfig
	RateLimit RateLimitConfig
	Worker    WorkerConfig
	Exam      ExamConfig
	Log       LogConfig
	SMTP      SMTPConfig
	SSO       SSOConfig
	Redis     RedisConfig
	Storage   StorageConfig
	Metrics   MetricsConfig
}

type ServerConfig struct {
	Port              string
	ReadHeaderTimeout time.Duration
	ReadTimeout       time.Duration
	WriteTimeout      time.Duration
	IdleTimeout       time.Duration
	ShutdownTimeout   time.Duration
}

type DatabaseConfig struct {
	Driver             string
	Path               string
	Host               string
	Port               string
	User               string
	Password           string
	Name               string
	SSLMode            string
	TimeZone           string
	BusyTimeoutMs      int
	MaxOpenConns       int
	MaxIdleConns       int
	ConnMaxLifetime    time.Duration
	ConnMaxIdleTime    time.Duration
	SlowQueryThreshold time.Duration
}

type JWTConfig struct {
	Secret        string
	Expiry        time.Duration
	RefreshExpiry time.Duration
}

type CORSConfig struct {
	AllowOrigins []string
	MaxAge       time.Duration
}

type SecurityConfig struct {
	MaxBodyBytes        int64
	TrustedProxies      []string
	PrimaryTeacherEmail string
}

type RateLimitConfig struct {
	Disabled     bool
	LoginMax     int
	LoginWindow  time.Duration
	LookupMax    int
	LookupWindow time.Duration
}

type WorkerConfig struct {
	AutoSubmitInterval time.Duration
}

// ExamConfig holds exam-taking and appeal domain policy settings.
type ExamConfig struct {
	SaveGracePeriod time.Duration
	MaxViolations   int
	AppealWindow    time.Duration
}

type LogConfig struct {
	Level      string
	Format     string
	FilePath   string
	DailySplit bool
	MaxSizeMB  int
	MaxBackups int
	MaxAgeDays int
	ToStdout   bool
}

type SMTPConfig struct {
	Host     string
	Port     int
	Username string
	Password string
	From     string
}

type SSOConfig struct {
	FrontendURL          string
	BackendPublicURL     string
	AllowedDomains       []string
	GoogleClientID       string
	GoogleClientSecret   string
	MicrosoftClientID    string
	MicrosoftClientSecret string
	MicrosoftTenantID    string
}

type RedisConfig struct {
	Addr     string
	Password string
	DB       int
}

type StorageConfig struct {
	Driver    string // "local" | "s3"
	LocalDir  string
	Endpoint  string
	Region    string
	Bucket    string
	AccessKey string
	SecretKey string
	UseSSL    bool
}

type MetricsConfig struct {
	Enabled bool
	Token   string
}

// IsProduction reports whether the application is running in production mode.
func (c *Config) IsProduction() bool {
	if c == nil {
		return false
	}
	env := strings.ToLower(strings.TrimSpace(c.Env))
	return env == "production" || env == "prod"
}

// Validate verifies required settings and rejects insecure defaults in production.
func (c *Config) Validate() error {
	if c == nil {
		return errors.New("config is nil")
	}
	if strings.TrimSpace(c.Server.Port) == "" {
		return errors.New("SERVER_PORT must not be empty")
	}
	if c.Server.ShutdownTimeout <= 0 {
		return errors.New("SERVER_SHUTDOWN_TIMEOUT_SECONDS must be positive")
	}
	driver := strings.ToLower(strings.TrimSpace(c.Database.Driver))
	if driver != "postgres" && driver != "sqlite" {
		return fmt.Errorf("DB_DRIVER must be 'postgres' or 'sqlite', got %q", c.Database.Driver)
	}
	c.Database.Driver = driver
	trimmedSecret := strings.TrimSpace(c.JWT.Secret)
	if trimmedSecret == "" {
		return errors.New("JWT_SECRET must not be empty")
	}
	if c.IsProduction() {
		if _, banned := insecureProductionSecrets[trimmedSecret]; banned {
			return errors.New("JWT_SECRET must not use a default or placeholder value in production")
		}
		if len(trimmedSecret) < minProductionJWTSecretLength {
			return fmt.Errorf("JWT_SECRET must be at least %d characters in production", minProductionJWTSecretLength)
		}
	}
	if c.JWT.Expiry <= 0 {
		return errors.New("JWT_EXPIRY_HOURS must be positive")
	}
	if c.RateLimit.LoginWindow <= 0 {
		return errors.New("RATE_LIMIT_LOGIN_WINDOW_SECONDS must be positive")
	}
	if c.RateLimit.LookupWindow <= 0 {
		return errors.New("RATE_LIMIT_LOOKUP_WINDOW_SECONDS must be positive")
	}
	if c.Database.MaxOpenConns < 1 {
		return errors.New("DB_MAX_OPEN_CONNS must be >= 1")
	}
	if c.Database.MaxIdleConns < 0 || c.Database.MaxIdleConns > c.Database.MaxOpenConns {
		return errors.New("DB_MAX_IDLE_CONNS must be between 0 and DB_MAX_OPEN_CONNS")
	}
	if c.Database.BusyTimeoutMs < 0 {
		return errors.New("DB_BUSY_TIMEOUT_MS must be >= 0")
	}
	if c.Exam.SaveGracePeriod < 0 {
		return errors.New("EXAM_SAVE_GRACE_PERIOD_SECONDS must be >= 0")
	}
	if c.Exam.MaxViolations < 1 {
		return errors.New("EXAM_MAX_VIOLATIONS must be >= 1")
	}
	if c.Exam.AppealWindow <= 0 {
		return errors.New("APPEAL_WINDOW_DAYS must be positive")
	}
	if c.Log.MaxSizeMB < 1 {
		return errors.New("LOG_MAX_SIZE_MB must be >= 1")
	}
	if c.Log.MaxBackups < 0 {
		return errors.New("LOG_MAX_BACKUPS must be >= 0")
	}
	if c.Log.MaxAgeDays < 0 {
		return errors.New("LOG_MAX_AGE_DAYS must be >= 0")
	}
	return nil
}

// Load loads variables from .env (if present) and builds the centralized Config struct.
// Avoids emitting raw CLI output before the structured file logger is initialized.
func Load() *Config {
	envLoaded := godotenv.Load() == nil
	cfg := LoadFromEnv()
	cfg.EnvFileLoaded = envLoaded
	return cfg
}

// LoadFromEnv builds Config directly from current process environment variables.
func LoadFromEnv() *Config {
	maxOpen := getEnvPositiveInt("DB_MAX_OPEN_CONNS", defaultDBMaxOpenConns)
	maxIdle := getEnvNonNegativeInt("DB_MAX_IDLE_CONNS", defaultDBMaxIdleConns)
	if maxIdle > maxOpen {
		maxIdle = maxOpen
	}

	return &Config{
		Env: getEnvEnum("APP_ENV", defaultAppEnv, []string{"development", "staging", "production", "prod", "test"}),
		Server: ServerConfig{
			Port:              getEnvString("SERVER_PORT", defaultServerPort),
			ReadHeaderTimeout: time.Duration(getEnvPositiveInt("SERVER_READ_HEADER_TIMEOUT_SECONDS", defaultServerReadHeaderTimeoutSec)) * time.Second,
			ReadTimeout:       time.Duration(getEnvPositiveInt("SERVER_READ_TIMEOUT_SECONDS", defaultServerReadTimeoutSec)) * time.Second,
			WriteTimeout:      time.Duration(getEnvPositiveInt("SERVER_WRITE_TIMEOUT_SECONDS", defaultServerWriteTimeoutSec)) * time.Second,
			IdleTimeout:       time.Duration(getEnvPositiveInt("SERVER_IDLE_TIMEOUT_SECONDS", defaultServerIdleTimeoutSec)) * time.Second,
			ShutdownTimeout:   time.Duration(getEnvPositiveInt("SERVER_SHUTDOWN_TIMEOUT_SECONDS", defaultServerShutdownTimeoutSec)) * time.Second,
		},
		Database: DatabaseConfig{
			Driver:             strings.ToLower(getEnvString("DB_DRIVER", defaultDBDriver)),
			Path:               getEnvString("DB_PATH", defaultDBPath),
			Host:               getEnvString("DB_HOST", defaultDBHost),
			Port:               getEnvString("DB_PORT", defaultDBPort),
			User:               getEnvString("DB_USER", defaultDBUser),
			Password:           getEnvString("DB_PASSWORD", defaultDBPassword),
			Name:               getEnvString("DB_NAME", defaultDBName),
			SSLMode:            getEnvString("DB_SSLMODE", defaultDBSSLMode),
			TimeZone:           getEnvString("DB_TIMEZONE", defaultDBTimeZone),
			BusyTimeoutMs:      getEnvNonNegativeInt("DB_BUSY_TIMEOUT_MS", defaultDBBusyTimeoutMs),
			MaxOpenConns:       maxOpen,
			MaxIdleConns:       maxIdle,
			ConnMaxLifetime:    time.Duration(getEnvPositiveInt("DB_CONN_MAX_LIFETIME_MINUTES", defaultDBConnMaxLifetimeMinutes)) * time.Minute,
			ConnMaxIdleTime:    time.Duration(getEnvPositiveInt("DB_CONN_MAX_IDLE_TIME_MINUTES", defaultDBConnMaxIdleTimeMinutes)) * time.Minute,
			SlowQueryThreshold: time.Duration(getEnvPositiveInt("DB_SLOW_QUERY_THRESHOLD_MS", defaultDBSlowQueryThresholdMs)) * time.Millisecond,
		},
		JWT: JWTConfig{
			Secret:        getEnvString("JWT_SECRET", defaultJWTSecret),
			Expiry:        time.Duration(getEnvPositiveInt("JWT_EXPIRY_HOURS", defaultJWTExpiryHours)) * time.Hour,
			RefreshExpiry: time.Duration(getEnvPositiveInt("JWT_REFRESH_EXPIRY_DAYS", defaultJWTRefreshExpiryDays)) * 24 * time.Hour,
		},
		CORS: CORSConfig{
			AllowOrigins: getEnvSlice("CORS_ALLOW_ORIGINS", []string{
				"http://localhost:5173",
				"http://localhost:3000",
			}),
			MaxAge: time.Duration(getEnvPositiveInt("CORS_MAX_AGE_HOURS", defaultCORSMaxAgeHours)) * time.Hour,
		},
		Security: SecurityConfig{
			MaxBodyBytes:        getEnvPositiveInt64("SECURITY_MAX_BODY_BYTES", defaultSecurityMaxBodyBytes),
			TrustedProxies:      getEnvSlice("TRUSTED_PROXIES", nil),
			PrimaryTeacherEmail: strings.ToLower(getEnvString("PRIMARY_TEACHER_EMAIL", defaultPrimaryTeacherEmail)),
		},
		RateLimit: RateLimitConfig{
			Disabled:     getEnvBool("RATE_LIMIT_DISABLED", false),
			LoginMax:     getEnvPositiveInt("RATE_LIMIT_LOGIN_MAX", defaultRateLimitLoginMax),
			LoginWindow:  time.Duration(getEnvPositiveInt("RATE_LIMIT_LOGIN_WINDOW_SECONDS", defaultRateLimitLoginWindowSec)) * time.Second,
			LookupMax:    getEnvPositiveInt("RATE_LIMIT_LOOKUP_MAX", defaultRateLimitLookupMax),
			LookupWindow: time.Duration(getEnvPositiveInt("RATE_LIMIT_LOOKUP_WINDOW_SECONDS", defaultRateLimitLookupWindowSec)) * time.Second,
		},
		Worker: WorkerConfig{
			AutoSubmitInterval: time.Duration(getEnvPositiveInt("AUTO_SUBMIT_INTERVAL_SECONDS", defaultAutoSubmitIntervalSeconds)) * time.Second,
		},
		Exam: ExamConfig{
			SaveGracePeriod: time.Duration(getEnvNonNegativeInt("EXAM_SAVE_GRACE_PERIOD_SECONDS", defaultExamSaveGracePeriodSeconds)) * time.Second,
			MaxViolations:   getEnvPositiveInt("EXAM_MAX_VIOLATIONS", defaultExamMaxViolations),
			AppealWindow:    time.Duration(getEnvPositiveInt("APPEAL_WINDOW_DAYS", defaultAppealWindowDays)) * 24 * time.Hour,
		},
		Log: LogConfig{
			Level:      getEnvEnum("LOG_LEVEL", defaultLogLevel, []string{"debug", "info", "warn", "error"}),
			Format:     getEnvEnum("LOG_FORMAT", defaultLogFormat, []string{"json", "text"}),
			FilePath:   getEnvString("LOG_FILE_PATH", defaultLogFilePath),
			DailySplit: getEnvBool("LOG_DAILY_SPLIT", defaultLogDailySplit),
			MaxSizeMB:  getEnvPositiveInt("LOG_MAX_SIZE_MB", defaultLogMaxSizeMB),
			MaxBackups: getEnvNonNegativeInt("LOG_MAX_BACKUPS", defaultLogMaxBackups),
			MaxAgeDays: getEnvNonNegativeInt("LOG_MAX_AGE_DAYS", defaultLogMaxAgeDays),
			ToStdout:   getEnvBool("LOG_TO_STDOUT", defaultLogToStdout),
		},
		SMTP: SMTPConfig{
			Host:     getEnvString("SMTP_HOST", ""),
			Port:     getEnvPositiveInt("SMTP_PORT", 587),
			Username: getEnvString("SMTP_USERNAME", ""),
			Password: getEnvString("SMTP_PASSWORD", ""),
			From:     getEnvString("SMTP_FROM", "CUni Exam <no-reply@cmcu.edu.vn>"),
		},
		SSO: SSOConfig{
			FrontendURL:           strings.TrimRight(getEnvString("SSO_FRONTEND_URL", "http://localhost:5173"), "/"),
			BackendPublicURL:      strings.TrimRight(getEnvString("SSO_BACKEND_URL", "http://localhost:8081"), "/"),
			AllowedDomains:        getEnvSlice("SSO_ALLOWED_DOMAINS", nil),
			GoogleClientID:        getEnvString("SSO_GOOGLE_CLIENT_ID", ""),
			GoogleClientSecret:    getEnvString("SSO_GOOGLE_CLIENT_SECRET", ""),
			MicrosoftClientID:     getEnvString("SSO_MICROSOFT_CLIENT_ID", ""),
			MicrosoftClientSecret: getEnvString("SSO_MICROSOFT_CLIENT_SECRET", ""),
			MicrosoftTenantID:     getEnvString("SSO_MICROSOFT_TENANT_ID", "common"),
		},
		Redis: RedisConfig{
			Addr:     getEnvString("REDIS_ADDR", ""),
			Password: getEnvString("REDIS_PASSWORD", ""),
			DB:       getEnvNonNegativeInt("REDIS_DB", 0),
		},
		Storage: StorageConfig{
			Driver:    getEnvEnum("STORAGE_DRIVER", "local", []string{"local", "s3"}),
			LocalDir:  getEnvString("UPLOAD_DIR", "uploads"),
			Endpoint:  strings.TrimRight(getEnvString("S3_ENDPOINT", ""), "/"),
			Region:    getEnvString("S3_REGION", "us-east-1"),
			Bucket:    getEnvString("S3_BUCKET", "cuni-exam-uploads"),
			AccessKey: getEnvString("S3_ACCESS_KEY", ""),
			SecretKey: getEnvString("S3_SECRET_KEY", ""),
			UseSSL:    getEnvBool("S3_USE_SSL", false),
		},
		Metrics: MetricsConfig{
			Enabled: getEnvBool("METRICS_ENABLED", true),
			Token:   getEnvString("METRICS_TOKEN", ""),
		},
	}
}

func getEnvString(key, fallback string) string {
	if value, exists := os.LookupEnv(key); exists {
		trimmed := strings.TrimSpace(value)
		if trimmed != "" {
			return trimmed
		}
	}
	return fallback
}

func getEnvPositiveInt(key string, fallback int) int {
	raw, exists := os.LookupEnv(key)
	if !exists || strings.TrimSpace(raw) == "" {
		return fallback
	}
	v, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || v <= 0 {
		slog.Warn("Invalid integer value for env var, using default", slog.String("key", key), slog.String("value", raw), slog.Int("default", fallback))
		return fallback
	}
	return v
}

func getEnvNonNegativeInt(key string, fallback int) int {
	raw, exists := os.LookupEnv(key)
	if !exists || strings.TrimSpace(raw) == "" {
		return fallback
	}
	v, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || v < 0 {
		slog.Warn("Invalid non-negative integer value for env var, using default", slog.String("key", key), slog.String("value", raw), slog.Int("default", fallback))
		return fallback
	}
	return v
}

func getEnvPositiveInt64(key string, fallback int64) int64 {
	raw, exists := os.LookupEnv(key)
	if !exists || strings.TrimSpace(raw) == "" {
		return fallback
	}
	v, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 64)
	if err != nil || v <= 0 {
		slog.Warn("Invalid int64 value for env var, using default", slog.String("key", key), slog.String("value", raw), slog.Int64("default", fallback))
		return fallback
	}
	return v
}

func getEnvBool(key string, fallback bool) bool {
	raw, exists := os.LookupEnv(key)
	if !exists || strings.TrimSpace(raw) == "" {
		return fallback
	}
	v, err := strconv.ParseBool(strings.TrimSpace(raw))
	if err != nil {
		slog.Warn("Invalid bool value for env var, using default", slog.String("key", key), slog.String("value", raw), slog.Bool("default", fallback))
		return fallback
	}
	return v
}

func getEnvSlice(key string, fallback []string) []string {
	raw, exists := os.LookupEnv(key)
	if !exists || strings.TrimSpace(raw) == "" {
		return append([]string(nil), fallback...)
	}
	parts := strings.Split(raw, ",")
	result := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			result = append(result, trimmed)
		}
	}
	if len(result) == 0 {
		return append([]string(nil), fallback...)
	}
	return result
}

func getEnvEnum(key, fallback string, allowed []string) string {
	raw, exists := os.LookupEnv(key)
	if !exists || strings.TrimSpace(raw) == "" {
		return fallback
	}
	v := strings.ToLower(strings.TrimSpace(raw))
	for _, option := range allowed {
		if v == option {
			return v
		}
	}
	slog.Warn("Invalid enum value for env var, using default", slog.String("key", key), slog.String("value", raw), slog.String("default", fallback))
	return fallback
}
