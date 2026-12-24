package handlers

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode/utf8"

	"exam-system-mvp/apperror"
	"exam-system-mvp/models"
	"exam-system-mvp/response"
	"exam-system-mvp/storage"
	"exam-system-mvp/utils"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

const (
	MaxImageUploadBytes     = 5 * 1024 * 1024  // 5 MB
	MaxAudioUploadBytes     = 15 * 1024 * 1024 // 15 MB
	MaxClassFileUploadBytes = 20 * 1024 * 1024 // 20 MB
	MaxUploadBodyHardLimit  = 22 * 1024 * 1024 // 22 MB incl. multipart framing
)

// UploadHandler manages secure file uploads (question images/audio and classroom materials)
// and safe file delivery.
type UploadHandler struct {
	baseDir string
	db      *gorm.DB
	store   storage.Store
}

// SetStorage attaches a pluggable storage.Store (e.g. MinIO/S3/R2). Local disk remains the default.
func (h *UploadHandler) SetStorage(s storage.Store) {
	h.store = s
}

// NewUploadHandler creates an UploadHandler storing files under baseDir (defaults to UPLOAD_DIR or "uploads").
// Subdirectories are created lazily on first upload so read-only / test runs never dirty the working directory.
func NewUploadHandler(baseDir string, db ...*gorm.DB) *UploadHandler {
	dir := strings.TrimSpace(baseDir)
	if dir == "" {
		dir = strings.TrimSpace(os.Getenv("UPLOAD_DIR"))
	}
	if dir == "" {
		dir = "uploads"
	}
	var conn *gorm.DB
	if len(db) > 0 {
		conn = db[0]
	}
	return &UploadHandler{baseDir: dir, db: conn}
}

