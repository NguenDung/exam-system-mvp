# Tài liệu Bàn giao Nâng cấp & Quy ước Code (`exam-system-mvp`)

> **Mục đích:** Tóm tắt toàn bộ các thay đổi lớn trên nhánh `main` (từ commit `ccadda3` đến `83d7fd6`) để các thành viên trong nhóm nắm nhanh kiến trúc mới, xử lý môi trường/DB local sau khi `git pull`, và tuân thủ thống nhất khi code tính năng mới.

---

## 1. Tóm tắt nhanh bức tranh tổng thể

### Vì sao có đợt nâng cấp này?
Đợt tái cấu trúc này được thực hiện để giải quyết triệt để **2 đợt review kỹ thuật của anh lead** kết hợp **2 vòng audit bảo mật & concurrency**, đồng thời chuẩn hóa cấu hình **Docker/Production**:
- **Chuẩn hóa kiến trúc Backend (DI & Separation of Concerns):** Loại bỏ biến DB toàn cục (`config.DB`), tách rõ cấu hình tập trung (`config`), khởi tạo dependency (`server`), validation (`validator`), danh mục lỗi (`apperror`), đa ngôn ngữ (`i18n`), phản hồi chuẩn (`response`), và logging có `trace_id` (`logger`).
- **Xử lý lỗi Concurrency (P0) & Toàn vẹn dữ liệu (FK):** Khắc phục race condition khi bắt đầu thi, lưu bài, ghi nhận vi phạm, nộp bài, chấm điểm, reset bài thi, sửa/xóa đề thi và gửi/xử lý phúc khảo bằng giao dịch nguyên tử (`Transaction` + khóa dòng `FOR UPDATE`/`FOR SHARE`) và bật `PRAGMA foreign_keys = ON` + WAL mode cho SQLite khi test.
- **Siết chặt các quy tắc bảo mật & nghiệp vụ (Rules 1A–6A & `is_admin`):**
  - **1A (cập nhật mới nhất):** Đề thi **đang diễn ra** (`start_time <= now <= end_time`, `409 EXAM_IN_PROGRESS_LOCKED`), **đã có lượt thi** (`in_progress`/`completed`, `409 EXAM_HAS_ATTEMPTS_LOCKED`) hoặc **đã kết thúc** (`now > end_time`, `409 EXAM_ENDED_LOCKED`) bị **khóa toàn bộ các trường** (kể cả tiêu đề và mô tả) và cấm xóa khi đang thi/có lượt thi; chặn xuất bản đề có `end_time` đã qua (`422 EXAM_END_TIME_IN_PAST`); bổ sung tính năng **Clone đề** (`POST /api/teacher/exams/:id/clone`), **Ngân hàng câu hỏi** (`/api/teacher/question-bank`) và **tái sử dụng/copy câu hỏi** (`/api/teacher/questions`, `/api/teacher/exams/:id/questions/copy`, `/save-to-bank`) kèm Audit Log (`CLONE_EXAM`, `COPY_QUESTIONS`, `DELETE_EXAM`).
  - **2A (Single Active Session):** Một tài khoản chỉ duy trì 1 phiên đăng nhập hiệu lực tại một thời điểm; đăng nhập ở thiết bị khác hoặc đổi/reset mật khẩu sẽ thu hồi token cũ ngay lập tức.
  - **3B:** Ẩn đáp án đúng (`correct_option`, `is_correct`, `points_awarded`) trước `exam.end_time` ở cả kết quả tức thì và lịch sử làm bài.
  - **4B & `is_admin`:** Phân quyền ngang chặt chẽ theo phạm vi giảng viên; chỉ tài khoản `is_admin = true` mới được đổi vai trò người dùng (`PATCH /api/teacher/users/:id/role`).
  - **5A:** Chỉ được phúc khảo sau `exam.end_time`, trong cửa sổ `APPEAL_WINDOW_DAYS` (mặc định 14 ngày), và tối đa **1 đơn phúc khảo / 1 bài nộp** (`UNIQUE (submission_id)`).
  - **6A:** Cấm xóa lớp học đang có đề thi đã công bố hoặc đã có sinh viên làm bài.
  - Bổ sung chống **CSV Formula Injection** khi export điểm, `TrustedProxies`, `MaxBytesReader` (2MB), và tắt tracking file `backend/.env` khỏi Git.

