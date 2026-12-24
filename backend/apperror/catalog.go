// Package apperror defines the centralized error catalog for the API.
//
// Errors are strictly partitioned into:
//   - User-facing errors (Internal == false): safe to localize via MessageKey and
//     return to clients with a stable machine-readable Code and HTTPStatus.
//   - Internal/system/DB errors (Internal == true): the wrapped Cause is logged in
//     full on the server only; clients receive a generic localized message along
//     with request_id/trace_id and never see raw DB/runtime error details.
package apperror

import (
	"errors"
	"fmt"
	"net/http"

	"exam-system-mvp/i18n"
)

// AppError represents a cataloged application error.
type AppError struct {
	Code       string
	HTTPStatus int
	MessageKey string
	Internal   bool
	Cause      error
	Args       []any
}

// Error implements the error interface (intended for server logs and diagnostics).
func (e *AppError) Error() string {
	if e == nil {
		return ""
	}
	msg := i18n.T(i18n.LangEN, e.MessageKey, e.Args...)
	if e.Cause != nil {
		return fmt.Sprintf("%s (%s): %v", e.Code, msg, e.Cause)
	}
	return msg
}

// Unwrap exposes the underlying Cause for errors.Is / errors.As.
func (e *AppError) Unwrap() error {
	if e == nil {
		return nil
	}
	return e.Cause
}

// Is matches catalog errors by their stable Code even when wrapped with a Cause or Args.
func (e *AppError) Is(target error) bool {
	if e == nil || target == nil {
		return false
	}
	var other *AppError
	if errors.As(target, &other) {
		return e.Code == other.Code
	}
	return false
}

// Wrap returns a shallow copy of e wrapping cause.
func (e *AppError) Wrap(cause error) *AppError {
	if e == nil {
		return nil
	}
	cp := *e
	cp.Cause = cause
	return &cp
}

// WithArgs returns a shallow copy of e with format arguments for MessageKey.
func (e *AppError) WithArgs(args ...any) *AppError {
	if e == nil {
		return nil
	}
	cp := *e
	cp.Args = append([]any(nil), args...)
	return &cp
}

// LocalizedMessage resolves the client-safe message in the requested language.
func (e *AppError) LocalizedMessage(lang string) string {
	if e == nil {
		return i18n.T(lang, "err.internal")
	}
	return i18n.T(lang, e.MessageKey, e.Args...)
}

// As extracts an *AppError from err if present.
func As(err error) (*AppError, bool) {
	var appErr *AppError
	if errors.As(err, &appErr) {
		return appErr, true
	}
	return nil, false
}

func clientErr(code string, status int, msgKey string) *AppError {
	return &AppError{
		Code:       code,
		HTTPStatus: status,
		MessageKey: msgKey,
		Internal:   false,
	}
}

func internalErr(code string, status int, msgKey string) *AppError {
	return &AppError{
		Code:       code,
		HTTPStatus: status,
		MessageKey: msgKey,
		Internal:   true,
	}
}

