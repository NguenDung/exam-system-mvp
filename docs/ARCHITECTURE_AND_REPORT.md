# BÁO CÁO THIẾT KẾ KIẾN TRÚC VÀ ĐẶC TẢ YÊU CẦU PHẦN MỀM
## DỰ ÁN: HỆ THỐNG THI TRẮC NGHIỆM TRỰC TUYẾN ĐẠI HỌC
- **Hệ thống**: Online Exam System
- **Kiến trúc**: Client-Server (REST API)
- **Công nghệ**: Golang 1.22+ (Gin) | React 19 (Vite) | PostgreSQL 15 / SQLite (WAL Mode)

---

## 1. TỔNG QUAN KIẾN TRÚC HỆ THỐNG VÀ CƠ SỞ DỮ LIỆU

### 1.1. Mô hình kiến trúc phân tầng (Clean Layered Architecture)

Hệ thống được tổ chức theo kiến trúc phân tầng (Layered Architecture kết hợp Dependency Injection qua Repository Interface), tách biệt giữa giao diện Web, xử lý nghiệp vụ và truy xuất cơ sở dữ liệu:

```
[CLIENT LAYER - React 19 SPA]
              │
              ▼ HTTP / REST (JSON) + Bearer JWT Token
┌────────────────────────────────────────────────────────────────────────┐
│                        TRANSPORT / HANDLER LAYER                       │
│  - Gin Gonic Router + Security Middleware (CORS, Rate Limit, Headers)  │
│  - Handlers: Nhận HTTP request, bind dữ liệu vào DTO Request,         │
│    gọi Service và trả về DTO Response / HTTP Status Codes              │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                         DTO Request / Response
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        BUSINESS SERVICE LAYER                          │
│  - Thuần Go, không phụ thuộc vào Web Framework (Gin Context)           │
│  - Chứa toàn bộ quy tắc nghiệp vụ: Tính điểm, xáo trộn đề theo seed,   │
│    kiểm soát hạn nộp bài, máy trạng thái phúc khảo, thông báo ngầm     │
│  - Giao tiếp với tầng dữ liệu qua Repository Interfaces (Loose Coupling)│
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                               Interface
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        REPOSITORY / DATA ACCESS LAYER                  │
│  - Triển khai các Interface truy xuất dữ liệu (GORM PostgreSQL / SQLite)│
│  - Quản lý Transactions, Atomic UPSERT, chống SQL Injection           │
│  - Cho phép thay thế công nghệ lưu trữ mà không phải sửa tầng Service  │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        PERSISTENCE / DATABASE LAYER                    │
│  - PostgreSQL 15 (Môi trường vận hành thực tế / Docker)                │
│  - SQLite 3 WAL Mode & busy_timeout=5000 (Môi trường kiểm thử tự động)  │
│  - 12 bảng quan hệ (3NF) + 10 chỉ mục (4 Unique + 6 Composite) + FK      │
└────────────────────────────────────────────────────────────────────────┘
```

### 1.2. Công nghệ lựa chọn và lý do kỹ thuật

1. **Backend - Golang & Gin Framework**:
   - Go biên dịch ra file nhị phân duy nhất, khởi động nhanh và tiêu thụ ít bộ nhớ. Mô hình goroutine xử lý I/O non-blocking phù hợp với kịch bản nhiều thí sinh cùng lưu bài hoặc nộp bài đồng thời.
   - Gin Framework sử dụng cây radix tree định tuyến đường dẫn nhanh, cú pháp middleware rõ ràng và dễ bảo trì.

2. **Cơ sở dữ liệu - PostgreSQL 15 & SQLite In-Memory**:
   - Môi trường chạy thực tế dùng PostgreSQL 15 trong Docker: hỗ trợ transaction ACID, khóa bi quan `SELECT ... FOR UPDATE` chống double-submit, câu lệnh nguyên tử `ON CONFLICT DO UPDATE` cho auto-save và cascade foreign key khi xóa đề thi hoặc sinh viên.
   - **Thứ tự AutoMigrate chuẩn hóa (Topological Order)**: Sắp xếp các model theo đúng quan hệ phụ thuộc khóa ngoại (`User` -> `Classroom` -> `ClassroomMember` -> `Exam` -> `Question` -> ...) bảo đảm không xảy ra lỗi thiếu bảng tham chiếu (`relation does not exist`) khi PostgreSQL khởi tạo foreign key constraints.
   - **Xử lý Seed dữ liệu với Unscoped Query**: Khi khởi tạo dữ liệu mẫu, hệ thống dùng `Unscoped()` để kiểm tra và khôi phục các bản ghi mẫu (như đề thi `IT2026`) nếu trước đó bị xóa mềm (`deleted_at IS NOT NULL`), tránh xung đột vi phạm ràng buộc khóa duy nhất `UNIQUE (exam_code)`.
   - Môi trường kiểm thử dùng SQLite in-memory: cấu hình chế độ `WAL (Write-Ahead Logging)` và `busy_timeout=5000` (`PRAGMA journal_mode=WAL;` và `PRAGMA busy_timeout=5000;`) giúp các tiến trình đọc/ghi song song không bị lỗi `database is locked`.

3. **Frontend - React 19, Vite & TailwindCSS (`CUni Exam` Portal)**:
   - Giao diện cổng khảo thí **CUni Exam** (Trường Đại học CMC) dùng chung shell `PortalLayout`, hệ chữ **`Be Vietnam Pro`** kết hợp **`JetBrains Mono`** cho đồng hồ đếm ngược và mã định danh; hỗ trợ song ngữ **Tiếng Việt / English** (`LanguageContext`), chuyển đổi **Dark / Light Mode** (`ThemeContext`), nền chòm sao **`CmcConstellationCanvas`**, bản đồ 5 cơ sở, trợ lý CMCU và modal **Donate VietQR**.
   - Tại phòng thi (`ExamTakingPage.jsx`), hỗ trợ đủ **5 kiểu câu hỏi** (`single`, `multiple`, `true_false`, hình ảnh phóng to Lightbox, âm thanh Listening), bắt buộc toàn màn hình (Fullscreen), khóa copy/chuột phải, xáo trộn thứ tự lựa chọn **A/B/C/D** theo seed (`examShuffle.js`, giữ cố định cho câu Đúng/Sai) kèm hàng đợi ngoại tuyến `localStorage` và banner đồng bộ lại khi có mạng.
   - Axios Interceptor (`frontend/src/api/axios.js`) tự động gắn `Bearer` JWT token, đồng bộ lệch đồng hồ server (`X-Server-Time`), gửi header `Accept-Language`, đính kèm `trace_id` khi gặp lỗi `5xx` và xử lý thu hồi phiên (`401 AUTH_SESSION_REVOKED`).

4. **DevOps, Observability & Production Hardening**:
   - **GitHub Actions CI (`.github/workflows/ci.yml`)**: Tự động chạy kiểm tra tĩnh và kiểm thử Backend (`go vet`, `go test`) cùng lint/build Frontend (`npm run lint`, `npm run build`).
   - **Silent Rotating JSON Logging**: Mặc định chạy `LOG_TO_STDOUT=false` giữ CLI sạch và ghi toàn bộ log JSON kèm `trace_id` xoay vòng (10 MB × 5 bản) vào `backend/logs/app.log`.
   - **Production Docker Compose (`docker-compose.prod.yml` & `.env.example`)**: Tách biệt cấu hình production, tự động cưỡng chế `RESET_DEMO_DATA_ON_START=false` & `SEED_DEMO_DATASET=false`, yêu cầu `JWT_SECRET` ≥ 32 ký tự, `TRUSTED_PROXIES`, `CORS_ALLOW_ORIGINS`, giới hạn CPU/RAM và đóng cổng PostgreSQL ra ngoài host.
   - **Sao lưu dữ liệu & Smoke Test (`scripts/`)**: Cung cấp script sao lưu PostgreSQL (`scripts/backup-postgres.ps1` / `.sh`) cùng kịch bản kiểm thử E2E Smoke (`scripts/e2e-smoke.mjs`).

---

### 1.3. Sơ đồ thực thể liên kết (Mermaid ERD Diagram)

Hệ thống gồm **12 bảng quan hệ chuẩn hóa 3NF**, bảo đảm toàn vẹn dữ liệu qua khóa ngoại và 10 chỉ mục (4 Unique + 6 Composite):

```mermaid
erDiagram
    users ||--o{ exams : "teacher creates"
    users ||--o{ question_bank_items : "teacher owns"
    users ||--o{ exam_attempts : "student takes"
    users ||--o{ appeals : "student submits"
    users ||--o{ appeals : "teacher responds"
    users ||--o{ audit_logs : "actor performs"
    users ||--o{ notifications : "receives"
    users ||--o{ classrooms : "teacher owns"
    users ||--o{ classroom_members : "student enrolls"
    users ||--o{ class_announcements : "teacher posts"
    classrooms ||--o{ classroom_members : "contains (CASCADE)"
    classrooms ||--o{ class_announcements : "has (CASCADE)"
    classrooms ||--o{ exams : "assigned to (nullable)"
    exams ||--o{ questions : "contains (CASCADE)"
    exams ||--o{ exam_attempts : "has"
    exams ||--o{ appeals : "relates to"
    exam_attempts ||--o{ attempt_answers : "records (CASCADE)"
    exam_attempts ||--o| appeals : "appeals for (UNIQUE)"
    questions ||--o{ attempt_answers : "answered for"

    users {
        bigint id PK "Khóa chính"
        varchar email UK "Email duy nhất, chữ thường"
        varchar password_hash "Mật khẩu băm Bcrypt"
        varchar full_name "Họ và tên"
        varchar role "Vai trò: teacher hoặc student"
        boolean is_admin "Quyền quản trị gốc"
        text avatar_url "URL ảnh hoặc chuỗi Base64 Data URI"
        text bio "Giới thiệu bản thân"
        varchar department "Khoa / Viện (khóa chia sẻ cùng Khoa)"
        varchar major "Chuyên ngành đào tạo"
        varchar cohort "Khóa học (VD: K68)"
        varchar student_code "Mã số sinh viên hoặc giảng viên"
        varchar active_session_id "ID phiên đăng nhập duy nhất"
        bigint token_version "Phiên bản token thu hồi phiên cũ"
        bigint created_by_teacher_id FK "ID giảng viên tạo tài khoản SV (nullable)"
        timestamp created_at "Ngày tạo"
        timestamp updated_at "Ngày cập nhật"
        timestamp deleted_at "Hỗ trợ soft delete"
    }

    classrooms {
        bigint id PK "Khóa chính"
        varchar name "Tên lớp học phần"
        varchar code UK "Mã lớp tham gia 6 ký tự viết hoa"
        text description "Mô tả lớp học phần"
        bigint teacher_id FK "Khóa ngoại trỏ về users.id"
        boolean is_enrollment_locked "Khóa tự ghi danh bằng mã"
        boolean require_approval "Bật xét duyệt thành viên mới"
        timestamp created_at "Ngày tạo"
        timestamp updated_at "Ngày cập nhật"
        timestamp deleted_at "Hỗ trợ soft delete"
    }

    classroom_members {
        bigint id PK "Khóa chính"
        bigint classroom_id FK "Khóa ngoại trỏ về classrooms.id (CASCADE)"
        bigint student_id FK "Khóa ngoại trỏ về users.id"
        varchar status "approved hoặc pending"
        timestamp joined_at "Thời điểm tham gia"
    }

    class_announcements {
        bigint id PK "Khóa chính"
        bigint classroom_id FK "Khóa ngoại trỏ về classrooms.id (CASCADE)"
        bigint teacher_id FK "Khóa ngoại trỏ về users.id"
        varchar title "Tiêu đề thông báo"
        text content "Nội dung thông báo"
        varchar attachment_url "Liên kết tài liệu hoặc video YouTube"
        varchar attachment_file_path "Tên tệp lưu an toàn trên server"
        varchar attachment_file_name "Tên tệp gốc hiển thị cho người dùng"
        bigint attachment_file_size "Dung lượng tệp (bytes)"
        boolean is_pinned "Ghim lên đầu bảng tin lớp"
        timestamp created_at "Thời điểm đăng"
        timestamp updated_at "Thời điểm sửa"
    }

    exams {
        bigint id PK "Khóa chính"
        bigint teacher_id FK "Khóa ngoại trỏ về users.id"
        bigint classroom_id FK "Khóa ngoại trỏ về classrooms.id (nullable)"
        varchar exam_code UK "Mã đề thi định danh (VD: IT2026)"
        varchar title "Tiêu đề bài thi"
        text description "Mô tả ca thi"
        int duration "Thời lượng làm bài (phút)"
        timestamp start_time "Thời điểm mở đề"
        timestamp end_time "Thời điểm đóng đề"
        timestamp published_at "Thời điểm xuất bản đề"
        varchar status "Trạng thái: draft hoặc published"
        boolean shuffle_questions "Bật/tắt trộn câu hỏi theo seed"
        boolean is_shared "Chia sẻ mẫu đề cho GV cùng Khoa"
        varchar access_password "Mật khẩu phòng thi (ẩn với SV & GV khác)"
        timestamp created_at "Ngày tạo"
        timestamp updated_at "Ngày cập nhật"
        timestamp deleted_at "Soft delete"
    }

    questions {
        bigint id PK "Khóa chính"
        bigint exam_id FK "Khóa ngoại trỏ về exams.id (CASCADE)"
        int sort_order "Thứ tự sắp xếp mặc định"
        varchar question_type "single, multiple hoặc true_false"
        text prompt "Nội dung câu hỏi"
        text option_a "Phương án A"
        text option_b "Phương án B"
        text option_c "Phương án C"
        text option_d "Phương án D"
        varchar correct_option "Đáp án đúng chuẩn hóa (VD: A hoặc A,C)"
        text explanation "Giải thích đáp án (chỉ hiện sau end_time)"
        varchar media_url "Đường dẫn ảnh hoặc âm thanh đính kèm"
        varchar media_type "image hoặc audio"
        decimal points "Trọng số điểm (mặc định 1.00)"
        timestamp created_at "Ngày tạo"
        timestamp updated_at "Ngày cập nhật"
    }

    question_bank_items {
        bigint id PK "Khóa chính"
        bigint teacher_id FK "Khóa ngoại trỏ về users.id"
        varchar category "Chủ đề phân loại câu hỏi"
        varchar difficulty "Độ khó: easy, medium hoặc hard"
        varchar question_type "single, multiple hoặc true_false"
        text prompt "Nội dung câu hỏi"
        text option_a "Phương án A"
        text option_b "Phương án B"
        text option_c "Phương án C"
        text option_d "Phương án D"
        varchar correct_option "Đáp án đúng chuẩn hóa (VD: A hoặc A,C)"
        text explanation "Giải thích đáp án"
        varchar media_url "Đường dẫn ảnh hoặc âm thanh đính kèm"
        varchar media_type "image hoặc audio"
        decimal points "Trọng số điểm (mặc định 1.00)"
        boolean is_shared "Chia sẻ câu hỏi cho GV cùng Khoa"
        timestamp created_at "Ngày tạo"
        timestamp updated_at "Ngày cập nhật"
    }

    exam_attempts {
        bigint id PK "Khóa chính (Seed xáo trộn câu hỏi và đáp án)"
        bigint exam_id FK "Khóa ngoại trỏ về exams.id"
        bigint user_id FK "Khóa ngoại trỏ về users.id"
        varchar status "Trạng thái: in_progress hoặc completed"
        decimal score "Điểm số đạt được"
        text teacher_note "Ghi chú điều chỉnh điểm của giảng viên"
        int violation_count "Số lần vi phạm rời màn hình (tối đa 3)"
        int correct_count "Số câu làm đúng"
        int wrong_count "Số câu làm sai hoặc bỏ trống"
        timestamp started_at "Thời điểm bắt đầu làm bài"
        timestamp last_saved_at "Thời điểm lưu bài gần nhất"
        timestamp submitted_at "Thời điểm nộp bài hoặc thu bài"
    }

    attempt_answers {
        bigint id PK "Khóa chính"
        bigint attempt_id FK "Khóa ngoại trỏ về exam_attempts.id (CASCADE)"
        bigint question_id FK "Khóa ngoại trỏ về questions.id"
        varchar chosen_option "Phương án đã chọn (A, A,C hoặc NULL)"
        boolean is_correct "Đánh dấu đúng hay sai"
        decimal points_awarded "Điểm đạt được cho câu hỏi"
        timestamp updated_at "Thời điểm lưu đáp án"
    }

    appeals {
        bigint id PK "Khóa chính"
        bigint exam_id FK "Khóa ngoại trỏ về exams.id"
        bigint submission_id FK "Khóa ngoại trỏ về exam_attempts.id (UNIQUE)"
        bigint student_id FK "Khóa ngoại trỏ về users.id"
        bigint teacher_id FK "Khóa ngoại trỏ về users.id"
        varchar title "Tiêu đề yêu cầu phúc khảo"
        text content "Nội dung giải trình phúc khảo"
        varchar status "Trạng thái: PENDING, REPLIED, REJECTED, RESOLVED"
        text teacher_response "Phản hồi của giảng viên"
        decimal old_score "Điểm trước phúc khảo (nullable)"
        decimal new_score "Điểm mới sau phúc khảo (nullable)"
        timestamp responded_at "Thời điểm gửi phản hồi"
        timestamp created_at "Thời điểm gửi đơn"
        timestamp updated_at "Thời điểm cập nhật đơn"
    }

    audit_logs {
        bigint id PK "Khóa chính"
        bigint actor_id FK "Khóa ngoại trỏ về users.id (người thực hiện)"
        varchar action "Hành động: UPDATE_SCORE, RESET_ATTEMPT, CLONE_EXAM..."
        bigint target_id "ID đối tượng bị tác động"
        text details "Chi tiết giải trình thao tác"
        timestamp created_at "Thời điểm thao tác"
    }

    notifications {
        bigint id PK "Khóa chính"
        bigint user_id FK "Khóa ngoại trỏ về users.id (người nhận)"
        varchar title "Tiêu đề thông báo"
        text message "Nội dung chi tiết"
        varchar target_url "Đường dẫn điều hướng khi bấm"
        boolean is_read "Trạng thái đã đọc"
        timestamp created_at "Thời điểm gửi"
    }
```