### Bảng tóm tắt 9 commit (`ccadda3` → `83d7fd6`)

| Đợt | Commit | Phạm vi | Nội dung chính |
| :--- | :--- | :--- | :--- |
| **1. Kiến trúc, DI, Config & Pagination** | `ccadda3` | Backend + FE/Docs | Tách `config.Config`, `server.Server` (DI), `response`, `middleware.LoggerMiddleware` (`slog`), phân trang chuẩn (`PaginationQuery`/`PaginationMeta`), xóa 7 file handler wrapper cũ. |
| **2. Validator tập trung** | `615ce3d` | Backend + FE | Tách package `backend/validator` (`rules.go`, `binding.go`), chuẩn hóa giới hạn độ dài/kích thước đầu vào, báo lỗi validation theo tên JSON/query tag. |
| **3. Error Catalog & i18n EN/VI** | `f4e3159` | Backend | Thêm `backend/apperror` và `backend/i18n` (`Accept-Language: vi \| en`, mặc định `vi`), chuẩn hóa HTTP status codes và giấu lỗi DB nội bộ khỏi client. |
| **4. Trace ID, File Log, Concurrency P0 & Rules 1A–6A** | `bbbeec5` | Backend + OpenAPI | Thêm `backend/logger` (`trace_id` xuyên suốt đến GORM, xoay vòng file log `logs/app.log`), sửa concurrency P0 & SQLite FK/WAL, chốt rules 1A–6A, đồng bộ `docs/openapi.yaml` & Swagger. |
| **5. Frontend Pagination & Session Revocation** | `06d3da9` | Frontend + README | Tạo `PaginationBar.jsx`, `fetchAllPages`, xử lý `401 AUTH_SESSION_REVOKED` & `trace_id` khi 5xx trong `axios.js`, cập nhật phòng thi/3B và `README.md`. |
| **6. Final Audit Patch (Backend)** | `6d18c2e` | Backend + Docs | Thêm cờ `is_admin` (seed `PRIMARY_TEACHER_EMAIL`), siết lại rules 1A–6A & concurrency/validation, dọn dead code, bổ sung `concurrency_test.go` và `security_rules_test.go`. |
| **7. Final Audit Patch (Frontend)** | `b6f5982` | Frontend | Hiển thị UI đổi role theo `is_admin`, sửa CSV injection client-side, modal sửa đề theo Rule 1A, hoàn thiện phân trang và xóa 5 file asset mẫu Vite thừa. |
| **8. Docker & Production Alignment** | `3b19c93` | Docker + Docs | Đồng bộ `docker-compose.yml`, `Dockerfile` (BE/FE), `frontend/nginx.conf`, `.gitignore` và `README.md`. |
| **9. Bảo mật Git Secrets** | `83d7fd6` | Git | Ngừng track `backend/.env` khỏi Git (`git rm --cached`) để tránh lộ biến môi trường/secret. |

---

## 2. Bảng so sánh "Trước đây vs Bây giờ"

### A. Thay đổi cấu trúc thư mục & file

#### Các package / file mới thêm
| Đường dẫn | Vai trò |
| :--- | :--- |
| `backend/server/` (`server.go`, `server_test.go`) | Trung tâm khởi tạo Dependency Injection (Repository → Service → Handler → Router), cấu hình `http.Server` timeouts và quản lý background worker (`StartWorkers` / `Shutdown`). |
| `backend/logger/` (`trace.go`, `logger.go`, `gorm.go`, `logger_test.go`) | Quản lý `trace_id` trong `context.Context`, `slog` handler tự chèn `trace_id`, ghi song song stdout + file xoay vòng (`logs/app.log`), và `GormSlogLogger`. |
| `backend/validator/` (`rules.go`, `binding.go`, `validator_test.go`) | Tập trung hằng số giới hạn (`MaxPageSize`, `MaxPasswordBytes`, `MaxQuestionsPerBatch`...), hàm validate (`ParseID`, `IsValidAvatar`, `IsValidPassword`...) và custom tags (`notblank`, `password`, `optional_password`, `optional_choice`, `avatar_url`). |
| `backend/apperror/` (`catalog.go`, `catalog_test.go`) | Danh mục mã lỗi tập trung (`AppError`), tách biệt lỗi client (`Internal: false`) và lỗi nội bộ (`Internal: true`), gắn sẵn HTTP status + `MessageKey`. |
| `backend/i18n/` (`i18n.go`, `messages.go`, `i18n_test.go`) | Parse `Accept-Language` (`vi` \| `en`, mặc định `vi`), middleware gắn `Content-Language`, từ điển song ngữ `err.*` và `msg.*`. |
| `backend/response/` (`response.go`, `response_test.go`) | Chuẩn hóa mọi JSON response (`OK`, `Created`, `MessageKey`, `ValidationError`, `FromError`, `AbortFromError`), tự động gắn `request_id`/`trace_id` vào `ErrorResponse`. |
| `backend/config/config.go`, `backend/.env.example` | Nạp & validate cấu hình tập trung (`Config.Validate()`), chặn `JWT_SECRET` yếu/mặc định khi `APP_ENV=production`. |
| `backend/concurrency_test.go`, `backend/security_rules_test.go` | Bộ test chuyên biệt cho race condition, SQLite FK/WAL và các quy tắc bảo mật 1A–6A. |
| `frontend/src/components/PaginationBar.jsx` | Component thanh phân trang tái sử dụng (`Tổng số ... · Trang x/y`, nút `Trước` / `Sau`). |

