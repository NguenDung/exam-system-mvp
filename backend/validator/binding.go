package validator

import (
	"errors"
	"fmt"
	"reflect"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin/binding"
	playground "github.com/go-playground/validator/v10"
)

// Custom `binding` tags provided by this package:
//
//	notblank          - string must contain a non-whitespace character
//	password          - see IsValidPassword
//	optional_password - "" (no-op on update) or IsValidPassword (rejects whitespace-only)
//	optional_choice   - "" (clear selection) or choice list A/B/C/D (e.g. "A" or "A,C", case-insensitive)
//	question_choices  - required non-empty choice list A/B/C/D (e.g. "A" or "A,C")
//	avatar_url        - see IsValidAvatar
func init() {
	if v, ok := binding.Validator.Engine().(*playground.Validate); ok {
		register(v)
	}
}

func register(v *playground.Validate) {
	v.RegisterTagNameFunc(tagName)
	_ = v.RegisterValidation("notblank", func(fl playground.FieldLevel) bool {
		return fl.Field().Kind() == reflect.String && !IsBlank(fl.Field().String())
	})
	_ = v.RegisterValidation("password", func(fl playground.FieldLevel) bool {
		return fl.Field().Kind() == reflect.String && IsValidPassword(fl.Field().String())
	})
	_ = v.RegisterValidation("optional_password", func(fl playground.FieldLevel) bool {
		if fl.Field().Kind() != reflect.String {
			return false
		}
		raw := fl.Field().String()
		if raw == "" {
			return true
		}
		return IsValidPassword(raw)
	})
	_ = v.RegisterValidation("optional_choice", func(fl playground.FieldLevel) bool {
		if fl.Field().Kind() != reflect.String {
			return false
		}
		s := strings.TrimSpace(fl.Field().String())
		if s == "" {
			return true
		}
		return isValidChoiceList(s)
	})
	_ = v.RegisterValidation("optional_answer", func(fl playground.FieldLevel) bool {
		if fl.Field().Kind() != reflect.String {
			return false
		}
		s := strings.TrimSpace(fl.Field().String())
		if s == "" {
			return true
		}
		return utf8.RuneCountInString(s) <= 500
	})
	_ = v.RegisterValidation("question_choices", func(fl playground.FieldLevel) bool {
		if fl.Field().Kind() != reflect.String {
			return false
		}
		s := strings.TrimSpace(fl.Field().String())
		if s == "" || utf8.RuneCountInString(s) > 500 {
			return false
		}
		if isShortAnswerParent(fl.Parent()) {
			return hasValidShortAnswerCandidate(s)
		}
		return isValidChoiceList(s)
	})
	_ = v.RegisterValidation("avatar_url", func(fl playground.FieldLevel) bool {
		return fl.Field().Kind() == reflect.String && IsValidAvatar(fl.Field().String())
	})
}

func isShortAnswerParent(parent reflect.Value) bool {
	if !parent.IsValid() {
		return false
	}
	if parent.Kind() == reflect.Ptr {
		if parent.IsNil() {
			return false
		}
		parent = parent.Elem()
	}
	if parent.Kind() != reflect.Struct {
		return false
	}
	qt := parent.FieldByName("QuestionType")
	if !qt.IsValid() || qt.Kind() != reflect.String {
		return false
	}
	switch strings.ToLower(strings.TrimSpace(qt.String())) {
	case "short_answer", "short", "fill_in_blank":
		return true
	default:
		return false
	}
}

func hasValidShortAnswerCandidate(s string) bool {
	for _, p := range strings.Split(s, "|") {
		if strings.TrimSpace(p) != "" {
			return true
		}
	}
	return false
}

func isValidChoiceList(s string) bool {
	if len(s) > 16 {
		return false
	}
	parts := strings.FieldsFunc(s, func(r rune) bool {
		return r == ',' || r == ';' || r == ' ' || r == '\t'
	})
	if len(parts) == 0 || len(parts) > 4 {
		return false
	}
	seen := [4]bool{}
	for _, p := range parts {
		switch strings.ToUpper(strings.TrimSpace(p)) {
		case "A":
			if seen[0] {
				return false
			}
			seen[0] = true
		case "B":
			if seen[1] {
				return false
			}
			seen[1] = true
		case "C":
			if seen[2] {
				return false
			}
			seen[2] = true
		case "D":
			if seen[3] {
				return false
			}
			seen[3] = true
		default:
			return false
		}
	}
	return true
}

const embeddedStructMarker = "\x00embedded"

// tagName makes validator report the json (or query "form") name of a field.
// Untagged anonymous embedded structs return embeddedStructMarker so fieldPath
// can strip them cleanly regardless of whether the embedded type is exported.
func tagName(f reflect.StructField) string {
	for _, key := range []string{"json", "form"} {
		name, _, _ := strings.Cut(f.Tag.Get(key), ",")
		if name == "-" {
			return ""
		}
		if name != "" {
			return name
		}
	}
	if f.Anonymous {
		return embeddedStructMarker
	}
	return f.Name
}

// FieldErrors converts a validation error into one message per failing field, using
// json/query names (e.g. "questions[0].prompt"). The second value is false when err
// is not a validation error.
func FieldErrors(err error) ([]string, bool) {
	var errs playground.ValidationErrors
	if !errors.As(err, &errs) || len(errs) == 0 {
		return nil, false
	}
	details := make([]string, 0, len(errs))
	for _, fe := range errs {
		field := fieldPath(fe)
		tag := fe.Tag()
		if fe.Param() != "" && !strings.ContainsAny(tag, "|=") {
			details = append(details, fmt.Sprintf("%s failed '%s=%s' validation", field, tag, fe.Param()))
		} else {
			details = append(details, fmt.Sprintf("%s failed '%s' validation", field, tag))
		}
	}
	return details, true
}

// fieldPath drops the leading root struct name and any untagged embedded Go struct
// segments (such as "DirectoryQuery.PaginationQuery.page" -> "page", while keeping
// nested JSON paths like "Req.questions[0].prompt" -> "questions[0].prompt").
func fieldPath(fe playground.FieldError) string {
	ns := fe.Namespace()
	parts := strings.Split(ns, ".")
	if len(parts) <= 1 {
		return fe.Field()
	}

	kept := make([]string, 0, len(parts)-1)
	for i := 1; i < len(parts); i++ {
		seg := parts[i]
		if seg == "" || seg == embeddedStructMarker {
			continue
		}
		kept = append(kept, seg)
	}
	if len(kept) == 0 {
		return fe.Field()
	}
	return strings.Join(kept, ".")
}