---

### 1.4. Chi tiết 12 bảng dữ liệu và thiết lập kỹ thuật

| STT | Tên bảng | Mục đích lưu trữ và ràng buộc |
| :--- | :--- | :--- |
| 1 | `users` | Quản lý tài khoản (`role`, `is_admin`, `email UNIQUE`), Single Active Session (`active_session_id`, `token_version`), mật khẩu Bcrypt và hồ sơ học vụ (`avatar_url`, `bio`, `department`, `major`, `cohort`, `student_code`, `created_by_teacher_id`). |
| 2 | `classrooms` | Quản lý lớp học phần (`teacher_id`, mã 6 ký tự `code UNIQUE`, 3 chế độ ghi danh qua `is_enrollment_locked` và `require_approval`, soft delete `deleted_at`). |
| 3 | `classroom_members` | Danh sách thành viên lớp (`classroom_id`, `student_id`, trạng thái `approved`/`pending`), `ON DELETE CASCADE` theo `classroom_id`. |
| 4 | `class_announcements` | Bảng tin một chiều trong lớp học phần hỗ trợ ghim bài (`is_pinned`), liên kết YouTube/tài liệu (`attachment_url`) và tệp đính kèm tải về (`attachment_file_path/name/size`), `ON DELETE CASCADE` theo `classroom_id`. |
| 5 | `exams` | Thông tin ca thi (`teacher_id`, `classroom_id` nullable, `exam_code UNIQUE`, `start_time`, `end_time`, `published_at`, `shuffle_questions`, `is_shared`, `access_password`). |
| 6 | `questions` | Câu hỏi gắn với từng đề thi (`exam_id`, `ON DELETE CASCADE`), hỗ trợ `question_type` (`single`/`multiple`/`true_false`), `correct_option` (`varchar(10)`), `explanation`, `media_url`, `media_type` và trọng số `points`. |
| 7 | `question_bank_items` | Ngân hàng câu hỏi của từng giảng viên (`teacher_id`), phân loại `category`, `difficulty` (`easy`/`medium`/`hard`), đủ 5 kiểu câu hỏi/media và cờ `is_shared` chia sẻ chỉ đọc cùng Khoa. |
| 8 | `exam_attempts` | Lượt làm bài của sinh viên cho một đề thi (`status`, `score`, `violation_count`, `correct_count`, `wrong_count`, `teacher_note`). ID bản ghi là seed trộn câu hỏi & đáp án. |
| 9 | `attempt_answers` | Lưu phương án sinh viên chọn (`chosen_option varchar(10)`), kết quả `is_correct`, `points_awarded`; `ON DELETE CASCADE` theo `attempt_id`. |
| 10 | `appeals` | Đơn phúc khảo kết quả thi (`submission_id UNIQUE`), lưu vết `old_score`/`new_score` và máy trạng thái `PENDING` → `REPLIED` / `REJECTED` / `RESOLVED`. |
| 11 | `audit_logs` | Nhật ký kiểm toán bất biến (`UPDATE_SCORE`, `RESET_ATTEMPT`, `CLONE_EXAM`, `COPY_QUESTIONS`, `DELETE_EXAM`, `STUDENT_SUBMIT_EXAM`, `CHEATING_VIOLATION_AUTO_SUBMIT`). |
| 12 | `notifications` | Thông báo nội bộ kèm `target_url` điều hướng sâu (phúc khảo, sửa điểm, thi lại, duyệt lớp, thông báo lớp mới). |

#### Bốn chỉ mục duy nhất (Unique Indexes)
1. **`idx_exam_attempts_exam_user` trên `exam_attempts(exam_id, user_id)`**:
   - **Mục đích**: Bảo đảm mỗi sinh viên chỉ có một lượt làm bài cho một đề thi cụ thể, ngăn việc mở nhiều tab tạo nhiều bài thi cùng lúc.
   - **Cơ chế cho thi lại**: Khi giảng viên cho phép sinh viên thi lại (`DELETE /api/teacher/attempts/:id`), bản ghi lượt thi cũ (kèm `appeals` và `attempt_answers`) bị xóa trong transaction, giải phóng chỉ mục này để sinh viên có thể bắt đầu lượt làm bài mới.
2. **`idx_attempt_answers_attempt_question` trên `attempt_answers(attempt_id, question_id)`**:
   - **Mục đích**: Bảo đảm mỗi câu hỏi trong một bài thi chỉ có duy nhất một câu trả lời được ghi nhận.
   - **Tối ưu hóa câu lệnh lưu đáp án**: Thực thi lệnh UPSERT nguyên tử:
     ```sql
     INSERT INTO attempt_answers (attempt_id, question_id, chosen_option, is_correct, points_awarded, updated_at)
     VALUES (?, ?, ?, false, 0, ?)
     ON CONFLICT (attempt_id, question_id)
     DO UPDATE SET chosen_option = EXCLUDED.chosen_option, updated_at = EXCLUDED.updated_at;
     ```
3. **`idx_classroom_members_class_student` trên `classroom_members(classroom_id, student_id)`**:
   - **Mục đích**: Bảo đảm mỗi sinh viên chỉ ghi danh một lần duy nhất vào một lớp học phần, ngăn ngừa lỗi trùng lặp bản ghi thành viên.
4. **`idx_appeals_submission_unique` trên `appeals(submission_id)`**:
   - **Mục đích**: Bảo đảm mỗi bài thi đã nộp (`exam_attempts`) chỉ được gửi tối đa 1 đơn phúc khảo, chống gửi trùng lặp kể cả khi có race condition.

---

## 2. SƠ ĐỒ USE CASE VÀ PHÂN QUYỀN TÁC NHÂN

### 2.1. Phân quyền tác nhân (Actors)

Hệ thống phân tách quyền hạn theo 3 nhóm người dùng chính kết hợp cơ chế tự động hóa của hệ thống:
1. **Giảng viên Quản trị (Admin)**: Giảng viên có cờ `is_admin = true` (tài khoản gốc cấu hình qua `PRIMARY_TEACHER_EMAIL`). Sở hữu toàn bộ quyền của Giảng viên, đồng thời có đặc quyền phân quyền vai trò người dùng (`teacher` / `student` qua `PATCH /api/teacher/users/:id/role`) và quản lý/cập nhật/xóa tài khoản sinh viên toàn cục (trừ tự hạ quyền chính mình).
2. **Giảng viên (Teacher)**: Tạo và quản lý lớp học phần, thêm/xóa sinh viên trong lớp, soạn đề thi (nhập lẻ, Bulk Import, sao chép từ Ngân hàng câu hỏi), xuất bản đề, tạo bản sao đề (`Clone Exam`), sửa điểm, cho thi lại (`Reset Attempt`), xuất CSV an toàn, xử lý phúc khảo và tra cứu nhật ký kiểm toán (`Audit Logs`) trong phạm vi dữ liệu của mình.
3. **Sinh viên (Student)**: Đăng ký/đăng nhập (Single Active Session), ghi danh lớp học phần bằng mã 6 ký tự, vào phòng thi trực tuyến (trộn câu hỏi & phương án A/B/C/D theo seed, auto-save + hàng đợi offline), nộp bài, xem bảng điểm/CPA và gửi đơn phúc khảo sau khi ca thi kết thúc.

### 2.2. Sơ đồ Use Case tổng quát

```mermaid
flowchart LR
    Admin["Giảng viên Quản trị (Admin)"]
    Teacher["Giảng viên (Teacher)"]
    Student["Sinh viên (Student)"]

    subgraph SG_Auth["Xác thực & Hồ sơ"]
        UC_Auth1["Đăng ký / Đăng nhập (Rate Limit & Single Active Session)"]
        UC_Auth2["Quản lý hồ sơ cá nhân (Avatar, Bio, Đổi mật khẩu)"]
        UC_Auth3["Tra cứu danh bạ trường (Directory)"]
        UC_Auth4["Phân quyền vai trò người dùng (is_admin)"]
        UC_Auth5["Quản lý tài khoản sinh viên (CRUD theo phạm vi GV)"]
    end

    subgraph SG_Class["Lớp học phần"]
        UC_Cls1["Tạo & quản lý lớp học phần (Mã 6 ký tự, chặn xóa 409)"]
        UC_Cls2["Quản lý thành viên lớp (Thêm / Xóa SV)"]
        UC_Cls3["Ghi danh lớp học bằng mã tham gia"]
        UC_Cls4["Xem sổ điểm tổng hợp lớp (Class Gradebook & CSV)"]
    end

    subgraph SG_Exam["Đề thi & Ngân hàng câu hỏi"]
        UC_Ex1["Soạn đề thi, Bulk Import & Xuất bản đề"]
        UC_Ex2["Khóa chỉnh sửa 409 (Đang thi / Có lượt / Đã đóng)"]
        UC_Ex3["Tạo bản sao đề thi (Clone Exam sang Draft)"]
        UC_Ex4["Quản lý Ngân hàng câu hỏi & Sao chép câu hỏi"]
    end

    subgraph SG_Room["Phòng thi & Chống gian lận"]
        UC_Rm1["Tra cứu đề đang mở & Lịch thi (/schedule)"]
        UC_Rm2["Vào thi (Trộn câu hỏi & Đáp án A/B/C/D theo seed)"]
        UC_Rm3["Auto-save UPSERT & Hàng đợi Offline (localStorage)"]
        UC_Rm4["Giám sát chuyển tab (Tự động thu bài khi vi phạm >= 3)"]
    end

    subgraph SG_Grade["Điểm & Phúc khảo"]
        UC_Gr1["Chấm điểm tự động (FOR UPDATE) & Xem bảng điểm CPA"]
        UC_Gr2["Sửa điểm / Cho thi lại & Ghi Audit Log"]
        UC_Gr3["Gửi & xử lý phúc khảo 4 trạng thái (Sau end_time)"]
        UC_Gr4["Nhận thông báo điều hướng sâu (Deep-link)"]
    end

    Admin --> UC_Auth4
    Admin --> UC_Auth5
    Admin -. "Kế thừa toàn bộ quyền" .-> Teacher

    Teacher --> UC_Auth1
    Teacher --> UC_Auth2
    Teacher --> UC_Auth3
    Teacher --> UC_Auth5
    Teacher --> UC_Cls1
    Teacher --> UC_Cls2
    Teacher --> UC_Cls4
    Teacher --> UC_Ex1
    Teacher --> UC_Ex2
    Teacher --> UC_Ex3
    Teacher --> UC_Ex4
    Teacher --> UC_Rm1
    Teacher --> UC_Gr2
    Teacher --> UC_Gr3
    Teacher --> UC_Gr4

    Student --> UC_Auth1
    Student --> UC_Auth2
    Student --> UC_Auth3
    Student --> UC_Cls3
    Student --> UC_Rm1
    Student --> UC_Rm2
    Student --> UC_Rm3
    Student --> UC_Rm4
    Student --> UC_Gr1
    Student --> UC_Gr3
    Student --> UC_Gr4
```

