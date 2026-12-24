package logger

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"gorm.io/gorm"
	gormlogger "gorm.io/gorm/logger"
)

func TestTraceID_ContextAndAutomaticLogEnrichment(t *testing.T) {
	var buf bytes.Buffer
	l := NewFromWriter("debug", "json", &buf)

	ctx := WithTraceID(context.Background(), "trace-abc-123")
	if got := TraceIDFromContext(ctx); got != "trace-abc-123" {
		t.Fatalf("TraceIDFromContext = %q, want trace-abc-123", got)
	}

	l.InfoContext(ctx, "processing exam")

	var entry map[string]interface{}
	if err := json.Unmarshal(bytes.TrimSpace(buf.Bytes()), &entry); err != nil {
		t.Fatalf("parse json log: %v (%s)", err, buf.String())
	}
	if entry["trace_id"] != "trace-abc-123" || entry["msg"] != "processing exam" {
		t.Errorf("unexpected log entry: %+v", entry)
	}
}

func TestNew_DualOutputFileAndWriter_WithRotation(t *testing.T) {
	dir := t.TempDir()
	logPath := filepath.Join(dir, "nested", "app.log")

	var mem bytes.Buffer
	l, closeFn, err := New(Options{
		Level:         "info",
		Format:        "json",
		FilePath:      logPath,
		MaxSizeMB:     1,
		MaxBackups:    2,
		ExtraWriter:   &mem,
		DisableStdout: true,
	})
	if err != nil {
		t.Fatalf("logger.New failed: %v", err)
	}

	ctx := WithTraceID(context.Background(), "trace-dual-1")
	l.InfoContext(ctx, "dual output test")
	if err := closeFn(); err != nil {
		t.Fatalf("close log failed: %v", err)
	}

	fileBytes, err := os.ReadFile(logPath)
	if err != nil {
		t.Fatalf("read log file: %v", err)
	}
	if !strings.Contains(string(fileBytes), "trace-dual-1") || !strings.Contains(string(fileBytes), "dual output test") {
		t.Errorf("log file missing expected entry: %s", string(fileBytes))
	}
	if !strings.Contains(mem.String(), "trace-dual-1") {
		t.Errorf("extra writer missing expected entry: %s", mem.String())
	}

	// Test size-based rotation directly with small maxBytes
	rotPath := filepath.Join(dir, "rot.log")
	rw, err := newRotatingFileWriter(rotPath, 1, 2)
	if err != nil {
		t.Fatalf("newRotatingFileWriter: %v", err)
	}
	rw.maxBytes = 32
	for i := 0; i < 4; i++ {
		if _, err := rw.Write([]byte("012345678901234567890123456789\n")); err != nil {
			t.Fatalf("write %d: %v", i, err)
		}
	}
	_ = rw.Close()

	if _, err := os.Stat(rotPath + ".1"); err != nil {
		t.Errorf("expected rotated backup .1 to exist: %v", err)
	}
	if _, err := os.Stat(rotPath + ".2"); err != nil {
		t.Errorf("expected rotated backup .2 to exist: %v", err)
	}
	if _, err := os.Stat(rotPath + ".3"); !os.IsNotExist(err) {
		t.Errorf("expected backup .3 not to exist (maxBackups=2)")
	}

	// P1-1: Writing after Close() must return os.ErrClosed and NOT reopen the file.
	if _, err := rw.Write([]byte("after close\n")); !errors.Is(err, os.ErrClosed) {
		t.Fatalf("Write after Close(): want os.ErrClosed, got %v", err)
	}
	if rw.file != nil {
		t.Fatal("Write after Close() reopened the file handle!")
	}
}

func TestGormSlogLogger_AttachesTraceID(t *testing.T) {
	var buf bytes.Buffer
	l := NewFromWriter("debug", "json", &buf)
	gl := NewGormLogger(l, 5*time.Millisecond, "debug")

	ctx := WithTraceID(context.Background(), "trace-gorm-42")

	// 1. Normal query (DEBUG)
	gl.Trace(ctx, time.Now(), func() (string, int64) { return "SELECT 1", 1 }, nil)
	// 2. Slow query (WARN)
	gl.Trace(ctx, time.Now().Add(-20*time.Millisecond), func() (string, int64) { return "SELECT slow", 5 }, nil)
	// 3. Query error (ERROR)
	gl.Trace(ctx, time.Now(), func() (string, int64) { return "SELECT bad", 0 }, errors.New("syntax error"))
	// 4. ErrRecordNotFound ignored at ERROR level (logged as DEBUG instead)
	gl.Trace(ctx, time.Now(), func() (string, int64) { return "SELECT none", 0 }, gorm.ErrRecordNotFound)

	lines := strings.Split(strings.TrimSpace(buf.String()), "\n")
	if len(lines) < 3 {
		t.Fatalf("expected >= 3 log lines, got %d:\n%s", len(lines), buf.String())
	}

	var sawDebug, sawWarn, sawErr bool
	for _, line := range lines {
		var entry map[string]interface{}
		if err := json.Unmarshal([]byte(line), &entry); err != nil {
			t.Fatalf("unmarshal line: %v", err)
		}
		if entry["trace_id"] != "trace-gorm-42" || entry["component"] != "gorm" {
			t.Errorf("expected trace_id=trace-gorm-42 and component=gorm, got %+v", entry)
		}
		switch entry["level"] {
		case "DEBUG":
			sawDebug = true
		case "WARN":
			sawWarn = true
		case "ERROR":
			sawErr = true
		}
	}
	if !sawDebug || !sawWarn || !sawErr {
		t.Errorf("expected DEBUG, WARN, and ERROR logs; got debug=%v warn=%v err=%v", sawDebug, sawWarn, sawErr)
	}

	// Silent mode produces no output
	buf.Reset()
	silent := gl.LogMode(gormlogger.Silent)
	silent.Trace(ctx, time.Now(), func() (string, int64) { return "SELECT 1", 1 }, errors.New("boom"))
	if buf.Len() != 0 {
		t.Errorf("expected silent gorm logger to emit nothing, got %q", buf.String())
	}
}