// Common / HTTP / System Error Catalog
var (
	ErrBadRequest           = clientErr("BAD_REQUEST", http.StatusBadRequest, "err.bad_request")
	ErrValidationFailed     = clientErr("VALIDATION_FAILED", http.StatusBadRequest, "err.validation_failed")
	ErrInvalidPayload       = clientErr("INVALID_PAYLOAD", http.StatusBadRequest, "err.invalid_payload")
	ErrInvalidParam         = clientErr("INVALID_PARAM", http.StatusBadRequest, "err.invalid_param")
	ErrPayloadTooLarge      = clientErr("PAYLOAD_TOO_LARGE", http.StatusRequestEntityTooLarge, "err.payload_too_large")
	ErrUnauthorized         = clientErr("UNAUTHORIZED", http.StatusUnauthorized, "err.unauthorized")
	ErrForbidden            = clientErr("FORBIDDEN", http.StatusForbidden, "err.forbidden")
	ErrPermissionDenied     = clientErr("PERMISSION_DENIED", http.StatusForbidden, "err.permission_denied")
	ErrNotFound             = clientErr("NOT_FOUND", http.StatusNotFound, "err.not_found")
	ErrRouteNotFound        = clientErr("ROUTE_NOT_FOUND", http.StatusNotFound, "err.route_not_found")
	ErrMethodNotAllowed     = clientErr("METHOD_NOT_ALLOWED", http.StatusMethodNotAllowed, "err.method_not_allowed")
	ErrConflict             = clientErr("CONFLICT", http.StatusConflict, "err.conflict")
	ErrUnprocessableEntity  = clientErr("UNPROCESSABLE_ENTITY", http.StatusUnprocessableEntity, "err.unprocessable_entity")
	ErrPreconditionRequired = clientErr("PRECONDITION_REQUIRED", http.StatusPreconditionRequired, "err.precondition_required")
	ErrTooManyRequests      = clientErr("TOO_MANY_REQUESTS", http.StatusTooManyRequests, "err.too_many_requests")

	ErrInternal             = internalErr("INTERNAL_ERROR", http.StatusInternalServerError, "err.internal")
	ErrDatabase             = internalErr("DATABASE_ERROR", http.StatusInternalServerError, "err.database")
	ErrBadGateway           = internalErr("BAD_GATEWAY", http.StatusBadGateway, "err.bad_gateway")
	ErrCodeGenerationFailed = internalErr("CODE_GENERATION_FAILED", http.StatusInternalServerError, "err.code_generation_failed")
)

// Auth Error Catalog
var (
	ErrAuthHeaderRequired = clientErr("AUTH_HEADER_REQUIRED", http.StatusUnauthorized, "err.auth.header_required")
	ErrAuthHeaderInvalid  = clientErr("AUTH_HEADER_INVALID", http.StatusUnauthorized, "err.auth.header_invalid")
	ErrInvalidToken       = clientErr("AUTH_INVALID_TOKEN", http.StatusUnauthorized, "err.auth.invalid_token")
	ErrSessionRevoked     = clientErr("AUTH_SESSION_REVOKED", http.StatusUnauthorized, "err.auth.session_revoked")
	ErrUserInactive       = clientErr("AUTH_ACCOUNT_INACTIVE", http.StatusUnauthorized, "err.auth.account_inactive")
	ErrInsufficientRole   = clientErr("AUTH_INSUFFICIENT_ROLE", http.StatusForbidden, "err.auth.insufficient_role")
	ErrSessionVerifyError = internalErr("AUTH_SESSION_VERIFY_ERROR", http.StatusInternalServerError, "err.auth.session_verify_error")

	ErrInvalidFullName    = clientErr("AUTH_INVALID_FULL_NAME", http.StatusBadRequest, "err.auth.invalid_full_name")
	ErrInvalidEmail       = clientErr("AUTH_INVALID_EMAIL", http.StatusBadRequest, "err.auth.invalid_email")
	ErrPasswordTooLong    = clientErr("AUTH_PASSWORD_TOO_LONG", http.StatusBadRequest, "err.auth.password_too_long")
	ErrInvalidPassword    = clientErr("AUTH_INVALID_PASSWORD", http.StatusBadRequest, "err.auth.invalid_password")
	ErrEmailAlreadyExists = clientErr("AUTH_EMAIL_EXISTS", http.StatusConflict, "err.auth.email_already_exists")
	ErrInvalidCredentials = clientErr("AUTH_INVALID_CREDENTIALS", http.StatusUnauthorized, "err.auth.invalid_credentials")
	ErrFailedToHash       = internalErr("AUTH_HASH_FAILED", http.StatusInternalServerError, "err.auth.hash_failed")
	ErrFailedToCreateUser = internalErr("AUTH_CREATE_USER_FAILED", http.StatusInternalServerError, "err.auth.create_user_failed")
	ErrFailedToGenToken   = internalErr("AUTH_TOKEN_GEN_FAILED", http.StatusInternalServerError, "err.auth.token_gen_failed")
)