---

## 3. BẢNG ĐẶC TẢ CHI TIẾT TỪNG USE CASE

### UC01: Đăng ký, đăng nhập và kiểm soát phiên làm việc

| Thuộc tính | Đặc tả chi tiết |
| :--- | :--- |
| **Mã Use Case** | **UC01** |
| **Tên Use Case** | Đăng ký, đăng nhập và kiểm soát phiên làm việc |
| **Tác nhân** | Khách vãng lai, Sinh viên, Giảng viên |
| **Mô tả ngắn** | Xác thực người dùng, cấp JSON Web Token (JWT) và giới hạn tần suất request bằng Rate Limiting. |
| **Tiền điều kiện** | Backend đang hoạt động tại cổng 8081. |
| **Hậu điều kiện** | Người dùng nhận access token; thông tin và vai trò được lưu vào React Context. |
| **Luồng sự kiện chính** | 1. Người dùng vào trang đăng ký hoặc đăng nhập.<br/>2. Điền thông tin: Họ tên, email, mật khẩu (đăng ký) hoặc email, mật khẩu (đăng nhập).<br/>3. Gửi request `POST /api/auth/login`.<br/>4. Middleware `IPRateLimit` kiểm tra tần suất gọi API từ IP hiện tại (tối đa 15 request/phút).<br/>5. Backend kiểm tra email trong bảng `users`.<br/>6. Backend kiểm tra mật khẩu bằng `bcrypt.CompareHashAndPassword`.<br/>7. Backend tạo token JWT chứa payload `{user_id, role, email, exp}` ký bằng HMAC-SHA256.<br/>8. Trả về mã HTTP 200 kèm token và thông tin người dùng (gồm cả avatar, bio, department, student_code).<br/>9. Frontend lưu token vào `localStorage`, gắn vào header Authorization của Axios và chuyển hướng tới `/student` hoặc `/teacher`. |
| **Luồng ngoại lệ** | - **A1. Tần suất vượt ngưỡng**: Quá 15 request/phút từ cùng một IP, trả về HTTP 429 Too Many Requests.<br/>- **A2. Trùng email khi đăng ký**: Trả về HTTP 409 Conflict.<br/>- **A3. Sai thông tin đăng nhập**: Trả về HTTP 401 Unauthorized kèm thông báo chung "Email hoặc mật khẩu không chính xác".<br/>- **A4. Token hết hạn hoặc không hợp lệ**: Middleware `AuthRequired` trả về HTTP 401, Frontend tự xóa token và chuyển về trang đăng nhập. |

---

### UC02: Quản lý đề thi và ngân hàng câu hỏi

| Thuộc tính | Đặc tả chi tiết |
| :--- | :--- |
| **Mã Use Case** | **UC02** |
| **Tên Use Case** | Quản lý đề thi và ngân hàng câu hỏi (CRUD, Gán lớp và Bulk Import) |
| **Tác nhân** | Giảng viên |
| **Mô tả ngắn** | Cho phép Giảng viên tạo, sửa, gán lớp học phần phụ trách, xuất bản và xóa đề thi; thêm câu hỏi lẻ hoặc nhập nhanh câu hỏi hàng loạt từ văn bản/JSON. |
| **Tiền điều kiện** | Giảng viên đã đăng nhập với vai trò `teacher`. |
| **Hậu điều kiện** | Đề thi và câu hỏi được cập nhật vào database; mã đề `exam_code` được tạo tự động. |
| **Luồng sự kiện chính** | 1. Giảng viên vào mục "Đề thi" và chọn "Tạo đề thi mới".<br/>2. Điền tiêu đề, mô tả, thời lượng (phút), thời gian mở và đóng đề, chọn lớp học phần phụ trách (tùy chọn).<br/>3. Backend tạo bản ghi `exams` ở trạng thái `draft` và sinh mã `exam_code` 6 ký tự viết hoa ngẫu nhiên.<br/>4. Giảng viên thêm câu hỏi theo 2 cách:<br/>&nbsp;&nbsp;&nbsp;&nbsp;a) **Thêm câu hỏi lẻ**: Nhập nội dung, 4 đáp án A/B/C/D, chọn đáp án đúng và điểm số.<br/>&nbsp;&nbsp;&nbsp;&nbsp;b) **Nhập hàng loạt (Bulk Import)**: Dán văn bản có phân cách `---` hoặc mảng JSON. Frontend parse dữ liệu và gửi `POST /api/teacher/exams/:id/questions/bulk`.<br/>5. Giảng viên sửa câu hỏi (`PUT /api/teacher/questions/:id`) hoặc xóa câu hỏi (`DELETE /api/teacher/questions/:question_id`).<br/>6. Giảng viên bấm "Xuất bản đề" (`PATCH /api/teacher/exams/:id/publish`). Backend kiểm tra đề có ít nhất 1 câu hỏi, đổi `status = 'published'` và gán `published_at = NOW()`.<br/>7. Giảng viên có thể sửa thông tin đề (`PUT /api/teacher/exams/:id`) hoặc xóa đề (`DELETE /api/teacher/exams/:id`). Khi xóa đề, transaction sẽ xóa kèm toàn bộ câu hỏi, lượt thi, câu trả lời và đơn phúc khảo liên quan. |
| **Luồng ngoại lệ** | - **A1. Xuất bản đề chưa có câu hỏi**: Backend trả về HTTP 400 Bad Request.<br/>- **A2. Sửa câu hỏi khi đề đã xuất bản**: Backend từ chối với HTTP 400 để bảo đảm dữ liệu của thí sinh đang làm bài không bị thay đổi.<br/>- **A3. Thao tác trên đề của giảng viên khác**: Backend trả về HTTP 403 Forbidden hoặc HTTP 404 Not Found.<br/>- **A4. Lỗi định dạng khi Bulk Import**: Frontend hiển thị vị trí dòng lỗi nếu thiếu phương án hoặc thiếu đáp án đúng. |

---

### UC03: Quản lý tài khoản sinh viên

| Thuộc tính | Đặc tả chi tiết |
| :--- | :--- |
| **Mã Use Case** | **UC03** |
| **Tên Use Case** | Quản lý tài khoản sinh viên (CRUD) |
| **Tác nhân** | Giảng viên |
| **Mô tả ngắn** | Xem danh sách sinh viên, tìm kiếm theo tên hoặc email, xem số lượt thi, tạo tài khoản mới, cập nhật thông tin, đặt lại mật khẩu và xóa tài khoản. |
| **Tiền điều kiện** | Giảng viên đã đăng nhập với vai trò `teacher`. |
| **Hậu điều kiện** | Dữ liệu tài khoản sinh viên được cập nhật trong database. |
| **Luồng sự kiện chính** | 1. Giảng viên vào mục "Sinh viên" (`TeacherStudentsPage.jsx`).<br/>2. Gửi request `GET /api/teacher/students` kèm từ khóa tìm kiếm tùy chọn `?q=...`.<br/>3. Backend truy vấn danh sách `users` có `role = 'student'`, tính toán tổng số lượt thi và số bài đã nộp.<br/>4. **Thêm sinh viên**: Nhập họ tên, email, mật khẩu. Backend băm mật khẩu bằng Bcrypt và lưu vào bảng `users`.<br/>5. **Sửa thông tin**: Cập nhật họ tên, email hoặc nhập mật khẩu mới nếu cần đặt lại mật khẩu (`PUT /api/teacher/students/:id`).<br/>6. **Xóa sinh viên**: Xác nhận trên modal xóa. Backend mở database transaction xóa các đơn phúc khảo, câu trả lời, lượt thi của sinh viên trước khi xóa tài khoản (`DELETE /api/teacher/students/:id`). |
| **Luồng ngoại lệ** | - **A1. Trùng email**: Backend trả về HTTP 409 Conflict.<br/>- **A2. Xóa sinh viên đã có bài thi**: Transaction xóa sạch dữ liệu liên quan mà không vi phạm ràng buộc khóa ngoại. |

---

### UC04: Vào phòng thi, trộn đề theo seed và giám sát chuyển tab

| Thuộc tính | Đặc tả chi tiết |
| :--- | :--- |
| **Mã Use Case** | **UC04** |
| **Tên Use Case** | Vào phòng thi, trộn đề theo seed và giám sát chuyển tab |
| **Tác nhân** | Sinh viên, Hệ thống |
| **Mô tả ngắn** | Sinh viên vào thi, nhận câu hỏi được xáo trộn theo seed `attempt.ID`, thao tác trên Question Palette, hệ thống tự động lưu bài và phát hiện việc chuyển tab. Kiểm tra quyền làm bài nếu đề thi gán theo lớp học. |
| **Tiền điều kiện** | Sinh viên đã đăng nhập; đề thi đã xuất bản và đang trong khung giờ mở (`StartTime <= Now <= EndTime`); nếu đề thi có `classroom_id != nil`, sinh viên phải là thành viên lớp đó. |
| **Hậu điều kiện** | Lượt thi được tạo hoặc tiếp tục; câu trả lời được lưu lại; nếu vi phạm chuyển tab 3 lần bài thi tự động thu bài. |
| **Luồng sự kiện chính** | 1. Sinh viên xem danh sách đề thi mở (`GET /api/student/exams/available`) và chọn đề thi.<br/>2. Xác nhận vào thi, gửi request `POST /api/student/exams/:id/start` (`{confirmed: true}`).<br/>3. Backend kiểm tra nếu đề thi gán cho một lớp học, sinh viên phải có bản ghi trong `classroom_members`.<br/>4. Backend tạo bản ghi `exam_attempts` mới (nếu chưa có) và tính thời gian còn lại `remaining_seconds` dựa trên server.<br/>5. Backend chuyển danh sách câu hỏi sang DTO `QuestionSafe` (đã bỏ trường `correct_option`).<br/>6. **Xáo trộn câu hỏi**: Dùng `attempt.ID` làm seed ngẫu nhiên để xáo trộn mảng câu hỏi. Thứ tự câu hỏi của mỗi sinh viên là cố định khi tải lại trang.<br/>7. Frontend hiển thị phòng thi 2 cột: Cột trái hiển thị câu hỏi hiện tại, cột phải hiển thị bảng số câu hỏi (Question Palette 1..N).<br/>8. Sinh viên chọn đáp án: Palette đổi sang màu xanh lá; bấm "Đặt cờ": Palette đổi sang màu vàng.<br/>9. Frontend gửi request auto-save (`POST /api/student/attempts/:id/save`) khi chọn đáp án và định kỳ 60 giây.<br/>10. **Phát hiện chuyển tab**: Khi sinh viên rời màn hình thi, frontend bắt sự kiện `visibilitychange` và `window.onblur`, gửi `POST /api/student/attempts/:id/violation`. Backend tăng `violation_count`. Nếu đạt 3 lần, hệ thống tự động thu bài và chấm điểm. |
| **Luồng ngoại lệ** | - **A1. Đề thi chưa mở hoặc đã đóng**: Trả về HTTP 403 Forbidden.<br/>- **A2. Chưa tham gia lớp học phần được gán đề**: Trả về HTTP 403 Forbidden kèm thông báo "Đề thi này chỉ dành cho sinh viên thuộc lớp học phần tương ứng".<br/>- **A3. Sinh viên đã nộp bài trước đó**: Trả về HTTP 400 Bad Request.<br/>- **A4. Vào lại bài thi dở dang (Resume)**: Hệ thống tải lại các đáp án đã lưu trước đó và giữ nguyên thứ tự câu hỏi đã xáo trộn.<br/>- **A5. Hết giờ làm bài**: Khi đồng hồ đếm về 0, hệ thống tự động gọi API nộp bài. |

---

### UC05: Chấm điểm tự động và quản lý điểm số / lượt làm bài