#### Các file cũ / thừa đã xóa hoặc gỡ khỏi Git
| Vị trí | Danh sách file | Ghi chú |
| :--- | :--- | :--- |
| `backend/handlers/` (xóa ở `ccadda3`) | `anti_cheat_audit.go`, `history_appeals.go`, `schedule.go`, `student.go`, `teacher.go`, `teacher_crud.go`, `user_class.go` | 7 file wrapper rỗng/cũ không còn dùng sau khi chuyển sang DI handler struct. |
| `frontend/` (xóa ở `b6f5982`) | `frontend/public/icons.svg`, `frontend/src/App.css`, `frontend/src/assets/hero.png`, `frontend/src/assets/react.svg`, `frontend/src/assets/vite.svg` | 5 file asset mặc định từ template Vite không sử dụng. |
| `backend/.env` (untrack ở `83d7fd6`) | `backend/.env` | Đã xóa khỏi Git index và ignore trong `.gitignore` & `backend/.gitignore`. |

### B. Thay đổi cách viết code bắt buộc

| Hạng mục | Trước đây (Cũ - Cấm dùng lại) | Bây giờ (Chuẩn mới - Bắt buộc) |
| :--- | :--- | :--- |
| **Truy cập DB** | Dùng biến toàn cục `config.DB` ở mọi nơi. | Không còn `config.DB`. DB được truyền vào `server.New(cfg, db)` → tiêm vào từng `New*Repository(db)`. |
| **Đọc biến môi trường** | Gọi `os.Getenv(...)` rải rác trong các package. | Khai báo tập trung trong `backend/config/config.go` (`Load` / `LoadFromEnv`), truyền struct con (`cfg.JWT`, `cfg.Exam`...) qua constructor. |
| **Context xuyên suốt** | Các hàm service/repository không nhận `context.Context`. | **Mọi tầng** (`Handler` → `Service` → `Repository`) đều truyền `ctx context.Context` ở tham số đầu tiên; Repository luôn gọi `r.db.WithContext(ctx)`. |
| **Trả HTTP Response** | Gọi trực tiếp `c.JSON(200, gin.H{...})` hoặc trả chuỗi lỗi rời rạc. | Dùng typed DTO trong `backend/dto/` + `response.OK`, `response.Created`, `response.MessageKey`. |
| **Xử lý lỗi** | Tự `c.JSON(400/500, ...)` hoặc trả `err.Error()` thô ra client. | Service trả `*apperror.AppError` (hoặc `apperror.ErrDatabase.Wrap(err)`), Handler gọi `response.FromError(c, err)` / `response.ValidationError(c, err)`. |
| **Logging** | Dùng `log.Println` / `fmt.Printf`. | Dùng `*slog.Logger` (`InfoContext`, `WarnContext`, `ErrorContext` với `ctx`) để tự gắn `trace_id` và ghi ra stdout + `logs/app.log`. |
| **Cập nhật Attempt / Appeal / Exam** | Đọc ra rồi gọi `db.Save(&model)` dễ bị ghi đè khi chạy song song. | Dùng hàm `*Atomic` trong Repository (`StartAttemptAtomic`, `SaveAnswersAtomic`, `RecordViolationAtomic`, `SubmitAttemptAtomic`, `UpdateAppealStatusAtomic`, `UpdateExamAtomic`, `DeleteExamAtomic`...) chạy trong `Transaction` + `lockForUpdate`/`lockForShare` + `WHERE` nguyên tử. |