// User & Profile Error Catalog
var (
	ErrUserNotFound               = clientErr("USER_NOT_FOUND", http.StatusNotFound, "err.user.not_found")
	ErrEmptyFullName              = clientErr("USER_EMPTY_FULL_NAME", http.StatusBadRequest, "err.user.empty_full_name")
	ErrInvalidCurrentPassword     = clientErr("USER_INVALID_CURRENT_PASSWORD", http.StatusBadRequest, "err.user.invalid_current_password")
	ErrCannotChangeOwnRole        = clientErr("USER_CANNOT_CHANGE_OWN_ROLE", http.StatusForbidden, "err.user.cannot_change_own_role")
	ErrCannotDemotePrimaryTeacher     = clientErr("USER_CANNOT_DEMOTE_PRIMARY", http.StatusForbidden, "err.user.cannot_demote_primary")
	ErrTeacherHasOwnedResources       = clientErr("USER_TEACHER_HAS_RESOURCES", http.StatusConflict, "err.user.teacher_has_resources")
	ErrInvalidRole                    = clientErr("USER_INVALID_ROLE", http.StatusBadRequest, "err.user.invalid_role")
	ErrStudentHasActiveExam           = clientErr("USER_STUDENT_ACTIVE_EXAM", http.StatusConflict, "err.user.student_active_exam")
	ErrDepartmentSelfChangeForbidden  = clientErr("USER_DEPARTMENT_LOCKED", http.StatusForbidden, "err.user.department_locked")
	ErrStudentCodeSelfChangeForbidden = clientErr("USER_STUDENT_CODE_LOCKED", http.StatusForbidden, "err.user.student_code_locked")
	ErrStudentCodeAlreadyExists       = clientErr("USER_STUDENT_CODE_EXISTS", http.StatusConflict, "err.user.student_code_exists")
)

// Classroom Error Catalog
var (
	ErrClassroomNotFound       = clientErr("CLASSROOM_NOT_FOUND", http.StatusNotFound, "err.classroom.not_found")
	ErrClassroomCodeNotFound   = clientErr("CLASSROOM_CODE_NOT_FOUND", http.StatusNotFound, "err.classroom.code_not_found")
	ErrAlreadyJoinedClass      = clientErr("CLASSROOM_ALREADY_JOINED", http.StatusConflict, "err.classroom.already_joined")
	ErrClassroomAccessDenied   = clientErr("CLASSROOM_ACCESS_DENIED", http.StatusForbidden, "err.classroom.access_denied")
	ErrStudentNotEnrolled      = clientErr("CLASSROOM_STUDENT_NOT_ENROLLED", http.StatusForbidden, "err.classroom.student_not_enrolled")
	ErrStudentNotFound         = clientErr("STUDENT_NOT_FOUND", http.StatusNotFound, "err.classroom.student_not_found")
	ErrStudentAlreadyInClass   = clientErr("CLASSROOM_STUDENT_ALREADY_IN_CLASS", http.StatusConflict, "err.classroom.student_in_class")
	ErrStudentNotInClass       = clientErr("CLASSROOM_STUDENT_NOT_IN_CLASS", http.StatusNotFound, "err.classroom.student_not_in_class")
	ErrEmptyClassName          = clientErr("CLASSROOM_EMPTY_NAME", http.StatusBadRequest, "err.classroom.empty_name")
	ErrEmptyClassCode          = clientErr("CLASSROOM_EMPTY_CODE", http.StatusBadRequest, "err.classroom.empty_code")
	ErrMissingStudentParam     = clientErr("CLASSROOM_MISSING_STUDENT_PARAM", http.StatusBadRequest, "err.classroom.missing_student")
	ErrClassroomHasActiveExams   = clientErr("CLASSROOM_HAS_ACTIVE_EXAMS", http.StatusConflict, "err.classroom.has_active_exams")
	ErrMemberHasActiveExam       = clientErr("CLASSROOM_MEMBER_ACTIVE_EXAM", http.StatusConflict, "err.classroom.member_active_exam")
	ErrClassroomEnrollmentLocked = clientErr("CLASSROOM_ENROLLMENT_LOCKED", http.StatusForbidden, "err.classroom.enrollment_locked")
	ErrJoinRequestPending        = clientErr("CLASSROOM_JOIN_PENDING", http.StatusConflict, "err.classroom.join_pending")
	ErrPendingMemberNotFound     = clientErr("CLASSROOM_PENDING_MEMBER_NOT_FOUND", http.StatusNotFound, "err.classroom.pending_not_found")
	ErrAnnouncementNotFound      = clientErr("CLASSROOM_ANNOUNCEMENT_NOT_FOUND", http.StatusNotFound, "err.classroom.announcement_not_found")
	ErrInvalidAnnouncement       = clientErr("CLASSROOM_INVALID_ANNOUNCEMENT", http.StatusBadRequest, "err.classroom.invalid_announcement")
	ErrInvalidAttachmentURL      = clientErr("CLASSROOM_INVALID_ATTACHMENT_URL", http.StatusBadRequest, "err.classroom.invalid_attachment_url")
)

