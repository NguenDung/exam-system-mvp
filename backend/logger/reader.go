package logger

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

const (
	defaultQueryLimit   = 50
	maxQueryLimit       = 200
	maxTailReadBytes    = 4 * 1024 * 1024 // 4 MB bounded tail window
)

// ErrInvalidLogParam indicates an invalid date or stream query filter.
var ErrInvalidLogParam = errors.New("invalid log query parameter")

// LogQuery defines safe, structured search filters over daily JSON log files.
type LogQuery struct {
	Date          string // YYYY-MM-DD (empty -> latest available daily folder or fallback file)
	Stream        string // "app" (default) | "error"
	UserID        uint
	UserEmail     string
	TraceID       string
	SessionID     string
	Level         string // DEBUG | INFO | WARN | ERROR
	Component     string // http | auth | exam | sse | gorm | worker | system
	Event         string
	ResponseClass string // 2xx | 3xx | 4xx | 5xx
	ResponseCode  string
	Search        string
	Limit         int
}

// LogEntry represents a parsed structured JSON log line returned to Admin Log Tracer.
type LogEntry struct {
	Time          string                 `json:"time"`
	Level         string                 `json:"level"`
	Msg           string                 `json:"msg"`
	Service       string                 `json:"service,omitempty"`
	Env           string                 `json:"env,omitempty"`
	Component     string                 `json:"component,omitempty"`
	Event         string                 `json:"event,omitempty"`
	TraceID       string                 `json:"trace_id,omitempty"`
	RequestID     string                 `json:"request_id,omitempty"`
	UserID        uint                   `json:"user_id,omitempty"`
	UserEmail     string                 `json:"user_email,omitempty"`
	UserRole      string                 `json:"user_role,omitempty"`
	SessionID     string                 `json:"session_id,omitempty"`
	Method        string                 `json:"method,omitempty"`
	Path          string                 `json:"path,omitempty"`
	Route         string                 `json:"route,omitempty"`
	Query         string                 `json:"query,omitempty"`
	Status        int                    `json:"status,omitempty"`
	ResponseClass string                 `json:"response_class,omitempty"`
	ResponseCode  string                 `json:"response_code,omitempty"`
	LatencyMs     *float64               `json:"latency_ms,omitempty"`
	ClientIP      string                 `json:"client_ip,omitempty"`
	BytesOut      int                    `json:"bytes_out,omitempty"`
	Errors        string                 `json:"errors,omitempty"`
	SQL           string                 `json:"sql,omitempty"`
	Extra         map[string]interface{} `json:"extra,omitempty"`
}

// LogQuerySummary aggregates level & HTTP class counts across matched records.
type LogQuerySummary struct {
	TotalScanned int            `json:"total_scanned"`
	Matched      int            `json:"matched"`
	ByLevel      map[string]int `json:"by_level"`
	ByClass      map[string]int `json:"by_class"`
}

// LogQueryResult is the payload returned by QueryLogs.
type LogQueryResult struct {
	Date           string          `json:"date"`
	Stream         string          `json:"stream"`
	AvailableDates []string        `json:"available_dates"`
	Summary        LogQuerySummary `json:"summary"`
	Entries        []LogEntry      `json:"entries"`
}

// ResolveLogBaseDir derives the base log directory from a configured file path.
func ResolveLogBaseDir(filePath string) string {
	trimmed := strings.TrimSpace(filePath)
	if trimmed == "" {
		return "logs"
	}
	dir := filepath.Dir(trimmed)
	if dir == "" || dir == "." {
		return "logs"
	}
	return dir
}

// ListAvailableDates scans baseDir for YYYY-MM-DD log folders sorted newest first.
func ListAvailableDates(baseDir string) []string {
	entries, err := os.ReadDir(baseDir)
	if err != nil {
		return []string{}
	}
	dates := make([]string, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() && dateDirPattern.MatchString(entry.Name()) {
			dates = append(dates, entry.Name())
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(dates)))
	return dates
}