---

## 3. Checklist bắt buộc cho 2 bạn ngay sau khi `git pull origin main`

### Bước 1: Tạo lại file `backend/.env`
Vì commit `83d7fd6` đã gỡ `backend/.env` khỏi Git để bảo vệ secret, sau khi pull về máy, file `backend/.env` có thể bị Git xóa hoặc chưa tồn tại. **Hãy tạo lại ngay từ file mẫu:**

```bash
# Linux / macOS / Git Bash
cp backend/.env.example backend/.env
```
```powershell
# PowerShell (Windows)
Copy-Item backend\.env.example backend\.env
```

Sau đó kiểm tra và chỉnh lại nhóm biến Database trong `backend/.env` cho khớp cách bạn chạy local:
- **Nếu chạy PostgreSQL (khuyến nghị, khớp Docker Compose):**
  ```env
  APP_ENV=development
  DB_DRIVER=postgres
  DB_HOST=localhost
  DB_PORT=5432
  DB_USER=postgres
  DB_PASSWORD=postgres
  DB_NAME=exam_mvp
  DB_SSLMODE=disable
  DB_TIMEZONE=Asia/Ho_Chi_Minh
  ```
- **Nếu chạy SQLite local:**
  ```env
  APP_ENV=development
  DB_DRIVER=sqlite
  DB_PATH=exam_mvp.db
  DB_BUSY_TIMEOUT_MS=5000
  ```
- **Lưu ý khác trong `.env`:**
  - `JWT_SECRET`: Nếu đổi `APP_ENV=production`, hệ thống bắt buộc `JWT_SECRET` dài tối thiểu **32 ký tự** và không được trùng giá trị mặc định/placeholder (`change_me_in_production`, `exam_mvp_super_secret_key_2026`, `changeme`, `secret`), nếu không server sẽ từ chối khởi động ở `cfg.Validate()`.
  - `PRIMARY_TEACHER_EMAIL=teacher@test.com`: Email của tài khoản giảng viên quản trị (`is_admin=true`) khi chạy `SeedData`.
  - `LOG_FILE_PATH=logs/app.log`: Đường dẫn file log xoay vòng.

---

### Bước 2: Lưu ý Migration & Database cũ
Khi server khởi động, `models.Migrate(db)` sẽ tự động bổ sung các schema mới:
- **Bảng `users` thêm các cột:** `is_admin`, `active_session_id`, `token_version` (tự backfill `= 1` cho user cũ), `created_by_teacher_id`.
- **Unique index mới:** `idx_appeals_submission_unique` trên `appeals (submission_id)` (bên cạnh `idx_exam_attempts_exam_user`, `idx_attempt_answers_attempt_question`, `idx_classroom_members_class_student`).

> [!WARNING]
> **Cảnh báo kẹt Migrate với DB cũ:** Nếu DB local cũ của bạn từng test tạo **từ 2 đơn phúc khảo trở lên cho cùng 1 `submission_id`**, lệnh `CREATE UNIQUE INDEX IF NOT EXISTS idx_appeals_submission_unique ON appeals (submission_id)` trong `models.Migrate` sẽ **báo lỗi và khiến Backend không khởi động được**.

**Cách xử lý khi gặp lỗi index hoặc muốn DB sạch:**
1. **Cách nhanh nhất (khuyên dùng cho local dev):** Reset sạch DB local để `Migrate` + `SeedData` tạo lại từ đầu:
   - Với **PostgreSQL Docker**: chạy `docker compose down -v` rồi `docker compose up postgres -d`.
   - Với **SQLite**: xóa file `backend/exam_mvp.db` (cùng `.db-shm`, `.db-wal` nếu có) rồi chạy lại `go run main.go`.
2. **Nếu muốn giữ dữ liệu cũ:** Kết nối DB xóa các dòng trùng `submission_id` trong bảng `appeals` (chỉ giữ 1 dòng mỗi `submission_id`), sau đó khởi động lại backend.