// Exam, Question & Attempt (Teacher) Error Catalog
var (
	ErrExamNotFound             = clientErr("EXAM_NOT_FOUND", http.StatusNotFound, "err.exam.not_found")
	ErrQuestionNotFound         = clientErr("QUESTION_NOT_FOUND", http.StatusNotFound, "err.exam.question_not_found")
	ErrQuestionBankItemNotFound = clientErr("QUESTION_BANK_ITEM_NOT_FOUND", http.StatusNotFound, "err.exam.bank_item_not_found")
	ErrAttemptNotFound          = clientErr("ATTEMPT_NOT_FOUND", http.StatusNotFound, "err.exam.attempt_not_found")
	ErrEmailAlreadyInUse        = clientErr("EMAIL_ALREADY_IN_USE", http.StatusConflict, "err.exam.email_in_use")
	ErrExamNotDraft             = clientErr("EXAM_NOT_DRAFT", http.StatusConflict, "err.exam.not_draft")
	ErrExamHasAttemptsLocked    = clientErr("EXAM_HAS_ATTEMPTS_LOCKED", http.StatusConflict, "err.exam.has_attempts_locked")
	ErrExamInProgressLocked     = clientErr("EXAM_IN_PROGRESS_LOCKED", http.StatusConflict, "err.exam.in_progress_locked")
	ErrExamEndedLocked          = clientErr("EXAM_ENDED_LOCKED", http.StatusConflict, "err.exam.ended_locked")
	ErrExamEndTimeInPast        = clientErr("EXAM_END_TIME_IN_PAST", http.StatusUnprocessableEntity, "err.exam.end_time_in_past")
	ErrInvalidTimeRange         = clientErr("EXAM_INVALID_TIME_RANGE", http.StatusBadRequest, "err.exam.invalid_time_range")
	ErrNoQuestionsInExam        = clientErr("EXAM_NO_QUESTIONS", http.StatusUnprocessableEntity, "err.exam.no_questions")
	ErrInvalidDuration          = clientErr("EXAM_INVALID_DURATION", http.StatusBadRequest, "err.exam.invalid_duration")
	ErrInvalidClassroom         = clientErr("EXAM_INVALID_CLASSROOM", http.StatusBadRequest, "err.exam.invalid_classroom")
	ErrInvalidExamStatus        = clientErr("EXAM_INVALID_STATUS", http.StatusBadRequest, "err.exam.invalid_status")
	ErrInvalidExamState         = clientErr("EXAM_INVALID_STATE", http.StatusConflict, "err.exam.invalid_state")
	ErrInvalidTitle             = clientErr("EXAM_INVALID_TITLE", http.StatusBadRequest, "err.exam.invalid_title")
	ErrEmptyQuestions           = clientErr("EXAM_EMPTY_QUESTIONS", http.StatusBadRequest, "err.exam.empty_questions")
	ErrInvalidQuestion          = clientErr("EXAM_INVALID_QUESTION", http.StatusBadRequest, "err.exam.invalid_question")
	ErrInvalidQuestionType      = clientErr("EXAM_INVALID_QUESTION_TYPE", http.StatusBadRequest, "err.exam.invalid_question_type")
	ErrInvalidMediaURL          = clientErr("EXAM_INVALID_MEDIA_URL", http.StatusBadRequest, "err.exam.invalid_media_url")
	ErrInvalidCorrectOpt        = clientErr("EXAM_INVALID_CORRECT_OPTION", http.StatusBadRequest, "err.exam.invalid_correct_opt")
	ErrInvalidDifficulty        = clientErr("EXAM_INVALID_DIFFICULTY", http.StatusBadRequest, "err.exam.invalid_difficulty")
	ErrInvalidRandomDraw        = clientErr("EXAM_INVALID_RANDOM_DRAW", http.StatusBadRequest, "err.exam.invalid_random_draw")
	ErrInvalidUploadFile        = clientErr("UPLOAD_INVALID_FILE", http.StatusBadRequest, "err.upload.invalid_file")
	ErrUploadFileTooLarge       = clientErr("UPLOAD_FILE_TOO_LARGE", http.StatusRequestEntityTooLarge, "err.upload.too_large")
	ErrUnsupportedFileType      = clientErr("UPLOAD_UNSUPPORTED_TYPE", http.StatusUnsupportedMediaType, "err.upload.unsupported_type")
	ErrAttachmentNotFound              = clientErr("CLASSROOM_ATTACHMENT_NOT_FOUND", http.StatusNotFound, "err.classroom.attachment_not_found")
	ErrAttachmentNotOwned              = clientErr("CLASSROOM_ATTACHMENT_NOT_OWNED", http.StatusForbidden, "err.classroom.attachment_not_owned")
	ErrBankItemUsedInActiveExam        = clientErr("BANK_ITEM_USED_IN_ACTIVE_EXAM", http.StatusConflict, "err.exam.bank_item_used_in_active_exam")
	ErrPublishedClassroomImmutable     = clientErr("EXAM_PUBLISHED_CLASSROOM_LOCKED", http.StatusConflict, "err.exam.published_classroom_locked")
	ErrAttemptExpiredExtendForbidden   = clientErr("ATTEMPT_EXPIRED_EXTEND_FORBIDDEN", http.StatusConflict, "err.exam.extend_expired_forbidden")
	ErrInvalidScore                    = clientErr("EXAM_INVALID_SCORE", http.StatusBadRequest, "err.exam.invalid_score")
	ErrScoreExceedsMaxPoints           = clientErr("SCORE_EXCEEDS_MAX_POINTS", http.StatusUnprocessableEntity, "err.exam.score_exceeds_max")
	ErrAttemptNotCompleted             = clientErr("ATTEMPT_NOT_COMPLETED", http.StatusConflict, "err.exam.attempt_not_complete")
	ErrAttemptInProgressResetForbidden = clientErr("ATTEMPT_IN_PROGRESS_RESET_FORBIDDEN", http.StatusConflict, "err.exam.reset_in_progress_forbidden")
	ErrExamEndedResetForbidden         = clientErr("EXAM_ENDED_RESET_FORBIDDEN", http.StatusConflict, "err.exam.reset_ended_forbidden")
	ErrInvalidExtraMinutes             = clientErr("ATTEMPT_INVALID_EXTRA_MINUTES", http.StatusBadRequest, "err.exam.invalid_extra_minutes")
	ErrExtraMinutesLimitExceeded       = clientErr("ATTEMPT_EXTRA_MINUTES_LIMIT", http.StatusBadRequest, "err.exam.extra_minutes_limit")
	ErrInvalidStudentName              = clientErr("STUDENT_INVALID_NAME", http.StatusBadRequest, "err.exam.invalid_student_name")
)