func TestNew_FileOnlyMode_DisablesStdout(t *testing.T) {
	dir := t.TempDir()
	logPath := filepath.Join(dir, "file-only.log")

	l, closeFn, err := New(Options{
		Level:         "info",
		Format:        "json",
		FilePath:      logPath,
		MaxSizeMB:     10,
		MaxBackups:    5,
		DisableStdout: true,
	})
	if err != nil {
		t.Fatalf("logger.New file-only failed: %v", err)
	}

	ctx := WithTraceID(context.Background(), "trace-file-only-99")
	l.InfoContext(ctx, "stored strictly in log file")
	if err := closeFn(); err != nil {
		t.Fatalf("close file-only logger failed: %v", err)
	}

	raw, err := os.ReadFile(logPath)
	if err != nil {
		t.Fatalf("read file-only log: %v", err)
	}
	var entry map[string]interface{}
	if err := json.Unmarshal(bytes.TrimSpace(raw), &entry); err != nil {
		t.Fatalf("expected valid JSON log line, got %v (%s)", err, string(raw))
	}
	if entry["trace_id"] != "trace-file-only-99" || entry["msg"] != "stored strictly in log file" {
		t.Fatalf("unexpected file-only log entry: %+v", entry)
	}
}

func TestActorContext_EnrichesLogsAndRedactsSecrets(t *testing.T) {
	var buf bytes.Buffer
	l := NewFromWriter("debug", "json", &buf)

	ctx := WithTraceID(context.Background(), "trace-user-77")
	ctx = WithActor(ctx, Actor{
		UserID:        19,
		Email:         "student@test.com",
		Role:          "student",
		SessionPrefix: "abcdef1234567890abcdef1234567890",
	})

	l.InfoContext(ctx, "submitting exam",
		slog.String("component", "exam"),
		slog.String("password", "super-secret-pass"),
		slog.String("access_password", "ROOM2026"),
		slog.String("token", "eyJhbGciOiJIUzI1NiJ9"),
	)

	var entry map[string]interface{}
	if err := json.Unmarshal(bytes.TrimSpace(buf.Bytes()), &entry); err != nil {
		t.Fatalf("parse json log: %v (%s)", err, buf.String())
	}
	if entry["trace_id"] != "trace-user-77" || entry["user_id"] != float64(19) || entry["user_email"] != "student@test.com" || entry["user_role"] != "student" || entry["session_id"] != "sid_abcdef12" {
		t.Fatalf("expected full actor enrichment with masked session prefix, got %+v", entry)
	}
	if entry["password"] != RedactedValue || entry["access_password"] != RedactedValue || entry["token"] != RedactedValue {
		t.Fatalf("expected sensitive fields to be redacted, got %+v", entry)
	}

	// Verify query string redaction preserves safe params while masking secrets.
	gotQ := RedactQueryString("page=1&token=eyJhbGci&access_password=CMC2026&tab=appeals")
	wantQ := "page=1&token=[REDACTED]&access_password=[REDACTED]&tab=appeals"
	if gotQ != wantQ {
		t.Fatalf("RedactQueryString = %q, want %q", gotQ, wantQ)
	}
	if plain := RedactQueryString("page=2&page_size=20"); plain != "page=2&page_size=20" {
		t.Fatalf("safe query altered unexpectedly: %q", plain)
	}
}

