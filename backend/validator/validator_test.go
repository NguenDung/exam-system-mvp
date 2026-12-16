package validator

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
)

func TestParseID(t *testing.T) {
	cases := []struct {
		in      string
		want    uint
		wantErr bool
	}{
		{"1", 1, false},
		{"42", 42, false},
		{"9223372036854775807", 9223372036854775807, false},
		{"0", 0, true},
		{"-1", 0, true},
		{"", 0, true},
		{"abc", 0, true},
		{"1.5", 0, true},
		{"+3", 0, true},
		{"9223372036854775808", 0, true},
		{"18446744073709551616", 0, true},
	}
	for _, tc := range cases {
		got, err := ParseID(tc.in)
		if (err != nil) != tc.wantErr || got != tc.want {
			t.Errorf("ParseID(%q) = (%d, %v), want (%d, err=%v)", tc.in, got, err, tc.want, tc.wantErr)
		}
	}
}

func TestIsValidPassword(t *testing.T) {
	cases := map[string]bool{
		"123456":                true,
		"pässwörd":              true,
		"12345":                 false,
		"      ":                false,
		"\t\n \t\n ":            false,
		"":                      false,
		strings.Repeat("a", 72): true,
		strings.Repeat("a", 73): false,
		strings.Repeat("é", 37): false, // 74 bytes
		"abc\xff\xfedef":        false, // invalid UTF-8
		"  a    ":               true,
		"with space inside":     true,
		strings.Repeat("😀", 18): true, // 72 bytes
		strings.Repeat("😀", 19): false,
	}
	for in, want := range cases {
		if got := IsValidPassword(in); got != want {
			t.Errorf("IsValidPassword(%q) = %v, want %v", in, got, want)
		}
	}
}

