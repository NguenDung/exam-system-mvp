package validator

import (
	"errors"
	"fmt"
	"reflect"
	"strings"

	"github.com/gin-gonic/gin/binding"
	playground "github.com/go-playground/validator/v10"
)

// Custom `binding` tags provided by this package:
//
//	notblank   - string must contain a non-whitespace character
//	password   - see IsValidPassword
//	avatar_url - see IsValidAvatar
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
	_ = v.RegisterValidation("avatar_url", func(fl playground.FieldLevel) bool {
		return fl.Field().Kind() == reflect.String && IsValidAvatar(fl.Field().String())
	})
}

// tagName makes validator report the json (or query "form") name of a field.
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
		if fe.Param() != "" {
			details = append(details, fmt.Sprintf("%s failed '%s=%s' validation", field, fe.Tag(), fe.Param()))
		} else {
			details = append(details, fmt.Sprintf("%s failed '%s' validation", field, fe.Tag()))
		}
	}
	return details, true
}

// fieldPath drops the leading struct name from the namespace ("Req.items[0].name" -> "items[0].name").
func fieldPath(fe playground.FieldError) string {
	ns := fe.Namespace()
	if _, rest, ok := strings.Cut(ns, "."); ok && rest != "" {
		return rest
	}
	return fe.Field()
}
