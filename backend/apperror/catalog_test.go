package apperror

import (
	"errors"
	"net/http"
	"strings"
	"testing"

	"exam-system-mvp/i18n"
)

func TestAppError_WrapIsUnwrapAndLocalization(t *testing.T) {
	root := errors.New("pq: duplicate key violates unique constraint")
	wrapped := ErrDatabase.Wrap(root)

	if !errors.Is(wrapped, ErrDatabase) {
		t.Fatal("wrapped error must match catalog error via errors.Is")
	}
	if !errors.Is(wrapped, root) {
		t.Fatal("wrapped error must unwrap to root cause")
	}
	if !wrapped.Internal {
		t.Fatal("ErrDatabase must be marked Internal=true")
	}
	if !strings.Contains(wrapped.Error(), root.Error()) {
		t.Errorf("server-side Error() should retain cause for logging, got %q", wrapped.Error())
	}

	// Client-facing localized message must NEVER contain internal DB cause
	viMsg := wrapped.LocalizedMessage(i18n.LangVI)
	enMsg := wrapped.LocalizedMessage(i18n.LangEN)
	if strings.Contains(viMsg, "pq:") || strings.Contains(enMsg, "pq:") {
		t.Errorf("localized client message leaked DB cause: vi=%q en=%q", viMsg, enMsg)
	}
	if viMsg == enMsg {
		t.Errorf("expected distinct VI and EN messages, both were %q", viMsg)
	}

	// Parameterized error
	paramErr := ErrInvalidParam.WithArgs("exam_id")
	if !errors.Is(paramErr, ErrInvalidParam) {
		t.Fatal("WithArgs error must match ErrInvalidParam via errors.Is")
	}
	if !strings.Contains(paramErr.LocalizedMessage(i18n.LangVI), "exam_id") {
		t.Errorf("VI param message missing arg: %q", paramErr.LocalizedMessage(i18n.LangVI))
	}
	if !strings.Contains(paramErr.LocalizedMessage(i18n.LangEN), "exam_id") {
		t.Errorf("EN param message missing arg: %q", paramErr.LocalizedMessage(i18n.LangEN))
	}
}

