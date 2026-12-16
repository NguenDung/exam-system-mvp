package middleware

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// SecurityMiddleware sets baseline HTTP security headers and caps request body size (2MB default).
//
// Applied protections:
//   - X-Content-Type-Options: nosniff
//     Prevents browsers from MIME-sniffing responses away from the declared Content-Type (mitigates XSS).
//   - X-Frame-Options: DENY
//     Blocks this API/app from being embedded inside an <iframe>/<frame> (prevents clickjacking).
//   - Referrer-Policy: strict-origin-when-cross-origin
//     Sends full URL only on same-origin requests, only the origin on cross-origin HTTPS requests,
//     and nothing on HTTPS -> HTTP downgrades (prevents leaking sensitive paths/query params).
//   - http.MaxBytesReader
//     Caps request body size to protect server memory against oversized payload / DoS attacks.
func SecurityMiddleware(maxBytes int64) gin.HandlerFunc {
	if maxBytes <= 0 {
		maxBytes = 2 * 1024 * 1024
	}

	return func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("X-Frame-Options", "DENY")
		c.Header("Referrer-Policy", "strict-origin-when-cross-origin")

		if c.Request != nil && c.Request.Body != nil {
			// Skip global JSON body cap for the dedicated multipart upload endpoint,
			// which enforces its own strict per-purpose MaxBytesReader limits.
			if !(c.Request.Method == http.MethodPost && c.Request.URL != nil && c.Request.URL.Path == "/api/teacher/uploads") {
				c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxBytes)
			}
		}

		c.Next()
	}
}
