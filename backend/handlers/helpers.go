package handlers

import (
	"errors"
	"io"

	"exam-system-mvp/apperror"
	"exam-system-mvp/response"
	"exam-system-mvp/validator"

	"github.com/gin-gonic/gin"
)

func parseUintParam(c *gin.Context, param string) (uint, bool) {
	id, err := validator.ParseID(c.Param(param))
	if err != nil {
		response.FromError(c, apperror.ErrInvalidParam.WithArgs(param))
		return 0, false
	}
	return id, true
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
