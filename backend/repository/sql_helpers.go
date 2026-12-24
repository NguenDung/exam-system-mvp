package repository

import (
	"errors"
	"strings"

	"gorm.io/gorm"
)

// isUniqueError reports whether err is a PostgreSQL or SQLite unique constraint violation.
func isUniqueError(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, gorm.ErrDuplicatedKey) {
		return true
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "unique constraint failed") ||
		strings.Contains(msg, "duplicate key value violates unique constraint") ||
		strings.Contains(msg, "sqlstate 23505")
}

// forUpdateSQL returns PostgreSQL pessimistic row-locking syntax (" FOR UPDATE")
// while staying portable on SQLite in unit/integration tests.
func forUpdateSQL(tx *gorm.DB) string {
	if tx.Dialector.Name() == "sqlite" {
		return ""
	}
	return " FOR UPDATE"
}

// sqlInPlaceholders builds a parameterized `(?, ?, ...)` list and its matching
// argument slice for explicit raw SQL `IN (...)` queries.
func sqlInPlaceholders(ids []uint) (string, []any) {
	placeholders := make([]string, len(ids))
	args := make([]any, len(ids))
	for i, id := range ids {
		placeholders[i] = "?"
		args[i] = id
	}
	return "(" + strings.Join(placeholders, ",") + ")", args
}