func sanitizeDisplayFilename(raw string) string {
	base := filepath.Base(strings.TrimSpace(raw))
	base = strings.ReplaceAll(base, "\r", "")
	base = strings.ReplaceAll(base, "\n", "")
	base = strings.ReplaceAll(base, `"`, "")
	base = strings.ReplaceAll(base, `\`, "")
	base = strings.ReplaceAll(base, "/", "")
	if base == "" || base == "." || base == ".." {
		return "document"
	}
	if runes := []rune(base); len(runes) > 180 {
		ext := filepath.Ext(base)
		base = string(runes[:160]) + ext
	}
	return base
}

type uploadClassification struct {
	subDir      string
	mediaType   string // "image" | "audio" | ""
	contentType string
	maxBytes    int64
}

func classifyAndValidateUpload(purpose, ext string, head []byte) (*uploadClassification, error) {
	detected := http.DetectContentType(head)
	ext = strings.ToLower(strings.TrimSpace(ext))

	isImage := func() (string, bool) {
		switch ext {
		case ".jpg", ".jpeg":
			if strings.HasPrefix(detected, "image/jpeg") {
				return "image/jpeg", true
			}
		case ".png":
			if strings.HasPrefix(detected, "image/png") {
				return "image/png", true
			}
		case ".webp":
			if strings.HasPrefix(detected, "image/webp") || (len(head) >= 12 && string(head[0:4]) == "RIFF" && string(head[8:12]) == "WEBP") {
				return "image/webp", true
			}
		case ".gif":
			if strings.HasPrefix(detected, "image/gif") {
				return "image/gif", true
			}
		}
		return "", false
	}

	isAudio := func() (string, bool) {
		switch ext {
		case ".mp3":
			// ID3v2 header ("ID3") or MPEG frame sync (0xFF 0xE0..0xFF)
			if strings.HasPrefix(detected, "audio/") ||
				(len(head) >= 3 && bytes.Equal(head[:3], []byte("ID3"))) ||
				(len(head) >= 2 && head[0] == 0xFF && (head[1]&0xE0) == 0xE0) {
				return "audio/mpeg", true
			}
		case ".wav":
			if strings.HasPrefix(detected, "audio/wave") ||
				(len(head) >= 12 && string(head[0:4]) == "RIFF" && string(head[8:12]) == "WAVE") {
				return "audio/wav", true
			}
		case ".ogg":
			if strings.HasPrefix(detected, "application/ogg") || strings.HasPrefix(detected, "audio/ogg") ||
				(len(head) >= 4 && string(head[0:4]) == "OggS") {
				return "audio/ogg", true
			}
		case ".m4a":
			if strings.HasPrefix(detected, "audio/") ||
				(len(head) >= 8 && string(head[4:8]) == "ftyp") {
				return "audio/mp4", true
			}
		}
		return "", false
	}

	if purpose == "class_attachment" {
		if ct, ok := isImage(); ok {
			return &uploadClassification{
				subDir:      "class_files",
				mediaType:   models.MediaTypeImage,
				contentType: ct,
				maxBytes:    MaxClassFileUploadBytes,
			}, nil
		}
		switch ext {
		case ".pdf":
			if len(head) >= 4 && string(head[:4]) == "%PDF" {
				return &uploadClassification{subDir: "class_files", contentType: "application/pdf", maxBytes: MaxClassFileUploadBytes}, nil
			}
		case ".docx", ".pptx", ".xlsx", ".zip":
			// OOXML and ZIP containers begin with PK\x03\x04 (or empty archive PK\x05\x06)
			if len(head) >= 4 && head[0] == 'P' && head[1] == 'K' && (head[2] == 0x03 || head[2] == 0x05) {
				ctMap := map[string]string{
					".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
					".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
					".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
					".zip":  "application/zip",
				}
				return &uploadClassification{subDir: "class_files", contentType: ctMap[ext], maxBytes: MaxClassFileUploadBytes}, nil
			}
		case ".doc", ".ppt", ".xls":
			// Legacy MS Office OLE2 Compound Document signature D0 CF 11 E0
			if len(head) >= 4 && head[0] == 0xD0 && head[1] == 0xCF && head[2] == 0x11 && head[3] == 0xE0 {
				return &uploadClassification{subDir: "class_files", contentType: "application/octet-stream", maxBytes: MaxClassFileUploadBytes}, nil
			}
		case ".txt", ".md", ".csv":
			if utf8.Valid(head) && !bytes.ContainsRune(head, 0) {
				return &uploadClassification{subDir: "class_files", contentType: "text/plain; charset=utf-8", maxBytes: MaxClassFileUploadBytes}, nil
			}
		}
		return nil, apperror.ErrUnsupportedFileType
	}

	// Default purpose: question_media (image or audio)
	if ct, ok := isImage(); ok {
		return &uploadClassification{
			subDir:      "media",
			mediaType:   models.MediaTypeImage,
			contentType: ct,
			maxBytes:    MaxImageUploadBytes,
		}, nil
	}
	if ct, ok := isAudio(); ok {
		return &uploadClassification{
			subDir:      "media",
			mediaType:   models.MediaTypeAudio,
			contentType: ct,
			maxBytes:    MaxAudioUploadBytes,
		}, nil
	}
	return nil, apperror.ErrUnsupportedFileType
}

// TeacherUpload godoc
// @Summary Tải tệp hình ảnh/âm thanh câu hỏi hoặc tài liệu đính kèm lớp học
// @Tags Teacher Uploads
// @Accept multipart/form-data
// @Produce json
// @Security BearerAuth
// @Param file formData file true "Tệp cần tải lên"
// @Param purpose formData string false "Mục đích: question_media (mặc định) hoặc class_attachment"
// @Success 201 {object} map[string]interface{}
// @Failure 400 {object} dto.ErrorResponse
// @Failure 413 {object} dto.ErrorResponse
// @Failure 415 {object} dto.ErrorResponse
// @Router /api/teacher/uploads [post]
func (h *UploadHandler) TeacherUpload(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, MaxUploadBodyHardLimit)

	if err := c.Request.ParseMultipartForm(4 << 20); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) || strings.Contains(strings.ToLower(err.Error()), "too large") {
			response.FromError(c, apperror.ErrUploadFileTooLarge)
			return
		}
		response.FromError(c, apperror.ErrInvalidUploadFile)
		return
	}
	defer func() {
		if c.Request.MultipartForm != nil {
			_ = c.Request.MultipartForm.RemoveAll()
		}
	}()

	file, header, err := c.Request.FormFile("file")
	if err != nil || header == nil {
		response.FromError(c, apperror.ErrInvalidUploadFile)
		return
	}
	defer file.Close()

	purpose := strings.ToLower(strings.TrimSpace(c.PostForm("purpose")))
	if purpose != "class_attachment" {
		purpose = "question_media"
	}

	displayName := sanitizeDisplayFilename(header.Filename)
	ext := strings.ToLower(filepath.Ext(displayName))
	if ext == "" {
		response.FromError(c, apperror.ErrUnsupportedFileType)
		return
	}

	headBuf := make([]byte, 512)
	nHead, readErr := io.ReadFull(file, headBuf)
	if readErr != nil && !errors.Is(readErr, io.EOF) && !errors.Is(readErr, io.ErrUnexpectedEOF) {
		response.FromError(c, apperror.ErrInvalidUploadFile)
		return
	}
	head := headBuf[:nHead]
	if len(head) == 0 {
		response.FromError(c, apperror.ErrInvalidUploadFile)
		return
	}

	cls, err := classifyAndValidateUpload(purpose, ext, head)
	if err != nil {
		response.FromError(c, err)
		return
	}
	if header.Size > cls.maxBytes {
		response.FromError(c, apperror.ErrUploadFileTooLarge)
		return
	}

	token, err := utils.GenerateSessionID()
	if err != nil {
		response.FromError(c, apperror.ErrInternal)
		return
	}
	storedName := token + ext
	objectKey := cls.subDir + "/" + storedName
	var written int64
	var targetPath string

	if h.store != nil && h.store.Driver() == "s3" {
		reader := io.MultiReader(bytes.NewReader(head), io.LimitReader(file, cls.maxBytes-int64(len(head))+1))
		payload, readErr := io.ReadAll(reader)
		if readErr != nil {
			response.FromError(c, apperror.ErrInternal)
			return
		}
		written = int64(len(payload))
		if written > cls.maxBytes {
			response.FromError(c, apperror.ErrUploadFileTooLarge)
			return
		}
		if putErr := h.store.Put(c.Request.Context(), objectKey, payload, cls.contentType); putErr != nil {
			response.FromError(c, apperror.ErrInternal.Wrap(putErr))
			return
		}
	} else {
		targetDir := filepath.Join(h.baseDir, cls.subDir)
		if err := os.MkdirAll(targetDir, 0o755); err != nil {
			response.FromError(c, apperror.ErrInternal)
			return
		}
		targetPath = filepath.Join(targetDir, storedName)

		dst, err := os.OpenFile(targetPath, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o644)
		if err != nil {
			response.FromError(c, apperror.ErrInternal)
			return
		}

		reader := io.MultiReader(bytes.NewReader(head), io.LimitReader(file, cls.maxBytes-int64(len(head))+1))
		var copyErr error
		written, copyErr = io.Copy(dst, reader)
		closeErr := dst.Close()
		if copyErr != nil || closeErr != nil {
			_ = os.Remove(targetPath)
			response.FromError(c, apperror.ErrInternal)
			return
		}
		if written > cls.maxBytes {
			_ = os.Remove(targetPath)
			response.FromError(c, apperror.ErrUploadFileTooLarge)
			return
		}
	}

	if h.db != nil {
		var ownerID uint
		if rawUID, ok := c.Get("user_id"); ok {
			if uid, castOK := rawUID.(uint); castOK {
				ownerID = uid
			}
		}
		if ownerID > 0 {
			rec := models.UploadedFile{
				StoredName:   storedName,
				OwnerID:      ownerID,
				Purpose:      purpose,
				OriginalName: displayName,
				Size:         written,
				CreatedAt:    time.Now(),
			}
			if err := h.db.WithContext(c.Request.Context()).Create(&rec).Error; err != nil {
				if h.store != nil && h.store.Driver() == "s3" {
					_ = h.store.Delete(c.Request.Context(), objectKey)
				} else if targetPath != "" {
					_ = os.Remove(targetPath)
				}
				response.FromError(c, apperror.ErrDatabase.Wrap(err))
				return
			}
		}
	}

	resp := gin.H{
		"message":      response.T(c, "msg.upload.success"),
		"file_path":    storedName,
		"file_name":    displayName,
		"file_size":    written,
		"content_type": cls.contentType,
		"media_type":   cls.mediaType,
	}
	if cls.subDir == "media" {
		resp["url"] = fmt.Sprintf("/api/media/%s", storedName)
	}
	response.Created(c, resp)
}

// ServeQuestionMedia godoc
// @Summary Tải hoặc phát hình ảnh/âm thanh đính kèm câu hỏi
// @Tags Media
// @Produce octet-stream
// @Param filename path string true "Tên tệp đã lưu"
// @Success 200 {file} file
// @Failure 404 {object} dto.ErrorResponse
// @Router /api/media/{filename} [get]
func (h *UploadHandler) ServeQuestionMedia(c *gin.Context) {
	filename := strings.ToLower(strings.TrimSpace(c.Param("filename")))
	if !models.IsSafeStoredFilename(filename) {
		response.FromError(c, apperror.ErrNotFound)
		return
	}
	ext := filepath.Ext(filename)
	contentType := ""
	switch ext {
	case ".jpg", ".jpeg":
		contentType = "image/jpeg"
	case ".png":
		contentType = "image/png"
	case ".webp":
		contentType = "image/webp"
	case ".gif":
		contentType = "image/gif"
	case ".mp3":
		contentType = "audio/mpeg"
	case ".wav":
		contentType = "audio/wav"
	case ".ogg":
		contentType = "audio/ogg"
	case ".m4a":
		contentType = "audio/mp4"
	default:
		response.FromError(c, apperror.ErrNotFound)
		return
	}

	if h.store != nil && h.store.Driver() == "s3" {
		data, err := h.store.Get(c.Request.Context(), "media/"+filename)
		if err != nil {
			response.FromError(c, apperror.ErrNotFound)
			return
		}
		c.Header("Content-Type", contentType)
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("Cache-Control", "private, max-age=86400")
		http.ServeContent(c.Writer, c.Request, filename, time.Now(), bytes.NewReader(data))
		return
	}

	fullPath := filepath.Join(h.baseDir, "media", filename)
	f, err := os.Open(fullPath)
	if err != nil {
		response.FromError(c, apperror.ErrNotFound)
		return
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil || info.IsDir() {
		response.FromError(c, apperror.ErrNotFound)
		return
	}

	c.Header("Content-Type", contentType)
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", "private, max-age=86400")
	http.ServeContent(c.Writer, c.Request, filename, info.ModTime(), f)
}

// ServeClassAttachmentFile streams a private classroom announcement attachment after authorization.
func (h *UploadHandler) ServeClassAttachmentFile(c *gin.Context, storedName, displayName string) {
	cleanStored := strings.ToLower(strings.TrimSpace(storedName))
	if !models.IsSafeStoredFilename(cleanStored) {
		response.FromError(c, apperror.ErrAttachmentNotFound)
		return
	}
	if h.store != nil && h.store.Driver() == "s3" {
		data, err := h.store.Get(c.Request.Context(), "class_files/"+cleanStored)
		if err != nil {
			response.FromError(c, apperror.ErrAttachmentNotFound)
			return
		}
		safeName := sanitizeDisplayFilename(displayName)
		ext := strings.ToLower(filepath.Ext(cleanStored))
		ct, allowInline := resolveAttachmentMIME(ext)
		disposition := "attachment"
		if c.Query("inline") == "1" && allowInline {
			disposition = "inline"
		}
		c.Header("Content-Type", ct)
		c.Header("Content-Disposition", fmt.Sprintf(`%s; filename="%s"`, disposition, safeName))
		c.Header("X-Content-Type-Options", "nosniff")
		http.ServeContent(c.Writer, c.Request, cleanStored, time.Now(), bytes.NewReader(data))
		return
	}

	fullPath := filepath.Join(h.baseDir, "class_files", cleanStored)
	f, err := os.Open(fullPath)
	if err != nil {
		response.FromError(c, apperror.ErrAttachmentNotFound)
		return
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil || info.IsDir() {
		response.FromError(c, apperror.ErrAttachmentNotFound)
		return
	}

	safeName := sanitizeDisplayFilename(displayName)
	ext := strings.ToLower(filepath.Ext(cleanStored))

	contentType, allowInline := resolveAttachmentMIME(ext)

	disposition := "attachment"
	if c.Query("inline") == "1" && allowInline {
		disposition = "inline"
	}
	c.Header("Content-Type", contentType)
	c.Header("Content-Disposition", fmt.Sprintf(`%s; filename="%s"`, disposition, safeName))
	c.Header("X-Content-Type-Options", "nosniff")
	http.ServeContent(c.Writer, c.Request, cleanStored, info.ModTime(), f)
}

// resolveAttachmentMIME derives Content-Type strictly from the validated stored file extension
// (NEVER from user-supplied displayName) to prevent Stored XSS.
func resolveAttachmentMIME(ext string) (string, bool) {
	switch ext {
	case ".pdf":
		return "application/pdf", true
	case ".jpg", ".jpeg":
		return "image/jpeg", true
	case ".png":
		return "image/png", true
	case ".webp":
		return "image/webp", true
	case ".gif":
		return "image/gif", true
	case ".txt", ".md", ".csv":
		return "text/plain; charset=utf-8", true
	case ".docx":
		return "application/vnd.openxmlformats-officedocument.wordprocessingml.document", false
	case ".pptx":
		return "application/vnd.openxmlformats-officedocument.presentationml.presentation", false
	case ".xlsx":
		return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", false
	case ".zip":
		return "application/zip", false
	default:
		return "application/octet-stream", false
	}
}

// RemoveClassAttachmentFile best-effort deletes an uploaded classroom file from disk or object store.
func (h *UploadHandler) RemoveClassAttachmentFile(storedName string) {
	cleanStored := strings.ToLower(strings.TrimSpace(storedName))
	if !models.IsSafeStoredFilename(cleanStored) {
		return
	}
	if h.store != nil && h.store.Driver() == "s3" {
		_ = h.store.Delete(context.Background(), "class_files/"+cleanStored)
		return
	}
	_ = os.Remove(filepath.Join(h.baseDir, "class_files", cleanStored))
}