| Thuộc tính | Đặc tả chi tiết |
| :--- | :--- |
| **Mã Use Case** | **UC05** |
| **Tên Use Case** | Chấm điểm tự động và quản lý điểm số / lượt làm bài |
| **Tác nhân** | Sinh viên, Giảng viên, Hệ thống |
| **Mô tả ngắn** | Hệ thống chấm điểm tự động trong database transaction; Giảng viên xem kết quả, sửa điểm kèm lý do, cho sinh viên thi lại và xuất bảng điểm CSV. |
| **Tiền điều kiện** | Bài thi đã nộp hoặc bị hệ thống thu bài. |
| **Hậu điều kiện** | Điểm số được cập nhật; thao tác can thiệp của Giảng viên được ghi vào `audit_logs` và gửi thông báo kèm deep-link đến sinh viên. |
| **Luồng sự kiện chính** | 1. Sinh viên bấm "Nộp bài" hoặc hết giờ: Request `POST /api/student/attempts/:id/submit` được gửi lên.<br/>2. Backend mở transaction, dùng `SELECT ... FOR UPDATE` khóa bản ghi `exam_attempts`.<br/>3. Đối soát các câu trả lời trong `attempt_answers` với đáp án chuẩn trong `questions`, cộng điểm các câu đúng và tính tổng điểm.<br/>4. Cập nhật `score`, `correct_count`, `wrong_count`, đổi `status = 'completed'`, gán `submitted_at = NOW()` và commit transaction.<br/>5. **Giảng viên xem kết quả**: Vào tab "Bảng điểm" xem danh sách điểm số, điểm trung bình, điểm cao nhất, thấp nhất.<br/>6. **Sửa điểm thủ công**: Bấm "Sửa điểm" (`PATCH /api/teacher/attempts/:id/score`), nhập điểm mới và lý do giải trình. Backend cập nhật điểm, ghi log vào `audit_logs` (`action = 'UPDATE_SCORE'`) và tạo thông báo cho sinh viên kèm link `/student/history/:attemptId`.<br/>7. **Cho thi lại (Reset Attempt)**: Khi sinh viên gặp sự cố, giảng viên bấm "Cho thi lại" (`DELETE /api/teacher/attempts/:id`). Backend xóa lượt thi cũ trong transaction, giải phóng unique index, ghi log vào `audit_logs` (`action = 'RESET_ATTEMPT'`) và thông báo cho sinh viên kèm link `/student`.<br/>8. **Xuất bảng điểm CSV**: Bấm "Xuất CSV". Backend tự chấm các bài quá hạn chưa nộp, gắn mã UTF-8 BOM (`\xef\xbb\xbf`) vào đầu file CSV để Excel hiển thị đúng tiếng Việt. |
| **Luồng ngoại lệ** | - **A1. Bấm nộp bài nhiều lần**: Nhờ khóa `FOR UPDATE`, request thứ hai thấy bài thi đã ở trạng thái `completed` và bị từ chối với HTTP 400 Bad Request.<br/>- **A2. Độ trễ mạng khi nộp bài**: Backend áp dụng thời gian ân hạn 5 giây; sau mốc deadline 5 giây sẽ từ chối lưu bài mới và tự chấm điểm dựa trên các đáp án đã lưu trước đó. |

---

### UC06: Xem lịch sử bài thi và quy trình xử lý đơn phúc khảo

| Thuộc tính | Đặc tả chi tiết |
| :--- | :--- |
| **Mã Use Case** | **UC06** |
| **Tên Use Case** | Xem lịch sử bài thi và quy trình xử lý đơn phúc khảo |
| **Tác nhân** | Sinh viên, Giảng viên |
| **Mô tả ngắn** | Sinh viên xem lại các bài thi đã làm, gửi đơn phúc khảo; Giảng viên xem chi tiết đơn, phản hồi, chấp thuận hoặc từ chối phúc khảo. |
| **Tiền điều kiện** | Bài thi đã ở trạng thái `completed`. |
| **Hậu điều kiện** | Đơn phúc khảo cập nhật trạng thái hợp lệ; thông báo điều hướng sâu được gửi hai chiều. |
| **Luồng sự kiện chính** | 1. Sinh viên vào mục "Lịch sử thi" (`GET /api/student/history?page=1&page_size=10`).<br/>2. Xem chi tiết bài làm (`GET /api/student/history/:submissionId`).<br/>3. **Ẩn đáp án khi ca thi chưa kết thúc**: Nếu đề thi vẫn đang trong khung giờ mở (`Now < exam.EndTime`), trường `correct_option` của toàn bộ câu hỏi bị ẩn (`nil`). Chỉ khi ca thi kết thúc (`Now >= exam.EndTime`), sinh viên mới xem được đáp án đúng.<br/>4. Sinh viên bấm "Phúc khảo", nhập tiêu đề và nội dung (`POST /api/student/appeals`). Backend tạo bản ghi `appeals` ở trạng thái `PENDING` và gửi thông báo đến giảng viên kèm link `/teacher/exams/:examId`.<br/>5. Giảng viên vào tab "Phúc khảo" (`GET /api/teacher/exams/:id/appeals`), lọc theo trạng thái (`PENDING`, `REPLIED`, `REJECTED`, `RESOLVED`).<br/>6. Giảng viên xem chi tiết đơn và bài làm của sinh viên (`GET /api/teacher/appeals/:appealId`).<br/>7. Xử lý đơn:<br/>&nbsp;&nbsp;&nbsp;&nbsp;a) **Phản hồi**: Gửi ý kiến (`PATCH /api/teacher/appeals/:appealId/reply`), trạng thái chuyển sang `REPLIED`.<br/>&nbsp;&nbsp;&nbsp;&nbsp;b) **Chấp thuận**: Bấm chấp thuận (`PATCH /api/teacher/appeals/:appealId/resolve`), trạng thái chuyển sang `RESOLVED`.<br/>&nbsp;&nbsp;&nbsp;&nbsp;c) **Từ chối**: Bấm từ chối (`PATCH /api/teacher/appeals/:appealId/reject`), trạng thái chuyển sang `REJECTED`.<br/>8. Thao tác xử lý của giảng viên tự động tạo thông báo gửi đến sinh viên kèm link `/student/history/:submissionId`. |
| **Luồng ngoại lệ** | - **A1. Gửi phúc khảo lần thứ hai**: Mỗi bài thi chỉ được gửi tối đa 1 đơn phúc khảo. Nếu gửi thêm sẽ nhận lỗi HTTP 409 Conflict.<br/>- **A2. Phúc khảo bài thi của người khác (IDOR)**: Backend kiểm tra `submission.UserID == currentUserID`, trả về HTTP 403 Forbidden nếu vi phạm. |

---

### UC07: Hệ thống thông báo nội bộ có điều hướng sâu

| Thuộc tính | Đặc tả chi tiết |
| :--- | :--- |
| **Mã Use Case** | **UC07** |
| **Tên Use Case** | Hệ thống thông báo nội bộ có điều hướng sâu (Deep-link In-App Notifications) |
| **Tác nhân** | Sinh viên, Giảng viên, Hệ thống |
| **Mô tả ngắn** | Tạo và hiển thị thông báo sự kiện giữa Giảng viên và Sinh viên, tích hợp menu thông báo trên header với cơ chế polling 5 giây, hỗ trợ bấm vào để chuyển hướng trực tiếp đến trang liên quan qua `target_url`. |
| **Tiền điều kiện** | Người dùng đã đăng nhập vào hệ thống. |
| **Hậu điều kiện** | Bản ghi thông báo được tạo hoặc chuyển `is_read = true`; số thông báo chưa đọc cập nhật tương ứng; người dùng được điều hướng đến đúng URL mục tiêu. |
| **Luồng sự kiện chính** | 1. Khi có sự kiện (sinh viên gửi phúc khảo, giảng viên phản hồi phúc khảo, sửa điểm, cho thi lại, thêm vào lớp học), hệ thống gọi hàm `CreateNotification(userID, title, message, targetURL)`.<br/>2. Hàm helper dùng `defer recover()` để bắt lỗi nếu có sự cố ghi DB, không làm ảnh hưởng đến transaction của luồng nghiệp vụ chính.<br/>3. Phía Frontend, component `NotificationDropdown` tự động gửi request `GET /api/notifications` định kỳ mỗi 5 giây.<br/>4. Backend trả về 20 thông báo mới nhất kèm số lượng chưa đọc `unread_count`.<br/>5. Nếu `unread_count > 0`, hiển thị số đếm màu đỏ trên header.<br/>6. Bấm vào một thông báo: Gửi request `PATCH /api/notifications/:id/read` để đánh dấu đã đọc, đóng dropdown và gọi `navigate(item.target_url)`.<br/>7. Bấm "Đánh dấu đã đọc tất cả": Gửi request `PATCH /api/notifications/read-all`. |
| **Luồng ngoại lệ** | - **A1. Lỗi khi ghi thông báo**: Hàm `CreateNotification` in log lỗi ra console và tiếp tục luồng chạy, không rollback transaction chính. |

---

### UC08: Nhật ký kiểm toán và bảo mật hệ thống

| Thuộc tính | Đặc tả chi tiết |
| :--- | :--- |
| **Mã Use Case** | **UC08** |
| **Tên Use Case** | Nhật ký kiểm toán (Audit Log) và bảo mật hệ thống |
| **Tác nhân** | Giảng viên, Hệ thống Backend |
| **Mô tả ngắn** | Lưu vết các thao tác can thiệp kết quả thi của Giảng viên, cung cấp danh sách tra cứu lịch sử và áp dụng các tiêu chuẩn an ninh HTTP. |
| **Tiền điều kiện** | Giảng viên đã đăng nhập với vai trò `teacher`. |
| **Hậu điều kiện** | Lịch sử can thiệp được lưu vào `audit_logs`; các request HTTP được kiểm tra bởi middleware bảo mật. |
| **Luồng sự kiện chính** | 1. Khi Giảng viên sửa điểm (`UPDATE_SCORE`) hoặc cho thi lại (`RESET_ATTEMPT`), Backend tự động chèn một bản ghi vào bảng `audit_logs` trong cùng transaction.<br/>2. Bản ghi lưu: ID người thực hiện (`actor_id`), hành động (`action`), ID lượt thi (`target_id`), ghi chú chi tiết (`details`) và thời điểm tạo (`created_at`).<br/>3. Giảng viên vào mục xem nhật ký (`GET /api/teacher/audit-logs`).<br/>4. Backend lấy 100 bản ghi gần nhất, preload thông tin giảng viên (`Actor`) và sắp xếp giảm dần theo thời gian.<br/>5. Hiển thị danh sách nhật ký trên giao diện.<br/>6. Đồng thời, mọi request đều đi qua `SecurityMiddleware`, gắn tiêu đề `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` và giới hạn body tối đa 2MB. |
| **Luồng ngoại lệ** | - **A1. Transaction can thiệp bị lỗi rollback**: Bản ghi audit log cũng bị rollback theo, bảo đảm dữ liệu nhật ký luôn khớp với dữ liệu thực tế. |

---

### UC09: Quản lý hồ sơ cá nhân và danh bạ người dùng

| Thuộc tính | Đặc tả chi tiết |
| :--- | :--- |
| **Mã Use Case** | **UC09** |
| **Tên Use Case** | Quản lý hồ sơ cá nhân và danh bạ người dùng |
| **Tác nhân** | Sinh viên, Giảng viên |
| **Mô tả ngắn** | Người dùng quản lý ảnh đại diện, khoa/bộ môn, mã số SV/GV, tiểu sử và đổi mật khẩu; tra cứu danh bạ toàn trường và phân quyền vai trò người dùng. |
| **Tiền điều kiện** | Người dùng đã đăng nhập vào hệ thống. |
| **Hậu điều kiện** | Thông tin người dùng được cập nhật trong database; ảnh đại diện hiển thị đồng bộ trên thanh điều hướng. |
| **Luồng sự kiện chính** | 1. **Xem hồ sơ**: Người dùng vào mục "Hồ sơ" (`GET /api/profile`), backend trả về toàn bộ thông tin cá nhân.<br/>2. **Cập nhật ảnh đại diện**: Người dùng có thể dán URL ảnh trực tiếp hoặc tải tệp ảnh từ máy tính (ảnh được đọc sang chuỗi Base64 Data URI qua `FileReader`).<br/>3. **Cập nhật thông tin**: Người dùng chỉnh sửa họ tên, khoa/bộ môn, mã số SV/GV, tiểu sử bio và gửi `PUT /api/profile`.<br/>4. **Đổi mật khẩu**: Nhập mật khẩu mới và xác nhận mật khẩu (tối thiểu 6 ký tự). Backend băm Bcrypt và lưu vào `password_hash`.<br/>5. **Tra cứu danh bạ**: Vào mục "Danh bạ" (`GET /api/users/directory?q=...&role=...`), hệ thống tìm kiếm theo tên, email, mã số, khoa và lọc theo vai trò.<br/>6. **Phân quyền người dùng**: Giảng viên có quyền chuyển đổi vai trò của người dùng (`PATCH /api/teacher/users/:id/role`) sang Giảng viên hoặc Sinh viên. |
| **Luồng ngoại lệ** | - **A1. Tự đổi vai trò chính mình**: Giảng viên bị chặn đổi vai trò của chính tài khoản mình (HTTP 400 Bad Request).<br/>- **A2. Mật khẩu mới dưới 6 ký tự hoặc không khớp**: Frontend và Backend từ chối với thông báo lỗi rõ ràng. |

---

### UC10: Quản lý lớp học phần và ghi danh theo mã tham gia

