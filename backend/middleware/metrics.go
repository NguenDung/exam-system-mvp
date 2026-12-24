package middleware

import (
	"fmt"
	"net/http"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	"exam-system-mvp/response"
	"exam-system-mvp/sse"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type metricKey struct {
	method      string
	route       string
	statusClass string
}

// MetricsRegistry collects lightweight in-process HTTP & runtime counters and renders
// Prometheus exposition format (text/plain; version=0.0.4) at GET /metrics.
type MetricsRegistry struct {
	mu          sync.Mutex
	startedAt   time.Time
	reqCounts   map[metricKey]uint64
	latencySum  map[string]float64
	latencyCnt  map[string]uint64
	db          *gorm.DB
	sseHub      *sse.Hub
	bearerToken string
}

func NewMetricsRegistry(db *gorm.DB, sseHub *sse.Hub, bearerToken string) *MetricsRegistry {
	return &MetricsRegistry{
		startedAt:   time.Now(),
		reqCounts:   make(map[metricKey]uint64),
		latencySum:  make(map[string]float64),
		latencyCnt:  make(map[string]uint64),
		db:          db,
		sseHub:      sseHub,
		bearerToken: strings.TrimSpace(bearerToken),
	}
}

// Middleware instruments every HTTP request's count and latency by method, route, and status class.
func (m *MetricsRegistry) Middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()
		elapsedSec := time.Since(start).Seconds()
		route := c.FullPath()
		if route == "" {
			route = "unmatched"
		}
		key := metricKey{
			method:      c.Request.Method,
			route:       route,
			statusClass: response.StatusClass(c.Writer.Status()),
		}
		m.mu.Lock()
		m.reqCounts[key]++
		m.latencySum[route] += elapsedSec
		m.latencyCnt[route]++
		m.mu.Unlock()
	}
}

// Handler serves Prometheus text exposition metrics. Protected by METRICS_TOKEN when set,
// or open for Prometheus scraping when METRICS_TOKEN is empty (or authenticated Admin JWT).
func (m *MetricsRegistry) Handler() gin.HandlerFunc {
	return func(c *gin.Context) {
		if m.bearerToken != "" {
			auth := strings.TrimSpace(c.GetHeader("Authorization"))
			expected := "Bearer " + m.bearerToken
			if auth != expected && !c.GetBool("is_admin") {
				c.Status(http.StatusUnauthorized)
				return
			}
		}

		var b strings.Builder
		b.WriteString("# HELP cuni_process_uptime_seconds Seconds since the CUni Exam backend started.\n")
		b.WriteString("# TYPE cuni_process_uptime_seconds gauge\n")
		fmt.Fprintf(&b, "cuni_process_uptime_seconds %.3f\n", time.Since(m.startedAt).Seconds())

		b.WriteString("# HELP cuni_go_goroutines Current number of active Go goroutines.\n")
		b.WriteString("# TYPE cuni_go_goroutines gauge\n")
		fmt.Fprintf(&b, "cuni_go_goroutines %d\n", runtime.NumGoroutine())

		sseCount := 0
		if m.sseHub != nil {
			sseCount = m.sseHub.ActiveConnections()
		}
		b.WriteString("# HELP cuni_sse_active_connections Current number of active SSE client streams.\n")
		b.WriteString("# TYPE cuni_sse_active_connections gauge\n")
		fmt.Fprintf(&b, "cuni_sse_active_connections %d\n", sseCount)

		if m.db != nil {
			if sqlDB, err := m.db.DB(); err == nil {
				st := sqlDB.Stats()
				b.WriteString("# HELP cuni_db_open_connections Current open database pool connections.\n")
				b.WriteString("# TYPE cuni_db_open_connections gauge\n")
				fmt.Fprintf(&b, "cuni_db_open_connections %d\n", st.OpenConnections)
				b.WriteString("# HELP cuni_db_in_use_connections Current in-use database pool connections.\n")
				b.WriteString("# TYPE cuni_db_in_use_connections gauge\n")
				fmt.Fprintf(&b, "cuni_db_in_use_connections %d\n", st.InUse)
			}
		}

		m.mu.Lock()
		keys := make([]metricKey, 0, len(m.reqCounts))
		for k := range m.reqCounts {
			keys = append(keys, k)
		}
		sort.Slice(keys, func(i, j int) bool {
			if keys[i].route != keys[j].route {
				return keys[i].route < keys[j].route
			}
			if keys[i].method != keys[j].method {
				return keys[i].method < keys[j].method
			}
			return keys[i].statusClass < keys[j].statusClass
		})

		b.WriteString("# HELP cuni_http_requests_total Total HTTP requests by method, route, and status class.\n")
		b.WriteString("# TYPE cuni_http_requests_total counter\n")
		for _, k := range keys {
			fmt.Fprintf(&b, "cuni_http_requests_total{method=%q,route=%q,status_class=%q} %d\n",
				k.method, k.route, k.statusClass, m.reqCounts[k])
		}

		routes := make([]string, 0, len(m.latencyCnt))
		for r := range m.latencyCnt {
			routes = append(routes, r)
		}
		sort.Strings(routes)
		b.WriteString("# HELP cuni_http_request_duration_seconds_sum Total HTTP request duration in seconds by route.\n")
		b.WriteString("# TYPE cuni_http_request_duration_seconds_sum counter\n")
		for _, r := range routes {
			fmt.Fprintf(&b, "cuni_http_request_duration_seconds_sum{route=%q} %.6f\n", r, m.latencySum[r])
		}
		b.WriteString("# HELP cuni_http_request_duration_seconds_count Total HTTP request latency observations by route.\n")
		b.WriteString("# TYPE cuni_http_request_duration_seconds_count counter\n")
		for _, r := range routes {
			fmt.Fprintf(&b, "cuni_http_request_duration_seconds_count{route=%q} %d\n", r, m.latencyCnt[r])
		}
		m.mu.Unlock()

		c.Data(http.StatusOK, "text/plain; version=0.0.4; charset=utf-8", []byte(b.String()))
	}
}
