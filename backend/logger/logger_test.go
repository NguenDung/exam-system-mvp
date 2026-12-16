package logger

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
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
