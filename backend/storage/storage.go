package storage

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"exam-system-mvp/config"
)

// Store abstracts binary object persistence across local disk (default) and
// S3-compatible object stores (MinIO, AWS S3, Cloudflare R2).
type Store interface {
	Put(ctx context.Context, key string, data []byte, contentType string) error
	Get(ctx context.Context, key string) ([]byte, error)
	Delete(ctx context.Context, key string) error
	Driver() string
}

// New constructs the configured Store, falling back safely to LocalStore if S3 credentials are incomplete.
func New(cfg config.StorageConfig) Store {
	localDir := strings.TrimSpace(cfg.LocalDir)
	if localDir == "" {
		localDir = "uploads"
	}
	if strings.EqualFold(strings.TrimSpace(cfg.Driver), "s3") &&
		cfg.Endpoint != "" && cfg.Bucket != "" && cfg.AccessKey != "" && cfg.SecretKey != "" {
		return &S3Store{
			endpoint:  strings.TrimRight(cfg.Endpoint, "/"),
			region:    defaultStr(cfg.Region, "us-east-1"),
			bucket:    cfg.Bucket,
			accessKey: cfg.AccessKey,
			secretKey: cfg.SecretKey,
			client:    &http.Client{Timeout: 20 * time.Second},
		}
	}
	return &LocalStore{baseDir: localDir}
}

func defaultStr(v, fb string) string {
	if strings.TrimSpace(v) == "" {
		return fb
	}
	return strings.TrimSpace(v)
}

func cleanObjectKey(key string) (string, error) {
	cleaned := strings.TrimLeft(filepath.ToSlash(filepath.Clean(strings.TrimSpace(key))), "/")
	if cleaned == "" || cleaned == "." || strings.Contains(cleaned, "..") {
		return "", errors.New("invalid object key")
	}
	return cleaned, nil
}

// LocalStore persists uploaded media/attachments under a local base directory.
type LocalStore struct {
	baseDir string
}

func (l *LocalStore) Driver() string { return "local" }

func (l *LocalStore) Put(_ context.Context, key string, data []byte, _ string) error {
	clean, err := cleanObjectKey(key)
	if err != nil {
		return err
	}
	dst := filepath.Join(l.baseDir, filepath.FromSlash(clean))
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}
	return os.WriteFile(dst, data, 0o644)
}

func (l *LocalStore) Get(_ context.Context, key string) ([]byte, error) {
	clean, err := cleanObjectKey(key)
	if err != nil {
		return nil, err
	}
	return os.ReadFile(filepath.Join(l.baseDir, filepath.FromSlash(clean)))
}

func (l *LocalStore) Delete(_ context.Context, key string) error {
	clean, err := cleanObjectKey(key)
	if err != nil {
		return err
	}
	err = os.Remove(filepath.Join(l.baseDir, filepath.FromSlash(clean)))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

// S3Store implements path-style AWS Signature Version 4 PUT/GET/DELETE requests
// compatible with MinIO, AWS S3, and Cloudflare R2 with zero heavy SDK dependencies.
type S3Store struct {
	endpoint  string
	region    string
	bucket    string
	accessKey string
	secretKey string
	client    *http.Client
}

func (s *S3Store) Driver() string { return "s3" }

func (s *S3Store) objectURL(key string) (string, string, error) {
	clean, err := cleanObjectKey(key)
	if err != nil {
		return "", "", err
	}
	canonicalURI := "/" + s.bucket + "/" + clean
	return s.endpoint + canonicalURI, canonicalURI, nil
}

func (s *S3Store) signAndDo(ctx context.Context, method, key string, body []byte, contentType string) (*http.Response, error) {
	fullURL, canonicalURI, err := s.objectURL(key)
	if err != nil {
		return nil, err
	}
	parsed, err := url.Parse(fullURL)
	if err != nil {
		return nil, err
	}

	var reader io.Reader
	if body != nil {
		reader = bytes.NewReader(body)
	}
	req, err := http.NewRequestWithContext(ctx, method, fullURL, reader)
	if err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	payloadHash := sha256HexBytes(body)

	req.Header.Set("Host", parsed.Host)
	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("x-amz-content-sha256", payloadHash)
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}

	canonicalHeaders := fmt.Sprintf("host:%s\nx-amz-content-sha256:%s\nx-amz-date:%s\n", parsed.Host, payloadHash, amzDate)
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"
	canonicalRequest := strings.Join([]string{
		method,
		canonicalURI,
		"",
		canonicalHeaders,
		signedHeaders,
		payloadHash,
	}, "\n")

	credentialScope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, s.region)
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		sha256HexBytes([]byte(canonicalRequest)),
	}, "\n")

	kDate := hmacSHA256([]byte("AWS4"+s.secretKey), []byte(dateStamp))
	kRegion := hmacSHA256(kDate, []byte(s.region))
	kService := hmacSHA256(kRegion, []byte("s3"))
	kSigning := hmacSHA256(kService, []byte("aws4_request"))
	signature := hex.EncodeToString(hmacSHA256(kSigning, []byte(stringToSign)))

	authHeader := fmt.Sprintf("AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		s.accessKey, credentialScope, signedHeaders, signature)
	req.Header.Set("Authorization", authHeader)

	return s.client.Do(req)
}

func (s *S3Store) Put(ctx context.Context, key string, data []byte, contentType string) error {
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	resp, err := s.signAndDo(ctx, http.MethodPut, key, data, contentType)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("s3 PUT %s failed: HTTP %d", key, resp.StatusCode)
	}
	return nil
}

func (s *S3Store) Get(ctx context.Context, key string) ([]byte, error) {
	resp, err := s.signAndDo(ctx, http.MethodGet, key, nil, "")
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusNotFound {
		return nil, os.ErrNotExist
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("s3 GET %s failed: HTTP %d", key, resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 25*1024*1024))
}

func (s *S3Store) Delete(ctx context.Context, key string) error {
	resp, err := s.signAndDo(ctx, http.MethodDelete, key, nil, "")
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("s3 DELETE %s failed: HTTP %d", key, resp.StatusCode)
	}
	return nil
}

func sha256HexBytes(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

func hmacSHA256(key, data []byte) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write(data)
	return mac.Sum(nil)
}
