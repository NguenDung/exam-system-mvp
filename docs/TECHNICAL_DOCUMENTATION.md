# Tài liệu Kỹ thuật Hệ thống Thi Trắc nghiệm Trực tuyến (`exam-system-mvp`)

Tài liệu này mô tả chi tiết kiến trúc, thiết kế cơ sở dữ liệu, chuẩn API, observability, cơ chế đồng thời (concurrency), bảo mật, cấu hình triển khai và chiến lược kiểm thử của dự án **Online Exam System (`exam-system-mvp`)**, được đối chiếu trực tiếp từ mã nguồn thực tế trong repository.

---

## 1. Tổng quan & Tech Stack

### 1.1. Tổng quan hệ thống (`v1.7.0`)
`exam-system-mvp` (**CUni Exam**) là hệ thống thi trắc nghiệm trực tuyến cấp đại học theo mô hình Client–Server tách biệt:
- **Backend API (Golang)**: Xây dựng theo kiến trúc phân tầng sạch (`Router -> Middleware -> Handler -> Service -> Repository -> DB`) với Composition Root tại `backend/server/server.go`, gồm **89 routes** (88 REST API + Swagger UI) và **12 bảng quan hệ**. Hỗ trợ 2 trình điều khiển cơ sở dữ liệu (`postgres` cho production và `sqlite` cho phát triển/kiểm thử), xác thực JWT kèm Single Active Session, 3 dạng câu trắc nghiệm (1 đáp án, nhiều đáp án All-or-Nothing, Đúng/Sai) + Hình ảnh/Âm thanh Listening, giải thích đáp án, rút ngẫu nhiên từ Kho, tự động lưu Kho khi xuất bản, chia sẻ Kho & mẫu đề cùng Khoa, Giám sát phòng thi trực tiếp (Live Proctoring, gia hạn giờ `extra_minutes`, buộc thu bài, heartbeat 10s), đặt lại mật khẩu SV 1 chạm (`CMC-XXXXXX`), Item Analysis, lớp học phần 3 chế độ ghi danh + thông báo kèm tệp/YouTube, chống gian lận Fullscreen, worker tự động thu bài hết giờ, phúc khảo 4 trạng thái, thông báo điều hướng sâu và nhật ký kiểm toán (`audit_logs`).
- **Frontend SPA (React + Vite)**: Giao diện **CUni Exam** bọc bởi `ErrorBoundary` chống sập trắng màn hình, hỗ trợ song ngữ **VI/EN** (`LanguageContext`), Sáng/Tối (`ThemeContext`), **6 Giao diện Lễ hội** (`FestiveContext`), Modal Xem trước Biên bản A4 & xuất **Word (`.doc`) / PDF**, Biểu đồ Phổ điểm Histogram (0–10), Xem trước tài liệu PDF/Word/Excel, Trợ lý hỗ trợ cục bộ v2 (chống sai chính tả Damerau-Levenshtein), nút **Chia sẻ QR** (`/api/system/share`), đồng bộ lệch đồng hồ server (`X-Server-Time`) và tự động xử lý thu hồi phiên (`401 AUTH_SESSION_REVOKED`).
- **Triển khai Container (Docker Compose + Nginx + Auto QR Tunnel)**: Nginx đóng vai trò reverse proxy cho `/api/` và `/swagger/` trên cổng `${FRONTEND_PORT:-5173}:80`. Ở bản Demo/Dev (`docker-compose.yml`), dịch vụ `tunnel` tự tạo Cloudflare Quick Tunnel HTTPS + in mã QR UTF-8 và chia sẻ URL cho Backend qua volume dùng chung (tự động vô hiệu hóa ở `docker-compose.prod.yml`). Backend mặc định chạy `LOG_TO_STDOUT=false` ghi structured JSON log xoay vòng ra `backend/logs/app.log`.

### 1.2. Bảng Tech Stack

| Thành phần | Công nghệ / Thư viện | Phiên bản (từ mã nguồn) | Nguồn đối chiếu |
| :--- | :--- | :--- | :--- |
| **Backend Runtime** | Go (`go` directive / Docker builder) | `1.21` (`golang:1.22-alpine` builder, `alpine:3.19` runtime) | `backend/go.mod`, `backend/Dockerfile` |
| **Web Framework** | Gin (`github.com/gin-gonic/gin`) | `v1.9.1` | `backend/go.mod` |
| **ORM** | GORM (`gorm.io/gorm`) | `v1.30.0` | `backend/go.mod` |
| **DB Drivers** | PostgreSQL (`gorm.io/driver/postgres`) / SQLite (`gorm.io/driver/sqlite`, `go-sqlite3`) | `v1.5.9` / `v1.6.0` (`v1.14.22`) | `backend/go.mod` |
| **Database Server** | PostgreSQL (Docker) | `postgres:15-alpine` | `docker-compose.yml` |
| **Auth & Crypto** | JWT (`github.com/golang-jwt/jwt/v5`), Bcrypt (`golang.org/x/crypto`) | `v5.2.1`, `v0.23.0` | `backend/go.mod` |
| **Validation & CORS** | `validator/v10`, `gin-contrib/cors`, `godotenv` | `v10.20.0`, `v1.7.2`, `v1.5.1` | `backend/go.mod` |
| **API Docs (Swagger/OpenAPI)** | `swaggo/swag`, `gin-swagger`, `swaggo/files`, OpenAPI Spec | `v1.16.4`, `v1.6.0`, `v1.0.1`, OpenAPI `3.0.3` | `backend/go.mod`, `docs/openapi.yaml` |
| **Frontend Core** | React, React DOM, React Router DOM, QRCode | `^19.3.1`, `^19.3.1`, `^7.18.5`, `^1.5.4` | `frontend/package.json` |
| **HTTP Client** | Axios | `^1.21.0` | `frontend/package.json` |
| **Build & Styling** | Vite, `@vitejs/plugin-react`, Tailwind CSS, PostCSS, Autoprefixer | `^8.3.5`, `^6.1.2`, `^3.4.19`, `^8.5.32`, `^10.6.2` | `frontend/package.json` |
| **Frontend Linter & Runtime** | Oxlint, Node builder, Nginx runtime, Tunnel QR (`cloudflared` + `qrencode`) | `^1.89.0`, `node:22-alpine`, `nginx:alpine`, `debian:bookworm-slim` | `frontend/package.json`, `scripts/tunnel/Dockerfile` |

---

## 2. Kiến trúc tổng thể & Luồng Request Lifecycle

### 2.1. Sơ đồ Request Lifecycle

```mermaid
flowchart LR
    Client["Client (Browser / API Consumer)"] --> Nginx["Nginx Reverse Proxy (Port 80 / 5173)"]
    Nginx -->|"/api/* & /swagger/*"| TrustedProxy["Gin Engine & SetTrustedProxies"]
    TrustedProxy --> ReqID["RequestIDMiddleware (X-Trace-ID / X-Request-ID)"]
    ReqID --> I18n["i18n.Middleware (Accept-Language -> Content-Language)"]
    I18n --> ReqLog["LoggerMiddleware (slog HTTP access log)"]
    ReqLog --> Recovery["RecoveryMiddleware (Panic -> 500 JSON)"]
    Recovery --> CORS["CORS Middleware (gin-contrib/cors)"]
    CORS --> Sec["SecurityMiddleware (Headers & MaxBytesReader 2MB)"]
    Sec --> RouteCheck{"Route & Auth Policy"}
    RouteCheck -->|"/api/auth/login"| RateLimit["LoginRateLimit (IP+Email + Campus NAT IP Ceiling)"]
    RouteCheck -->|"/api/teacher/*, /api/student/*, /api/profile, /api/notifications/*"| Auth["AuthRequired (JWT + DB SessionID + TokenVersion)"]
    RateLimit -->|"/api/auth/login"| Handler
    Auth --> Role["RequireRole (teacher / student)"]
    Role -->|"/api/student/exams/lookup"| LookupRL["UserOrIPRateLimit (Sliding Window per UserID/IP)"]
    LookupRL --> Handler
    Role --> Handler["Handler Layer (Binding & DTO Validation)"]
    Handler --> Service["Service Layer (Business Rules 1A-6A & i18n)"]
    Service --> Repo["Repository Layer (GORM Transactions & Locking)"]
    Repo --> DB["Database (PostgreSQL 15 / SQLite WAL)"]
```

### 2.2. Mô hình Composition Root & Dependency Injection (`backend/server/server.go`)
Hệ thống áp dụng nguyên tắc **Composition Root** sạch tại `server.NewWithLogger(cfg, db, appLogger)`:
- **Không dùng biến toàn cục `config.DB`**: Toàn bộ kết nối `*gorm.DB` được khởi tạo tại `main.go` thông qua `config.ConnectDatabase` và truyền tường minh vào `server.NewWithLogger`.
- **Thứ tự lắp ráp phụ thuộc một chiều**:
  1. **Repositories**: Khởi tạo `userRepo`, `notifRepo`, `classRepo`, `examRepo`, `appealRepo` nhận `*gorm.DB`.
  2. **Services**: Khởi tạo `notifSvc`, `authSvc`, `userSvc`, `classSvc`, `examSvc`, `examTakingSvc`, `appealSvc` nhận các interface Repository và slice cấu hình liên quan (`cfg.JWT`, `cfg.Exam`, `cfg.Exam.AppealWindow`).
  3. **Handlers**: Khởi tạo `router.Handlers` (`Auth`, `User`, `Classroom`, `Exam`, `ExamTaking`, `Appeal`, `Notification`, `Upload`); tuyệt đối không có handler nào tự khởi tạo service hoặc truy cập DB trực tiếp.
  4. **Router & HTTP Server**: `router.SetupRouter(cfg, db, h, appLogger)` gắn middleware chain, các nhóm route (`/api/media/:filename`, `/api/auth`, `/api/teacher`, `/api/student`, common `/api/*`, `/api/notifications`), endpoint `/health` (`GET`/`HEAD`) và `/swagger/*any`, rồi bọc trong `http.Server` với các timeout cấu hình từ `cfg.Server`.