| Thuộc tính | Đặc tả chi tiết |
| :--- | :--- |
| **Mã Use Case** | **UC10** |
| **Tên Use Case** | Quản lý lớp học phần và ghi danh theo mã tham gia |
| **Tác nhân** | Sinh viên, Giảng viên, Hệ thống |
| **Mô tả ngắn** | Giảng viên tạo lớp học phần, cấp phát mã tham gia 6 ký tự, quản lý thành viên; Sinh viên nhập mã lớp để ghi danh tham gia. |
| **Tiền điều kiện** | Người dùng đã đăng nhập vào hệ thống. |
| **Hậu điều kiện** | Bản ghi lớp học phần và quan hệ thành viên được thiết lập; sinh viên được quyền làm các đề thi gán cho lớp đó. |
| **Luồng sự kiện chính** | 1. **Giảng viên tạo lớp**: Bấm "Tạo lớp học mới", nhập tên lớp và mô tả (`POST /api/teacher/classes`). Backend sinh ngẫu nhiên mã tham gia 6 ký tự viết hoa (bảng ký tự an toàn loại trừ 0, O, 1, I) và bảo đảm duy nhất.<br/>2. **Sinh viên ghi danh bằng mã**: Sinh viên bấm "Tham gia lớp học", nhập mã 6 ký tự (`POST /api/student/classes/join`). Backend kiểm tra mã, tạo bản ghi `classroom_members` và gửi thông báo ngầm cho giảng viên.<br/>3. **Giảng viên thêm sinh viên thủ công**: Giảng viên vào chi tiết lớp học (`/classes/:id`), chọn "Thêm sinh viên", nhập email hoặc mã sinh viên (`POST /api/teacher/classes/:id/members`). Backend kiểm tra và tạo thành viên kèm gửi thông báo cho sinh viên.<br/>4. **Giảng viên xóa sinh viên khỏi lớp**: Bấm "Xóa khỏi lớp" (`DELETE /api/teacher/classes/:id/members/:studentId`).<br/>5. **Xem chi tiết lớp học**: Cả Giảng viên và Sinh viên trong lớp đều có thể xem danh sách thành viên và các đề thi được phân bổ cho lớp (`GET /api/classes/:id`). |
| **Luồng ngoại lệ** | - **A1. Nhập sai mã lớp học**: Backend trả về HTTP 404 Not Found "Không tìm thấy lớp học với mã này".<br/>- **A2. Đã tham gia lớp từ trước**: Backend trả về HTTP 409 Conflict "Bạn đã tham gia lớp học này".<br/>- **A3. Sinh viên xem lớp mà mình chưa tham gia**: Backend trả về HTTP 403 Forbidden. |

---

## 4. SƠ ĐỒ LUỒNG HOẠT ĐỘNG (FLOWCHARTS)

### 4.1. Sơ đồ luồng làm bài thi, phát hiện chuyển tab và thu bài tự động

```mermaid
flowchart TD
    Start([Bắt đầu làm bài thi]) --> CheckClass{Đề có gán lớp?}
    CheckClass -- "Có" --> CheckEnroll{Đã trong lớp?}
    CheckEnroll -- "Chưa" --> Forbidden([Báo lỗi HTTP 403: Chưa vào lớp])
    CheckEnroll -- "Đã vào" --> InitExam[Đồng bộ thời gian Server & Tải câu hỏi xáo trộn theo seed]
    CheckClass -- "Không (Công khai)" --> InitExam

    InitExam --> DisplayExam[Hiển thị Phòng thi 2 cột & Question Palette]

    DisplayExam --> EventWait{Sự kiện xảy ra?}

    EventWait -- "Chọn đáp án" --> SaveAnswer[Đổi màu Xanh lá trên Palette]
    SaveAnswer --> AutoSave[Gửi request Auto-save: UPSERT vào DB]
    AutoSave --> CheckTimer

    EventWait -- "Đặt cờ xem lại" --> FlagQuestion[Đổi màu Vàng trên Palette]
    FlagQuestion --> CheckTimer

    EventWait -- "Rời tab / Đổi cửa sổ" --> DetectTab[Frontend bắt sự kiện visibilitychange / blur]
    DetectTab --> Throttle[Áp dụng Throttle 2 giây]
    Throttle --> CallViolationAPI["Gửi POST /api/student/attempts/:id/violation"]
    CallViolationAPI --> DBUpdateViolation["Backend: Khóa FOR UPDATE & Tăng violation_count"]
    
    DBUpdateViolation --> CheckViolation{"violation_count >= 3?"}
    CheckViolation -- "ĐÚNG: Vi phạm lần 3" --> AutoSubmitViolation["Tự động thu bài & Chuyển status='completed'"]
    CheckViolation -- "SAI: Lần 1 hoặc 2" --> ShowWarningModal["Hiển thị Modal cảnh báo & Cập nhật số lần vi phạm"]
    ShowWarningModal --> CheckTimer

    CheckTimer{"Kiểm tra thời gian"} -- "Còn thời gian" --> EventWait
    CheckTimer -- "Hết giờ (remaining_seconds <= 0)" --> AutoSubmitTimeout["Tự động thu bài do hết giờ: status='completed'"]

    EventWait -- "Bấm Nộp bài" --> ConfirmSubmit{Xác nhận nộp bài?}
    ConfirmSubmit -- "Hủy" --> EventWait
    ConfirmSubmit -- "Đồng ý" --> ManualSubmit["Gửi POST /api/student/attempts/:id/submit"]

    ManualSubmit --> GradeTx["Mở DB Transaction: Khóa FOR UPDATE & Chấm điểm"]
    AutoSubmitViolation --> GradeTx
    AutoSubmitTimeout --> GradeTx

    GradeTx --> CalcScore["So sánh đáp án, tính tổng điểm & Ghi nhận kết quả"]
    CalcScore --> CommitTx["Commit Transaction & Chuyển status='completed'"]
    CommitTx --> RedirectResult[Chuyển sang trang kết quả thi]
    RedirectResult --> End([Kết thúc ca thi])
```

---

### 4.2. Sơ đồ vòng đời và quy trình xử lý đơn phúc khảo

```mermaid
flowchart TD
    SubmitExam([Sinh viên đã nộp bài]) --> CheckScore[Xem kết quả thi tại trang Lịch sử]
    CheckScore --> DisagreeScore{Có thắc mắc về điểm?}

    DisagreeScore -- "Không" --> AcceptResult([Chấp nhận kết quả])
    DisagreeScore -- "Có" --> CreateAppeal["Sinh viên điền tiêu đề & nội dung phúc khảo"]
    CreateAppeal --> SendAppealAPI["Gửi POST /api/student/appeals"]

    SendAppealAPI --> ValidateAppeal{"Kiểm tra hợp lệ: Đúng chủ sở hữu và chưa gửi đơn?"}
    ValidateAppeal -- "Không hợp lệ (Đã có đơn / IDOR)" --> RejectCreate[Báo lỗi HTTP 409 hoặc 403]
    
    ValidateAppeal -- "Hợp lệ" --> SavePending["Lưu bản ghi appeals: status = 'PENDING'"]
    SavePending --> NotifyTeacher["Hệ thống gửi thông báo kèm deep-link đến Giảng viên"]

    NotifyTeacher --> TeacherReview[Giảng viên mở danh sách đơn phúc khảo của đề thi]
    TeacherReview --> TeacherAction{"Quyết định của Giảng viên"}

    TeacherAction -- "Phản hồi ý kiến" --> ReplyAppeal["Gửi phản hồi: status = 'REPLIED'"]
    ReplyAppeal --> NotifyStudent1["Thông báo Sinh viên: Đã có phản hồi"]
    NotifyStudent1 --> TeacherReview

    TeacherAction -- "Từ chối phúc khảo" --> RejectAppeal["Từ chối: status = 'REJECTED'"]
    RejectAppeal --> NotifyStudent2["Thông báo Sinh viên: Đơn bị từ chối"]
    NotifyStudent2 --> AppealClosed([Đóng đơn phúc khảo])

    TeacherAction -- "Chấp thuận phúc khảo" --> ResolveAction["Giảng viên sửa điểm bài thi: UPDATE_SCORE"]
    ResolveAction --> WriteAuditLog["Lưu lý do vào bảng audit_logs"]
    WriteAuditLog --> ResolveAppeal["Chuyển trạng thái: status = 'RESOLVED'"]
    ResolveAppeal --> NotifyStudent3["Thông báo Sinh viên: Phúc khảo thành công & Điểm mới"]
    NotifyStudent3 --> AppealClosed
```

---

## 5. SƠ ĐỒ TUẦN TỰ HỆ THỐNG (SEQUENCE DIAGRAMS)

### 5.1. Sequence 1: Luồng thi trực tuyến, trộn câu/đáp án, tự động lưu & chống gian lận

```mermaid
sequenceDiagram
    autonumber
    actor Student as Sinh viên
    participant SPA as Student SPA (ExamTakingPage & examShuffle)
    participant API as API / Gin (Router & Middleware)
    participant Svc as ExamTakingService
    participant DB as PostgreSQL

    Note over Student, DB: GIAI ĐOẠN 1: VÀO PHÒNG THI, TRỘN CÂU HỎI & TRỘN ĐÁP ÁN A/B/C/D
    Student->>SPA: Xác nhận vào phòng thi
    SPA->>API: POST /api/student/exams/:id/start ({confirmed: true})
    API->>Svc: Auth + Role='student' -> StartExam(studentID, examID)
    Svc->>DB: Tx StartAttemptAtomic (Kiểm tra published, StartTime..EndTime, lớp học, ON CONFLICT DO NOTHING)
    DB-->>Svc: Trả về attempt (id làm seed) & danh sách questions
    Svc->>Svc: Xáo trộn thứ tự câu hỏi theo seed = attempt.ID & lọc sang QuestionSafe (ẩn correct_option)
    Svc-->>API: HTTP 200 (attempt, questions, saved_answers, remaining_seconds)
    API-->>SPA: JSON + Header X-Server-Time (đồng bộ đồng hồ server)
    SPA->>SPA: examShuffle.js xáo trộn phương án A/B/C/D theo seed(attempt.ID, question.id) & hiển thị phòng thi

    Note over Student, DB: GIAI ĐOẠN 2: AUTO-SAVE UPSERT & HÀNG ĐỢI OFFLINE LOCALSTORAGE
    Student->>SPA: Chọn phương án hiển thị trên giao diện
    SPA->>SPA: Ánh xạ ngược về đáp án gốc (A/B/C/D) & lưu cache localStorage
    alt Trực tuyến (Online)
        SPA->>API: POST /api/student/attempts/:id/save ({answers})
        API->>Svc: SaveAnswers(studentID, attemptID, req)
        Svc->>DB: Tx SaveAnswersAtomic (Kiểm tra deadline + grace period, UPSERT attempt_answers ON CONFLICT DO UPDATE)
        DB-->>Svc: OK
        Svc-->>SPA: HTTP 200 (Đã lưu tự động)
    else Mất mạng / Lỗi kết nối (Offline Queue)
        SPA->>SPA: Giữ đáp án trong hàng đợi dirtyAnswers & hiện banner cảnh báo mất kết nối
        SPA->>API: Khi sự kiện online kích hoạt -> tự động gửi lại batch saveAnswers
        API->>DB: UPSERT attempt_answers đồng bộ lên server
        DB-->>SPA: HTTP 200 (Đã đồng bộ lại thành công)
    end

    Note over Student, DB: GIAI ĐOẠN 3: GIÁM SÁT CHUYỂN TAB (3 LẦN TỰ ĐỘNG THU BÀI)
    Student->>SPA: Rời tab / Mất focus (visibilitychange / blur, throttle)
    SPA->>API: POST /api/student/attempts/:id/violation ({reason})
    API->>Svc: RecordViolation(studentID, attemptID)
    Svc->>DB: Tx RecordViolationAtomic (WHERE status='in_progress', violation_count + 1)
    alt violation_count < 3
        DB-->>Svc: violation_count = 1 hoặc 2, auto_submitted = false
        Svc-->>SPA: HTTP 200 -> Hiển thị Modal cảnh báo vi phạm
    else violation_count >= 3
        Svc->>DB: Chấm điểm tự động + status='completed' + Ghi AuditLog CHEATING_VIOLATION_AUTO_SUBMIT
        DB-->>Svc: auto_submitted = true
        Svc-->>SPA: HTTP 200 -> Khóa bài & chuyển sang trang Kết quả
    end

    Note over Student, DB: GIAI ĐOẠN 4: NỘP BÀI & CHẤM ĐIỂM NGUYÊN TỬ
    Student->>SPA: Bấm Xác nhận nộp bài (hoặc hết giờ)
    SPA->>API: POST /api/student/attempts/:id/submit ({answers})
    API->>Svc: SubmitExam(studentID, attemptID, req)
    Svc->>DB: Tx SubmitAttemptAtomic (Claim status in_progress -> completed / FOR UPDATE)
    Svc->>DB: Lưu đáp án cuối (nếu trong ân hạn), chấm điểm từ questions & ghi AuditLog STUDENT_SUBMIT_EXAM
    DB-->>Svc: Commit Transaction
    Svc-->>SPA: HTTP 200 (attempt hoàn thành, score, correct_count, wrong_count)
    SPA->>SPA: Xóa cache localStorage & chuyển sang /student/attempts/:id/result
```

---