func TestCatalogEntries_HaveStatusCodeAndTranslations(t *testing.T) {
	entries := []*AppError{
		ErrBadRequest, ErrValidationFailed, ErrInvalidPayload, ErrInvalidParam,
		ErrPayloadTooLarge, ErrUnauthorized, ErrForbidden, ErrPermissionDenied,
		ErrNotFound, ErrRouteNotFound, ErrMethodNotAllowed, ErrConflict,
		ErrUnprocessableEntity, ErrPreconditionRequired, ErrTooManyRequests,
		ErrInternal, ErrDatabase, ErrBadGateway, ErrCodeGenerationFailed,
		ErrAuthHeaderRequired, ErrAuthHeaderInvalid, ErrInvalidToken, ErrUserInactive,
		ErrInsufficientRole, ErrSessionVerifyError, ErrSessionRevoked,
		ErrInvalidFullName, ErrInvalidEmail,
		ErrPasswordTooLong, ErrInvalidPassword, ErrEmailAlreadyExists, ErrInvalidCredentials,
		ErrFailedToHash, ErrFailedToCreateUser, ErrFailedToGenToken,
		ErrUserNotFound, ErrEmptyFullName, ErrInvalidCurrentPassword, ErrCannotChangeOwnRole, ErrCannotDemotePrimaryTeacher,
		ErrTeacherHasOwnedResources, ErrInvalidRole,
		ErrClassroomNotFound, ErrClassroomCodeNotFound, ErrAlreadyJoinedClass, ErrClassroomAccessDenied,
		ErrStudentNotEnrolled, ErrStudentNotFound, ErrStudentAlreadyInClass, ErrStudentNotInClass,
		ErrEmptyClassName, ErrEmptyClassCode, ErrMissingStudentParam, ErrClassroomHasActiveExams, ErrMemberHasActiveExam,
		ErrClassroomEnrollmentLocked, ErrJoinRequestPending, ErrPendingMemberNotFound,
		ErrAnnouncementNotFound, ErrInvalidAnnouncement, ErrInvalidAttachmentURL, ErrAttachmentNotFound,
		ErrExamNotFound, ErrQuestionNotFound, ErrQuestionBankItemNotFound, ErrAttemptNotFound, ErrEmailAlreadyInUse,
		ErrExamNotDraft, ErrInvalidTimeRange, ErrNoQuestionsInExam, ErrInvalidDuration,
		ErrInvalidClassroom, ErrInvalidExamStatus, ErrInvalidExamState, ErrInvalidTitle,
		ErrEmptyQuestions, ErrInvalidQuestion, ErrInvalidQuestionType, ErrInvalidMediaURL, ErrInvalidCorrectOpt,
		ErrInvalidDifficulty, ErrInvalidRandomDraw, ErrInvalidScore, ErrScoreExceedsMaxPoints,
		ErrInvalidUploadFile, ErrUploadFileTooLarge, ErrUnsupportedFileType,
		ErrAttemptNotCompleted, ErrAttemptInProgressResetForbidden, ErrExamEndedResetForbidden, ErrInvalidStudentName, ErrExamHasAttemptsLocked, ErrExamInProgressLocked, ErrExamEndedLocked, ErrExamEndTimeInPast,
		ErrParticipationNotConfirmed, ErrInvalidExamPassword, ErrExamCodeRequired, ErrExamNotFoundOrUnpublished,
		ErrExamNotPublished, ErrExamNotStarted, ErrExamEnded, ErrExamNotEnrolled,
		ErrExamAlreadySubmitted, ErrExamNotSubmitted, ErrSubmissionWindowClosed,
		ErrNoAnswersProvided, ErrQuestionNotInExam, ErrInvalidChosenOption,
		ErrAppealClosed, ErrAppealNotFound, ErrSubmissionNotFound, ErrSubmissionIDRequired,
		ErrAppealContentLength, ErrAppealTitleTooLong, ErrSubmissionNotCompleted,
		ErrAppealPendingExists, ErrAppealAlreadyExists, ErrAppealBeforeExamEnd, ErrAppealWindowExpired,
		ErrNotificationNotFound,
	}

	seenCodes := make(map[string]bool, len(entries))
	for _, ae := range entries {
		if ae.Code == "" || seenCodes[ae.Code] {
			t.Errorf("invalid or duplicate error code: %q", ae.Code)
		}
		seenCodes[ae.Code] = true

		if ae.HTTPStatus < 400 || ae.HTTPStatus > 599 {
			t.Errorf("%s has invalid HTTP status %d", ae.Code, ae.HTTPStatus)
		}
		if ae.HTTPStatus >= 500 && !ae.Internal {
			t.Errorf("%s has 5xx status %d but Internal=false", ae.Code, ae.HTTPStatus)
		}
		if ae.HTTPStatus < 500 && ae.Internal {
			t.Errorf("%s has 4xx status %d but Internal=true", ae.Code, ae.HTTPStatus)
		}

		vi := i18n.T(i18n.LangVI, ae.MessageKey)
		en := i18n.T(i18n.LangEN, ae.MessageKey)
		if vi == ae.MessageKey || en == ae.MessageKey {
			t.Errorf("%s (%s) missing translation: vi=%q en=%q", ae.Code, ae.MessageKey, vi, en)
		}
	}

	if ErrPermissionDenied.HTTPStatus != http.StatusForbidden {
		t.Errorf("ErrPermissionDenied status = %d, want 403", ErrPermissionDenied.HTTPStatus)
	}
	if ErrPayloadTooLarge.HTTPStatus != http.StatusRequestEntityTooLarge {
		t.Errorf("ErrPayloadTooLarge status = %d, want 413", ErrPayloadTooLarge.HTTPStatus)
	}
	if ErrExamNotDraft.HTTPStatus != http.StatusConflict {
		t.Errorf("ErrExamNotDraft status = %d, want 409", ErrExamNotDraft.HTTPStatus)
	}
	if ErrNoQuestionsInExam.HTTPStatus != http.StatusUnprocessableEntity {
		t.Errorf("ErrNoQuestionsInExam status = %d, want 422", ErrNoQuestionsInExam.HTTPStatus)
	}
}