- **Quản lý vòng đời Worker & Graceful Shutdown**:
  - `srv.StartWorkers(ctx)` khởi chạy goroutine nền theo chu kỳ `cfg.Worker.AutoSubmitInterval` (mặc định 1s) để gọi `examTakingService.AutoSubmitExpiredAttempts(workerCtx)`.
  - `srv.Shutdown(ctx)` thực hiện theo trình tự: dừng nhận HTTP request mới (`httpServer.Shutdown(ctx)`), hủy `workerCancel()`, chờ goroutine worker kết thúc bằng `workerWG.Wait()`, và cuối cùng đóng file log an toàn (`closeLog()`).

---

## 3. Thiết kế Cơ sở dữ liệu (Database Design)

### 3.1. Sơ đồ ERD (12 bảng trong `backend/models/models.go`)

```mermaid
erDiagram
    users ||--o{ classrooms : "teaches (teacher_id)"
    users ||--o{ classroom_members : "enrolls (student_id)"
    classrooms ||--o{ classroom_members : "has (classroom_id)"
    classrooms ||--o{ class_announcements : "posts (classroom_id)"
    users ||--o{ class_announcements : "authors (teacher_id)"
    users ||--o{ exams : "creates (teacher_id)"
    classrooms ||--o{ exams : "scopes (classroom_id)"
    exams ||--o{ questions : "contains (exam_id)"
    users ||--o{ question_bank_items : "owns (teacher_id)"
    exams ||--o{ exam_attempts : "has (exam_id)"
    users ||--o{ exam_attempts : "takes (user_id)"
    exam_attempts ||--o{ attempt_answers : "records (attempt_id)"
    questions ||--o{ attempt_answers : "answered_in (question_id)"
    exams ||--o{ appeals : "relates_to (exam_id)"
    exam_attempts ||--o| appeals : "appealed_by (submission_id)"
    users ||--o{ appeals : "submits (student_id)"
    users ||--o{ appeals : "reviews (teacher_id)"
    users ||--o{ audit_logs : "performs (actor_id)"
    users ||--o{ notifications : "receives (user_id)"

    users {
        uint id PK
        string email UK
        string password_hash
        string full_name
        string role
        bool is_admin
        string avatar_url
        string bio
        string department
        string major
        string cohort
        string student_code
        string active_session_id
        uint token_version
        uint created_by_teacher_id
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    classrooms {
        uint id PK
        string name
        string code UK
        string description
        uint teacher_id FK
        bool is_enrollment_locked
        bool require_approval
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    classroom_members {
        uint id PK
        uint classroom_id FK
        uint student_id FK
        string status
        datetime joined_at
    }

    class_announcements {
        uint id PK
        uint classroom_id FK
        uint teacher_id FK
        string title
        string content
        string attachment_url
        string attachment_file_path
        string attachment_file_name
        bigint attachment_file_size
        bool is_pinned
        datetime created_at
        datetime updated_at
    }

    exams {
        uint id PK
        uint teacher_id FK
        uint classroom_id FK
        string exam_code UK
        string title
        string description
        int duration
        datetime start_time
        datetime end_time
        datetime published_at
        string status
        bool shuffle_questions
        bool is_shared
        string access_password
        datetime created_at
        datetime updated_at
        datetime deleted_at
    }

    questions {
        uint id PK
        uint exam_id FK
        int sort_order
        string question_type
        string prompt
        string option_a
        string option_b
        string option_c
        string option_d
        string correct_option
        string explanation
        string media_url
        string media_type
        decimal points
        datetime created_at
        datetime updated_at
    }

    question_bank_items {
        uint id PK
        uint teacher_id FK
        string category
        string difficulty
        string question_type
        string prompt
        string option_a
        string option_b
        string option_c
        string option_d
        string correct_option
        string explanation
        string media_url
        string media_type
        decimal points
        bool is_shared
        datetime created_at
        datetime updated_at
    }

    exam_attempts {
        uint id PK
        uint exam_id FK
        uint user_id FK
        string status
        decimal score
        string teacher_note
        int extra_minutes
        int violation_count
        int correct_count
        int wrong_count
        datetime started_at
        datetime last_saved_at
        datetime submitted_at
    }

    attempt_answers {
        uint id PK
        uint attempt_id FK
        uint question_id FK
        string chosen_option
        bool is_correct
        decimal points_awarded
        datetime updated_at
    }

    appeals {
        uint id PK
        uint exam_id FK
        uint submission_id FK
        uint student_id FK
        uint teacher_id FK
        string title
        string content
        string status
        string teacher_response
        decimal old_score
        decimal new_score
        datetime responded_at
        datetime created_at
        datetime updated_at
    }

    audit_logs {
        uint id PK
        uint actor_id FK
        string action
        uint target_id
        string details
        datetime created_at
    }

    notifications {
        uint id PK
        uint user_id FK
        string title
        string message
        string target_url
        bool is_read
        datetime created_at
    }
```

### 3.2. Chi tiết cột quan trọng, Khóa ngoại, 10 Index & Pragmas

#### Các cột quan trọng phục vụ bảo mật & nghiệp vụ
- **`users.is_admin`** (`bool`, mặc định `false`): Đánh dấu giảng viên chính/quản trị viên (seed từ `PRIMARY_TEACHER_EMAIL`, mặc định `teacher@test.com`). Chỉ `is_admin == true` mới được gọi `PATCH /api/teacher/users/:id/role` hoặc chỉnh sửa/xóa tài khoản sinh viên không do mình tạo.
- **`users.department`, `major`, `cohort`**: Định danh Khoa/Viện, Chuyên ngành và Khóa học; `department` đồng thời làm khóa cô lập cho tính năng **Chia sẻ cùng Khoa**.
- **`users.active_session_id`** (`size:64`, `json:"-"`) & **`users.token_version`** (`uint`, mặc định `1`, `json:"-"`): Cặp cột thực thi cơ chế **Single Active Session** và thu hồi toàn bộ phiên đăng nhập khi đổi/đặt lại mật khẩu, gọi `/api/profile/revoke-sessions` hoặc xóa mềm tài khoản (Quy tắc 2A).
- **`users.created_by_teacher_id`** (`*uint`, index, `json:"-"`): Lưu ID giảng viên tạo tài khoản sinh viên qua `POST /api/teacher/students` để kiểm soát phạm vi quản lý ngang (Quy tắc 4B).
- **`classrooms.is_enrollment_locked`, `require_approval`** & **`classroom_members.status`** (`approved` | `pending`): Hỗ trợ 3 chế độ ghi danh (mở tự do, xét duyệt, khóa mã) và kiểm soát quyền truy cập đề thi / tải tài liệu lớp.
- **`class_announcements.attachment_file_path`** (`json:"-"`), `attachment_file_name`, `attachment_file_size`: Lưu tên tệp an toàn trên đĩa (không lộ đường dẫn nội bộ ra JSON) để phục vụ endpoint tải về có kiểm tra quyền thành viên.
- **`exams.published_at`, `classroom_id`, `shuffle_questions`, `is_shared`, `access_password`** (`json:"-"`): `access_password` tuyệt đối không serialize sang JSON sinh viên (chỉ trả boolean `requires_password`, và chỉ populate `RoomPassword` qua `ExposePasswordForTeacher()` cho chủ sở hữu đề — không bao giờ lộ khi chia sẻ cùng Khoa).
- **`questions` / `question_bank_items`**: Hỗ trợ `question_type` (`single` | `multiple` | `true_false`), `correct_option` (`varchar(10)` chứa tập đáp án chuẩn hóa tăng dần như `"A,C"`), `explanation` (ẩn trước `end_time`), `media_url`/`media_type` (`image` | `audio`), và `is_shared` trên `question_bank_items`.
- **`exam_attempts.extra_minutes`** (`int`, mặc định `0`): Số phút giảng viên gia hạn thêm cho thí sinh qua Live Proctoring (giới hạn cộng dồn tối đa `+180` phút); mọi phép tính hạn chót đều đi qua hàm dùng chung `models.AttemptDeadlineWithExtra(startedAt, duration, extraMinutes, endTime)`.
- **`appeals.old_score`, `new_score`**: Lưu dấu vết điểm trước và sau khi xử lý phúc khảo `RESOLVED`.
- **Ràng buộc `CHECK` cấp DB**: `chk_users_role`, `chk_appeals_status`, và `chk_question_bank_difficulty` (`difficulty IN ('easy','medium','hard')`).

#### Khóa ngoại, Migration & 10 Index trong `backend/models/migrate.go`
Ngoài `uniqueIndex` khai báo trên struct (`users.email`, `exams.exam_code`, `classrooms.code`) và cascade delete ở cấp GORM/DB (`Exam -> Questions`, `ExamAttempt -> AttemptAnswers`, `Classroom -> ClassroomMembers`, `Classroom -> ClassAnnouncements`), `models.Migrate(db)` tự động backfill `published_at`, `token_version`, `classroom_members.status`, `question_type`, mở rộng cột `correct_option`/`chosen_option` sang `varchar(10)` trên PostgreSQL (để lưu đáp án nhiều lựa chọn `A,B,C,D`), và tạo **4 unique index + 6 composite index hiệu năng**:

