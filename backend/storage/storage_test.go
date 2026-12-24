package storage

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"exam-system-mvp/config"
)

func TestLocalStore_PutGetDeleteAndTraversalGuard(t *testing.T) {
	dir := t.TempDir()
	store := New(config.StorageConfig{
		Driver:   "local",
		LocalDir: dir,
	})
	if store.Driver() != "local" {
		t.Fatalf("Driver() = %q, want local", store.Driver())
	}

	ctx := context.Background()
	payload := []byte("hello cuni exam local store")
	if err := store.Put(ctx, "class_files/demo.txt", payload, "text/plain"); err != nil {
		t.Fatalf("Put failed: %v", err)
	}

	got, err := store.Get(ctx, "class_files/demo.txt")
	if err != nil {
		t.Fatalf("Get failed: %v", err)
	}
	if !bytes.Equal(got, payload) {
		t.Fatalf("Get = %q, want %q", got, payload)
	}

	if err := store.Delete(ctx, "class_files/demo.txt"); err != nil {
		t.Fatalf("Delete failed: %v", err)
	}
	if err := store.Delete(ctx, "class_files/demo.txt"); err != nil {
		t.Fatalf("idempotent Delete failed: %v", err)
	}
	if _, err := store.Get(ctx, "class_files/demo.txt"); err == nil {
		t.Fatalf("expected error reading deleted object")
	}

	// Path traversal must be rejected.
	if err := store.Put(ctx, "../escape.txt", []byte("x"), "text/plain"); err == nil {
		t.Fatalf("expected traversal Put to fail")
	}
	if _, err := store.Get(ctx, "../../etc/passwd"); err == nil {
		t.Fatalf("expected traversal Get to fail")
	}
}

func TestNew_S3FallbackWhenIncomplete(t *testing.T) {
	store := New(config.StorageConfig{
		Driver:   "s3",
		LocalDir: t.TempDir(),
		Bucket:   "only-bucket-no-creds",
	})
	if store.Driver() != "local" {
		t.Fatalf("expected fallback to local when S3 credentials incomplete, got %q", store.Driver())
	}
}

func TestS3Store_SigV4PutGetDelete(t *testing.T) {
	var (
		mu      sync.Mutex
		objects = make(map[string][]byte)
		sawAuth bool
	)

	mockS3 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		auth := r.Header.Get("Authorization")
		if !strings.HasPrefix(auth, "AWS4-HMAC-SHA256 Credential=test-ak/") ||
			r.Header.Get("x-amz-date") == "" ||
			r.Header.Get("x-amz-content-sha256") == "" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		mu.Lock()
		sawAuth = true
		switch r.Method {
		case http.MethodPut:
			body, _ := io.ReadAll(r.Body)
			objects[r.URL.Path] = body
			mu.Unlock()
			w.WriteHeader(http.StatusOK)
		case http.MethodGet:
			data, ok := objects[r.URL.Path]
			mu.Unlock()
			if !ok {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write(data)
		case http.MethodDelete:
			delete(objects, r.URL.Path)
			mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
		default:
			mu.Unlock()
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}))
	defer mockS3.Close()

	store := New(config.StorageConfig{
		Driver:    "s3",
		Endpoint:  mockS3.URL,
		Region:    "ap-southeast-1",
		Bucket:    "cuni-bucket",
		AccessKey: "test-ak",
		SecretKey: "test-sk",
	})
	if store.Driver() != "s3" {
		t.Fatalf("Driver() = %q, want s3", store.Driver())
	}

	ctx := context.Background()
	want := []byte("pdf-binary-bytes-v2")
	if err := store.Put(ctx, "class_files/syllabus.pdf", want, "application/pdf"); err != nil {
		t.Fatalf("S3 Put failed: %v", err)
	}
	got, err := store.Get(ctx, "class_files/syllabus.pdf")
	if err != nil {
		t.Fatalf("S3 Get failed: %v", err)
	}
	if !bytes.Equal(got, want) {
		t.Fatalf("S3 Get = %q, want %q", got, want)
	}
	if err := store.Delete(ctx, "class_files/syllabus.pdf"); err != nil {
		t.Fatalf("S3 Delete failed: %v", err)
	}
	if _, err := store.Get(ctx, "class_files/syllabus.pdf"); err == nil {
		t.Fatalf("expected S3 Get after Delete to return error")
	}
	if !sawAuth {
		t.Fatalf("expected SigV4 Authorization header to be verified")
	}
}