// QueryLogs reads bounded structured JSON logs (newest first) matching q.
// Strictly validates date (YYYY-MM-DD) and stream ("app" | "error") to prevent path traversal.
func QueryLogs(baseDir, fallbackAppFile string, q LogQuery) (*LogQueryResult, error) {
	if strings.TrimSpace(baseDir) == "" {
		baseDir = ResolveLogBaseDir(fallbackAppFile)
	}

	stream := strings.ToLower(strings.TrimSpace(q.Stream))
	if stream == "" {
		stream = "app"
	}
	if stream != "app" && stream != "error" {
		return nil, fmt.Errorf("%w: stream must be 'app' or 'error'", ErrInvalidLogParam)
	}

	dateStr := strings.TrimSpace(q.Date)
	if dateStr != "" && !dateDirPattern.MatchString(dateStr) {
		return nil, fmt.Errorf("%w: date must be YYYY-MM-DD", ErrInvalidLogParam)
	}

	limit := q.Limit
	if limit <= 0 {
		limit = defaultQueryLimit
	}
	if limit > maxQueryLimit {
		limit = maxQueryLimit
	}

	availableDates := ListAvailableDates(baseDir)
	fileName := "app.log"
	if stream == "error" {
		fileName = "error.log"
	}

	targetPaths := make([]string, 0, 2)
	resolvedDate := dateStr
	if dateStr != "" {
		p := filepath.Join(baseDir, dateStr, fileName)
		targetPaths = append(targetPaths, p, p+".1")
	} else if len(availableDates) > 0 {
		resolvedDate = availableDates[0]
		p := filepath.Join(baseDir, resolvedDate, fileName)
		targetPaths = append(targetPaths, p, p+".1")
	} else if strings.TrimSpace(fallbackAppFile) != "" && stream == "app" {
		targetPaths = append(targetPaths, fallbackAppFile, fallbackAppFile+".1")
	}

	res := &LogQueryResult{
		Date:           resolvedDate,
		Stream:         stream,
		AvailableDates: availableDates,
		Summary: LogQuerySummary{
			ByLevel: map[string]int{"DEBUG": 0, "INFO": 0, "WARN": 0, "ERROR": 0},
			ByClass: map[string]int{"2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0},
		},
		Entries: make([]LogEntry, 0),
	}

	// Normalize filter strings once.
	fEmail := strings.ToLower(strings.TrimSpace(q.UserEmail))
	fTrace := strings.ToLower(strings.TrimSpace(q.TraceID))
	fSession := strings.ToLower(strings.TrimSpace(q.SessionID))
	fLevel := strings.ToUpper(strings.TrimSpace(q.Level))
	fComponent := strings.ToLower(strings.TrimSpace(q.Component))
	fEvent := strings.ToLower(strings.TrimSpace(q.Event))
	fClass := strings.ToLower(strings.TrimSpace(q.ResponseClass))
	fCode := strings.ToUpper(strings.TrimSpace(q.ResponseCode))
	fSearch := strings.ToLower(strings.TrimSpace(q.Search))

	remainingBudget := int64(maxTailReadBytes)
	for _, path := range targetPaths {
		if remainingBudget <= 0 {
			break
		}
		lines, bytesRead := readTailLines(path, remainingBudget)
		remainingBudget -= bytesRead
		if len(lines) == 0 {
			continue
		}
		for i := len(lines) - 1; i >= 0; i-- {
			rawLine := bytes.TrimSpace(lines[i])
			if len(rawLine) == 0 || rawLine[0] != '{' {
				continue
			}
			entry, ok := parseLogLine(rawLine)
			if !ok {
				continue
			}
			res.Summary.TotalScanned++

			if !matchesLogQuery(entry, q.UserID, fEmail, fTrace, fSession, fLevel, fComponent, fEvent, fClass, fCode, fSearch) {
				continue
			}

			res.Summary.Matched++
			if entry.Level != "" {
				res.Summary.ByLevel[entry.Level]++
			}
			if entry.ResponseClass != "" {
				res.Summary.ByClass[entry.ResponseClass]++
			}
			if len(res.Entries) < limit {
				res.Entries = append(res.Entries, entry)
			}
		}
	}

	return res, nil
}

func readTailLines(path string, maxBytes int64) ([][]byte, int64) {
	f, err := os.Open(path)
	if err != nil {
		return nil, 0
	}
	defer func() { _ = f.Close() }()

	info, err := f.Stat()
	if err != nil || info.Size() == 0 {
		return nil, 0
	}

	size := info.Size()
	start := int64(0)
	truncated := false
	if size > maxBytes {
		start = size - maxBytes
		truncated = true
	}
	if _, err := f.Seek(start, io.SeekStart); err != nil {
		return nil, 0
	}
	data, err := io.ReadAll(io.LimitReader(f, maxBytes))
	if err != nil {
		return nil, 0
	}
	if truncated {
		if idx := bytes.IndexByte(data, '\n'); idx >= 0 && idx+1 < len(data) {
			data = data[idx+1:]
		}
	}
	return bytes.Split(data, []byte("\n")), int64(len(data))
}

func parseLogLine(raw []byte) (LogEntry, bool) {
	var m map[string]interface{}
	if err := json.Unmarshal(raw, &m); err != nil {
		return LogEntry{}, false
	}

	strVal := func(k string) string {
		if v, ok := m[k]; ok {
			delete(m, k)
			if s, okS := v.(string); okS {
				return s
			}
			return fmt.Sprint(v)
		}
		return ""
	}
	uintVal := func(k string) uint {
		v, ok := m[k]
		if !ok {
			return 0
		}
		delete(m, k)
		switch n := v.(type) {
		case float64:
			if n > 0 {
				return uint(n)
			}
		case string:
			if parsed, err := strconv.ParseUint(n, 10, 64); err == nil {
				return uint(parsed)
			}
		}
		return 0
	}
	intVal := func(k string) int {
		v, ok := m[k]
		if !ok {
			return 0
		}
		delete(m, k)
		if n, okN := v.(float64); okN {
			return int(n)
		}
		return 0
	}
	floatPtrVal := func(k string) *float64 {
		v, ok := m[k]
		if !ok {
			return nil
		}
		delete(m, k)
		if n, okN := v.(float64); okN {
			cp := n
			return &cp
		}
		return nil
	}

	entry := LogEntry{
		Time:          strVal("time"),
		Level:         strings.ToUpper(strVal("level")),
		Msg:           strVal("msg"),
		Service:       strVal("service"),
		Env:           strVal("env"),
		Component:     strVal("component"),
		Event:         strVal("event"),
		TraceID:       strVal("trace_id"),
		RequestID:     strVal("request_id"),
		UserID:        uintVal("user_id"),
		UserEmail:     strVal("user_email"),
		UserRole:      strVal("user_role"),
		SessionID:     strVal("session_id"),
		Method:        strVal("method"),
		Path:          strVal("path"),
		Route:         strVal("route"),
		Query:         strVal("query"),
		Status:        intVal("status"),
		ResponseClass: strVal("response_class"),
		ResponseCode:  strVal("response_code"),
		LatencyMs:     floatPtrVal("latency_ms"),
		ClientIP:      strVal("client_ip"),
		BytesOut:      intVal("bytes_out"),
		Errors:        strVal("errors"),
		SQL:           strVal("sql"),
	}
	if entry.Errors == "" {
		if errField := strVal("error"); errField != "" {
			entry.Errors = errField
		}
	}
	if len(m) > 0 {
		entry.Extra = m
	}
	return entry, true
}

func matchesLogQuery(
	e LogEntry,
	userID uint,
	fEmail, fTrace, fSession, fLevel, fComponent, fEvent, fClass, fCode, fSearch string,
) bool {
	if userID > 0 && e.UserID != userID {
		return false
	}
	if fEmail != "" {
		emailHit := strings.Contains(strings.ToLower(e.UserEmail), fEmail)
		if !emailHit && e.Extra != nil {
			if attempted, ok := e.Extra["attempted_email"].(string); ok {
				emailHit = strings.Contains(strings.ToLower(attempted), fEmail)
			}
		}
		if !emailHit {
			return false
		}
	}
	if fTrace != "" && !strings.Contains(strings.ToLower(e.TraceID), fTrace) && !strings.Contains(strings.ToLower(e.RequestID), fTrace) {
		return false
	}
	if fSession != "" && !strings.Contains(strings.ToLower(e.SessionID), fSession) {
		return false
	}
	if fLevel != "" && e.Level != fLevel {
		return false
	}
	if fComponent != "" && strings.ToLower(e.Component) != fComponent {
		return false
	}
	if fEvent != "" && !strings.Contains(strings.ToLower(e.Event), fEvent) {
		return false
	}
	if fClass != "" && strings.ToLower(e.ResponseClass) != fClass {
		return false
	}
	if fCode != "" && !strings.Contains(strings.ToUpper(e.ResponseCode), fCode) {
		return false
	}
	if fSearch != "" {
		haystack := strings.ToLower(strings.Join([]string{
			e.Msg, e.Event, e.Component, e.Path, e.Route, e.Query,
			e.ResponseCode, e.UserEmail, e.TraceID, e.SessionID,
			e.ClientIP, e.Errors, e.SQL,
		}, " "))
		if !strings.Contains(haystack, fSearch) {
			extraMatched := false
			for k, v := range e.Extra {
				if strings.Contains(strings.ToLower(k+"="+fmt.Sprint(v)), fSearch) {
					extraMatched = true
					break
				}
			}
			if !extraMatched {
				return false
			}
		}
	}
	return true
}