### 5.2. Sequence 2: Vòng đời đề thi, khóa bảo vệ 409 & tái sử dụng

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as Giảng viên (Teacher SPA)
    participant API as API / Gin
    participant Svc as ExamService
    participant DB as PostgreSQL

    Note over Teacher, DB: BƯỚC 1: SOẠN THẢO (DRAFT) & XUẤT BẢN (PUBLISH)
    Teacher->>API: POST /api/teacher/exams (tạo đề mới)
    API->>Svc: CreateExam -> sinh exam_code ngẫu nhiên
    Svc->>DB: INSERT INTO exams (status='draft')
    DB-->>Teacher: HTTP 201 (exam draft)

    Teacher->>API: POST /api/teacher/exams/:id/questions/bulk (hoặc thêm lẻ)
    API->>Svc: AddQuestions -> kiểm tra exam.status == 'draft'
    Svc->>DB: INSERT INTO questions
    DB-->>Teacher: HTTP 201

    Teacher->>API: PATCH /api/teacher/exams/:id/publish
    API->>Svc: PublishExam
    Svc->>DB: Tx PublishExamAtomic (lock classroom FOR SHARE -> lock exam FOR UPDATE)
    alt end_time <= now hoặc chưa có câu hỏi
        DB-->>Teacher: HTTP 422 (EXAM_END_TIME_IN_PAST hoặc EXAM_NO_QUESTIONS)
    else Hợp lệ (end_time > now và count(questions) > 0)
        Svc->>DB: UPDATE exams SET status='published', published_at=NOW()
        DB-->>Teacher: HTTP 200 (published)
    end

    Note over Teacher, DB: BƯỚC 2: KHÓA BẢO VỆ 409 KHI ĐANG THI / ĐÃ CÓ LƯỢT / ĐÃ KẾT THÚC
    Teacher->>API: PUT /api/teacher/exams/:id (hoặc sửa câu hỏi / xóa đề)
    API->>Svc: UpdateExam / DeleteExam / UpdateQuestion
    Svc->>DB: Tx lockForUpdate(exam) & kiểm tra attemptCount / trạng thái thời gian
    alt Đã có sinh viên làm bài (attemptCount > 0)
        DB-->>Teacher: HTTP 409 (EXAM_HAS_ATTEMPTS_LOCKED)
    else Đề đang diễn ra (start_time <= now <= end_time)
        DB-->>Teacher: HTTP 409 (EXAM_IN_PROGRESS_LOCKED)
    else Đề đã kết thúc (now > end_time)
        DB-->>Teacher: HTTP 409 (EXAM_ENDED_LOCKED)
    else Thao tác câu hỏi trên đề không phải draft
        DB-->>Teacher: HTTP 409 (EXAM_NOT_DRAFT)
    end

    Note over Teacher, DB: BƯỚC 3: TÁI SỬ DỤNG ĐỀ (CLONE EXAM) & SAO CHÉP TỪ NGÂN HÀNG CÂU HỎI
    Teacher->>API: POST /api/teacher/exams/:id/clone
    API->>Svc: CloneExam (tạo tiêu đề bản sao & gợi ý khung giờ tương lai)
    Svc->>DB: Tx CloneExamAtomic (INSERT exam draft mới + sao chép toàn bộ questions + AuditLog CLONE_EXAM)
    DB-->>Teacher: HTTP 201 (Đề draft mới sẵn sàng chỉnh sửa)

    Teacher->>API: POST /api/teacher/exams/:newId/questions/copy ({bank_item_ids, source_question_ids})
    API->>Svc: CopyQuestionsToExam
    Svc->>DB: Tx CopyQuestionsToExamIfDraft (Lấy từ question_bank_items / questions của GV -> INSERT vào đề mới + AuditLog COPY_QUESTIONS)
    DB-->>Teacher: HTTP 201 (Đã nạp câu hỏi tái sử dụng vào đề draft)
```

---

### 5.3. Sequence 3: Giảng viên tạo lớp học và sinh viên ghi danh bằng mã

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as Giảng viên
    actor Student as Sinh viên
    participant Handler as User & Class Handler (Go)
    participant DB as Database (SQLite / PostgreSQL)

    Note over Teacher, DB: GIẢNG VIÊN TẠO LỚP HỌC PHẦN
    Teacher->>Handler: POST /api/teacher/classes ({name: "Lập trình Go", description: "K18"})
    Handler->>Handler: Sinh mã lớp ngẫu nhiên 6 ký tự viết hoa duy nhất (VD: K8M2P4)
    Handler->>DB: INSERT INTO classrooms (name, code='K8M2P4', teacher_id)
    DB-->>Handler: Tạo thành công class.id = 1
    Handler-->>Teacher: HTTP 201 Created (class)

    Note over Student, DB: SINH VIÊN NHẬP MÃ THAM GIA LỚP
    Student->>Handler: POST /api/student/classes/join ({code: "K8M2P4"})
    Handler->>DB: SELECT * FROM classrooms WHERE code = 'K8M2P4'
    DB-->>Handler: Tìm thấy classroom
    Handler->>DB: Kiểm tra trùng lặp trong classroom_members
    Handler->>DB: INSERT INTO classroom_members (classroom_id=1, student_id=2, joined_at=NOW())
    Handler->>Handler: Gửi thông báo ngầm cho Giảng viên kèm target_url='/classes/1'
    Handler->>DB: INSERT INTO notifications (user_id=teacher_id, title="Thành viên mới tham gia lớp", target_url="/classes/1")
    Handler-->>Student: HTTP 200 OK (Tham gia lớp thành công)
```

---

### 5.4. Sequence 4: Quy trình phúc khảo bài thi và gửi thông báo điều hướng sâu

```mermaid
sequenceDiagram
    autonumber
    actor Student as Sinh viên
    actor Teacher as Giảng viên
    participant Handler as Appeals & Notification Handler
    participant DB as Database (SQLite / PostgreSQL)

    Note over Student, Teacher: BƯỚC 1: SINH VIÊN GỬI ĐƠN PHÚC KHẢO
    Student->>Handler: POST /api/student/appeals ({submissionId: 10, title: "Phúc khảo câu 4", content: "..."})
    Handler->>DB: Kiểm tra: bài thi của sinh viên & status='completed'
    Handler->>DB: Kiểm tra: chưa có đơn phúc khảo cho bài thi này
    Handler->>DB: INSERT INTO appeals (status='PENDING', student_id, teacher_id, ...)
    Handler->>Handler: Tạo thông báo kèm target_url='/teacher/exams/1'
    Handler->>DB: INSERT INTO notifications (user_id=teacher_id, title="Khiếu nại / Phúc khảo mới từ sinh viên", target_url="/teacher/exams/1")
    Handler-->>Student: HTTP 201 Created (appeal)

    Note over Student, Teacher: BƯỚC 2: GIẢNG VIÊN NHẬN THÔNG BÁO & BẤM ĐIỀU HƯỚNG
    Teacher->>Handler: GET /api/notifications (Polling 5s)
    Handler->>DB: SELECT * FROM notifications WHERE user_id = teacher_id
    DB-->>Handler: Trả về danh sách và unread_count
    Handler-->>Teacher: HTTP 200 (unread_count: 1, notifications: [...])
    Teacher->>Teacher: Bấm vào thông báo -> Frontend điều hướng tới target_url
    Teacher->>Handler: PATCH /api/notifications/1/read
    Teacher->>Handler: PATCH /api/teacher/appeals/1/resolve ({response: "Đã cộng điểm câu 4"})
    Handler->>DB: Transaction: UPDATE appeals SET status='RESOLVED', teacher_response=...
    Handler->>Handler: Tạo thông báo kèm target_url='/student/history/10'
    Handler->>DB: INSERT INTO notifications (user_id=student_id, title="Đơn phúc khảo đã được giải quyết", target_url="/student/history/10")
    DB-->>Handler: Commit Transaction
    Handler-->>Teacher: HTTP 200 OK (status: 'RESOLVED')
```

---

### 5.5. Sequence 5: Giảng viên sửa điểm / cho thi lại và ghi nhật ký kiểm toán

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as Giảng viên (Browser)
    participant Sec as Security Middleware
    participant Auth as Auth Middleware (JWT)
    participant Handler as Teacher CRUD Handler
    participant DB as Database (SQLite / PostgreSQL)

    Note over Teacher, DB: TRƯỜNG HỢP A: SỬA ĐIỂM BÀI THI
    Teacher->>Sec: PATCH /api/teacher/attempts/10/score ({score: 9.00, teacher_note: "Cộng điểm câu 4"})
    Sec->>Auth: Xác thực Role='teacher'
    Auth->>Handler: Chuyển tiếp request
    Handler->>DB: Transaction: Khóa SELECT ... FOR UPDATE trên exam_attempts id=10
    Handler->>Handler: Ghi nhận điểm cũ (8.50) và điểm mới (9.00)
    Handler->>DB: UPDATE exam_attempts SET score = 9.00, teacher_note = 'Cộng điểm câu 4'
    Handler->>DB: INSERT INTO audit_logs (actor_id=teacher_id, action='UPDATE_SCORE', target_id=10, details="Cập nhật điểm từ 8.50 thành 9.00")
    Handler->>Handler: Gọi CreateNotification kèm target_url='/student/history/10'
    Handler->>DB: INSERT INTO notifications (user_id=student_id, target_url="/student/history/10")
    DB-->>Handler: Commit Transaction
    Handler-->>Teacher: HTTP 200 OK (Cập nhật điểm thành công)

    Note over Teacher, DB: TRƯỜNG HỢP B: CHO SINH VIÊN THI LẠI (RESET ATTEMPT)
    Teacher->>Sec: DELETE /api/teacher/attempts/10
    Sec->>Auth: Xác thực Role='teacher'
    Auth->>Handler: Chuyển tiếp request
    Handler->>DB: Transaction: Kiểm tra đề thuộc quyền quản lý của teacher_id
    Handler->>DB: DELETE FROM attempt_answers WHERE attempt_id = 10
    Handler->>DB: DELETE FROM exam_attempts WHERE id = 10 (Giải phóng Unique Index)
    Handler->>DB: INSERT INTO audit_logs (actor_id=teacher_id, action='RESET_ATTEMPT', target_id=10, details="Cho phép sinh viên thi lại")
    Handler->>Handler: Gọi CreateNotification kèm target_url='/student'
    Handler->>DB: INSERT INTO notifications (user_id=student_id, target_url="/student")
    DB-->>Handler: Commit Transaction
    Handler-->>Teacher: HTTP 200 OK (Đã reset lượt thi thành công)
```

---

## 6. ĐẶC TẢ API VÀ CÁC BIỆN PHÁP BẢO MẬT

### 6.1. Danh mục API Endpoints

Các request yêu cầu xác thực cần gửi kèm Header:  
`Authorization: Bearer <jwt_token>`

#### A. Nhóm xác thực, Media và hệ thống
| Method | Endpoint | Quyền hạn | Tham số / Body | Mã HTTP | Mô tả chức năng |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET`/`HEAD` | `/health` | Public | Không | `200` | Kiểm tra trạng thái hoạt động của server |
| `GET` | `/api/media/:filename` | Public | Path: `filename` | `200`, `206`, `400`, `404` | Phục vụ ảnh / âm thanh câu hỏi (hỗ trợ HTTP Range cho audio) |
| `POST` | `/api/auth/register` | Public | `{full_name, email, password}` | `201`, `400`, `409` | Đăng ký tài khoản sinh viên mới |
| `POST` | `/api/auth/login` | Public | `{email, password}` | `200`, `400`, `401`, `429` | Đăng nhập hệ thống (Rate limit theo cặp `(IP, email)`) |

#### B. Nhóm Hồ sơ cá nhân và Danh bạ người dùng
| Method | Endpoint | Quyền hạn | Tham số / Body | Mã HTTP | Mô tả chức năng |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/profile` | Auth | Không | `200`, `401`, `404` | Xem thông tin hồ sơ cá nhân của người dùng |
| `PUT` | `/api/profile` | Auth | `{full_name, avatar_url, bio, department, major, cohort, student_code, password?}` | `200`, `400`, `401` | Cập nhật hồ sơ cá nhân và đổi mật khẩu |
| `POST` | `/api/profile/revoke-sessions` | Auth | Không | `200`, `401` | Thu hồi toàn bộ phiên đăng nhập trên mọi thiết bị |
| `GET` | `/api/users/directory` | Auth | Query: `q`, `role`, `department`, `major`, `cohort`, `page`, `page_size` | `200`, `401` | Tra cứu danh bạ người dùng toàn hệ thống |
| `PATCH`| `/api/teacher/users/:id/role` | Admin | `{role: 'teacher' | 'student'}` | `200`, `400`, `403`, `404`, `409` | Giảng viên quản trị (`is_admin`) chuyển đổi vai trò |

#### C. Nhóm Lớp học phần, Ghi danh & Thông báo lớp (`Classrooms`)
| Method | Endpoint | Quyền hạn | Tham số / Body | Mã HTTP | Mô tả chức năng |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/classes` | Auth | Query: `page`, `page_size` | `200`, `401` | Danh sách lớp học (GV: lớp sở hữu; SV: lớp đã tham gia/chờ duyệt) |
| `GET` | `/api/classes/:id` | Auth | Không | `200`, `403`, `404` | Chi tiết lớp học (thành viên, đề thi, thông báo lớp) |
| `GET` | `/api/classes/:id/announcements` | Auth | Không | `200`, `403`, `404` | Danh sách thông báo một chiều của lớp |
| `GET` | `/api/classes/:id/announcements/:announcementId/download` | Auth | Không | `200`, `403`, `404` | Tải tệp đính kèm thông báo lớp (chỉ GV lớp hoặc SV `approved`) |
| `POST` | `/api/teacher/classes` | Teacher | `{name, description, is_enrollment_locked?, require_approval?}` | `201`, `400`, `403` | Tạo lớp học phần mới (sinh mã 6 ký tự) |
| `PUT` | `/api/teacher/classes/:id` | Teacher | `{name?, description?, is_enrollment_locked?, require_approval?}` | `200`, `400`, `403`, `404` | Cập nhật thông tin và chế độ ghi danh lớp |
| `POST` | `/api/teacher/classes/:id/rotate-code` | Teacher | Không | `200`, `403`, `404` | Tạo mã tham gia lớp 6 ký tự mới |
| `DELETE`| `/api/teacher/classes/:id` | Teacher | Không | `200`, `403`, `404`, `409` | Xóa lớp học phần (chặn `409` nếu còn đề công bố / lượt thi) |
| `POST` | `/api/teacher/classes/:id/members` | Teacher | `{student_id?, email?, student_code?}` | `201`, `400`, `404`, `409` | Thêm sinh viên trực tiếp vào lớp học phần |
| `POST` | `/api/teacher/classes/:id/members/approve-all` | Teacher | Không | `200`, `404` | Duyệt toàn bộ sinh viên đang chờ (`pending -> approved`) |
| `PATCH`| `/api/teacher/classes/:id/members/:studentId/approve` | Teacher | Không | `200`, `404` | Duyệt một sinh viên đang chờ vào lớp |
| `DELETE`| `/api/teacher/classes/:id/members/:studentId/reject` | Teacher | Không | `200`, `404` | Từ chối yêu cầu tham gia lớp của sinh viên |
| `DELETE`| `/api/teacher/classes/:id/members/:studentId` | Teacher | Không | `200`, `403`, `404` | Xóa sinh viên khỏi lớp học phần |
| `POST` | `/api/teacher/classes/:id/announcements` | Teacher | `{title, content, attachment_url?, attachment_file_*, is_pinned?}` | `201`, `400`, `404` | Đăng thông báo lớp kèm tệp đính kèm / link YouTube |
| `PUT` | `/api/teacher/classes/:id/announcements/:announcementId` | Teacher | `{title?, content?, attachment_*, is_pinned?}` | `200`, `400`, `404` | Chỉnh sửa thông báo lớp |
| `DELETE`| `/api/teacher/classes/:id/announcements/:announcementId` | Teacher | Không | `200`, `404` | Xóa thông báo lớp |
| `GET` | `/api/teacher/classes/:id/gradebook` | Teacher | Không | `200`, `403`, `404` | Lấy sổ điểm tổng hợp lớp học phần |
| `POST` | `/api/student/classes/join` | Student | `{code: "ABCXYZ"}` | `200`, `400`, `403`, `404`, `409` | Sinh viên ghi danh vào lớp bằng mã 6 ký tự |