func TestIsValidAvatar(t *testing.T) {
	png := "data:image/png;base64," + base64.StdEncoding.EncodeToString([]byte("fake-png-bytes"))
	bigPayload := base64.StdEncoding.EncodeToString(make([]byte, MaxAvatarDataURILen))

	cases := []struct {
		name string
		in   string
		want bool
	}{
		{"empty clears avatar", "", true},
		{"blank clears avatar", "   ", true},
		{"https url", "https://cdn.example.com/a/b.png?x=1", true},
		{"http url", "http://example.com/a.jpg", true},
		{"upper-case scheme", "HTTPS://example.com/a.jpg", true},
		{"png data uri", png, true},
		{"jpeg data uri", "data:image/jpeg;base64,AAAA", true},
		{"bundled brand avatar", "/brand/avatar-teacher-1.jpg", true},
		{"bundled brand traversal", "/brand/../etc/passwd.jpg", false},
		{"bundled brand subdir", "/brand/sub/a.png", false},
		{"bundled brand svg rejected", "/brand/icon.svg", false},
		{"javascript scheme", "javascript:alert(1)", false},
		{"ftp scheme", "ftp://example.com/a.png", false},
		{"file scheme", "file:///etc/passwd", false},
		{"protocol relative", "//example.com/a.png", false},
		{"no host", "https:///a.png", false},
		{"relative path", "/images/a.png", false},
		{"userinfo", "https://user:pw@example.com/a.png", false},
		{"whitespace inside", "https://example.com/a b.png", false},
		{"control char", "https://example.com/a\x00.png", false},
		{"url too long", "https://example.com/" + strings.Repeat("a", MaxAvatarURLLen), false},
		{"svg data uri", "data:image/svg+xml;base64,AAAA", false},
		{"html data uri", "data:text/html;base64,PHNjcmlwdD4=", false},
		{"data uri not base64", "data:image/png,rawbytes", false},
		{"data uri bad base64", "data:image/png;base64,@@@@", false},
		{"data uri empty payload", "data:image/png;base64,", false},
		{"data uri too large", "data:image/png;base64," + bigPayload, false},
		{"just a word", "not-a-url", false},
	}
	for _, tc := range cases {
		if got := IsValidAvatar(tc.in); got != tc.want {
			t.Errorf("%s: IsValidAvatar = %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestEmailHelpers(t *testing.T) {
	if got := NormalizeEmail("  Foo@Bar.COM "); got != "foo@bar.com" {
		t.Errorf("NormalizeEmail = %q", got)
	}
	for in, want := range map[string]bool{
		"a@b.com":          true,
		"notanemail":       false,
		"Name <a@b.com>":   false,
		"":                 false,
		"two@@example.com": false,
	} {
		if got := IsValidEmail(in); got != want {
			t.Errorf("IsValidEmail(%q) = %v, want %v", in, got, want)
		}
	}
}

func TestIsBlank(t *testing.T) {
	if !IsBlank(" \t\n") || !IsBlank("") || IsBlank(" x ") {
		t.Error("IsBlank returned unexpected result")
	}
}

type sampleItem struct {
	Prompt string `json:"prompt" binding:"required"`
}

type samplePayload struct {
	FullName string       `json:"full_name" binding:"required"`
	Password string       `json:"password" binding:"required,password"`
	Reply    string       `json:"reply" binding:"required,notblank"`
	Avatar   *string      `json:"avatar_url" binding:"omitempty,avatar_url"`
	Points   float64      `json:"points" binding:"omitempty,gte=0,lte=100"`
	Items    []sampleItem `json:"items" binding:"dive"`
}

type sampleQuery struct {
	Page int `form:"page" binding:"omitempty,min=1,max=10000"`
}

func TestFieldErrors_UsesJSONNamesAndCustomTags(t *testing.T) {
	bad := `{"full_name":"","password":"      ","reply":"   ","avatar_url":"javascript:x","points":101,"items":[{"prompt":""}]}`
	var p samplePayload
	if err := json.Unmarshal([]byte(bad), &p); err != nil {
		t.Fatal(err)
	}
	err := binding.Validator.ValidateStruct(&p)
	details, ok := FieldErrors(err)
	if !ok {
		t.Fatalf("expected validation errors, got %v", err)
	}
	joined := strings.Join(details, "|")
	for _, want := range []string{
		"full_name failed 'required'",
		"password failed 'password'",
		"reply failed 'notblank'",
		"avatar_url failed 'avatar_url'",
		"points failed 'lte=100'",
		"items[0].prompt failed 'required'",
	} {
		if !strings.Contains(joined, want) {
			t.Errorf("details missing %q; got %q", want, joined)
		}
	}
	for _, leak := range []string{"FullName", "samplePayload", "AvatarURL", "Prompt"} {
		if strings.Contains(joined, leak) {
			t.Errorf("details leak Go identifier %q: %q", leak, joined)
		}
	}
}

func TestFieldErrors_ValidPayloadAndNonValidationError(t *testing.T) {
	ok := "https://example.com/a.png"
	p := samplePayload{FullName: "A", Password: "123456", Reply: "x", Avatar: &ok, Items: []sampleItem{{Prompt: "q"}}}
	if err := binding.Validator.ValidateStruct(&p); err != nil {
		t.Fatalf("valid payload rejected: %v", err)
	}
	if _, isValidation := FieldErrors(http.ErrBodyNotAllowed); isValidation {
		t.Error("non-validation error must not be reported as validation errors")
	}
	if _, isValidation := FieldErrors(nil); isValidation {
		t.Error("nil error must not be reported as validation errors")
	}
}

func TestFieldErrors_EmptyAvatarAllowedViaBinding(t *testing.T) {
	empty := ""
	p := samplePayload{FullName: "A", Password: "123456", Reply: "x", Avatar: &empty}
	if err := binding.Validator.ValidateStruct(&p); err != nil {
		t.Fatalf("empty avatar (clear) should be accepted: %v", err)
	}
}

func TestQueryBinding_UsesFormNameAndBounds(t *testing.T) {
	gin.SetMode(gin.TestMode)
	run := func(url string) (int, string) {
		var details string
		r := gin.New()
		r.GET("/x", func(c *gin.Context) {
			var q sampleQuery
			if err := c.ShouldBindQuery(&q); err != nil {
				d, _ := FieldErrors(err)
				details = strings.Join(d, "|")
				c.Status(http.StatusBadRequest)
				return
			}
			c.Status(http.StatusOK)
		})
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, url, nil))
		return w.Code, details
	}

	if code, _ := run("/x"); code != http.StatusOK {
		t.Errorf("omitted page: want 200, got %d", code)
	}
	if code, _ := run("/x?page=3"); code != http.StatusOK {
		t.Errorf("page=3: want 200, got %d", code)
	}
	for _, url := range []string{"/x?page=-1", "/x?page=10001"} {
		code, details := run(url)
		if code != http.StatusBadRequest || !strings.HasPrefix(details, "page failed") {
			t.Errorf("%s: want 400 with 'page failed', got %d %q", url, code, details)
		}
	}
}

type embeddedPagination struct {
	Page     int  `form:"page,default=1" binding:"min=1,max=10000"`
	PageSize *int `form:"page_size" binding:"omitempty,min=1,max=100"`
}

type outerListQuery struct {
	embeddedPagination
	Q string `form:"q" binding:"omitempty,max=50"`
}

type optionalFieldsPayload struct {
	Password     *string `json:"password" binding:"omitempty,optional_password"`
	ChosenOption *string `json:"chosen_option" binding:"omitempty,optional_choice"`
}

func TestEmbeddedStructFieldPath_AndOptionalPointerValidators(t *testing.T) {
	// P1-2: embedded anonymous struct name must not leak into FieldErrors.
	neg := -1
	badQ := outerListQuery{embeddedPagination: embeddedPagination{Page: 0, PageSize: &neg}}
	err := binding.Validator.ValidateStruct(&badQ)
	details, ok := FieldErrors(err)
	if !ok {
		t.Fatalf("expected validation error for bad embedded query")
	}
	joined := strings.Join(details, "|")
	if strings.Contains(joined, "embeddedPagination") {
		t.Errorf("embedded struct name leaked: %s", joined)
	}
	if !strings.Contains(joined, "page failed 'min=1'") || !strings.Contains(joined, "page_size failed 'min=1'") {
		t.Errorf("unexpected embedded field errors: %s", joined)
	}

	// P1-4: optional_password accepts "" (no-op) & valid password, rejects whitespace-only & short.
	strPtr := func(s string) *string { return &s }
	for _, valid := range []optionalFieldsPayload{
		{},
		{Password: strPtr("")},
		{Password: strPtr("secret123")},
		{ChosenOption: strPtr("")},
		{ChosenOption: strPtr("a")},
		{ChosenOption: strPtr("D")},
	} {
		if err := binding.Validator.ValidateStruct(&valid); err != nil {
			t.Errorf("expected valid optional payload %+v to pass, got %v", valid, err)
		}
	}
	for _, invalid := range []optionalFieldsPayload{
		{Password: strPtr("      ")},
		{Password: strPtr("12345")},
		{ChosenOption: strPtr("E")},
		{ChosenOption: strPtr("AB")},
	} {
		if err := binding.Validator.ValidateStruct(&invalid); err == nil {
			t.Errorf("expected invalid optional payload %+v to fail", invalid)
		}
	}
}