// Exam Taking (Student) Error Catalog
var (
	ErrParticipationNotConfirmed = clientErr("EXAM_PARTICIPATION_NOT_CONFIRMED", http.StatusPreconditionRequired, "err.taking.not_confirmed")
	ErrInvalidExamPassword       = clientErr("EXAM_INVALID_PASSWORD", http.StatusForbidden, "err.taking.invalid_password")
	ErrExamCodeRequired          = clientErr("EXAM_CODE_REQUIRED", http.StatusBadRequest, "err.taking.code_required")
	ErrExamNotFoundOrUnpublished = clientErr("EXAM_NOT_FOUND_OR_UNPUBLISHED", http.StatusNotFound, "err.taking.not_found_or_draft")
	ErrExamNotPublished          = clientErr("EXAM_NOT_PUBLISHED", http.StatusConflict, "err.taking.not_published")
	ErrExamNotStarted            = clientErr("EXAM_NOT_STARTED", http.StatusConflict, "err.taking.not_started")
	ErrExamEnded                 = clientErr("EXAM_ENDED", http.StatusConflict, "err.taking.ended")
	ErrExamNotEnrolled           = clientErr("EXAM_NOT_ENROLLED", http.StatusForbidden, "err.taking.not_enrolled")
	ErrExamAlreadySubmitted      = clientErr("EXAM_ALREADY_SUBMITTED", http.StatusConflict, "err.taking.already_submitted")
	ErrExamNotSubmitted          = clientErr("EXAM_NOT_SUBMITTED", http.StatusConflict, "err.taking.not_submitted")
	ErrSubmissionWindowClosed    = clientErr("EXAM_SUBMISSION_WINDOW_CLOSED", http.StatusConflict, "err.taking.window_closed")
	ErrNoAnswersProvided         = clientErr("EXAM_NO_ANSWERS_PROVIDED", http.StatusBadRequest, "err.taking.no_answers")
	ErrQuestionNotInExam         = clientErr("EXAM_QUESTION_NOT_IN_EXAM", http.StatusBadRequest, "err.taking.question_not_in_exam")
	ErrInvalidChosenOption       = clientErr("EXAM_INVALID_CHOSEN_OPTION", http.StatusBadRequest, "err.taking.invalid_option")
)