func TestDailySplit_ErrorLogSeparation_RetentionAndQueryReader(t *testing.T) {
	baseDir := t.TempDir()
	logPath := filepath.Join(baseDir, "app.log")

	// Pre-create an old date folder beyond MaxAgeDays=7 to verify automatic cleanup.
	oldDay := time.Now().AddDate(0, 0, -20).Format("2006-01-02")
	oldDir := filepath.Join(baseDir, oldDay)
	if err := os.MkdirAll(oldDir, 0o755); err != nil {
		t.Fatalf("mkdir old day: %v", err)
	}
	if err := os.WriteFile(filepath.Join(oldDir, "app.log"), []byte(`{"msg":"stale"}`+"\n"), 0o644); err != nil {
		t.Fatalf("write old day log: %v", err)
	}

	l, closeFn, err := New(Options{
		Level:         "info",
		Format:        "json",
		Service:       "exam-system-mvp",
		Env:           "test",
		FilePath:      logPath,
		DailySplit:    true,
		MaxSizeMB:     5,
		MaxBackups:    2,
		MaxAgeDays:    7,
		DisableStdout: true,
	})
	if err != nil {
		t.Fatalf("logger.New daily split failed: %v", err)
	}

	ctxAlice := WithActor(WithTraceID(context.Background(), "trace-alice-1"), Actor{
		UserID:        10,
		Email:         "alice@test.com",
		Role:          "student",
		SessionPrefix: "11223344aabbccdd",
	})
	ctxBob := WithActor(WithTraceID(context.Background(), "trace-bob-2"), Actor{
		UserID:        20,
		Email:         "bob@test.com",
		Role:          "teacher",
		SessionPrefix: "99887766eeff0011",
	})

	l.InfoContext(ctxAlice, "HTTP 2xx success", slog.String("component", "http"), slog.String("event", "http.request"), slog.Int("status", 200), slog.String("response_class", "2xx"), slog.String("response_code", "SUCCESS_OK"))
	l.WarnContext(ctxAlice, "Exam proctoring violation recorded", slog.String("component", "exam"), slog.String("event", "exam.violation"))
	l.ErrorContext(ctxBob, "GORM query error", slog.String("component", "gorm"), slog.String("sql", "SELECT broken"))
	if err := closeFn(); err != nil {
		t.Fatalf("close daily logger: %v", err)
	}

	// 1. Stale 20-day-old directory must have been pruned automatically.
	if _, err := os.Stat(oldDir); !os.IsNotExist(err) {
		t.Fatalf("expected stale log directory %s to be pruned", oldDir)
	}

	// 2. Today's daily folder must contain both app.log (3 lines) and error.log (ONLY 2 WARN/ERROR lines).
	today := time.Now().Format("2006-01-02")
	appRaw, err := os.ReadFile(filepath.Join(baseDir, today, "app.log"))
	if err != nil {
		t.Fatalf("read daily app.log: %v", err)
	}
	errRaw, err := os.ReadFile(filepath.Join(baseDir, today, "error.log"))
	if err != nil {
		t.Fatalf("read daily error.log: %v", err)
	}
	if !strings.Contains(string(appRaw), `"service":"exam-system-mvp"`) || !strings.Contains(string(appRaw), `"env":"test"`) {
		t.Fatalf("expected service & env metadata in app.log:\n%s", string(appRaw))
	}
	if strings.Contains(string(errRaw), "HTTP 2xx success") {
		t.Fatalf("INFO entry leaked into error.log:\n%s", string(errRaw))
	}
	if !strings.Contains(string(errRaw), "exam.violation") || !strings.Contains(string(errRaw), "GORM query error") {
		t.Fatalf("expected WARN and ERROR entries in error.log:\n%s", string(errRaw))
	}

	// 3. QueryLogs by user_email & trace_id on app stream.
	resAlice, err := QueryLogs(baseDir, logPath, LogQuery{UserEmail: "alice@test.com", Stream: "app"})
	if err != nil {
		t.Fatalf("QueryLogs alice: %v", err)
	}
	if resAlice.Summary.Matched != 2 || len(resAlice.Entries) != 2 {
		t.Fatalf("expected 2 entries for alice, got %+v", resAlice.Summary)
	}
	if resAlice.Entries[0].SessionID != "sid_11223344" {
		t.Fatalf("expected masked session_id sid_11223344, got %+v", resAlice.Entries[0])
	}

	// 4. QueryLogs on error stream returns only WARN + ERROR (2 total).
	resErr, err := QueryLogs(baseDir, logPath, LogQuery{Stream: "error"})
	if err != nil {
		t.Fatalf("QueryLogs error stream: %v", err)
	}
	if resErr.Summary.Matched != 2 || resErr.Summary.ByLevel["WARN"] != 1 || resErr.Summary.ByLevel["ERROR"] != 1 {
		t.Fatalf("unexpected error stream summary: %+v", resErr.Summary)
	}

	// 5. Path traversal on date MUST be rejected with ErrInvalidLogParam.
	if _, err := QueryLogs(baseDir, logPath, LogQuery{Date: "../../etc"}); !errors.Is(err, ErrInvalidLogParam) {
		t.Fatalf("expected ErrInvalidLogParam for traversal date, got %v", err)
	}
}