---

### Bước 3: Các thay đổi Breaking / Hành vi mới cần biết khi code tiếp hoặc test

1. **API danh sách có phân trang (`pagination`):**
   - Các endpoint danh sách (exams, attempts, history, appeals, students, classes, directory, notifications, audit-logs) đều nhận `?page=1&page_size=...` và trả thêm object:
     ```json
     "pagination": { "page": 1, "page_size": 20, "total": 45, "total_pages": 3 }
     ```
   - Giới hạn hợp lệ: `page` từ `1..10000`, `page_size` từ `1..100` (gửi `0`, `-1`, hoặc `> 100` sẽ bị trả `400 VALIDATION_FAILED`).
   - **Frontend:** Dùng component `<PaginationBar />` (`frontend/src/components/PaginationBar.jsx`) cho bảng phân trang; nếu cần lấy toàn bộ dữ liệu để tính toán (như tính CPA ở `StudentGradesPage`) hoặc đổ dropdown, dùng helper `fetchAllPages(fetcher, listKey, baseParams, pageSize)` trong `frontend/src/api/endpoints.js`.

2. **HTTP Status Codes chặt hơn & đồng bộ Error Code:**
   - `403 Forbidden`: Lỗi phân quyền (`PERMISSION_DENIED`, `AUTH_INSUFFICIENT_ROLE`, `USER_CANNOT_CHANGE_OWN_ROLE`, `USER_CANNOT_DEMOTE_PRIMARY`, `CLASSROOM_ACCESS_DENIED`, `CLASSROOM_STUDENT_NOT_ENROLLED`, `EXAM_NOT_ENROLLED`).
   - `409 Conflict`: Xung đột trạng thái / quy tắc 1A, 5A, 6A (`EXAM_HAS_ATTEMPTS_LOCKED`, `EXAM_NOT_DRAFT`, `EXAM_INVALID_STATE`, `EXAM_ALREADY_SUBMITTED`, `EXAM_SUBMISSION_WINDOW_CLOSED`, `APPEAL_ALREADY_EXISTS`, `APPEAL_CLOSED`, `APPEAL_BEFORE_EXAM_END`, `CLASSROOM_HAS_ACTIVE_EXAMS`, `AUTH_EMAIL_EXISTS`, `USER_TEACHER_HAS_RESOURCES`).
   - `413 Payload Too Large`: Request body vượt quá `SECURITY_MAX_BODY_BYTES` (mặc định **2MB** = `2097152` bytes → trả `PAYLOAD_TOO_LARGE`).
   - `422 Unprocessable Entity`: Vi phạm dữ liệu nghiệp vụ (`EXAM_NO_QUESTIONS`, `APPEAL_INVALID_CONTENT_LENGTH`, `APPEAL_WINDOW_EXPIRED`).
   - Ngoài ra: `428` (`EXAM_PARTICIPATION_NOT_CONFIRMED`) và `429` (`TOO_MANY_REQUESTS`).

3. **Đăng nhập 1 thiết bị (Rule 2A - Single Active Session):**
   - Mỗi lần `POST /api/auth/login` sẽ sinh `session_id` mới lưu vào JWT và DB (`active_session_id`).
   - Nếu dùng Postman hoặc tab/trình duyệt khác đăng nhập lại cùng 1 tài khoản, phiên trước đó sẽ lập tức bị đá với **`401 AUTH_SESSION_REVOKED`**.
   - Đổi mật khẩu (`PUT /api/profile`) hoặc bị giảng viên đổi mật khẩu cũng tăng `token_version` và thu hồi toàn bộ token cũ.
   - Trên Frontend, `axios.js` tự bắt `401`, lưu thông báo vào `sessionStorage` (`AUTH_NOTICE_KEY`), xóa `token`/`user` và điều hướng về `/login`.

4. **Đổi vai trò yêu cầu `is_admin = true`:**
   - API `PATCH /api/teacher/users/:id/role` không còn cho mọi giảng viên gọi, mà chỉ tài khoản có `is_admin = true` (mặc định khi seed là **`teacher@test.com` / `123456`**). Giảng viên thường gọi vào sẽ nhận `403 PERMISSION_DENIED`.