#### D. Nhóm Giảng viên (Đề thi, Upload, Kho câu hỏi, Chia sẻ cùng Khoa, Điểm số & Sinh viên)
| Method | Endpoint | Quyền hạn | Tham số / Body | Mã HTTP | Mô tả chức năng |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/teacher/uploads` | Teacher | `multipart/form-data` (`purpose`, `file`) | `201`, `400`, `413` | Tải tệp ảnh/âm thanh câu hỏi hoặc tài liệu đính kèm lớp |
| `GET` | `/api/teacher/exams` | Teacher | Query: `scope=mine\|department`, `page`, `page_size` | `200` | Danh sách đề của tôi hoặc mẫu đề chia sẻ cùng Khoa |
| `POST` | `/api/teacher/exams` | Teacher | `{title, description, duration, start_time, end_time, classroom_id?, shuffle_questions?, access_password?}` | `201`, `400` | Tạo đề thi mới (trạng thái `draft`, sinh mã `exam_code`) |
| `GET` | `/api/teacher/exams/:id` | Teacher | Không | `200`, `404` | Chi tiết đề thi và danh sách câu hỏi (hỗ trợ xem chỉ đọc mẫu đề chia sẻ cùng Khoa) |
| `POST` | `/api/teacher/exams/:id/clone` | Teacher | `{title?, description?, duration?, start_time?, end_time?, classroom_id?, shuffle_questions?}` | `201`, `400`, `404` | Nhân bản đề của mình hoặc đề chia sẻ cùng Khoa sang bản nháp mới (`CLONE_EXAM`) |
| `PUT` | `/api/teacher/exams/:id` | Teacher | `{title?, description?, duration?, start_time?, end_time?, status?, classroom_id?, shuffle_questions?, access_password?}` | `200`, `400`, `404`, `409` | Sửa thông tin đề thi (khóa `409` khi đang thi / đã có lượt / đã kết thúc) |
| `PATCH`| `/api/teacher/exams/:id/share` | Teacher | `{is_shared: true\|false}` | `200`, `400`, `404` | Bật/tắt chia sẻ mẫu đề cho giảng viên cùng Khoa |
| `DELETE`| `/api/teacher/exams/:id` | Teacher | Không | `200`, `404`, `409` | Xóa đề thi kèm dữ liệu liên quan (chặn `409` khi đang thi / đã có lượt) |
| `POST` | `/api/teacher/exams/:id/questions` | Teacher | `{questions: [...]}` | `201`, `400`, `409` | Thêm câu hỏi (`single`/`multiple`/`true_false`/media/explanation) vào đề nháp |
| `POST` | `/api/teacher/exams/:id/questions/bulk` | Teacher | `{questions: [...]}` | `201`, `400`, `409` | Nhập nhanh câu hỏi hàng loạt trong một transaction |
| `POST` | `/api/teacher/exams/:id/questions/copy` | Teacher | `{source_question_ids?, bank_item_ids?}` | `201`, `400`, `404`, `409` | Sao chép câu hỏi từ Kho cá nhân / Kho chung cùng Khoa / đề khác (`COPY_QUESTIONS`) |
| `POST` | `/api/teacher/exams/:id/questions/random-draw` | Teacher | `{category?, easy_count, medium_count, hard_count, scope?}` | `201`, `400`, `404`, `409` | Rút ngẫu nhiên câu hỏi từ Kho theo ma trận độ khó |
| `POST` | `/api/teacher/exams/:id/questions/save-to-bank` | Teacher | `{question_ids?, category?, difficulty?}` | `201`, `400`, `404` | Lưu câu hỏi của đề vào Kho câu hỏi cá nhân |
| `GET` | `/api/teacher/questions` | Teacher | Query: `q`, `exam_id`, `exclude_exam_id`, `page`, `page_size` | `200` | Danh sách câu hỏi từ các đề của giảng viên để tái sử dụng |
| `PUT` | `/api/teacher/questions/:id` | Teacher | `{question_type?, prompt, option_a..d, correct_option, explanation?, media_*, points}` | `200`, `400`, `404`, `409` | Sửa câu hỏi khi đề còn ở trạng thái `draft` |
| `DELETE`| `/api/teacher/questions/:question_id`| Teacher | Không | `200`, `400`, `403`, `404`, `409`| Xóa câu hỏi khỏi đề nháp |
| `GET` | `/api/teacher/question-bank` | Teacher | Query: `q`, `category`, `difficulty`, `scope=mine\|department`, `page`, `page_size` | `200` | Danh sách Kho câu hỏi cá nhân hoặc Kho chung cùng Khoa |
| `POST` | `/api/teacher/question-bank` | Teacher | `{category?, difficulty?, question_type?, prompt, option_a..d, correct_option, explanation?, media_*, points, is_shared?}` | `201`, `400` | Tạo câu hỏi mới trong Kho câu hỏi |
| `POST` | `/api/teacher/question-bank/bulk` | Teacher | `{items: [...]}` | `201`, `400` | Nhập hàng loạt câu hỏi vào Kho câu hỏi |
| `PUT` | `/api/teacher/question-bank/:id` | Teacher | `{category?, difficulty?, question_type?, prompt, ...}` | `200`, `400`, `404` | Cập nhật câu hỏi trong Kho cá nhân |
| `PATCH`| `/api/teacher/question-bank/:id/share` | Teacher | `{is_shared: true\|false}` | `200`, `400`, `404` | Bật/tắt chia sẻ câu hỏi Kho cho giảng viên cùng Khoa |
| `DELETE`| `/api/teacher/question-bank/:id` | Teacher | Không | `200`, `404` | Xóa câu hỏi khỏi Kho cá nhân |
| `PATCH`| `/api/teacher/exams/:id/publish` | Teacher | Không | `200`, `404`, `422` | Xuất bản đề thi (tự động lưu câu mới vào Kho cá nhân) |
| `GET` | `/api/teacher/exams/:id/results` | Teacher | Không | `200`, `404` | Kết quả thi, thống kê điểm và **Item Analysis** từng câu hỏi |
| `GET` | `/api/teacher/exams/:id/results/export` | Teacher | Không | `200`, `404` | Xuất bảng điểm CSV có tiền tố UTF-8 BOM cho Excel |
| `GET` | `/api/teacher/attempts/:id` | Teacher | Không | `200`, `404` | Xem chi tiết từng câu trả lời của một lượt thi |
| `PATCH`| `/api/teacher/attempts/:id/score`| Teacher | `{score, teacher_note}` | `200`, `400`, `404`, `409`, `422` | Sửa điểm thi, ghi chú lý do và lưu audit log |
| `DELETE`| `/api/teacher/attempts/:id` | Teacher | Không | `200`, `404` | Xóa lượt thi cho sinh viên thi lại và lưu audit log |
| `GET` | `/api/teacher/audit-logs` | Teacher | Không | `200` | Xem danh sách nhật ký kiểm toán (sửa điểm, reset lượt thi) |
| `GET` | `/api/teacher/students` | Teacher | Query: `?q=search_term` | `200` | Danh sách sinh viên, thống kê số bài đã thi |
| `POST` | `/api/teacher/students` | Teacher | `{full_name, email, password}` | `201`, `400`, `409` | Thêm tài khoản sinh viên mới |
| `PUT` | `/api/teacher/students/:id` | Teacher | `{full_name, email, password?}` | `200`, `400`, `404`, `409` | Sửa thông tin sinh viên hoặc đặt lại mật khẩu |
| `DELETE`| `/api/teacher/students/:id` | Teacher | Không | `200`, `404` | Xóa tài khoản sinh viên kèm dữ liệu làm bài |
| `GET` | `/api/teacher/exams/:id/appeals`| Teacher | Query: `page`, `page_size`, `status`, `q` | `200`, `404` | Danh sách đơn phúc khảo của đề thi (phân trang) |
| `GET` | `/api/teacher/appeals/:appealId` | Teacher | Không | `200`, `404` | Chi tiết đơn phúc khảo và bài làm của sinh viên |
| `PATCH`| `/api/teacher/appeals/:appealId/reply` | Teacher | `{response}` | `200`, `400`, `404`, `409`| Gửi phản hồi cho đơn phúc khảo |
| `PATCH`| `/api/teacher/appeals/:appealId/reject`| Teacher | `{response}` (tùy chọn) | `200`, `404`, `409` | Từ chối đơn phúc khảo |
| `PATCH`| `/api/teacher/appeals/:appealId/resolve`| Teacher | `{response}` (tùy chọn) | `200`, `404`, `409` | Chấp thuận đơn phúc khảo |

#### E. Nhóm Sinh viên (Phòng thi & Lịch sử)
| Method | Endpoint | Quyền hạn | Tham số / Body | Mã HTTP | Mô tả chức năng |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/student/exams/available` | Student | Không | `200` | Danh sách bài thi đang mở (lọc theo lớp học phần ghi danh) |
| `GET` | `/api/student/exams/lookup` | Student | Query: `?code=XYZ` | `200`, `400`, `404`, `429` | Tìm kiếm đề thi theo mã đề (Rate limit 15 req/phút/IP) |
| `GET` | `/api/student/attempts` | Student | Không | `200` | Danh sách các lượt thi gần đây |
| `GET` | `/api/student/history` | Student | Query: `page`, `page_size`, `q`, `appeal_status` | `200` | Danh sách lịch sử các bài thi đã làm |
| `GET` | `/api/student/history/:submissionId` | Student | Không | `200`, `404` | Chi tiết bài thi đã nộp (Đáp án đúng chỉ hiện khi đề thi đã kết thúc) |
| `POST` | `/api/student/appeals` | Student | `{submissionId, title, content}` | `201`, `400`, `404`, `409` | Gửi đơn phúc khảo kết quả thi |
| `POST` | `/api/student/exams/:id/start` | Student | `{confirmed: true}` | `200`, `400`, `403`, `404` | Vào phòng thi hoặc làm tiếp (Trả về câu hỏi xáo trộn theo seed) |
| `POST` | `/api/student/attempts/:id/violation`| Student | `{reason}` (tùy chọn) | `200`, `400`, `404` | Ghi nhận vi phạm chuyển tab; tự nộp bài khi đạt 3 lần |
| `POST` | `/api/student/attempts/:id/save` | Student | `{answers: [{question_id, chosen_option}]}` | `200`, `400`, `409` | Tự động lưu bài làm (Atomic UPSERT) |
| `POST` | `/api/student/attempts/:id/submit` | Student | `{answers: [...]}` (tùy chọn) | `200`, `400`, `404` | Nộp bài thi và chấm điểm tự động |
| `GET` | `/api/student/attempts/:id/result` | Student | Không | `200`, `400`, `404` | Xem điểm số và kết quả bài làm sau khi nộp |