| Tên Index | Loại | Bảng & Cột | Mục đích |
| :--- | :--- | :--- | :--- |
| `idx_exam_attempts_exam_user` | **UNIQUE** | `exam_attempts (exam_id, user_id)` | Mỗi SV tối đa 1 lượt thi/đề (hỗ trợ `ON CONFLICT DO NOTHING` chống double-click). |
| `idx_attempt_answers_attempt_question` | **UNIQUE** | `attempt_answers (attempt_id, question_id)` | Mỗi câu hỏi trong lượt thi chỉ có 1 bản ghi, hỗ trợ atomic UPSERT khi auto-save & chấm điểm. |
| `idx_classroom_members_class_student` | **UNIQUE** | `classroom_members (classroom_id, student_id)` | Ngăn trùng lặp ghi danh cùng 1 SV vào 1 lớp. |
| `idx_appeals_submission_unique` | **UNIQUE** | `appeals (submission_id)` | Thực thi Quy tắc 5A ở tầng DB: tối đa 1 đơn phúc khảo/bài làm. |
| `idx_class_announcements_class_pin_created` | Composite | `class_announcements (classroom_id, is_pinned DESC, created_at DESC)` | Tăng tốc tải bảng tin lớp ghim lên đầu. |
| `idx_exam_attempts_status_started_at` | Composite | `exam_attempts (status, started_at)` | Tăng tốc worker quét lượt thi `in_progress` quá hạn. |
| `idx_exam_attempts_user_status` | Composite | `exam_attempts (user_id, status)` | Tăng tốc tra cứu lịch sử & bài đang làm của sinh viên. |
| `idx_notifications_user_read_created` | Composite | `notifications (user_id, is_read, created_at)` | Tăng tốc đếm thông báo chưa đọc & xóa thông báo đã đọc. |
| `idx_notifications_user_created` | Composite | `notifications (user_id, created_at DESC, id DESC)` | Tăng tốc phân trang danh sách thông báo. |
| `idx_exams_status_classroom_start` | Composite | `exams (status, classroom_id, start_time)` | Tăng tốc lọc đề đang mở & thời khóa biểu `/api/exams/schedule`. |

#### Chiến lược Soft-Delete & `Unscoped()` giữ toàn vẹn lịch sử
- 3 bảng cốt lõi sử dụng `gorm.DeletedAt`: `users`, `exams`, `classrooms`.
- Khi đọc bảng điểm tổng hợp của đề thi (`ExamRepository.ListAttemptsByExamID`) hoặc chi tiết đơn phúc khảo (`AppealRepository.GetTeacherAppealDetail`), truy vấn dùng `Preload("User", func(db *gorm.DB) *gorm.DB { return db.Unscoped() })` hoặc `db.Unscoped()` để vẫn hiển thị đầy đủ họ tên và email sinh viên dù tài khoản sinh viên đã bị xóa mềm.
- Khi kiểm tra trùng email lúc đăng ký/tạo/cập nhật sinh viên (`FindByEmailUnscoped`), hệ thống tra cứu cả bản ghi đã xóa mềm để không tái sử dụng email cũ gây nhập nhằng lịch sử.
- `UserRepository.SoftDeleteStudentAtomic` thực hiện trong transaction: xóa các dòng `classroom_members` của sinh viên, đặt `deleted_at = time.Now()`, xóa rỗng `active_session_id` và tăng `token_version = token_version + 1` để vô hiệu hóa ngay lập tức mọi JWT đang lưu.

#### SQLite Pragmas (`backend/config/database.go`)
Khi `DB_DRIVER=sqlite`, `buildSQLiteDSN` và `EnableSQLitePragmas` thiết lập:
- `_journal_mode=WAL` (`PRAGMA journal_mode=WAL;`, bỏ qua khi chạy `:memory:` / `mode=memory`): cho phép đọc đồng thời trong khi ghi.
- `_foreign_keys=on` (`PRAGMA foreign_keys = ON;`): ép SQLite kiểm tra ràng buộc khóa ngoại trên mọi kết nối trong pool.
- `_busy_timeout=<DB_BUSY_TIMEOUT_MS>` (mặc định `5000` ms): tránh lỗi `database is locked` khi nhiều goroutine ghi tuần tự.
- `_txlock=immediate`: ép mọi transaction bắt đầu bằng `BEGIN IMMEDIATE`, ngăn deadlock nâng cấp khóa `SHARED -> RESERVED` trên SQLite. Với `cache=shared` (in-memory DB trong test), `MaxOpenConns` được giới hạn về `1`.

---

## 4. Chuẩn hóa API, Validation, Error Catalog & Đa ngôn ngữ (i18n)

### 4.1. Input Validation (`backend/validator/`)
Package `validator` đăng ký trực tiếp vào engine `go-playground/validator/v10` của Gin trong `init()` (`backend/validator/binding.go`):

- **6 custom binding tags**:
  1. `notblank`: Chuỗi phải chứa ít nhất một ký tự không phải khoảng trắng (`!IsBlank(s)`).
  2. `password`: Gọi `IsValidPassword` — không chỉ toàn khoảng trắng, tối thiểu `MinPasswordRunes = 6` ký tự Unicode (`utf8.RuneCountInString`), tối đa `MaxPasswordBytes = 72` byte (giới hạn thực tế của bcrypt), và là UTF-8 hợp lệ.
  3. `optional_password`: Cho phép chuỗi rỗng `""` (không đổi mật khẩu khi cập nhật), ngược lại phải thỏa `IsValidPassword`.
  4. `avatar_url`: Cho phép rỗng (xóa avatar), URL `http`/`https` hợp lệ không chứa khoảng trắng/ký tự điều khiển/userinfo (`u.User == nil`, dài tối đa `MaxAvatarURLLen = 2048`), hoặc `data:image/...;base64,...` với độ dài tối đa `MaxAvatarDataURILen = 512 * 1024` byte (512 KB) và chỉ chấp nhận 4 MIME raster (`image/png`, `image/jpeg`, `image/gif`, `image/webp` — từ chối SVG để tránh XSS).
  5. `optional_choice`: Cho phép rỗng (bỏ chọn đáp án) hoặc tập con hợp lệ không trùng lặp của `{A, B, C, D}` (ví dụ `"A"`, `"A,C"`) để hỗ trợ cả câu hỏi 1 đáp án, nhiều đáp án và Đúng/Sai.
  6. `question_choices`: Tương tự `optional_choice` nhưng bắt buộc không rỗng (dùng cho `correct_option` khi tạo/sửa câu hỏi; service kiểm tra thêm đối chiếu theo `question_type`: `single` đúng 1 lựa chọn, `true_false` chỉ `A` hoặc `B`, `multiple` ≥ 1 lựa chọn).
- **Các cận biên chuẩn hóa khác trong `validator/rules.go`**:
  - `MaxExamDurationMinutes = 720`, `MaxQuestionPoints = 100`, `MaxScore = 10000`, `MaxPage = 10000`, `MaxPageSize = 100`, `MaxQuestionsPerBatch = 500`, `IsValidHTTPURL` (dùng chung cho `attachment_url` và media URL).
  - `ParseID(raw)`: Chỉ chấp nhận số nguyên dương trong khoảng `1 .. 2^63-1` (`strconv.ParseUint(raw, 10, 63)`), trả `ErrInvalidID` nếu bằng `0`, âm, hoặc chứa ký tự lạ.
  - `IsValidEmail`: Chuẩn hóa bằng `NormalizeEmail` (trim + lowercase) và kiểm tra địa chỉ RFC 5322 thuần (`mail.ParseAddress`, không kèm display name).
- **Ánh xạ tên trường `json`/`form` & loại bỏ embedded struct**:
  - `tagName` ưu tiên lấy tên từ struct tag `json`, sau đó đến `form` (phục vụ query params).
  - Nếu field là anonymous embedded struct (như `PaginationQuery` nhúng trong `DirectoryQuery`, `StudentListQuery`, `StudentHistoryQuery`, `ExamAppealsQuery`), `tagName` trả về marker `"\x00embedded"`. Hàm `fieldPath` cắt bỏ tên struct gốc và mọi segment `embeddedStructMarker`, giúp thông báo lỗi trả về `page failed 'min=1' validation` thay vì `DirectoryQuery.PaginationQuery.Page`, đồng thời giữ nguyên đường dẫn lồng nhau như `questions[0].prompt`.

### 4.2. Error Catalog & Chuẩn hóa Response (`backend/apperror/catalog.go`, `backend/response/response.go`)
Mọi lỗi ứng dụng được quản lý tập trung bằng `*apperror.AppError` gồm: `Code`, `HTTPStatus`, `MessageKey`, `Internal`, `Cause`, `Args`.

- **Cơ chế tách biệt `Internal: false` vs `Internal: true`**:
  - `Internal == false` (`clientErr`): Lỗi nghiệp vụ/đầu vào an toàn để dịch theo `MessageKey` và trả trực tiếp cho client.
  - `Internal == true` (`internalErr`, ví dụ `ErrInternal`, `ErrDatabase`, `ErrBadGateway`, `ErrSessionVerifyError`, `ErrFailedToHash`, `ErrFailedToCreateUser`, `ErrFailedToGenToken`): `Cause` gốc chỉ được gắn vào `c.Error(appErr)` để `LoggerMiddleware` ghi đầy đủ ở phía server; client chỉ nhận thông báo chung đã bản địa hóa kèm `request_id` và `trace_id`, tuyệt đối **không rò rỉ raw SQL/DB/runtime error**.
  - Mọi `error` chưa được wrap thành `*AppError` khi đi qua `response.FromError` đều tự động quy về `ErrInternal` (HTTP `500`), và `*http.MaxBytesError` được tự động chuyển thành `ErrPayloadTooLarge` (HTTP `413`).

