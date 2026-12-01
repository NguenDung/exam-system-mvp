package handlers

import (
	"errors"
	"io"
	"strconv"

	"exam-system-mvp/response"

	"github.com/gin-gonic/gin"
)

func parseUintParam(c *gin.Context, param string) (uint, bool) {
	v, err := strconv.ParseUint(c.Param(param), 10, 64)
	if err != nil {
		response.BadRequest(c, "Invalid "+param)
		return 0, false
	}
	return uint(v), true
}

// bindOptionalJSON binds and validates a JSON request body when present,
// allowing empty bodies (ContentLength == 0 or io.EOF) while rejecting malformed JSON or invalid values.
func bindOptionalJSON(c *gin.Context, dst interface{}) bool {
	if c.Request == nil || c.Request.Body == nil || c.Request.ContentLength == 0 {
		return true
	}
	if err := c.ShouldBindJSON(dst); err != nil && !errors.Is(err, io.EOF) {
		response.ValidationError(c, err)
		return false
	}
	return true
}