#### F. Nhóm Thông báo nội bộ và Lịch thi
| Method | Endpoint | Quyền hạn | Tham số / Body | Mã HTTP | Mô tả chức năng |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/exams/schedule` | Auth | Không | `200`, `401` | Lấy thời khóa biểu lịch thi chia 3 nhóm (đang mở, sắp diễn ra, đã kết thúc) kèm đồng hồ đếm ngược |
| `GET` | `/api/notifications` | Auth | Không | `200` | Lấy 20 thông báo mới nhất kèm số lượng chưa đọc |
| `PATCH`| `/api/notifications/:id/read` | Auth | Không | `200`, `404` | Đánh dấu một thông báo là đã đọc |
| `PATCH`| `/api/notifications/read-all` | Auth | Không | `200` | Đánh dấu toàn bộ thông báo là đã đọc |
| `DELETE`| `/api/notifications/:id` | Auth | Không | `200`, `404` | Xóa thủ công một thông báo khỏi danh sách |
| `DELETE`| `/api/notifications/clear-read` | Auth | Không | `200` | Dọn dẹp nhanh toàn bộ các thông báo đã đọc |

---

### 6.2. Các biện pháp bảo mật trong hệ thống

1. **Chống SQL Injection**:
   - Mọi truy vấn đều sử dụng tham số hóa qua GORM ORM, không nối chuỗi trực tiếp vào câu lệnh SQL.
   - Hàm tiện ích `parseUintParam` kiểm tra chặt chẽ tham số trên URL (`:id`), trả về lỗi ngay nếu tham số không phải số nguyên dương hợp lệ.

2. **Chống lỗi phân quyền đối tượng trực tiếp (IDOR)**:
   - Khi Giảng viên thao tác trên đề thi, câu hỏi, điểm số, lượt thi hoặc lớp học: Backend kiểm tra điều kiện sở hữu `Where("id = ? AND teacher_id = ?", id, currentTeacherID)`. Giảng viên không thể xem hoặc can thiệp dữ liệu thuộc giảng viên khác.
   - Khi Sinh viên lưu bài, nộp bài, ghi nhận vi phạm, phúc khảo hoặc xem lớp học: Backend xác minh quyền truy cập tương ứng. Sinh viên không thể can thiệp bài làm hoặc dữ liệu của người khác bằng cách đổi ID trong request.

3. **Tính toán thời gian từ máy chủ (Server-Authoritative Clock)**:
   - Các mốc thời gian bắt đầu, hạn chót và thời gian còn lại (`remaining_seconds`) đều được tính bằng `time.Now()` trên server backend. Việc chỉnh giờ trên máy tính của sinh viên không làm thay đổi thời gian làm bài.
   - Hệ thống áp dụng thời gian ân hạn 5 giây cho trễ mạng khi nộp bài. Quá thời gian này, server từ chối lưu bài mới và tự thu bài.

4. **Ẩn đáp án đúng trong quá trình thi (DTO Masking)**:
   - Khi sinh viên lấy đề thi qua API `/start`, backend chuyển đổi danh sách câu hỏi sang DTO `QuestionSafe` đã loại bỏ trường `correct_option`.
   - Khi xem lại bài làm tại `/history/:submissionId`, trường `correct_option` chỉ được trả về nếu ca thi đã kết thúc (`Now >= exam.EndTime`). Nếu ca thi vẫn đang mở, đáp án đúng vẫn được ẩn để tránh việc thí sinh nộp bài sớm rồi chia sẻ đáp án cho người khác.

5. **Giới hạn tần suất truy cập (Rate Limiting)**:
   - Giới hạn 15 request/phút/IP đối với các endpoint nhạy cảm (`/api/auth/login` và `/api/student/exams/lookup`).
   - Sử dụng sliding window in-memory với `sync.Mutex` để an toàn luồng, tự động giải phóng bộ nhớ của các IP không hoạt động.
   - Tự động bỏ qua rate limit trong môi trường kiểm thử (`gin.Mode() == gin.TestMode`).

6. **HTTP Security Headers và giới hạn kích thước Request Body**:
   - Middleware `SecurityMiddleware` tự động gắn các tiêu đề HTTP:
     - `X-Content-Type-Options: nosniff`: Chống MIME-sniffing.
     - `X-Frame-Options: DENY`: Chống Clickjacking, không cho phép nhúng ứng dụng vào thẻ iframe.
     - `Referrer-Policy: strict-origin-when-cross-origin`: Giới hạn thông tin referrer gửi ra ngoài.
   - Sử dụng `http.MaxBytesReader` giới hạn dung lượng request body tối đa 2MB để tránh tấn công làm cạn kiệt bộ nhớ máy chủ.

7. **Nhật ký kiểm toán (Audit Trail)**:
   - Mọi thao tác sửa điểm (`UPDATE_SCORE`) hoặc cho thi lại (`RESET_ATTEMPT`) của Giảng viên đều được lưu vào bảng `audit_logs` ngay trong database transaction.
   - Không có API xóa hoặc sửa các bản ghi nhật ký kiểm toán, bảo đảm dữ liệu lưu vết được giữ nguyên vẹn phục vụ hậu kiểm.

---

### 6.3. Kết quả kiểm thử tự động (Integration, Concurrency & Security Test Suite)

Toàn bộ logic backend được kiểm thử qua **112 hàm kiểm thử** trên 16 file `*_test.go` thuộc 11 package: tích hợp luồng chính (`main_test.go`, 34 test), đồng thời/concurrency (`concurrency_test.go`, 11 test), chốt quy tắc bảo mật 1A–6A (`security_rules_test.go`, 20 test), tính năng v1.6.0 (`v16_features_test.go`, 4 test), cùng 43 unit test trong `apperror`, `config`, `handlers`, `i18n`, `logger`, `middleware`, `models`, `response`, `server`, `validator`.

Chạy kiểm thử bằng lệnh:
```bash
cd backend
go test -count=1 ./...
```

#### Danh sách 26 kịch bản kiểm thử tích hợp cốt lõi (`main_test.go`):
1. `TestMVP_FullFlow`: Luồng khảo thí tổng thể từ đăng ký, đăng nhập, tạo đề thi, xuất bản, vào thi, lưu đáp án đến nộp bài.
2. `TestHealth`: Kiểm tra API endpoint `/health`.
3. `TestAuth_BadInputs`: Kiểm tra validate đầu vào khi đăng ký và đăng nhập.
4. `TestTeacher_ExamLifecycle`: Vòng đời đề thi (draft, publish, gán câu hỏi).
5. `TestStudent_GradingAccuracy`: Độ chính xác của thuật toán chấm điểm tự động.
6. `TestSecurity_SQLi_DeleteQuestion_InvalidID`: Phòng chống SQL Injection trên tham số xóa câu hỏi.
7. `TestSecurity_IDOR_SaveForeignQuestion`: Phòng chống IDOR khi lưu đáp án cho câu hỏi không thuộc đề thi.
8. `TestSecurity_InvalidChosenOption`: Chặn lưu phương án trả lời không hợp lệ ngoài A, B, C, D.
9. `TestTeacher_Stats_OnlyCompleted`: Thống kê điểm số chỉ tính các lượt thi đã hoàn thành (`status = 'completed'`).
10. `TestAuth_EmailNormalization`: Chuẩn hóa email chữ thường khi đăng ký và đăng nhập.
11. `TestStudent_ConsentAndDeadlineAutograding`: Xác nhận vào thi và cơ chế tự động chấm điểm khi quá hạn.
12. `TestStudentHistoryAndAppealsOwnershipAndWorkflow`: Lịch sử bài thi và toàn bộ quy trình xử lý đơn phúc khảo 4 trạng thái.
13. `TestSeedDataEnsuresDemoUsersOnExistingDatabase`: Tạo dữ liệu mẫu tài khoản demo trên database hiện có.
14. `TestTeacher_ExamCRUD_And_BulkQuestions`: CRUD đề thi và chức năng nhập câu hỏi hàng loạt (Bulk Import).
15. `TestTeacher_ScoreUpdate_And_ResetAttempt`: Giảng viên sửa điểm, cho thi lại và kiểm tra audit log.
16. `TestTeacher_StudentManagementCRUD`: CRUD quản lý tài khoản sinh viên.
17. `TestStudent_AvailableExams`: Danh sách đề thi đang mở và trạng thái tương ứng của sinh viên.
18. `TestAntiCheat_QuestionShufflingAndViolationLimit`: Xáo trộn câu hỏi theo seed và tự động thu bài khi vi phạm chuyển tab 3 lần.
19. `TestTeacher_AuditLogsAndCSVExport`: Truy vấn nhật ký kiểm toán và xuất bảng điểm CSV UTF-8 BOM.
20. `TestRateLimiter_Enforcement`: Cơ chế rate limiting 15 request/phút/IP trên Login và Lookup.
21. `TestNotifications_FullWorkflow`: Tạo thông báo sự kiện, deep-link navigation và đánh dấu đã đọc.
22. `TestSecurityMiddleware_HeadersAndBodyLimit`: HTTP Security Headers và giới hạn kích thước body 2MB.
23. `TestUserProfileAndDirectory`: Lấy thông tin hồ sơ, cập nhật avatar/bio/mật khẩu và tra cứu danh bạ người dùng.
24. `TestTeacher_UserRoleManagement`: Giảng viên phân quyền vai trò tài khoản và chặn tự đổi vai trò chính mình.
25. `TestClassroom_FullWorkflow`: Toàn bộ quy trình lớp học phần (Tạo lớp, cập nhật, sinh viên nhập mã ghi danh, danh sách thành viên, thêm/xóa sinh viên, xóa lớp).
26. `TestTeacher_ClassGradebook`: Sổ điểm tổng hợp lớp học phần (Ma trận điểm số, tính điểm trung bình lớp, xếp loại học lực, phân tích thống kê lớp, kiểm soát phân quyền RBAC đa tầng).

---

### 6.4. Các phân hệ nâng cao phục vụ đào tạo đại học và an toàn hệ thống

1. **Phân hệ Bảng điểm cá nhân và Cảnh báo học vụ (/student/grades)**:
   - Tổng hợp tự động kết quả thi từ cơ sở dữ liệu thật thành bảng điểm học kỳ và toàn khóa (CPA/GPA).
   - Biểu đồ biến thiên SVG trực quan hóa tiến độ học tập và phân bổ tín chỉ theo thang điểm chữ (A, B+, B, C+, C, D, F).
   - Thuật toán cảnh báo học vụ 3 cấp độ: Bám sát quy chế đào tạo tín chỉ của Bộ GD&ĐT, tự động rà soát điểm trung bình tích lũy và số tín chỉ trượt để cảnh báo Mức 1, 2 hoặc 3.
   - Bộ dự báo học lực: Hỗ trợ sinh viên tính toán số điểm và tín chỉ cần đạt để đạt các mốc xếp loại tốt nghiệp (Khá, Giỏi, Xuất sắc).

2. **Phân hệ Sổ điểm lớp học tổng hợp dành cho Giảng viên (Class Gradebook)**:
   - Ma trận điểm số lớp: Giảng viên theo dõi danh sách toàn bộ sinh viên trong lớp kèm điểm số từng bài thi, điểm trung bình lớp và xếp loại học lực.
   - Thống kê thời gian thực: Đo lường điểm trung bình toàn lớp, biên độ điểm ($Max - Min$) và danh sách sinh viên có nguy cơ phải thi lại (Điểm TB $< 4.0$).
   - Xuất dữ liệu khảo thí ra Excel (CSV): Hỗ trợ xuất bảng điểm lớp có gắn UTF-8 BOM (`\uFEFF`), mở trực tiếp trên Excel mà không bị lỗi font tiếng Việt.
   - Kiểm soát truy cập chặt chẽ: Sinh viên bị chặn mã `403 Forbidden`, giảng viên không phụ trách lớp bị chặn mã `404 Not Found`.

3. **Cơ chế chống mất bài khi rớt mạng (Offline LocalStorage Sync & Reconnect Banner) & Giao dịch nguyên tử**:
   - Ghi đệm đáp án vào máy trạm: Khi sinh viên chọn đáp án (đã trộn phương án A/B/C/D theo seed bởi `examShuffle.js`), hệ thống ánh xạ ngược về phương án gốc, lưu ngay vào `localStorage` và đẩy vào hàng đợi `dirtyAnswers`. Khi mất mạng hoặc API lỗi, `ExamTakingPage.jsx` hiển thị banner trạng thái ngoại tuyến/chờ đồng bộ và tự động gửi lại ngay khi có sự kiện `online`.
   - Giao dịch nộp bài nguyên tử (`SubmitAttemptAtomic` / `GradeAttemptAtomic`): Bọc toàn bộ thao tác chuyển trạng thái `in_progress -> completed`, lưu đáp án cuối và chấm điểm vào trong một GORM Database Transaction duy nhất, đảm bảo tính nhất quán dữ liệu (ACID).
   - Khóa hạn nộp bài từ Server-side: Chặn các yêu cầu nộp bài hoặc cập nhật đáp án trễ sau thời hạn kết thúc ca thi (+ thời gian ân hạn).

4. **Kiến trúc Container hóa 3 tầng, Production Hardening & CI/CD**:
   - Multi-stage Dockerfile cho Backend (Golang 1.22 Alpine, stripped binary, chạy dưới người dùng `appuser` phi đặc quyền).
   - Multi-stage Dockerfile cho Frontend (`node:22-alpine` build -> `nginx:alpine` phục vụ static bundle, nén Gzip, security headers và reverse proxy `/api` & `/swagger` sang backend container để tránh lỗi CORS).
   - `docker-compose.yml` (dev/demo) và `docker-compose.prod.yml` + `.env.example` (production hardening): Kết nối 3 dịch vụ `postgres`, `backend`, `frontend` với `condition: service_healthy`, kèm script sao lưu PostgreSQL (`scripts/backup-postgres.ps1` / `.sh`), kiểm thử E2E Smoke (`scripts/e2e-smoke.mjs`) và workflow CI tự động (`.github/workflows/ci.yml`).

---

## 7. KẾT LUẬN VÀ HƯỚNG PHÁT TRIỂN

Hệ thống đáp ứng đầy đủ các yêu cầu nghiệp vụ và kỹ thuật cho một ứng dụng thi trắc nghiệm trực tuyến ở quy mô đồ án đại học:
- Xây dựng đầy đủ các chức năng quản lý lớp học phần, ngân hàng câu hỏi độc lập, tái sử dụng/nhân bản đề thi, điểm số và hồ sơ người dùng.
- Tổ chức phòng thi trực tuyến **CUni Exam** với đồng hồ server, xáo trộn câu hỏi và phương án A/B/C/D theo seed, lưu bài tự động kèm hàng đợi offline/banner đồng bộ lại và giám sát việc chuyển tab.
- Xây dựng quy trình xử lý đơn phúc khảo 4 trạng thái và hệ thống thông báo nội bộ có điều hướng sâu hỗ trợ tương tác giữa sinh viên và giảng viên.
- Bao phủ kiểm thử tự động Go (`go test -count=1 ./...`) trên SQLite (WAL mode, `foreign_keys = ON`), kiểm thử E2E Smoke (`scripts/e2e-smoke.mjs`), CI/CD GitHub Actions và vận hành ổn định qua Docker Compose 3 tầng.

**Hướng phát triển tiếp theo**:
- Bổ sung giám sát camera (webcam proctoring) và nhận diện khuôn mặt thí sinh.
- Mở rộng thêm dạng câu hỏi tự luận ngắn (short-answer / fill-in-the-blank), câu hỏi ghép đôi và hỗ trợ nhập công thức toán học LaTeX/KaTeX.
- Nâng cấp phân tích đề thi với chỉ số phân biệt (Discrimination Index — Point-Biserial) và biểu đồ phân phối chuẩn hóa toàn khóa học.