- **Bảng chuẩn HTTP Status Codes & Mã lỗi tiêu biểu**:

| HTTP Status | Ý nghĩa | Mã lỗi (`Code`) tiêu biểu trong `apperror/catalog.go` |
| :--- | :--- | :--- |
| **400 Bad Request** | Lỗi cú pháp, validation DTO, tham số ID/query sai | `BAD_REQUEST`, `VALIDATION_FAILED`, `INVALID_PAYLOAD`, `INVALID_PARAM`, `AUTH_INVALID_EMAIL`, `AUTH_INVALID_PASSWORD`, `EXAM_INVALID_TIME_RANGE`, `EXAM_INVALID_QUESTION`, `EXAM_NO_ANSWERS_PROVIDED`, `EXAM_INVALID_CHOSEN_OPTION`, `EXAM_EXTEND_INVALID_MINUTES`, `EXAM_EXTEND_MAX_EXCEEDED`, `UPLOAD_INVALID_PURPOSE`, `UPLOAD_UNSUPPORTED_TYPE`, `RANDOM_DRAW_EMPTY_REQUEST` |
| **401 Unauthorized** | Thiếu/sai JWT, phiên bị thu hồi hoặc tài khoản bị vô hiệu | `UNAUTHORIZED`, `AUTH_HEADER_REQUIRED`, `AUTH_HEADER_INVALID`, `AUTH_INVALID_TOKEN`, `AUTH_SESSION_REVOKED`, `AUTH_ACCOUNT_INACTIVE`, `AUTH_INVALID_CREDENTIALS` |
| **403 Forbidden** | Sai vai trò, sai mật khẩu phòng, khóa lớp hoặc vượt phạm vi sở hữu | `FORBIDDEN`, `PERMISSION_DENIED`, `AUTH_INSUFFICIENT_ROLE`, `USER_CANNOT_CHANGE_OWN_ROLE`, `USER_CANNOT_DEMOTE_PRIMARY`, `CLASSROOM_ACCESS_DENIED`, `CLASSROOM_STUDENT_NOT_ENROLLED`, `CLASSROOM_ENROLLMENT_LOCKED`, `CLASSROOM_PENDING_APPROVAL`, `EXAM_NOT_ENROLLED`, `EXAM_INVALID_PASSWORD` |
| **404 Not Found** | Không tìm thấy route hoặc tài nguyên | `NOT_FOUND`, `ROUTE_NOT_FOUND`, `USER_NOT_FOUND`, `CLASSROOM_NOT_FOUND`, `ANNOUNCEMENT_NOT_FOUND`, `STUDENT_NOT_FOUND`, `EXAM_NOT_FOUND`, `QUESTION_NOT_FOUND`, `BANK_ITEM_NOT_FOUND`, `ATTEMPT_NOT_FOUND`, `EXAM_NOT_FOUND_OR_UNPUBLISHED`, `APPEAL_NOT_FOUND`, `SUBMISSION_NOT_FOUND`, `NOTIFICATION_NOT_FOUND`, `UPLOAD_FILE_NOT_FOUND` |
| **405 Method Not Allowed** | Sai HTTP method trên route hợp lệ (`HandleMethodNotAllowed = true`) | `METHOD_NOT_ALLOWED` |
| **409 Conflict** | Xung đột trạng thái hoặc trùng lặp duy nhất | `CONFLICT`, `AUTH_EMAIL_EXISTS`, `USER_TEACHER_HAS_RESOURCES`, `CLASSROOM_ALREADY_JOINED`, `CLASSROOM_HAS_ACTIVE_EXAMS`, `EXAM_NOT_DRAFT`, `EXAM_IN_PROGRESS_LOCKED`, `EXAM_HAS_ATTEMPTS_LOCKED`, `EXAM_ENDED_LOCKED`, `EXAM_NOT_PUBLISHED`, `EXAM_NOT_STARTED`, `EXAM_ENDED`, `EXAM_ALREADY_SUBMITTED`, `ATTEMPT_ALREADY_COMPLETED`, `EXAM_SUBMISSION_WINDOW_CLOSED`, `APPEAL_CLOSED`, `APPEAL_ALREADY_EXISTS`, `APPEAL_BEFORE_EXAM_END` |
| **413 Payload Too Large** | Body vượt quá `SECURITY_MAX_BODY_BYTES` (2MB) hoặc tệp upload vượt hạn mức | `PAYLOAD_TOO_LARGE`, `UPLOAD_FILE_TOO_LARGE` |
| **422 Unprocessable Entity** | Vi phạm ràng buộc nghiệp vụ chuyên sâu | `UNPROCESSABLE_ENTITY`, `EXAM_NO_QUESTIONS`, `EXAM_END_TIME_IN_PAST`, `APPEAL_INVALID_CONTENT_LENGTH`, `APPEAL_WINDOW_EXPIRED`, `SCORE_EXCEEDS_MAX_POINTS` |
| **428 Precondition Required** | Bắt đầu thi khi chưa xác nhận tham gia (`confirmed != true`) | `EXAM_PARTICIPATION_NOT_CONFIRMED` |
| **429 Too Many Requests** | Vượt ngưỡng rate limit theo IP | `TOO_MANY_REQUESTS` |
| **500 Internal Server Error** | Lỗi hệ thống / DB nội bộ / panic được recover | `INTERNAL_ERROR`, `DATABASE_ERROR`, `AUTH_SESSION_VERIFY_ERROR`, `AUTH_HASH_FAILED`, `AUTH_CREATE_USER_FAILED`, `AUTH_TOKEN_GEN_FAILED` |

### 4.3. Đa ngôn ngữ (i18n) & CORS (`backend/i18n/`, `backend/router/router.go`)
- `i18n.ParseAcceptLanguage` đọc header `Accept-Language`, hỗ trợ đầy đủ **quality weight (`q=...`)** và tiền tố vùng (ví dụ `en-US,en;q=0.9,vi;q=0.8` -> `en`), bỏ qua ngôn ngữ có `q <= 0`, và mặc định fallback về `vi` (`DefaultLang = LangVI`).
- `i18n.Middleware()` lưu ngôn ngữ đã chọn vào `gin.Context` (`"lang"`) và luôn gắn header **`Content-Language: vi | en`** vào response.
- Toàn bộ key thông báo thành công (`msg.*`) và thông báo lỗi (`err.*`) đều có cặp bản dịch tương ứng giữa `LangVI` và `LangEN` trong `backend/i18n/messages.go` (được kiểm tra đối xứng qua `TestCatalogKeyParity`).
- Cấu hình CORS trong `router.go` cho phép client gửi `Accept-Language`, `X-Request-ID`, `X-Trace-ID`, `Authorization` (`AllowHeaders`) và đọc `Content-Language`, `X-Request-ID`, `X-Trace-ID` (`ExposeHeaders`), `AllowCredentials: true`, `MaxAge: cfg.CORS.MaxAge`.

### 4.4. Quy chuẩn phân trang SQL
- Các endpoint danh sách dùng struct `dto.PaginationQuery` (`page` mặc định `1`, `min=1,max=10000`; `page_size` `omitempty,min=1,max=100`). Hàm `Normalize(defaultPageSize)` gán kích thước trang mặc định (`20` cho hầu hết endpoint, `10` cho history/appeals) khi client không truyền `page_size`, trong khi các giá trị không hợp lệ như `page_size=0`, `page_size=-1`, hoặc `page_size=101` bị từ chối ngay ở bước binding với HTTP `400`.
- Repository đếm `total` bằng `COUNT(*)` trên cùng điều kiện lọc rồi truy vấn lát cắt bằng `OFFSET (page - 1) * pageSize LIMIT pageSize` với `ORDER BY` xác định (luôn có cột phụ `, id DESC` hoặc `, id ASC` để phân trang ổn định).
- Response trả metadata chuẩn `dto.PaginationMeta`: `page`, `page_size`, `total`, `total_pages` (`(total + pageSize - 1) / pageSize`). Ở Frontend, helper `fetchAllPages` (`frontend/src/api/endpoints.js`) lặp qua các trang (`page_size = 100`, tối đa 25 trang) khi cần dữ liệu tổng hợp.

---

## 5. Observability — Logging & Distributed Tracing (`trace_id`)

### 5.1. Luồng lan truyền `trace_id` xuyên suốt
1. **HTTP Ingress (`RequestIDMiddleware`)**: Đọc `X-Trace-ID` (ưu tiên) hoặc `X-Request-ID` từ request header nếu hợp lệ (không rỗng, `<= 128` ký tự); nếu không có sẽ sinh chuỗi hex 32 ký tự ngẫu nhiên qua `logger.NewTraceID()`. Middleware lưu giá trị này vào Gin context (`trace_id`, `request_id`), trả về trong response header (`X-Trace-ID`, `X-Request-ID`) và bọc vào `c.Request.Context()` bằng `logger.WithTraceID`.
2. **Handler -> Service -> Repository**: Mọi handler truyền `c.Request.Context()` xuống Service và Repository; mọi truy vấn GORM đều gọi `r.db.WithContext(ctx)`.
3. **Structured `slog` (`traceHandler`)**: Logger được bọc bởi `traceHandler` (`backend/logger/logger.go`), tự động kiểm tra `TraceIDFromContext(ctx)` và tiêm thuộc tính `trace_id` vào mọi bản ghi log nếu chưa có.
4. **GORM Adapter (`GormSlogLogger`)**: `backend/logger/gorm.go` chuyển đổi mọi truy vấn SQL thành log `slog` kèm `component="gorm"`, `latency_ms`, `rows`, `sql`, `trace_id`:
   - Lỗi truy vấn (trừ `gorm.ErrRecordNotFound` khi `ignoreRecordNotFoundError=true`) -> `ErrorContext`.
   - Truy vấn chậm hơn `slowThreshold` (`DB_SLOW_QUERY_THRESHOLD_MS`, mặc định `200ms`) -> `WarnContext` (`"GORM slow query"`).
   - Truy vấn thường (khi `LOG_LEVEL=debug`) -> `DebugContext`.
