package config

import (
	"log"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

const (
	defaultServerPort                = "8081"
	defaultDBDriver                  = "postgres"
	defaultDBPath                    = "exam_mvp.db"
	defaultDBHost                    = "localhost"
	defaultDBPort                    = "5432"
	defaultDBUser                    = "postgres"
	defaultDBPassword                = "postgres"
	defaultDBName                    = "exam_mvp"
	defaultDBSSLMode                 = "disable"
	defaultDBTimeZone                = "Asia/Ho_Chi_Minh"
	defaultJWTSecret                 = "exam_mvp_super_secret_key_2026"
	defaultJWTExpiryHours            = 24
	defaultCORSMaxAgeHours           = 12
	defaultSecurityMaxBodyBytes      = int64(2 * 1024 * 1024)
	defaultRateLimitLoginMax         = 15
	defaultRateLimitLoginWindowSec   = 60
	defaultRateLimitLookupMax        = 15
	defaultRateLimitLookupWindowSec  = 60
	defaultAutoSubmitIntervalSeconds = 1
	defaultLogLevel                  = "info"
	defaultLogFormat                 = "json"
)

// Config holds all application configuration loaded once at startup.
type Config struct {
	Server    ServerConfig
	Database  DatabaseConfig
	JWT       JWTConfig
	CORS      CORSConfig
	Security  SecurityConfig
	RateLimit RateLimitConfig
	Worker    WorkerConfig
	Log       LogConfig
}

type ServerConfig struct {
	Port string
}

type DatabaseConfig struct {
	Driver   string
	Path     string
	Host     string
	Port     string
	User     string
	Password string
	Name     string
	SSLMode  string
	TimeZone string
}

type JWTConfig struct {
	Secret string
	Expiry time.Duration
}

type CORSConfig struct {
	AllowOrigins []string
	MaxAge       time.Duration
}

type SecurityConfig struct {
	MaxBodyBytes int64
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

type LogConfig struct {
	Level  string
	Format string
}

// Load loads variables from .env (if present) and builds the centralized Config struct.
func Load() *Config {
	if err := godotenv.Load(); err != nil {
		log.Println("No .env file found, reading environment variables directly")
	}
	return LoadFromEnv()
}

// LoadFromEnv builds Config directly from current process environment variables.
func LoadFromEnv() *Config {
	return &Config{
		Server: ServerConfig{
			Port: getEnvString("SERVER_PORT", defaultServerPort),
		},
		Database: DatabaseConfig{
			Driver:   getEnvString("DB_DRIVER", defaultDBDriver),
			Path:     getEnvString("DB_PATH", defaultDBPath),
			Host:     getEnvString("DB_HOST", defaultDBHost),
			Port:     getEnvString("DB_PORT", defaultDBPort),
			User:     getEnvString("DB_USER", defaultDBUser),
			Password: getEnvString("DB_PASSWORD", defaultDBPassword),
			Name:     getEnvString("DB_NAME", defaultDBName),
			SSLMode:  getEnvString("DB_SSLMODE", defaultDBSSLMode),
			TimeZone: getEnvString("DB_TIMEZONE", defaultDBTimeZone),
		},
		JWT: JWTConfig{
			Secret: getEnvString("JWT_SECRET", defaultJWTSecret),
			Expiry: time.Duration(getEnvPositiveInt("JWT_EXPIRY_HOURS", defaultJWTExpiryHours)) * time.Hour,
		},
		CORS: CORSConfig{
			AllowOrigins: getEnvSlice("CORS_ALLOW_ORIGINS", []string{
				"http://localhost:5173",
				"http://localhost:3000",
			}),
			MaxAge: time.Duration(getEnvPositiveInt("CORS_MAX_AGE_HOURS", defaultCORSMaxAgeHours)) * time.Hour,
		},
		Security: SecurityConfig{
			MaxBodyBytes: getEnvPositiveInt64("SECURITY_MAX_BODY_BYTES", defaultSecurityMaxBodyBytes),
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
		Log: LogConfig{
			Level:  getEnvEnum("LOG_LEVEL", defaultLogLevel, []string{"debug", "info", "warn", "error"}),
			Format: getEnvEnum("LOG_FORMAT", defaultLogFormat, []string{"json", "text"}),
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
		log.Printf("Invalid integer value for %s=%q, using default %d", key, raw, fallback)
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
		log.Printf("Invalid int64 value for %s=%q, using default %d", key, raw, fallback)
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
		log.Printf("Invalid bool value for %s=%q, using default %t", key, raw, fallback)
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
	log.Printf("Invalid value for %s=%q, using default %q", key, raw, fallback)
	return fallback
}