5. **Header `Accept-Language`, `X-Trace-ID` & Tài liệu API:**
   - **Ngôn ngữ:** Backend mặc định **`vi`**; gửi `Accept-Language: en` để nhận thông báo tiếng Anh (response có header `Content-Language`). `frontend/src/api/axios.js` tự động đính kèm `Accept-Language: vi`.
   - **Trace ID:** Mỗi request đều có header `X-Trace-ID` và `X-Request-ID` (tự sinh hoặc lấy từ header client gửi lên). Mọi JSON lỗi đều trả kèm `request_id` và `trace_id` để tra cứu trong `backend/logs/app.log`.
   - **Swagger / OpenAPI / Postman:** Đã đồng bộ tại `backend/docs/` (xem trực tiếp tại `/swagger/index.html` khi chạy backend), `docs/openapi.yaml`, và `docs/exam_system_postman_collection.json`.

---

## 4. Quy ước code mới của nhóm (Coding Conventions)

Khi cần thêm **1 API mới** vào Backend, hãy làm đúng theo **5 bước chuẩn** sau:

1. **Bước 1 — Khai báo DTO + Validation tag (`backend/dto/` & `backend/validator/`):**
   - Tạo struct Request/Response trong `backend/dto/` với đầy đủ `json` / `form` tag.
   - Gắn `binding` tag chuẩn của Gin kết hợp custom tag của `validator` (`notblank`, `password`, `optional_password`, `optional_choice`, `avatar_url`). Nếu là API danh sách phân trang, nhúng `PaginationQuery`.

2. **Bước 2 — Định nghĩa mã lỗi & thông báo song ngữ (`backend/apperror/catalog.go` & `backend/i18n/messages.go`):**
   - Nếu phát sinh lỗi nghiệp vụ mới, thêm biến vào `backend/apperror/catalog.go` bằng `clientErr("MA_LOI", http.Status..., "err.domain.key")` (hoặc `internalErr` nếu là lỗi hệ thống).
   - Khai báo đầy đủ cả 2 ngôn ngữ `LangVI` và `LangEN` trong `backend/i18n/messages.go` cho cả `err.*` và `msg.*` (nếu có thông báo thành công).

3. **Bước 3 — Viết Repository nhận `ctx` & dùng Atomic TX (`backend/repository/`):**
   - Mọi method interface và implementation đều nhận `ctx context.Context` làm tham số đầu tiên và truy vấn qua `r.db.WithContext(ctx)`.
   - Nếu có kiểm tra điều kiện trước khi ghi hoặc sửa trạng thái nhạy cảm/nhiều bảng, **bắt buộc dùng `r.db.WithContext(ctx).Transaction(...)`** kèm `lockForUpdate(tx)` / `lockForShare(tx)` và điều kiện `WHERE` nguyên tử (tuyệt đối không dùng `db.Save`).

4. **Bước 4 — Viết Service + Audit Log (`backend/service/`):**
   - Method service nhận `ctx context.Context`, xử lý validate nghiệp vụ/phân quyền, trả về `*apperror.AppError` cho lỗi nghiệp vụ hoặc `apperror.ErrDatabase.Wrap(err)` cho lỗi DB bất ngờ.
   - Với thao tác nhạy cảm của giảng viên/hệ thống, ghi `models.AuditLog` (trong cùng transaction ở repository hoặc gọi `CreateAuditLog(ctx, ...)`) và gửi thông báo qua `notifSvc.CreateNotification(...)` nếu cần.

5. **Bước 5 — Viết Handler, Đăng ký Route, Cập nhật Swagger & Viết Test:**
   - Trong `backend/handlers/`: parse path ID bằng `parseUintParam(c, "id")`, bind JSON/Query lỗi thì gọi `response.ValidationError(c, err)`, gọi service với `c.Request.Context()`, lỗi thì `response.FromError(c, err)`, thành công thì `response.OK` / `response.Created` kèm `response.T(c, "msg....")`.
   - Đăng ký route vào nhóm phù hợp trong `backend/router/router.go`.
   - Thêm Swagger annotations (`@Summary`, `@Tags`, `@Accept`, `@Produce`, `@Security`, `@Param`, `@Success`, `@Failure`, `@Router`) trên handler rồi chạy lệnh cập nhật docs và test trong `backend/`:
     ```bash
     swag init -g main.go -o docs --parseInternal --parseDependency=false
     go vet ./... && go test -count=1 ./...
     ```