5. **Background Worker (`StartWorkers`)**: Mỗi nhịp tick của worker tự tạo context với `trace_id` có tiền tố `"worker-" + logger.NewTraceID()[:12]` để nhóm toàn bộ câu SQL auto-submit trong một chu kỳ chạy.
6. **HTTP Access & Panic Recovery**: `LoggerMiddleware` ghi log ở mức `INFO` (2xx/3xx), `WARN` (4xx), `ERROR` (5xx) với `latency_ms`, `client_ip`, `bytes_out`, `route`, `user_id`, `user_role`, `errors`. `RecoveryMiddleware` bắt panic, ghi stack trace (`debug.Stack()`) ở mức `ERROR` và trả `500 INTERNAL_ERROR` an toàn.

### 5.2. Silent Rotating File Logging (`LOG_TO_STDOUT=false` & `rotatingFileWriter`)
- `logger.New(opts)` hỗ trợ ghi thuần vào tệp xoay vòng (`DisableStdout: !cfg.Log.ToStdout`) hoặc ghi song song ra `os.Stdout` + tệp khi cần debug (`LOG_TO_STDOUT=true`).
- Mặc định trong `docker-compose.yml`, `docker-compose.prod.yml` và `backend/.env.example`: `GIN_MODE=release`, `LOG_FORMAT=json`, `LOG_TO_STDOUT=false`, `LOG_FILE_PATH=logs/app.log` — giữ CLI/stdout hoàn toàn sạch sẽ (không in nhật ký HTTP/SQL ra terminal), toàn bộ structured JSON log được lưu bền vững vào **`backend/logs/app.log`** (bind-mount ra máy host).
- `rotatingFileWriter` bảo vệ đồng thời bằng `sync.Mutex`:
  - Kiểm tra nếu `w.closed` là `true` -> trả `os.ErrClosed`, tránh ghi vào file đã đóng khi shutdown.
  - Trước mỗi lần `Write`, nếu `w.size + len(p) > maxBytes` (`MaxSizeMB * 1024 * 1024`, mặc định 10MB) và `w.size > 0`, gọi `rotateLocked()` để đổi tên tuần tự `.1 .. .<MaxBackups>` (mặc định giữ 5 bản sao lưu) và mở file mới.
- Trong `Server.Shutdown(ctx)`, hệ thống đảm bảo dừng HTTP server và chờ `workerWG.Wait()` hoàn tất **trước** khi gọi `s.closeLog()` để không bao giờ đóng file log khi worker đang ghi.

---

## 6. Thiết kế Concurrency, Transaction & Toàn vẹn dữ liệu

### 6.1. Bảng tổng hợp các thao tác Atomic trong Repository

| Thao tác / Hàm | File Repository | Cơ chế Transaction & Locking | Đảm bảo toàn vẹn |
| :--- | :--- | :--- | :--- |
| `SaveAnswersAtomic` | `exam_repository.go` | `UPDATE exam_attempts SET last_saved_at=? WHERE id=? AND user_id=? AND status='in_progress'` trước, kiểm tra deadline + `gracePeriod`, rồi bulk UPSERT `attempt_answers` (`ON CONFLICT (attempt_id, question_id) DO UPDATE`) | Không ghi đè `status`/`score`/`violation_count`; rollback `last_saved_at` nếu quá hạn để chuyển sang auto-submit. |
| `RecordViolationAtomic` | `exam_repository.go` | `UPDATE exam_attempts SET violation_count = violation_count + 1 WHERE id=? AND user_id=? AND status='in_progress'` -> nếu `>= maxViolations` gọi `gradeClaimedAttemptInTx` + tạo `AuditLog` | Không bị lost update khi bắn nhiều sự kiện vi phạm đồng thời hoặc tranh chấp với `SaveAnswers`. |
| `SubmitAttemptAtomic` | `exam_repository.go` | Claim chuyển trạng thái `in_progress -> completed` bằng conditional `UPDATE` + kiểm `RowsAffected`, lưu đáp án cuối nếu còn trong `deadline + gracePeriod`, gọi `gradeClaimedAttemptInTx` | Chống nộp bài 2 lần, chống chèn đáp án quá hạn, không ghi đè đáp án đã lưu khi chấm. |
| `GradeAttemptAtomic` | `exam_repository.go` | Claim `in_progress -> completed` bằng conditional `UPDATE` rồi gọi `gradeClaimedAttemptInTx` (`ON CONFLICT DO UPDATE` chỉ cập nhật `is_correct, points_awarded, updated_at`) | Idempotent giữa background worker, `StartExam`, `GetAvailableExams`, `LookupExam` và `SubmitExam`. |
| `StartAttemptAtomic` | `exam_repository.go` | `lockForShare` trên `exams`, kiểm tra trạng thái/thời gian/lớp học phần, tạo lượt thi bằng `ON CONFLICT (exam_id, user_id) DO NOTHING` | Chống double-click tạo 2 lượt thi; giữ nguyên lượt thi cũ nếu đã tồn tại. |
| `PublishExamAtomic` | `exam_repository.go` | Khóa `classrooms` (`FOR SHARE`) -> `exams` (`FOR UPDATE`), kiểm tra `COUNT(questions) > 0`, cập nhật idempotent `WHERE status != 'published'` | Chống deadlock PG với xóa lớp; không thể xuất bản đề rỗng khi vừa có người xóa câu hỏi cuối. |
| `UpdateExamAtomic` | `exam_repository.go` | Khóa `classrooms` (`FOR SHARE`) -> `exams` (`FOR UPDATE`), kiểm tra `attemptCount` (Quy tắc 1A), time range, `qCount` khi publish | Ngăn race condition vừa sửa cấu trúc đề vừa có sinh viên bắt đầu làm bài. |
| `DeleteExamAtomic` | `exam_repository.go` | Khóa `exams` (`FOR UPDATE`), kiểm tra `attemptCount == 0`, xóa `appeals` & `questions` & `exam`, tạo `AuditLog` `DELETE_EXAM` | Cấm xóa đề đã có bài làm; xóa sạch dữ liệu liên quan và ghi vết kiểm toán trong 1 TX. |
| `UpdateAppealStatusAtomic` | `appeal_repository.go` | Conditional `UPDATE appeals ... WHERE id=? AND teacher_id=? AND status NOT IN ('REJECTED','RESOLVED')` | Trạng thái kết thúc (`REJECTED`/`RESOLVED`) không thể bị ghi đè khi bấm đồng thời. |
| `CreateAppealAtomic` | `appeal_repository.go` | Kiểm tra `COUNT(appeals)` theo `submission_id` và `INSERT ... ON CONFLICT (submission_id) DO NOTHING` | Đảm bảo tối đa 1 đơn phúc khảo cho mỗi bài làm dưới mọi điều kiện đồng thời. |
| `ResetAttemptAtomic` | `exam_repository.go` | Khóa `exam_attempts` (`FOR UPDATE`), kiểm tra đề còn mở và SV không đang thi, xóa `appeals`/`attempt_answers`/`exam_attempts`, trả `(studentID, examCode, examTitle)` & ghi `AuditLog` `RESET_ATTEMPT` | Giải phóng khóa duy nhất an toàn và gửi thông báo trỏ thẳng `/student?retake=MÃ_ĐỀ`. |
| `ExtendAttemptTimeAtomic` | `exam_repository.go` | Khóa `exam_attempts` (`FOR UPDATE`), xác minh `status='in_progress'` & tổng `extra_minutes + delta <= 180`, cộng `extra_minutes` & ghi `AuditLog` `EXTEND_ATTEMPT_TIME` | Đồng bộ hạn mới trực tiếp sang phòng thi sinh viên qua heartbeat 10s mà không gián đoạn phiên làm bài. |
| `ForceSubmitAttemptAtomic` | `exam_repository.go` | Khóa `exam_attempts` (`FOR UPDATE`), chuyển trạng thái `in_progress -> completed`, tái sử dụng `gradeClaimedAttemptInTx`, ghi `AuditLog` `FORCE_SUBMIT_ATTEMPT` | Thu bài và chấm điểm nguyên tử tức thì; gửi thông báo tới `/student/attempts/:id/result`. |
| `UpdateAttemptScoreAtomic` | `exam_repository.go` | Khóa `exam_attempts` (`FOR UPDATE`), conditional `UPDATE ... WHERE id=? AND status='completed'`, ghi `AuditLog` `UPDATE_SCORE` | Chỉ cho phép sửa điểm bài đã nộp và luôn lưu dấu vết điểm cũ/mới + ghi chú. |
| `ClassroomRepository.DeleteAtomic` | `classroom_repository.go` | Khóa `classrooms` (`FOR UPDATE`), kiểm tra đề `published` hoặc có `exam_attempts`, tách `classroom_id=NULL` cho đề `draft` rỗng, xóa `classroom_members`, soft-delete `classrooms` | Thực thi Quy tắc 6A nguyên tử; tránh đề `published` bị lộ thành đề toàn trường khi xóa lớp. |
| `SoftDeleteStudentAtomic` | `user_repository.go` | Transaction xóa `classroom_members` theo `student_id`, soft-delete `users` (`deleted_at = now`), xóa `active_session_id`, tăng `token_version + 1` | Thu hồi phiên ngay lập tức và dọn thành viên lớp trong 1 giao dịch. |