// Appeal Error Catalog
var (
	ErrAppealClosed           = clientErr("APPEAL_CLOSED", http.StatusConflict, "err.appeal.closed")
	ErrAppealNotFound         = clientErr("APPEAL_NOT_FOUND", http.StatusNotFound, "err.appeal.not_found")
	ErrSubmissionNotFound     = clientErr("SUBMISSION_NOT_FOUND", http.StatusNotFound, "err.appeal.submission_not_found")
	ErrSubmissionIDRequired   = clientErr("APPEAL_SUBMISSION_ID_REQUIRED", http.StatusBadRequest, "err.appeal.submission_required")
	ErrAppealContentLength    = clientErr("APPEAL_INVALID_CONTENT_LENGTH", http.StatusUnprocessableEntity, "err.appeal.content_length")
	ErrAppealTitleTooLong     = clientErr("APPEAL_TITLE_TOO_LONG", http.StatusBadRequest, "err.appeal.title_too_long")
	ErrSubmissionNotCompleted = clientErr("APPEAL_SUBMISSION_NOT_COMPLETED", http.StatusConflict, "err.appeal.not_completed")
	ErrAppealPendingExists    = clientErr("APPEAL_PENDING_EXISTS", http.StatusConflict, "err.appeal.pending_exists")
	ErrAppealAlreadyExists    = clientErr("APPEAL_ALREADY_EXISTS", http.StatusConflict, "err.appeal.already_exists")
	ErrAppealBeforeExamEnd    = clientErr("APPEAL_BEFORE_EXAM_END", http.StatusConflict, "err.appeal.before_exam_end")
	ErrAppealWindowExpired    = clientErr("APPEAL_WINDOW_EXPIRED", http.StatusUnprocessableEntity, "err.appeal.window_expired")
)

// Notification Error Catalog
var (
	ErrNotificationNotFound = clientErr("NOTIFICATION_NOT_FOUND", http.StatusNotFound, "err.notification.not_found")
)