*(Ngoài ra, `AddQuestionsIfDraft`, `UpdateQuestionIfDraft`, `DeleteQuestionIfDraft`, `CopyQuestionsToExam` và `RandomDrawQuestions` đều khóa `exams FOR UPDATE` để đảm bảo đề vẫn ở trạng thái `draft`, `CreateExam` khóa `classrooms FOR SHARE` khi gắn `classroom_id`, `PublishExamAtomic` tự động gọi `AutoSaveExamQuestionsToBank`, và `ExamService.ResetStudentPassword` sinh mật khẩu tạm `CMC-XXXXXX` qua `crypto/rand` kèm tăng `token_version` thu hồi phiên cũ. Thời điểm hết giờ của mọi lượt thi được tính tập trung qua `models.AttemptDeadlineWithExtra(startedAt, duration, extraMinutes, endTime)`.)*

### 6.2. Chiến lược Locking, Chống Deadlock & `dedupAttemptAnswers`
- **Row-level locking thích ứng driver**: `lockForUpdate` và `lockForShare` sinh `FOR UPDATE` / `FOR SHARE` trên PostgreSQL và bỏ qua trên SQLite vì SQLite đã dùng `_txlock=immediate` (khóa ghi toàn cục ở cấp transaction ngay từ `BEGIN IMMEDIATE`).
- **Thứ tự khóa nhất quán chống Deadlock trên PostgreSQL (`classrooms -> exams`)**: Trong `UpdateExamAtomic` và `PublishExamAtomic`, hệ thống đọc trước `classroom_id` (peek) để khóa dòng `classrooms` (`FOR SHARE`) **trước** khi khóa dòng `exams` (`FOR UPDATE`), khớp hoàn toàn với thứ tự khóa trong `ClassroomRepository.DeleteAtomic` (`classrooms FOR UPDATE` -> đọc `exams`). Nhờ đó không thể xảy ra chu trình chờ khóa AB–BA khi giảng viên vừa publish đề vừa xóa lớp.
- **Khử trùng lặp `question_id` (`dedupAttemptAnswers`)**: Trước khi chạy bulk `INSERT ... ON CONFLICT (attempt_id, question_id) DO UPDATE`, hàm `dedupAttemptAnswers` trong `exam_taking_service.go` gộp các phần tử trùng `question_id` (giữ giá trị cuối cùng), ngăn triệt để lỗi PostgreSQL `SQLSTATE 21000` (`ON CONFLICT DO UPDATE command cannot affect row a second time`).
- **Thống nhất `SaveGracePeriod`**: Biến cấu hình `cfg.Exam.SaveGracePeriod` (`EXAM_SAVE_GRACE_PERIOD_SECONDS`, mặc định `5s`) được áp dụng đồng nhất tại cả `SaveAnswersAtomic`, `SubmitAttemptAtomic`, `StartExam`, `GetAvailableExams`, `LookupExam`, `GetExamSchedule` và `AutoSubmitExpiredAttempts`, tránh trường hợp worker nền thu bài sớm hơn gói tin lưu/nộp bài đang bay tới server vào sát giây cuối.

---

## 7. Kiến trúc Bảo mật & 6 Quy tắc Nghiệp vụ (1A–6A + Admin `is_admin`)

### 7.1. Chi tiết 6 Quy tắc Nghiệp vụ & Phân quyền `is_admin`

1. **Quy tắc 1A — Khóa toàn vẹn đề thi khi đang diễn ra / đã có lượt thi / đã kết thúc & Audit Log**:
   - Khi đề thi **đang diễn ra** (`start_time <= now <= end_time`, `409 EXAM_IN_PROGRESS_LOCKED`), **đã có sinh viên làm bài** (`attemptCount > 0`, `409 EXAM_HAS_ATTEMPTS_LOCKED`), hoặc **đã kết thúc** (`now > end_time`, `409 EXAM_ENDED_LOCKED`), `UpdateExamAtomic` khóa **toàn bộ các trường** của đề thi và các API câu hỏi khóa chỉnh sửa (`409 EXAM_NOT_DRAFT`). Đồng thời chặn xuất bản đề rỗng (`422 EXAM_NO_QUESTIONS`) hoặc `end_time` đã qua (`422 EXAM_END_TIME_IN_PAST`).
   - `DeleteExamAtomic` cấm xóa đề thi đang diễn ra hoặc đã có lượt làm bài (`409`); nếu hợp lệ thì xóa và bắt buộc ghi `AuditLog` với `Action = "DELETE_EXAM"`. Để tái sử dụng, giảng viên dùng `POST /api/teacher/exams/:id/clone` (`CLONE_EXAM`).

2. **Quy tắc 2A — Single Active Session & Thu hồi phiên khi đổi mật khẩu**:
   - Mỗi lần `Login` thành công sinh một `sessionID` ngẫu nhiên 32 ký tự hex (`utils.GenerateSessionID()`) và gắn cả `sid` (`SessionID`) lẫn `tv` (`TokenVersion`) vào JWT (`HS256`).
   - Ghi phiên mới dùng `UserRepository.UpdateSession`: câu lệnh `UPDATE` có điều kiện `WHERE id = ? AND token_version = ? AND deleted_at IS NULL` (hỗ trợ `token_version = 0` khi `expectedTokenVersion == 1`). Nếu mật khẩu vừa bị đổi đồng thời (`token_version` tăng lên) hoặc tài khoản vừa bị xóa mềm, `RowsAffected == 0` -> từ chối đăng nhập (`401 AUTH_INVALID_CREDENTIALS`).
   - Khi đổi mật khẩu (`UserService.UpdateProfile`) hoặc giảng viên/admin đặt lại mật khẩu sinh viên (`ExamService.UpdateStudent`), hệ thống tăng `token_version = token_version + 1` và đặt `active_session_id = ""`, làm vô hiệu toàn bộ token cũ.
   - `AuthRequired` truy vấn DB kiểm tra đồng thời `claims.SessionID == user.ActiveSessionID` và `claims.TokenVersion == user.TokenVersion`, trả `401 AUTH_SESSION_REVOKED` nếu không khớp.

```mermaid
sequenceDiagram
    autonumber
    actor DeviceA as Thiết bị A (Đang đăng nhập)
    actor DeviceB as Thiết bị B / Thao tác bảo mật
    participant Auth as Dịch vụ Xác thực & Middleware
    participant Store as Kho lưu trữ Phiên người dùng

    DeviceA->>Auth: Đăng nhập tài khoản hợp lệ
    Auth->>Store: Cấp mã phiên mới S1 (phiên bản token 1)
    Store-->>Auth: Ghi nhận phiên hiện hành S1
    Auth-->>DeviceA: Trả JWT phiên S1

    DeviceB->>Auth: Đăng nhập thiết bị mới / Đổi mật khẩu / Đặt lại MK / Đổi vai trò
    alt Đăng nhập trên thiết bị B
        Auth->>Store: Ghi đè mã phiên hiện hành thành S2
        Store-->>Auth: Xác nhận phiên mới S2
        Auth-->>DeviceB: Trả JWT phiên S2
    else Đổi hoặc Đặt lại mật khẩu / Nâng hạ quyền
        Auth->>Store: Tăng phiên bản token lên 2 và xóa mã phiên đang hoạt động
        Store-->>Auth: Hoàn tất thu hồi toàn bộ phiên cũ
    end

    DeviceA->>Auth: Gửi yêu cầu API bằng JWT cũ (S1, phiên bản 1)
    Auth->>Store: Đối chiếu mã phiên và phiên bản token hiện tại
    Store-->>Auth: Không khớp với phiên mới nhất
    Auth-->>DeviceA: Từ chối truy cập HTTP 401 (AUTH_SESSION_REVOKED)
```

3. **Quy tắc 3B — Ẩn đáp án đúng trước khi kết thúc ca thi**:
   - Trong cả `ExamTakingService.GetResult` (`/api/student/attempts/:attempt_id/result`) và `AppealService.GetHistoryDetail` (`/api/student/history/:submissionId`), trường `ShowCorrectAnswers` chỉ bằng `true` khi `time.Now().After(exam.EndTime)`. Trước thời điểm `exam.EndTime`, các trường `correct_option`, `is_correct`, `points_awarded` của từng câu hỏi được gán `nil` (ẩn khỏi JSON nhờ `omitempty`).

4. **Quy tắc 4B + Phân quyền `is_admin` + Chia sẻ cùng Khoa (`Same-Faculty Sharing`)**:
   - **Danh sách sinh viên (`FindStudentsForTeacher`)**: Giảng viên chỉ nhìn thấy sinh viên thuộc phạm vi của mình (`created_by_teacher_id = teacherID`, hoặc đang ghi danh lớp do mình dạy, hoặc đã làm đề thi do mình tạo); `ExamsTaken` chỉ đếm lượt thi thuộc đề của giảng viên đó.
   - **Nhật ký kiểm toán (`ListAuditLogsByTeacher`)**: Chỉ trả log do chính giảng viên thực hiện hoặc sự kiện `STUDENT_SUBMIT_EXAM` / `CHEATING_VIOLATION_AUTO_SUBMIT` trên đề thi thuộc giảng viên đó.
   - **Sửa/Xóa sinh viên (`UpdateStudent`, `DeleteStudent`)**: Chỉ `is_admin == true` hoặc giảng viên tạo ra sinh viên (`CreatedByTeacherID == teacherID`) mới có quyền thực hiện (`403 PERMISSION_DENIED` nếu khác).
   - **Quản trị vai trò (`UpdateUserRole`)**: Bắt buộc `actorIsAdmin == true`, không được tự đổi vai trò chính mình (`ErrCannotChangeOwnRole`), không được hạ quyền tài khoản `IsAdmin == true` (`ErrCannotDemotePrimaryTeacher`), và không được hạ quyền giảng viên đang sở hữu đề thi hoặc lớp học (`HasOwnedResources` -> `409 USER_TEACHER_HAS_RESOURCES`).
   - **Chia sẻ cùng Khoa (`is_shared = true`, `utils.SameDepartment`)**: Mặc định mọi đề thi và câu hỏi Kho đều ở chế độ riêng tư (`is_shared = false`). Khi giảng viên bật chia sẻ (`PATCH /api/teacher/exams/:id/share` hoặc `PATCH /api/teacher/question-bank/:id/share`), chỉ giảng viên có cùng `department` (so sánh chuẩn hóa Unicode/chữ thường, khác rỗng) mới thấy ở tab `scope=department` để **Clone đề** hoặc **Copy / Rút ngẫu nhiên câu hỏi** ở chế độ chỉ đọc — hoàn toàn cô lập giữa các Khoa khác nhau, không được sửa/xóa bản gốc, không xem được bảng điểm hay `access_password` của đồng nghiệp.
   - **Chống chiếm đoạt tài khoản qua lớp học (`AddMember`)**: Chỉ tìm và gắn sinh viên đã tồn tại vào `classroom_members`, không bao giờ cập nhật thông tin tài khoản người dùng.

5. **Quy tắc 5A — Thời hạn và giới hạn đơn Phúc khảo**:
   - `AppealService.CreateAppeal` kiểm tra fail-closed: từ chối nếu `exam.EndTime.IsZero() || !now.After(exam.EndTime)` (`409 APPEAL_BEFORE_EXAM_END`) và từ chối nếu quá `exam.EndTime.Add(s.appealWindow)` (`422 APPEAL_WINDOW_EXPIRED`, mặc định `APPEAL_WINDOW_DAYS = 14`).
   - Tối đa 1 đơn phúc khảo cho mỗi `submission_id`, khóa bởi `CreateAppealAtomic` và `idx_appeals_submission_unique` (`409 APPEAL_ALREADY_EXISTS`).
   - Chuyển trạng thái qua `UpdateAppealStatusAtomic` chỉ cho phép khi đơn chưa ở trạng thái đóng (`REJECTED` hoặc `RESOLVED`).

6. **Quy tắc 6A — Toàn vẹn Lớp học phần & Đề thi**:
   - `ClassroomRepository.DeleteAtomic` cấm xóa lớp nếu còn bất kỳ đề thi `published` hoặc đề thi nào đã có `exam_attempts` (`409 CLASSROOM_HAS_ACTIVE_EXAMS`). Các đề `draft` chưa có lượt thi được tách `classroom_id = NULL` trước khi xóa thành viên và soft-delete lớp.
   - `CreateExam`, `UpdateExamAtomic`, `PublishExamAtomic` khóa `classrooms FOR SHARE` để đảm bảo lớp đích tồn tại, thuộc quyền giảng viên và không bị xóa đồng thời.

### 7.2. Các lớp bảo vệ bảo mật bổ sung
- **Chống CSV Formula Injection (OWASP)**:
  - **Backend** (`sanitizeCSVCell` trong `backend/service/exam_service.go`): Tiền tố dấu nháy đơn `'` cho mọi ô bắt đầu bằng `=`, `+`, `-`, `@`, `\t`, `\r` (kể cả khi đứng sau khoảng trắng đầu chuỗi) khi xuất file `bang-diem-*.csv` kèm UTF-8 BOM (`0xEF, 0xBB, 0xBF`).
  - **Frontend** (`escapeCsvCell` trong `frontend/src/pages/ClassDetailPage.jsx`): Thực hiện kiểm tra regex `/^[\t\r=+\-@]/.test(str) || /^\s+[=+\-@]/.test(str)` để thêm `'`, escape dấu ngoặc kép `"` và xuất sổ điểm lớp CSV kèm `\uFEFF` BOM.
- **Trusted Proxies & IP Rate Limiting**:
  - `router.go` cấu hình `r.SetTrustedProxies(cfg.Security.TrustedProxies)` (mặc định rỗng `nil` — không tin cậy header `X-Forwarded-For` giả mạo nếu chưa cấu hình proxy CIDR; trong `docker-compose.yml` cấu hình `172.16.0.0/12,10.0.0.0/8,127.0.0.1`).
  - `LoginRateLimit` dùng sliding window theo cặp `(IP, email)` cho `/api/auth/login` (chặn brute-force trên từng tài khoản nhưng vẫn cho phép nhiều sinh viên dùng chung IP NAT phòng thi đăng nhập đồng thời nhờ ngưỡng IP tổng lớn hơn `max(LoginMax*20, 300)`), còn `UserOrIPRateLimit` giới hạn `/api/student/exams/lookup` theo `user_id` đã xác thực (fallback theo IP nếu chưa xác thực). Cả hai đều miễn trừ khi `gin.Mode() == gin.TestMode` hoặc `RATE_LIMIT_DISABLED=true`, và dọn bộ nhớ theo cơ chế lazy cleanup (không spawn goroutine nền gây rò rỉ).
- **Chặn cấu hình yếu ở Production (`Config.Validate()`)**:
  - Khi `APP_ENV` là `production` hoặc `prod`, `Config.Validate()` từ chối khởi động nếu `JWT_SECRET` nằm trong danh sách cấm (`exam_mvp_super_secret_key_2026`, `change_me_in_production`, `changeme`, `secret`) hoặc ngắn hơn `32` ký tự.
- **HTTP Security Headers, Upload Safety & Body Limit**:
  - `SecurityMiddleware` gắn `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` và bọc `http.MaxBytesReader` (mặc định `2097152` bytes = 2MB cho JSON API).
  - `UploadHandler` (`POST /api/teacher/uploads`) tách hạn mức riêng theo `purpose` (`question_image` ≤ 5 MB, `question_audio` ≤ 15 MB, `class_attachment` ≤ 20 MB), kiểm tra **magic bytes (`http.DetectContentType`)** + whitelist phần mở rộng, sinh tên tệp phẳng ngẫu nhiên (`utils.GenerateSessionID()`), chống Path Traversal qua `models.IsSafeStoredFilename`, và tải tệp đính kèm lớp qua endpoint xác thực tư cách thành viên `approved` (`GET /api/classes/:id/announcements/:announcementId/download`). Nginx đặt `client_max_body_size 25m` trên location `/api/teacher/uploads` và `3m` cho phần API còn lại.

---

## 8. Cấu hình, Triển khai (Docker/Production) & Chiến lược Kiểm thử

### 8.1. Danh sách 48 biến môi trường (`backend/.env.example` & `backend/config/config.go`)

| Nhóm | Biến môi trường | Mặc định trong `config.go` / `.env.example` | Mô tả |
| :--- | :--- | :--- | :--- |
| **Môi trường** | `APP_ENV`, `GIN_MODE` | `development`, `release` (`.env.example`) | Chế độ chạy (`development`/`staging`/`production`/`test`) và chế độ Gin router. |
| **HTTP Server** | `SERVER_PORT` | `8081` | Cổng lắng nghe HTTP của backend. |
| | `SERVER_READ_HEADER_TIMEOUT_SECONDS` | `10` | Thời gian tối đa đọc HTTP request header (giây). |
| | `SERVER_READ_TIMEOUT_SECONDS` | `30` | Thời gian tối đa đọc toàn bộ HTTP request (giây). |
| | `SERVER_WRITE_TIMEOUT_SECONDS` | `30` | Thời gian tối đa ghi HTTP response (giây). |
| | `SERVER_IDLE_TIMEOUT_SECONDS` | `60` | Thời gian giữ kết nối keep-alive rỗi (giây). |
| | `SERVER_SHUTDOWN_TIMEOUT_SECONDS` | `5` | Thời gian chờ tối đa khi graceful shutdown (giây). |
| **Database** | `DB_DRIVER`, `DB_PATH` | `postgres`, `exam_mvp.db` | Loại DB (`postgres` hoặc `sqlite`) và đường dẫn file SQLite. |
| | `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSLMODE`, `DB_TIMEZONE` | `localhost`, `5432`, `postgres`, `postgres`, `exam_mvp`, `disable`, `Asia/Ho_Chi_Minh` | Thông số kết nối PostgreSQL. |
| | `DB_BUSY_TIMEOUT_MS`, `DB_MAX_OPEN_CONNS`, `DB_MAX_IDLE_CONNS`, `DB_CONN_MAX_LIFETIME_MINUTES`, `DB_CONN_MAX_IDLE_TIME_MINUTES`, `DB_SLOW_QUERY_THRESHOLD_MS` | `5000`, `25`, `5`, `30`, `5`, `200` | SQLite busy timeout, giới hạn connection pool và ngưỡng cảnh báo slow query (ms). |
| **JWT** | `JWT_SECRET`, `JWT_EXPIRY_HOURS` | dev default / `change_me_in_production`, `24` | Khóa ký HS256 (bắt buộc `>= 32` ký tự và khác mặc định ở production) và thời hạn token (giờ). |
| **CORS** | `CORS_ALLOW_ORIGINS`, `CORS_MAX_AGE_HOURS` | `http://localhost:5173,http://localhost:3000`, `12` | Origin hợp lệ (phân tách bằng dấu phẩy) và cache preflight (giờ). |
| **Security** | `SECURITY_MAX_BODY_BYTES`, `TRUSTED_PROXIES`, `PRIMARY_TEACHER_EMAIL` | `2097152`, *(rỗng)*, `teacher@test.com` | Giới hạn JSON body (2MB), CIDR proxy tin cậy, email giảng viên quản trị `is_admin`. |
| **Rate Limit** | `RATE_LIMIT_DISABLED`, `RATE_LIMIT_LOGIN_MAX`, `RATE_LIMIT_LOGIN_WINDOW_SECONDS`, `RATE_LIMIT_LOOKUP_MAX`, `RATE_LIMIT_LOOKUP_WINDOW_SECONDS` | `false`, `15`, `60`, `15`, `60` | Bật/tắt và cấu hình cửa sổ giới hạn tần suất cho `/api/auth/login` và `/api/student/exams/lookup`. |
| **Worker & Exam** | `AUTO_SUBMIT_INTERVAL_SECONDS`, `EXAM_SAVE_GRACE_PERIOD_SECONDS`, `EXAM_MAX_VIOLATIONS`, `APPEAL_WINDOW_DAYS` | `5`, `5`, `3`, `14` | Chu kỳ worker thu bài, thời gian ân hạn lưu bài, ngưỡng vi phạm chuyển tab và thời hạn phúc khảo (ngày). |
| **Seed, Upload & Share** | `SEED_DEMO_DATASET`, `RESET_DEMO_DATA_ON_START`, `UPLOAD_DIR`, `PUBLIC_SHARE_URL_FILE` | `true`, `false` (`docker-compose.yml`: `true`; `prod`: `false`), `uploads`, `/app/share/public_url.txt` | Kiểm soát nạp bộ dữ liệu QA 31 user, tự reset snapshot khi khởi động lại, thư mục tải lên và tệp đọc URL chia sẻ QR công khai. |
| **Logging** | `LOG_LEVEL`, `LOG_FORMAT`, `LOG_FILE_PATH`, `LOG_MAX_SIZE_MB`, `LOG_MAX_BACKUPS`, `LOG_TO_STDOUT` | `info`, `json`, `logs/app.log`, `10`, `5`, `false` | Mức log, định dạng, đường dẫn file xoay vòng và cờ giữ CLI im lặng (`LOG_TO_STDOUT=false`). |

### 8.2. Kiến trúc triển khai Docker (`docker-compose.yml` & `docker-compose.prod.yml`)
Hệ thống triển khai gồm 4 service trên bridge network `exam_network` (3 service cốt lõi ở bản Production):
1. **`postgres` (`exam_mvp_postgres`)**: Image `postgres:15-alpine`, gắn named volume `postgres_data:/var/lib/postgresql/data`, healthcheck `pg_isready`. Ở `docker-compose.prod.yml`, cổng `5432` không mở ra host (`ports: !reset []`) và bật giới hạn CPU/RAM.
2. **`backend` (`exam_mvp_backend`)**: Multi-stage build từ `golang:1.22-alpine` (`CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w"`) sang `alpine:3.19` chạy dưới user không đặc quyền `appuser` (`TZ=Asia/Ho_Chi_Minh`), port `8081:8081`, bind-mount `./backend/logs:/app/logs`, `./backend/uploads:/app/uploads` và read-only volume `tunnel_share:/app/share:ro`, chạy `GIN_MODE=release`, `LOG_FORMAT=json`, `LOG_TO_STDOUT=false`, healthcheck `/health`.
   - **An toàn Production (`docker-compose.prod.yml`)**: Bắt buộc `POSTGRES_PASSWORD` & `JWT_SECRET`, cưỡng chế `RESET_DEMO_DATA_ON_START: "false"` và mặc định `SEED_DEMO_DATASET: false` để không bao giờ xóa dữ liệu thật khi container khởi động lại, đồng thời bật `no-new-privileges:true` và giới hạn tài nguyên.
3. **`frontend` (`exam_mvp_frontend`)**: Multi-stage build từ `node:22-alpine` (`npm ci && npm run build`) sang `nginx:alpine`, mở port `${FRONTEND_PORT:-5173}:80`:
   - Proxy `/api/` -> `http://backend:8081/api/` và `/swagger/` -> `http://backend:8081/swagger/` kèm các header `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`.
   - `/assets/` cache `1y` immutable; `/index.html` đặt `Cache-Control: no-cache, no-store, must-revalidate` để tương thích với `React.lazy` chunks; `/` fallback SPA `try_files $uri $uri/ /index.html;`; `/health` trả `200 'healthy\n'`.
4. **`tunnel` (`exam_mvp_tunnel` — chỉ bật ở Dev/Demo)**: Multi-stage image từ `cloudflare/cloudflared:latest` sang `debian:bookworm-slim` có cài `qrencode` (`scripts/tunnel/Dockerfile`). Tự động tạo Cloudflare Quick Tunnel tới `http://frontend:80`, ghi URL HTTPS công khai vào volume `tunnel_share:/shared/public_url.txt` (cho Backend đọc tại `/api/system/share`) và in mã QR UTF-8 ra log container. Ở `docker-compose.prod.yml`, dịch vụ này bị vô hiệu hóa hoàn toàn bằng profile `disabled-in-prod`.

### 8.3. Chiến lược Kiểm thử & Hợp đồng API
- **Bộ kiểm thử Go Backend (114 hàm `Test*` trên 17 file `*_test.go` thuộc 11 package)**:
  - Package gốc (`exam-system-mvp`, **71 test**): `main_test.go` (34 test tích hợp E2E), `concurrency_test.go` (11 test tranh chấp đồng thời & race), `security_rules_test.go` (20 test xác minh Quy tắc 1A–6A, `is_admin`, CSV injection, `UpdateSession`, soft-delete, mật khẩu phòng, duyệt lớp), `v16_features_test.go` (4 test luồng v1.6.0), và `v17_features_test.go` (2 bộ test tích hợp v1.7.0: Live Proctoring, Gia hạn giờ + trần 180p, Buộc thu bài, Heartbeat 10s, Reset Attempt + link `/student?retake=`, và Đặt lại MK SV 1 chạm + thu hồi phiên).
  - Các package nội bộ (**43 test**): `validator` (10), `middleware` (8), `config` (5), `handlers` (5), `logger` (4), `i18n` (3), `response` (3), `apperror` (2), `models` (2), `server` (1).
  - Lệnh kiểm tra chuẩn: `go vet ./...`, `go build ./...`, `go test -count=1 ./...` (và `go test -race -count=1 ./...` trên môi trường có CGO/GCC).
- **Kiểm tra Frontend**: `npm run lint` (`oxlint --deny-warnings`, 72 file / 105 quy tắc, bắt buộc **0 warnings, 0 errors**) và `npm run build` (`vite build`).
- **Tài liệu & Hợp đồng API**: Đặc tả OpenAPI `3.0.3` tại `docs/openapi.yaml` (phiên bản `1.7.0`), bộ sưu tập Postman tại `docs/exam_system_postman_collection.json`, và Swagger UI tự sinh tại `/swagger/index.html`.

---

## 9. Quy ước Clean Code & Đóng góp (Coding Conventions)

1. **Phân tầng Backend chặt chẽ**:
   - `Handler` chỉ bind DTO, lấy context (`user_id`, `role`, `is_admin`), gọi `Service` và trả `response.OK` / `response.FromError`. Không nhúng logic nghiệp vụ hoặc gọi GORM trực tiếp trong Handler.
   - `Repository` luôn nhận `ctx context.Context`, gọi `r.db.WithContext(ctx)`, dùng helper chung (`models.AttemptDeadline`, `utils.SameDepartment`, `utils.TruncateRunes`, `dedupUintIDs`) và **không bao giờ nuốt lỗi DB** (`_ = db...`).
   - Mọi lỗi mới phải đăng ký trong `backend/apperror/catalog.go` kèm đủ cả 2 bản dịch `vi` và `en` trong `backend/i18n/messages.go` (được kiểm tra tự động bởi `TestCatalogEntries_HaveStatusCodeAndTranslations`).
   - Sau khi thay đổi route hoặc DTO, bắt buộc chạy `swag init` để đồng bộ `backend/docs/` và kiểm tra `go test -count=1 ./...`.
2. **Tổ chức Frontend gọn sạch**:
   - Tái sử dụng các thành phần dùng chung (`PortalLayout`, `EditExamModal`, `EditScoreModal`, `ToastBanner`, `useToast`, `useServerNow`, `getExamLockState`, `downloadBlob`, `extractBlobError`, `resolveMessage` từ `useLanguage()`), tránh sao chép logic/modal giữa các trang.
   - Mọi chuỗi hiển thị phải hỗ trợ song ngữ `tr(vi, en)` và chạy sạch `npx oxlint --deny-warnings` + `npm run build` trước khi commit.
3. **Vệ sinh Repository**:
   - Không commit các tệp runtime (`*.db`, `*.log`, `backend/uploads/`, `backend/logs/`, `frontend/dist/`, `.env`). Test tạo tệp tải lên bắt buộc dùng `t.TempDir()`.
