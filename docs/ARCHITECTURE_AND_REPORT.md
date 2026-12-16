# BÁO CÁO THIẾT KẾ KIẾN TRÚC VÀ ĐẶC TẢ YÊU CẦU PHẦN MỀM

## DỰ ÁN: CUNI EXAM — HỆ THỐNG KHẢO THÍ TRỰC TUYẾN ĐẠI HỌC (`exam-system-mvp`)

- **Phiên bản tài liệu**: `v1.7.0`
- **Kiến trúc**: Client–Server phân tầng sạch (Clean Layered REST API + SPA)
- **Công nghệ cốt lõi**: Golang 1.22+ (Gin, GORM) | React 19 (Vite 8, TailwindCSS) | PostgreSQL 15 / SQLite WAL | Docker Compose + Nginx + Cloudflare Quick Tunnel (QR)

---

## 1. TỔNG QUAN KIẾN TRÚC HỆ THỐNG VÀ CƠ SỞ DỮ LIỆU

### 1.1. Sơ đồ kiến trúc tổng thể (Clean Layered Architecture & 4-Service Docker Stack)

Hệ thống tách biệt rõ tầng giao diện (React SPA), tầng cổng ngược (Nginx Reverse Proxy), tầng nghiệp vụ Backend (Router → Middleware → Handler → Service → Repository) và tầng lưu trữ (PostgreSQL 15 / SQLite WAL). Ở chế độ Demo/Dev, container `tunnel` khởi chạy song song để cấp link HTTPS công khai kèm mã QR (tự động tắt ở `docker-compose.prod.yml`).

```mermaid
flowchart TB
    subgraph Clients["Tầng Người Dùng (Trình duyệt PC & Điện thoại)"]
        Browser["React 19 SPA (CUni Exam Portal, ErrorBoundary, VI/EN, Dark/Light, 6 Lễ hội)"]
        Mobile["Điện thoại / Máy khách qua mã QR công khai"]
    end

    subgraph Edge["Tầng Biên & Reverse Proxy"]
        Tunnel["Cloudflare Quick Tunnel + QR Generator (Chỉ bật ở Dev/Demo)"]
        Nginx["Nginx Reverse Proxy (:5173 -> :80, Gzip, Security Headers)"]
    end

    subgraph Backend["Tầng Backend REST API (Golang 1.22 + Gin · :8081)"]
        MW["Middleware Chain (TraceID, i18n, Silent JSON Log, Recovery, CORS, RateLimit, JWT Auth)"]
        Handlers["Transport / Handler Layer (Bind & Validate DTO, Phân quyền Vai trò)"]
        Services["Business Service Layer (Quy tắc 1A–6A, Chấm điểm, Xáo trộn, Live Proctoring, Thông báo)"]
        Repos["Repository Layer (Giao diện truy xuất, Giao dịch ACID & Khóa đồng thời)"]
        Worker["Background Worker (Tự động thu bài quá hạn định kỳ)"]
    end

    subgraph Storage["Tầng Lưu Trữ & Giám Sát"]
        DB[("PostgreSQL 15 / SQLite WAL (12 bảng 3NF · 10 chỉ mục)")]
        Files["Tệp tải lên (Ảnh/Audio câu hỏi, Tài liệu lớp học)"]
        Logs["Nhật ký JSON xoay vòng (backend/logs/app.log)"]
    end

    Mobile --> Tunnel
    Tunnel --> Nginx
    Browser --> Nginx
    Nginx --> MW
    MW --> Handlers
    Handlers --> Services
    Services --> Repos
    Worker --> Services
    Repos --> DB
    Handlers --> Files
    MW --> Logs
```

### 1.2. Công nghệ lựa chọn và lý do kỹ thuật

1. **Backend — Golang 1.22+ & Gin Framework**:
   - Biên dịch ra tệp thực thi duy nhất, khởi động nhanh, bộ nhớ gọn nhẹ; mô hình goroutine đáp ứng tốt kịch bản nhiều sinh viên cùng lưu đáp án, gửi heartbeat hoặc nộp bài đồng thời.
   - Tổ chức theo **Composition Root** tại `backend/server/server.go`, tiêm phụ thuộc qua Repository Interfaces giúp cô lập tầng nghiệp vụ (Service) khỏi tầng HTTP (Gin) và tầng cơ sở dữ liệu (GORM).
2. **Cơ sở dữ liệu — PostgreSQL 15 & SQLite WAL**:
   - Môi trường vận hành thực tế (Docker/Production) dùng PostgreSQL 15 hỗ trợ giao dịch ACID, khóa mức dòng chống nộp trùng, cập nhật nguyên tử cho auto-save và toàn vẹn khóa ngoại.
   - Môi trường kiểm thử tự động dùng SQLite cấu hình chế độ WAL (`journal_mode=WAL`), `foreign_keys=ON` và `busy_timeout=5000` giúp 114 bài test tích hợp & đồng thời chạy ổn định và nhanh chóng.
   - Thứ tự `AutoMigrate` tuân thủ thứ tự topo của khóa ngoại và bước nạp dữ liệu mẫu sử dụng truy vấn `Unscoped` để tránh xung đột với bản ghi đã xóa mềm.
3. **Frontend — React 19, Vite 8 & TailwindCSS (`CUni Exam` Portal)**:
   - Dùng chung vỏ giao diện `PortalLayout` bọc bởi `ErrorBoundary` chống sập trắng màn hình, hỗ trợ song ngữ **Tiếng Việt / English** đồng bộ với Backend (`Accept-Language` ↔ `Content-Language`), **Sáng / Tối**, **6 Giao diện Lễ hội Full-Skin** (tự tắt hiệu ứng khi vào Phòng thi & Xuất biên bản A4), **Trợ lý hỗ trợ CMCU v2** (offline 32 chủ đề + chống gõ sai chính tả Damerau-Levenshtein) và nút **Chia sẻ QR** trên thanh tiện ích.
   - Phòng thi trực tuyến hỗ trợ 3 dạng câu trắc nghiệm (`single`, `multiple`, `true_false`) kèm Ảnh Lightbox & Âm thanh Listening, bắt buộc toàn màn hình (Fullscreen), đồng bộ đồng hồ máy chủ (`X-Server-Time`), heartbeat 10 giây nhận gia hạn giờ / thu bài từ giảng viên và hàng đợi ngoại tuyến `localStorage`.
4. **Vận hành, Giám sát & An toàn triển khai**:
   - **Silent Rotating JSON Logging**: Mặc định `LOG_TO_STDOUT=false` giữ CLI sạch, ghi toàn bộ log JSON có `trace_id` xoay vòng (10 MB × 5 bản) vào `backend/logs/app.log`.
   - **Production Hardening (`docker-compose.prod.yml`)**: Tắt tự động dữ liệu mẫu, tắt dịch vụ `tunnel`, bắt buộc `JWT_SECRET` tối thiểu 32 ký tự, giới hạn CPU/RAM và đóng cổng PostgreSQL ra ngoài host.
   - **CI/CD & Kiểm thử tự động**: GitHub Actions (`.github/workflows/ci.yml`), 114 hàm test Go, `oxlint --deny-warnings`, `vite build`, kịch bản sao lưu DB (`scripts/backup-postgres.*`) và E2E Smoke (`scripts/e2e-smoke.mjs`).

---

### 1.3. Sơ đồ thực thể liên kết (Mermaid ERD — 12 bảng chuẩn 3NF)

```mermaid
erDiagram
    users ||--o{ exams : "giang vien tao"
    users ||--o{ question_bank_items : "giang vien so huu"
    users ||--o{ exam_attempts : "sinh vien lam bai"
    users ||--o{ appeals : "sinh vien gui don"
    users ||--o{ appeals : "giang vien xu ly"
    users ||--o{ audit_logs : "nguoi thuc hien"
    users ||--o{ notifications : "nguoi nhan"
    users ||--o{ classrooms : "giang vien quan ly"
    users ||--o{ classroom_members : "sinh vien ghi danh"
    users ||--o{ class_announcements : "giang vien dang tin"
    classrooms ||--o{ classroom_members : "chua thanh vien"
    classrooms ||--o{ class_announcements : "co thong bao"
    classrooms ||--o{ exams : "gan cho lop"
    exams ||--o{ questions : "gom cau hoi"
    exams ||--o{ exam_attempts : "co luot thi"
    exams ||--o{ appeals : "lien quan don"
    exam_attempts ||--o{ attempt_answers : "ghi nhan dap an"
    exam_attempts ||--o| appeals : "duoc phuc khao"
    questions ||--o{ attempt_answers : "duoc tra loi"

    users {
        bigint id PK "Khoa chinh"
        varchar email UK "Email duy nhat"
        varchar password_hash "Mat khau bam Bcrypt"
        varchar full_name "Ho va ten"
        varchar role "teacher hoac student"
        boolean is_admin "Quyen quan tri goc"
        text avatar_url "Anh dai dien"
        text bio "Gioi thieu ca nhan"
        varchar department "Khoa / Vien"
        varchar major "Chuyen nganh"
        varchar cohort "Nien khoa (VD: K68)"
        varchar student_code "Ma so SV hoac GV"
        varchar active_session_id "ID phien dang nhap duy nhat"
        bigint token_version "Phien ban token thu hoi phien cu"
        bigint created_by_teacher_id FK "Giang vien tao tai khoan SV"
        timestamp created_at "Ngay tao"
        timestamp updated_at "Ngay cap nhat"
        timestamp deleted_at "Xoa mem"
    }

    classrooms {
        bigint id PK "Khoa chinh"
        varchar name "Ten lop hoc phan"
        varchar code UK "Ma lop 6 ky tu"
        text description "Mo ta lop"
        bigint teacher_id FK "Giang vien phu trach"
        boolean is_enrollment_locked "Khoa tu ghi danh"
        boolean require_approval "Bat xet duyet thanh vien"
        timestamp created_at "Ngay tao"
        timestamp updated_at "Ngay cap nhat"
        timestamp deleted_at "Xoa mem"
    }

    classroom_members {
        bigint id PK "Khoa chinh"
        bigint classroom_id FK "Ma lop hoc phan"
        bigint student_id FK "Ma sinh vien"
        varchar status "approved hoac pending"
        timestamp joined_at "Thoi diem ghi danh"
    }

    class_announcements {
        bigint id PK "Khoa chinh"
        bigint classroom_id FK "Ma lop hoc phan"
        bigint teacher_id FK "Giang vien dang"
        varchar title "Tieu de thong bao"
        text content "Noi dung"
        varchar attachment_url "Lien ket tai lieu / YouTube"
        varchar attachment_file_path "Ten tep luu tren server"
        varchar attachment_file_name "Ten tep goc"
        bigint attachment_file_size "Dung luong tep"
        boolean is_pinned "Ghim dau bang tin"
        timestamp created_at "Thoi diem dang"
        timestamp updated_at "Thoi diem sua"
    }

    exams {
        bigint id PK "Khoa chinh"
        bigint teacher_id FK "Giang vien tao de"
        bigint classroom_id FK "Lop gan de (nullable)"
        varchar exam_code UK "Ma de thi"
        varchar title "Tieu de de thi"
        text description "Mo ta ca thi"
        int duration "Thoi luong goc (phut)"
        timestamp start_time "Thoi diem mo de"
        timestamp end_time "Thoi diem dong de"
        timestamp published_at "Thoi diem xuat ban"
        varchar status "draft hoac published"
        boolean shuffle_questions "Bat/tat dao cau hoi"
        boolean is_shared "Chia se mau de cung Khoa"
        varchar access_password "Mat khau phong thi"
        timestamp created_at "Ngay tao"
        timestamp updated_at "Ngay cap nhat"
        timestamp deleted_at "Xoa mem"
    }

    questions {
        bigint id PK "Khoa chinh"
        bigint exam_id FK "Ma de thi"
        int sort_order "Thu tu mac dinh"
        varchar question_type "single, multiple, true_false"
        text prompt "Noi dung cau hoi"
        text option_a "Phuong an A"
        text option_b "Phuong an B"
        text option_c "Phuong an C"
        text option_d "Phuong an D"
        varchar correct_option "Dap an dung chuan hoa"
        text explanation "Giai thich dap an"
        varchar media_url "Duong dan anh / am thanh"
        varchar media_type "image hoac audio"
        decimal points "Trong so diem"
        timestamp created_at "Ngay tao"
        timestamp updated_at "Ngay cap nhat"
    }

    question_bank_items {
        bigint id PK "Khoa chinh"
        bigint teacher_id FK "Giang vien so huu"
        varchar category "Chu de"
        varchar difficulty "easy, medium, hard"
        varchar question_type "single, multiple, true_false"
        text prompt "Noi dung cau hoi"
        text option_a "Phuong an A"
        text option_b "Phuong an B"
        text option_c "Phuong an C"
        text option_d "Phuong an D"
        varchar correct_option "Dap an dung chuan hoa"
        text explanation "Giai thich dap an"
        varchar media_url "Duong dan anh / am thanh"
        varchar media_type "image hoac audio"
        decimal points "Trong so diem"
        boolean is_shared "Chia se cung Khoa"
        timestamp created_at "Ngay tao"
        timestamp updated_at "Ngay cap nhat"
    }

    exam_attempts {
        bigint id PK "Khoa chinh (Seed dao de)"
        bigint exam_id FK "Ma de thi"
        bigint user_id FK "Ma sinh vien"
        varchar status "in_progress hoac completed"
        decimal score "Diem so"
        text teacher_note "Ghi chu giang vien"
        int extra_minutes "So phut duoc gia han (toi da 180)"
        int violation_count "So lan vi pham (toi da 3)"
        int correct_count "So cau dung"
        int wrong_count "So cau sai / bo trong"
        timestamp started_at "Bat dau lam bai"
        timestamp last_saved_at "Luu bai gan nhat"
        timestamp submitted_at "Thoi diem nop / thu bai"
    }

    attempt_answers {
        bigint id PK "Khoa chinh"
        bigint attempt_id FK "Ma luot thi"
        bigint question_id FK "Ma cau hoi"
        varchar chosen_option "Phuong an SV chon"
        boolean is_correct "Dung hay sai"
        decimal points_awarded "Diem dat duoc"
        timestamp updated_at "Thoi diem cap nhat"
    }

    appeals {
        bigint id PK "Khoa chinh"
        bigint exam_id FK "Ma de thi"
        bigint submission_id FK "Ma luot thi (duy nhat)"
        bigint student_id FK "Sinh vien gui"
        bigint teacher_id FK "Giang vien xu ly"
        varchar title "Tieu de don"
        text content "Noi dung giai trinh"
        varchar status "PENDING, REPLIED, REJECTED, RESOLVED"
        text teacher_response "Phan hoi giang vien"
        decimal old_score "Diem truoc phuc khao"
        decimal new_score "Diem sau phuc khao"
        timestamp responded_at "Thoi diem phan hoi"
        timestamp created_at "Ngay gui"
        timestamp updated_at "Ngay cap nhat"
    }

    audit_logs {
        bigint id PK "Khoa chinh"
        bigint actor_id FK "Nguoi thuc hien"
        varchar action "Loai hanh dong kiem toan"
        bigint target_id "ID doi tuong tac dong"
        text details "Chi tiet thao tac"
        timestamp created_at "Thoi diem ghi nhan"
    }

    notifications {
        bigint id PK "Khoa chinh"
        bigint user_id FK "Nguoi nhan"
        varchar title "Tieu de thong bao"
        text message "Noi dung"
        varchar target_url "Duong dan dieu huong sau"
        boolean is_read "Da doc hay chua"
        timestamp created_at "Thoi diem tao"
    }
```

### 1.4. Tóm tắt 12 bảng dữ liệu và 4 ràng buộc duy nhất cốt lõi

| STT | Tên bảng | Vai trò lưu trữ chính |
| :--- | :--- | :--- |
| 1 | `users` | Tài khoản, mật khẩu Bcrypt, quyền `role` / `is_admin`, phiên duy nhất (`active_session_id`, `token_version`) và hồ sơ học vụ (`department`, `major`, `cohort`, `student_code`). |
| 2 | `classrooms` | Lớp học phần, mã 6 ký tự duy nhất, 3 chế độ ghi danh (`is_enrollment_locked`, `require_approval`) và xóa mềm. |
| 3 | `classroom_members` | Quan hệ thành viên giữa lớp và sinh viên (`approved` / `pending`), tự động xóa khi xóa lớp. |
| 4 | `class_announcements` | Bảng tin lớp học một chiều, ghim bài, liên kết YouTube và tệp tài liệu tải về/xem trước. |
| 5 | `exams` | Cấu hình ca thi, khung giờ mở–đóng, mật khẩu phòng, tùy chọn xáo trộn và chia sẻ mẫu đề cùng Khoa. |
| 6 | `questions` | Câu hỏi thuộc đề thi (`single`, `multiple`, `true_false`), giải thích đáp án và đường dẫn ảnh/âm thanh. |
| 7 | `question_bank_items` | Ngân hàng câu hỏi độc lập theo chủ đề và độ khó (`easy` / `medium` / `hard`), hỗ trợ chia sẻ chỉ đọc cùng Khoa. |
| 8 | `exam_attempts` | Lượt làm bài của sinh viên, điểm số, số phút gia hạn (`extra_minutes`), số vi phạm và ghi chú giảng viên. |
| 9 | `attempt_answers` | Phương án thí sinh đã chọn và kết quả chấm điểm theo từng câu hỏi. |
| 10 | `appeals` | Đơn phúc khảo kết quả thi theo 4 trạng thái và dấu vết điểm cũ/mới. |
| 11 | `audit_logs` | Nhật ký kiểm toán bất biến ghi nhận các thao tác sửa điểm, gia hạn, thu bài, cho thi lại, nhân bản, xóa đề và đặt lại mật khẩu. |
| 12 | `notifications` | Thông báo nội bộ kèm đường dẫn điều hướng sâu (`target_url`) cho sinh viên và giảng viên. |

**Bốn chỉ mục duy nhất bảo vệ toàn vẹn nghiệp vụ:**
1. **`idx_exam_attempts_exam_user` trên `exam_attempts(exam_id, user_id)`**: Mỗi sinh viên tối đa 1 lượt làm bài trên một đề thi; chỉ được tạo lượt mới sau khi giảng viên thực hiện cấp quyền thi lại (`RESET_ATTEMPT`).
2. **`idx_attempt_answers_attempt_question` trên `attempt_answers(attempt_id, question_id)`**: Mỗi câu hỏi trong một lượt thi chỉ lưu một đáp án hiện hành, hỗ trợ lưu tự động an toàn chống trùng lặp.
3. **`idx_classroom_members_class_student` trên `classroom_members(classroom_id, student_id)`**: Ngăn sinh viên ghi danh trùng lặp vào cùng một lớp học phần.
4. **`idx_appeals_submission_unique` trên `appeals(submission_id)`**: Mỗi bài nộp chỉ được gửi tối đa 1 đơn phúc khảo duy nhất.

---

## 2. SƠ ĐỒ USE CASE VÀ PHÂN QUYỀN TÁC NHÂN

### 2.1. Phân quyền tác nhân (Actors)

1. **Giảng viên Quản trị (Admin — `is_admin = true`)**: Kế thừa toàn bộ quyền của Giảng viên, đồng thời có đặc quyền chuyển đổi vai trò người dùng (`teacher` ↔ `student`, tự động thu hồi phiên cũ của tài khoản bị đổi quyền) và quản trị tài khoản sinh viên toàn trường.
2. **Giảng viên (Teacher)**: Quản lý lớp học phần (3 chế độ ghi danh, bảng tin tài liệu, sổ điểm A4), soạn đề thi đa dạng định dạng, quản lý & chia sẻ Kho câu hỏi cùng Khoa, giám sát phòng thi trực tiếp (gia hạn giờ, buộc thu bài), chấm điểm/xem phổ điểm Histogram/xuất Biên bản A4 (Word `.doc` & PDF), xử lý phúc khảo, đặt lại mật khẩu sinh viên 1 chạm và tra cứu nhật ký kiểm toán.
3. **Sinh viên (Student)**: Đăng ký/đăng nhập phiên duy nhất, ghi danh lớp học, xem trước tài liệu PDF/Word/Excel, vào phòng thi trực tuyến (Fullscreen, tự động lưu & hàng đợi ngoại tuyến, nhận gia hạn/thi lại trực tiếp), xem bảng điểm CPA/GPA, lịch sử đáp án sau giờ đóng đề và gửi đơn phúc khảo.
4. **Hệ thống tự động (System Worker & Tunnel)**: Tự động thu bài quá hạn, tự động chấm điểm khi vi phạm chạm mốc 3 lần, ghi nhật ký kiểm toán, gửi thông báo điều hướng sâu và tự động tạo link HTTPS + mã QR chia sẻ ở môi trường Demo/Dev.

### 2.2. Sơ đồ Use Case tổng quát (`v1.7.0`)

```mermaid
flowchart LR
    Admin["Giảng viên Quản trị (Admin)"]
    Teacher["Giảng viên (Teacher)"]
    Student["Sinh viên (Student)"]
    Sys["Hệ thống tự động"]

    subgraph SG_Auth["1. Xác thực, Hồ sơ & Quản trị tài khoản"]
        UC1["Đăng ký / Đăng nhập phiên duy nhất"]
        UC2["Cập nhật hồ sơ, đổi mật khẩu & thu hồi phiên"]
        UC3["Tra cứu Danh bạ trường & Hồ sơ công khai"]
        UC4["Phân quyền vai trò Giảng viên / Sinh viên"]
        UC5["Quản lý tài khoản SV & Đặt lại MK 1 chạm"]
    end

    subgraph SG_Class["2. Lớp học phần, Tài liệu & Sổ điểm"]
        UC6["Tạo lớp 3 chế độ ghi danh, xoay mã & duyệt SV"]
        UC7["Ghi danh lớp qua mã 6 ký tự hoặc link mời"]
        UC8["Đăng thông báo lớp kèm tệp tài liệu & YouTube"]
        UC9["Xem trước tài liệu trực tuyến PDF/Word/Excel"]
        UC10["Xem Sổ điểm lớp & Xuất Sổ điểm A4 Word/PDF/CSV"]
    end

    subgraph SG_Exam["3. Soạn đề & Ngân hàng câu hỏi cùng Khoa"]
        UC11["Soạn đề 3 dạng câu + Ảnh/Audio, Bulk Import & Rút ngẫu nhiên"]
        UC12["Xuất bản đề, tự động lưu Kho & khóa sửa khi mở ca"]
        UC13["Chia sẻ mẫu đề/Kho cùng Khoa & Nhân bản đề"]
    end

    subgraph SG_Room["4. Phòng thi & Giám sát trực tiếp"]
        UC14["Xem Lịch thi & Vào thi qua mã đề / mật khẩu phòng"]
        UC15["Làm bài toàn màn hình, tự lưu bài & hàng đợi ngoại tuyến"]
        UC16["Giám sát trực tiếp: Gia hạn giờ & Buộc thu bài"]
        UC17["Phát hiện vi phạm 3 lần & Tự động thu bài quá hạn"]
    end

    subgraph SG_Grade["5. Chấm điểm, Phân tích, Biên bản & Phúc khảo"]
        UC18["Xem Phổ điểm Histogram, Item Analysis & Biên bản A4 Word/PDF"]
        UC19["Sửa điểm, Cho thi lại (Banner 1 chạm) & Nhật ký kiểm toán"]
        UC20["Xem Bảng điểm CPA/GPA & Lịch sử đáp án sau giờ đóng đề"]
        UC21["Gửi & Xử lý đơn phúc khảo 4 trạng thái"]
        UC22["Nhận thông báo điều hướng sâu & Quét mã QR chia sẻ"]
    end

    Admin --> UC4
    Admin -. "Kế thừa quyền" .-> Teacher

    Teacher --> UC1
    Teacher --> UC2
    Teacher --> UC3
    Teacher --> UC5
    Teacher --> UC6
    Teacher --> UC8
    Teacher --> UC9
    Teacher --> UC10
    Teacher --> UC11
    Teacher --> UC12
    Teacher --> UC13
    Teacher --> UC14
    Teacher --> UC16
    Teacher --> UC18
    Teacher --> UC19
    Teacher --> UC21
    Teacher --> UC22

    Student --> UC1
    Student --> UC2
    Student --> UC3
    Student --> UC7
    Student --> UC9
    Student --> UC14
    Student --> UC15
    Student --> UC20
    Student --> UC21
    Student --> UC22

    Sys --> UC17
    Sys --> UC22
```

---

## 3. ĐẶC TẢ CHI TIẾT CÁC USE CASE CỐT LÕI (`UC01` – `UC13`)

### UC01: Đăng ký, Đăng nhập và Kiểm soát phiên duy nhất (Single Active Session)
- **Tác nhân**: Khách vãng lai, Sinh viên, Giảng viên.
- **Tiền điều kiện**: Dịch vụ xác thực sẵn sàng; email chưa tồn tại (với đăng ký).
- **Luồng chính**:
  1. Người dùng nhập email và mật khẩu tại trang Đăng nhập hoặc Đăng ký (hoặc chọn nhanh tài khoản demo ở môi trường QA).
  2. Hệ thống kiểm tra giới hạn tần suất theo cặp `(IP, email)` thân thiện NAT phòng thi, xác thực mật khẩu Bcrypt và cấp JWT mang `session_id` mới kèm `token_version`.
  3. Phiên đăng nhập cũ (nếu có trên thiết bị khác) lập tức bị vô hiệu hóa khi thiết bị cũ gửi request tiếp theo (`401 AUTH_SESSION_REVOKED`).
  4. Giao diện lưu thông tin phiên và điều hướng về đúng không gian làm việc (`/teacher` hoặc `/student`).
- **Ngoại lệ chính**: Sai thông tin (`401`), vượt ngưỡng thử sai (`429`), trùng email đăng ký (`409`), phiên bị thu hồi do đổi mật khẩu hoặc nâng/hạ quyền (`401`).

### UC02: Quản lý Đề thi, Kho câu hỏi & Chia sẻ cùng Khoa
- **Tác nhân**: Giảng viên.
- **Tiền điều kiện**: Đã đăng nhập vai trò `teacher`.
- **Luồng chính**:
  1. Giảng viên tạo đề nháp (tiêu đề, thời lượng, giờ mở–đóng, lớp gắn đề tùy chọn, mật khẩu phòng thi tùy chọn, bật/tắt xáo trộn câu hỏi).
  2. Soạn câu hỏi theo 3 dạng (`single`, `multiple`, `true_false`) kèm ảnh sơ đồ/âm thanh nghe hiểu và giải thích đáp án qua 4 kênh: thêm thủ công, Dán nhanh hàng loạt (Bulk Import `.txt`/JSON), chọn từ Kho hoặc Rút ngẫu nhiên theo ma trận Dễ/Trung bình/Khó.
  3. Bấm **Xuất bản đề**: hệ thống kiểm tra tối thiểu 1 câu hỏi và giờ đóng đề ở tương lai, chuyển sang `published` đồng thời **tự động lưu các câu mới vào Kho câu hỏi cá nhân**.
  4. Khi cần tái sử dụng đề đã khóa hoặc chia sẻ cho đồng nghiệp cùng Khoa, giảng viên bật cờ **Chia sẻ cùng Khoa** hoặc bấm **Dùng lại đề (Clone)** để tạo bản nháp mới độc lập (khác Khoa hoàn toàn cô lập và không bao giờ lộ mật khẩu phòng thi hay bảng điểm).
- **Ngoại lệ chính**: Đề rỗng hoặc hết hạn đóng đề (`422`), sửa/xóa đề đang diễn ra hoặc đã có sinh viên thi (`409` — Quy tắc 1A).

### UC03: Quản lý Tài khoản Sinh viên & Đặt lại mật khẩu 1 chạm (`v1.7.0`)
- **Tác nhân**: Giảng viên, Giảng viên Quản trị (Admin).
- **Tiền điều kiện**: Đã đăng nhập vai trò `teacher`.
- **Luồng chính**:
  1. Giảng viên mở mục **Tài khoản sinh viên** (`/teacher/students`), tìm kiếm theo tên, email hoặc mã sinh viên trong phạm vi quản lý của mình (Admin xem toàn trường).
  2. Tạo mới, chỉnh sửa thông tin học vụ (Khoa, Ngành, Khóa, Mã SV) hoặc xóa mềm tài khoản sinh viên (giữ nguyên lịch sử điểm và tự thu hồi phiên).
  3. Khi sinh viên quên mật khẩu, giảng viên bấm **Đặt lại MK** (1 chạm): hệ thống sinh mật khẩu tạm ngẫu nhiên dạng `CMC-XXXXXX`, cập nhật bản băm mới, tăng `token_version` để thu hồi tức thì mọi phiên cũ và hiển thị hộp thoại sao chép 1 lần cho giảng viên gửi sinh viên.
- **Ngoại lệ chính**: Giảng viên khác phạm vi sở hữu (`403`), email đã tồn tại kể cả tài khoản xóa mềm (`409`).

### UC04: Vào phòng thi, Xáo trộn theo seed, Fullscreen & Chống mất bài ngoại tuyến
- **Tác nhân**: Sinh viên, Hệ thống.
- **Tiền điều kiện**: Đề thi ở trạng thái `published`, đang trong khung giờ mở; nếu đề gắn lớp thì sinh viên phải ở trạng thái `approved`.
- **Luồng chính**:
  1. Sinh viên chọn đề trên **Đề thi của tôi** / **Lịch thi** hoặc nhập Mã đề, nhập Mật khẩu phòng thi (nếu có) và xác nhận bắt đầu làm bài (yêu cầu vào chế độ Toàn màn hình).
  2. Hệ thống tạo hoặc phục hồi lượt thi, đồng bộ đồng hồ máy chủ (`X-Server-Time`), xáo trộn câu hỏi theo `attempt.ID` (khi bật trộn đề), ẩn hoàn toàn đáp án đúng & giải thích, đồng thời Frontend xáo trộn phương án A/B/C/D cố định theo seed.
  3. Sinh viên thao tác trên bảng câu hỏi (đã làm / đặt cờ / chưa làm); mỗi lần chọn đáp án đều lưu lên máy chủ và ghi đệm vào `localStorage`. Nếu mất mạng, banner cảnh báo ngoại tuyến hiện số câu chờ đồng bộ và tự đẩy lên khi có mạng trở lại.
  4. Rời tab, chuyển cửa sổ hoặc thoát Fullscreen ghi nhận vi phạm; chạm mốc 3/3 hệ thống tự động khóa, chấm điểm và nộp bài ngay.
- **Ngoại lệ chính**: Chưa xác nhận (`428`), sai mật khẩu phòng (`403`), chưa được duyệt vào lớp (`403`), quá giờ mở đề (`409`).

### UC05: Chấm điểm tự động, Sửa điểm & Cho thi lại 1 chạm (`v1.7.0`)
- **Tác nhân**: Sinh viên, Giảng viên, Hệ thống.
- **Tiền điều kiện**: Lượt thi kết thúc do sinh viên nộp bài, hết giờ, vi phạm 3 lần hoặc giảng viên buộc thu bài.
- **Luồng chính**:
  1. Hệ thống khóa phiên nộp bài nguyên tử, đối chiếu đáp án (hỗ trợ chấm All-or-Nothing cho câu nhiều đáp án), tính điểm tổng và chuyển trạng thái `completed`.
  2. Giảng viên xem chi tiết bài làm của từng thí sinh, có thể **Sửa điểm** kèm lý do giải trình (lưu `audit_logs` và gửi thông báo tới `/student/history/:id`).
  3. Khi thí sinh gặp sự cố kỹ thuật trong thời gian đề còn mở, giảng viên bấm **Cho thi lại** (`RESET_ATTEMPT`): hệ thống xóa sạch lượt thi cũ trong 1 giao dịch nguyên tử, ghi nhật ký kiểm toán và gửi thông báo trỏ thẳng tới `/student?retake=<MÃ_ĐỀ>`.
  4. Sinh viên bấm vào thông báo sẽ tự làm mới trang chủ và thấy ngay **Banner xanh "Được phép thi lại"** kèm nút **Bắt đầu thi lại ngay**.
- **Ngoại lệ chính**: Nộp bài trùng lặp (`409`), cho thi lại khi đề đã hết giờ đóng ca hoặc sinh viên vẫn đang thi (`409`).

### UC06: Xem lịch sử bài thi, Đáp án giải thích & Quy trình Phúc khảo 4 trạng thái
- **Tác nhân**: Sinh viên, Giảng viên.
- **Tiền điều kiện**: Bài thi đã hoàn thành; để gửi phúc khảo hoặc xem đáp án đúng thì ca thi phải đã kết thúc (`now > exam.end_time`).
- **Luồng chính**:
  1. Trước khi đóng ca thi, trang kết quả và lịch sử ẩn hoàn toàn đáp án đúng và giải thích (Quy tắc 3B). Sau khi đóng ca, đáp án chuẩn và lời giải tự động mở.
  2. Trong vòng 14 ngày sau giờ đóng ca, sinh viên gửi tối đa 1 đơn phúc khảo (`PENDING`); hệ thống gửi thông báo kèm link trực tiếp tới tab Phúc khảo của đề thi cho giảng viên.
  3. Giảng viên đối chiếu bài làm và xử lý theo máy trạng thái: **Phản hồi tạm (`REPLIED`)**, **Chấp thuận (`RESOLVED`, kèm cập nhật điểm mới & lưu `old_score`/`new_score`)** hoặc **Từ chối (`REJECTED`)**.
  4. Mọi cập nhật đều tự động thông báo về cho sinh viên kèm đường dẫn tới đúng bài thi.
- **Ngoại lệ chính**: Gửi trước giờ kết thúc đề (`409`), quá hạn 14 ngày (`422`), gửi đơn thứ 2 (`409`), sửa đơn đã đóng (`409`).

### UC07: Hệ thống Thông báo nội bộ điều hướng sâu (Deep-link Notifications)
- **Tác nhân**: Sinh viên, Giảng viên, Hệ thống.
- **Luồng chính**:
  1. Các sự kiện quan trọng (phúc khảo, sửa điểm, gia hạn giờ, buộc thu bài, cho thi lại, duyệt lớp, thông báo lớp mới) tạo bản ghi thông báo với `target_url` tương ứng.
  2. Thành phần chuông thông báo trên thanh tiêu đề đồng bộ định kỳ, hiển thị số lượng chưa đọc và cho phép đánh dấu đã đọc, đánh dấu tất cả hoặc xóa thông báo đã đọc.
  3. Khi bấm vào một mục, hệ thống tự điều hướng tới đúng màn hình đích (và kích hoạt sự kiện `app:refresh-route` làm mới dữ liệu ngay nếu người dùng đang đứng sẵn trên cùng trang).

### UC08: Nhật ký Kiểm toán (Audit Trail) & Silent Rotating JSON Logs
- **Tác nhân**: Giảng viên, Hệ thống.
- **Luồng chính**:
  1. Mọi can thiệp nhạy cảm (sửa điểm, gia hạn giờ, buộc thu bài, cho thi lại, nhân bản đề, sao chép câu hỏi, xóa đề, đặt lại mật khẩu, nộp bài, thu bài vi phạm) đều được ghi nguyên tử vào bảng `audit_logs` bất biến.
  2. Giảng viên tra cứu lịch sử can thiệp có phân trang trong phạm vi đề thi của mình.
  3. Song song đó, toàn bộ log HTTP, lỗi và truy vấn chậm đều được gắn `trace_id` và ghi xoay vòng vào tệp `backend/logs/app.log` mà không làm nhiễu màn hình dòng lệnh.

### UC09: Hồ sơ cá nhân, Danh bạ toàn trường & Phân quyền Admin
- **Tác nhân**: Sinh viên, Giảng viên, Giảng viên Quản trị (Admin).
- **Luồng chính**:
  1. Người dùng cập nhật họ tên, thông tin học vụ, tải trực tiếp ảnh đại diện/ảnh bìa từ máy tính (hoặc chọn mẫu bìa CMC), đổi mật khẩu hoặc bấm **Thu hồi toàn bộ phiên** để đăng xuất khỏi mọi máy phòng lab.
  2. Tra cứu **Danh bạ trường** theo tên, email, mã số, khoa, ngành, khóa và bấm xem hồ sơ công khai của thành viên khác.
  3. Riêng Giảng viên Quản trị (`is_admin`) có quyền chuyển đổi vai trò người dùng; hệ thống lập tức tăng `token_version` để đăng xuất phiên cũ của người bị đổi quyền và buộc đăng nhập lại đúng vai trò mới.

### UC10: Lớp học phần 3 chế độ ghi danh, Bảng tin tài liệu & Xem trước trực tuyến
- **Tác nhân**: Giảng viên, Sinh viên.
- **Luồng chính**:
  1. Giảng viên tạo lớp nhận mã 6 ký tự và link mời (`?join=CODE`), tùy chọn 3 chế độ: Mở tự do, Yêu cầu xét duyệt thành viên (`require_approval`), hoặc Khóa ghi danh (`is_enrollment_locked`), và có thể xoay mã lớp bất cứ lúc nào.
  2. Giảng viên đăng/ghim thông báo một chiều kèm liên kết YouTube (tự nhúng trình phát) hoặc tệp tài liệu đến 20 MB (`.pdf`, `.docx`, `.xlsx`, `.pptx`, `.txt`, `.md`, `.csv`, `.zip`, ảnh).
  3. Thành viên chính thức (`approved`) bấm **Xem trước** để đọc trực tiếp PDF, Word, Excel, Ảnh, Markdown/TXT/CSV ngay trên modal trong trình duyệt hoặc tải về máy.
  4. Hệ thống chặn xóa lớp nếu còn đề đã xuất bản hoặc đã có lượt thi (Quy tắc 6A).

### UC11: Giám sát phòng thi trực tiếp (Live Proctoring), Gia hạn giờ & Buộc thu bài (`v1.7.0`)
- **Tác nhân**: Giảng viên, Sinh viên.
- **Tiền điều kiện**: Đề thi đã xuất bản và có thí sinh đang làm bài.
- **Luồng chính**:
  1. Giảng viên mở tab **`● Giám sát trực tiếp`** trong trang Chi tiết đề thi (tự cập nhật mỗi 5 giây): theo dõi KPI đang thi / đã nộp / có vi phạm, tiến độ số câu đã trả lời và đồng hồ đếm ngược trực tiếp của từng sinh viên.
  2. Khi có thí sinh gặp sự cố máy/mạng, giảng viên bấm **`+5p`** hoặc **Gia hạn giờ** (tối đa `+180` phút tích lũy) kèm ghi chú.
  3. Khi cần kết thúc sớm một lượt thi, giảng viên bấm **Buộc thu bài** kèm lý do: hệ thống chấm điểm ngay các đáp án đã lưu, đóng lượt thi và gửi thông báo tới `/student/attempts/:id/result`.
  4. Phòng thi của sinh viên đồng bộ nhịp 10 giây (`GET /api/student/attempts/:id/status`) để tự cộng thêm phút trên đồng hồ đếm ngược hoặc tự chuyển trang Kết quả ngay khi bị thu bài.

### UC12: Phổ điểm Histogram (0–10), Item Analysis & Xuất Biên bản A4 (Word `.doc` / PDF) (`v1.7.0`)
- **Tác nhân**: Giảng viên.
- **Tiền điều kiện**: Đề thi hoặc Lớp học phần đã có dữ liệu bài nộp.
- **Luồng chính**:
  1. Trong tab **Bảng điểm** của đề thi, giảng viên xem **Biểu đồ Phổ điểm Histogram 10 khoảng (0–10)** kèm Trung vị, Độ lệch chuẩn, Tỷ lệ đạt và phân bổ xếp loại A–F.
  2. Dưới bảng phân tích câu hỏi (**Item Analysis**), hệ thống tự gắn cảnh báo 3 mức: **Quá khó / Nghi sai đáp án (`<20%`)**, **Cần rà soát (`20–30%`)** và **Quá dễ (`>95%`)**.
  3. Bấm **Xem & Xuất biên bản A4** (ở đề thi) hoặc **Xem & Xuất sổ điểm A4** (ở lớp học phần) để mở **Modal Xem trước trang A4** trực quan (tự xoay khổ ngang khi sổ điểm có từ 4 đề trở lên).
  4. Giảng viên tùy chọn sửa trực tiếp *Khoa/Đơn vị*, *Cán bộ coi thi/Xác nhận*, *Ghi chú chung*, rồi chọn **Lưu về máy (`.doc` Word)** hoặc **In / Lưu PDF**.

### UC13: Chia sẻ nhanh qua Mã QR công khai & Trợ lý Hỗ trợ thông minh v2 (`v1.7.0`)
- **Tác nhân**: Giảng viên, Sinh viên, Khách trình chiếu demo.
- **Luồng chính**:
  1. Khi khởi chạy Docker Compose ở chế độ Demo/Dev, dịch vụ `tunnel` tự thiết lập đường truyền HTTPS công khai, in mã QR quét được ra terminal và chia sẻ URL cho Backend qua endpoint `/api/system/share`.
  2. Người dùng bấm nút **`Chia sẻ QR`** trên thanh xanh đầu trang web để chiếu mã QR sắc nét cho điện thoại hoặc máy tính khác quét vào kiểm thử tức thì (4G/5G/WiFi).
  3. Khi cần giải đáp nghiệp vụ hoặc thông tin 5 cơ sở Trường ĐH CMC, người dùng mở hộp **Hỗ trợ CMCU**: bộ máy ngôn ngữ cục bộ v2 xử lý lỗi gõ sai chính tả, từ viết tắt/teencode, song ngữ VI/EN trên 32 chủ đề và luôn gợi ý 3 chủ đề gần nhất bấm được khi câu hỏi chưa rõ nghĩa.

---

## 4. SƠ ĐỒ LUỒNG HOẠT ĐỘNG (FLOWCHARTS — CHUẨN NGHIỆP VỤ)

### 4.1. Luồng làm bài thi trực tuyến, Fullscreen chống gian lận & Chống mất bài ngoại tuyến

```mermaid
flowchart TD
    Start(["Sinh viên chọn đề thi"]) --> CheckAccess{"Kiểm tra lớp học phần, khung giờ & mật khẩu phòng"}
    CheckAccess -- "Không hợp lệ" --> Deny(["Từ chối vào phòng thi (403 / 409)"])
    CheckAccess -- "Hợp lệ" --> Confirm{"Xác nhận vào thi & Bật Toàn màn hình"}
    Confirm -- "Hủy" --> Start
    Confirm -- "Đồng ý" --> InitRoom["Khởi tạo hoặc phục hồi lượt thi, đồng bộ đồng hồ máy chủ & xáo trộn đề theo seed"]
    InitRoom --> ActiveExam["Hiển thị phòng thi 2 cột & Bật đồng bộ Heartbeat 10 giây"]

    ActiveExam --> Event{"Sự kiện trong phòng thi"}

    Event -- "Chọn đáp án" --> CacheLocal["Cập nhật bảng câu hỏi & lưu đệm trình duyệt"]
    CacheLocal --> OnlineCheck{"Có kết nối mạng?"}
    OnlineCheck -- "Trực tuyến" --> SyncServer["Gửi lưu đáp án tự động lên máy chủ"]
    OnlineCheck -- "Mất mạng" --> QueueOffline["Đưa vào hàng đợi ngoại tuyến & hiện banner cảnh báo"]
    SyncServer --> CheckTime
    QueueOffline --> CheckTime

    Event -- "Đặt cờ xem lại" --> MarkFlag["Đánh dấu màu vàng trên bảng câu hỏi"]
    MarkFlag --> CheckTime

    Event -- "Chuyển tab / Thoát Fullscreen" --> WarnRule["Ghi nhận vi phạm quy chế phòng thi"]
    WarnRule --> CheckStrike{"Số lần vi phạm >= 3?"}
    CheckStrike -- "Chưa (1 hoặc 2)" --> ShowWarn["Hiện hộp thoại cảnh báo & yêu cầu quay lại Toàn màn hình"]
    ShowWarn --> CheckTime
    CheckStrike -- "Đủ 3 lần" --> AutoGradeViolation["Hệ thống tự khóa, thu bài & ghi nhật ký đình chỉ"]

    Event -- "Nhận tín hiệu Heartbeat" --> CheckTeacherCmd{"Giảng viên gia hạn hay buộc thu bài?"}
    CheckTeacherCmd -- "Gia hạn giờ" --> UpdateClock["Cộng thêm phút trực tiếp trên đồng hồ đếm ngược"]
    UpdateClock --> CheckTime
    CheckTeacherCmd -- "Buộc thu bài" --> ShowResult

    CheckTime{"Kiểm tra thời gian còn lại"} -- "Còn giờ" --> Event
    CheckTime -- "Hết giờ" --> AutoGradeTimeout["Hệ thống tự động nộp & chấm bài hết giờ"]

    Event -- "Bấm Nộp bài" --> ConfirmSubmit{"Xác nhận hoàn tất bài thi?"}
    ConfirmSubmit -- "Quay lại" --> Event
    ConfirmSubmit -- "Nộp bài" --> ManualGrade["Chấm điểm tự động nguyên tử & đóng lượt thi"]

    AutoGradeViolation --> ShowResult
    AutoGradeTimeout --> ShowResult
    ManualGrade --> ShowResult["Xóa bộ đệm trình duyệt & chuyển sang trang Kết quả"]
    ShowResult --> Done(["Kết thúc lượt thi"])
```

### 4.2. Luồng Giám sát trực tiếp (Live Proctoring) & Cấp quyền Thi lại (`v1.7.0`)

```mermaid
flowchart TD
    OpenExam(["Giảng viên mở Chi tiết đề thi"]) --> Mode{"Chọn nghiệp vụ điều hành"}

    Mode -- "Tab Giám sát trực tiếp" --> PollLive["Tải trạng thái ca thi tự động mỗi 5 giây"]
    PollLive --> Inspect["Theo dõi tiến độ câu làm, thời gian còn lại & số lần vi phạm"]
    Inspect --> Action{"Hành động can thiệp"}
    Action -- "Gia hạn thời gian" --> CheckCap{"Tổng gia hạn <= 180 phút?"}
    CheckCap -- "Vượt giới hạn" --> RejectCap["Thông báo vượt ngưỡng tối đa"]
    CheckCap -- "Hợp lệ" --> ApplyExtend["Cập nhật thời gian gia hạn, ghi kiểm toán & gửi thông báo"]
    ApplyExtend --> SyncStudent1["Phòng thi sinh viên tự cộng giờ qua Heartbeat"]

    Action -- "Buộc thu bài" --> ApplyForce["Chấm điểm đáp án đã lưu, đóng bài, ghi kiểm toán & gửi thông báo kết quả"]
    ApplyForce --> SyncStudent2["Phòng thi sinh viên tự chuyển sang trang Kết quả"]

    Mode -- "Tab Bảng điểm -> Cho thi lại" --> CheckReset{"Đề còn hạn mở & SV không đang làm dở?"}
    CheckReset -- "Không thỏa" --> RejectReset["Từ chối xóa lượt thi (409)"]
    CheckReset -- "Hợp lệ" --> DoReset["Xóa lượt thi cũ nguyên tử, ghi kiểm toán & gửi thông báo thi lại"]
    DoReset --> StudentClick["Sinh viên bấm chuông thông báo"]
    StudentClick --> RetakeBanner["Mở Trang chủ SV kèm Banner xanh Bắt đầu thi lại ngay"]
```

### 4.3. Vòng đời và quy trình xử lý đơn Phúc khảo 4 trạng thái

```mermaid
flowchart TD
    Submitted(["Sinh viên đã hoàn thành bài thi"]) --> CheckEnded{"Ca thi đã qua giờ đóng đề?"}
    CheckEnded -- "Chưa kết thúc" --> WaitEnd["Chưa mở đáp án & chưa cho gửi phúc khảo"]
    CheckEnded -- "Đã kết thúc" --> ReviewKey["Xem đáp án chuẩn & giải thích chi tiết"]
    ReviewKey --> NeedAppeal{"Có đề nghị phúc khảo trong hạn 14 ngày?"}
    NeedAppeal -- "Không" --> Accept(["Chấp nhận kết quả"])
    NeedAppeal -- "Có" --> SubmitAppeal["Gửi đơn phúc khảo (tối đa 1 đơn mỗi bài thi)"]
    SubmitAppeal --> Pending["Đơn ở trạng thái Chờ xử lý (PENDING) & gửi thông báo cho Giảng viên"]
    Pending --> TeacherOpen["Giảng viên đối chiếu bài làm chi tiết"]
    TeacherOpen --> Decision{"Quyết định xử lý của Giảng viên"}
    Decision -- "Phản hồi trao đổi" --> Replied["Chuyển sang Đã phản hồi (REPLIED) & báo cho Sinh viên"]
    Replied --> TeacherOpen
    Decision -- "Từ chối" --> Rejected["Chuyển sang Từ chối (REJECTED) & báo kết quả"]
    Rejected --> Closed(["Đóng đơn phúc khảo"])
    Decision -- "Chấp thuận" --> AdjustScore["Cập nhật điểm mới, lưu vết điểm cũ/mới & ghi Nhật ký kiểm toán"]
    AdjustScore --> Resolved["Chuyển sang Đã giải quyết (RESOLVED) & báo điểm mới"]
    Resolved --> Closed
```

---

## 5. SƠ ĐỒ TUẦN TỰ HỆ THỐNG (SEQUENCE DIAGRAMS — CHUẨN UML)

### 5.1. Sequence 1: Luồng làm bài thi trực tuyến, Auto-save/Offline & Chống gian lận

```mermaid
sequenceDiagram
    autonumber
    actor Student as Sinh viên
    participant SPA as Phòng thi (React SPA)
    participant API as Cổng API & Bảo mật
    participant Svc as Dịch vụ Tổ chức thi
    participant Repo as Kho lưu trữ dữ liệu

    Note over Student, Repo: Giai đoạn 1 - Vào phòng thi và Xáo trộn theo seed
    Student->>SPA: Xác nhận vào thi (nhập mật khẩu phòng nếu có)
    SPA->>API: Yêu cầu bắt đầu hoặc tiếp tục bài thi
    API->>Svc: Xác thực vai trò Sinh viên và kiểm tra điều kiện mở ca
    Svc->>Repo: Tạo mới hoặc phục hồi lượt thi hợp lệ
    Repo-->>Svc: Trả về lượt thi và danh sách câu hỏi
    Svc->>Svc: Xáo trộn câu hỏi theo mã lượt thi và ẩn đáp án đúng
    Svc-->>SPA: Trả đề thi an toàn, thời gian còn lại và giờ máy chủ
    SPA->>SPA: Xáo trộn phương án A/B/C/D theo seed và bật Toàn màn hình

    Note over Student, Repo: Giai đoạn 2 - Tự động lưu bài và Hàng đợi ngoại tuyến
    Student->>SPA: Chọn phương án trả lời
    SPA->>SPA: Ánh xạ ngược về phương án gốc và lưu đệm trình duyệt
    alt Đang trực tuyến
        SPA->>API: Gửi gói lưu đáp án tự động
        API->>Svc: Kiểm tra hạn nộp bài trong thời gian ân hạn
        Svc->>Repo: Cập nhật đáp án nguyên tử chống trùng lặp
        Repo-->>SPA: Xác nhận đã lưu thành công
    else Mất kết nối mạng
        SPA->>SPA: Đưa vào hàng đợi ngoại tuyến và hiện banner cảnh báo
        SPA->>API: Tự động gửi lại toàn bộ gói đệm khi mạng phục hồi
        API->>Repo: Đồng bộ đáp án lên máy chủ
        Repo-->>SPA: Xác nhận đồng bộ hoàn tất
    end

    Note over Student, Repo: Giai đoạn 3 - Giám sát vi phạm và Nộp bài
    Student->>SPA: Thoát Toàn màn hình hoặc chuyển tab
    SPA->>API: Báo cáo sự kiện vi phạm phòng thi
    API->>Svc: Tăng bộ đếm vi phạm và kiểm tra ngưỡng 3 lần
    alt Dưới 3 lần vi phạm
        Svc-->>SPA: Cảnh báo vi phạm và yêu cầu quay lại Toàn màn hình
    else Đủ 3 lần vi phạm
        Svc->>Repo: Khóa lượt thi, chấm điểm tự động và ghi nhật ký đình chỉ
        Repo-->>SPA: Tự động thu bài và chuyển sang trang Kết quả
    end

    Student->>SPA: Xác nhận nộp bài (hoặc hết giờ)
    SPA->>API: Yêu cầu nộp bài và chấm điểm
    API->>Svc: Khóa lượt thi chống nộp trùng và đối soát đáp án
    Svc->>Repo: Lưu kết quả điểm số và ghi nhật ký nộp bài
    Repo-->>SPA: Trả về kết quả bài thi và xóa bộ đệm trình duyệt
```

### 5.2. Sequence 2: Vòng đời Đề thi, Khóa toàn vẹn 409, Tự động lưu Kho & Chia sẻ cùng Khoa

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as Giảng viên
    participant API as Cổng API & Bảo mật
    participant Svc as Dịch vụ Đề thi & Kho
    participant Repo as Kho lưu trữ dữ liệu

    Note over Teacher, Repo: Bước 1 - Tạo đề nháp, Soạn câu hỏi và Xuất bản
    Teacher->>API: Tạo đề thi mới ở trạng thái bản nháp
    API->>Svc: Kiểm tra lớp học phần và sinh mã đề duy nhất
    Svc->>Repo: Lưu đề nháp mới
    Repo-->>Teacher: Trả về thông tin đề nháp

    Teacher->>API: Thêm câu hỏi (lẻ / Bulk Import / Rút ngẫu nhiên từ Kho)
    API->>Svc: Xác minh đề đang ở trạng thái nháp và chuẩn hóa đáp án
    Svc->>Repo: Lưu danh sách câu hỏi vào đề
    Repo-->>Teacher: Xác nhận thêm câu hỏi thành công

    Teacher->>API: Yêu cầu xuất bản đề thi
    API->>Svc: Kiểm tra số câu hỏi và thời điểm đóng đề hợp lệ
    Svc->>Repo: Chuyển trạng thái đề sang Đã xuất bản và tự động lưu câu mới vào Kho cá nhân
    Repo-->>Teacher: Thông báo xuất bản thành công kèm số câu đã lưu Kho

    Note over Teacher, Repo: Bước 2 - Khóa bảo vệ toàn vẹn (Quy tắc 1A)
    Teacher->>API: Yêu cầu chỉnh sửa đề đang thi / đã có lượt / đã kết thúc
    API->>Svc: Kiểm tra trạng thái ca thi và số lượt làm bài
    Svc-->>Teacher: Từ chối thao tác (HTTP 409) nhằm bảo toàn kết quả thi

    Note over Teacher, Repo: Bước 3 - Chia sẻ cùng Khoa và Nhân bản đề (Clone)
    Teacher->>API: Bật chế độ chia sẻ mẫu đề cho đồng nghiệp cùng Khoa
    API->>Repo: Cập nhật trạng thái chia sẻ (ẩn mật khẩu phòng và bảng điểm)
    Teacher->>API: Nhân bản đề của mình hoặc đề chia sẻ cùng Khoa
    API->>Svc: Kiểm tra quyền sở hữu hoặc cùng Khoa hợp lệ
    Svc->>Repo: Tạo bản nháp mới, sao chép câu hỏi và ghi nhật ký kiểm toán
    Repo-->>Teacher: Trả về đề nháp mới sẵn sàng chỉnh sửa
```

### 5.3. Sequence 3: Lớp học phần 3 chế độ ghi danh, Duyệt thành viên & Tài liệu lớp

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as Giảng viên
    actor Student as Sinh viên
    participant API as Cổng API Lớp học
    participant Svc as Dịch vụ Lớp học & Thông báo
    participant Repo as Kho lưu trữ dữ liệu

    Teacher->>API: Tạo lớp học phần và chọn chế độ ghi danh
    API->>Svc: Sinh mã lớp 6 ký tự duy nhất
    Svc->>Repo: Lưu lớp học phần mới
    Repo-->>Teacher: Trả về mã lớp và liên kết mời

    Student->>API: Nhập mã lớp để tham gia
    API->>Svc: Kiểm tra mã lớp, khóa ghi danh và trùng lặp thành viên
    alt Lớp khóa ghi danh
        Svc-->>Student: Từ chối ghi danh (HTTP 403)
    else Lớp bật xét duyệt
        Svc->>Repo: Tạo yêu cầu thành viên ở trạng thái Chờ duyệt
        Svc->>Repo: Gửi thông báo duyệt thành viên tới Giảng viên
        Repo-->>Student: Thông báo đang chờ Giảng viên phê duyệt
        Teacher->>API: Phê duyệt sinh viên vào lớp
        API->>Svc: Chuyển trạng thái thành viên sang Chính thức và báo tin cho Sinh viên
    else Lớp mở tự do
        Svc->>Repo: Ghi nhận thành viên Chính thức ngay lập tức
        Svc->>Repo: Gửi thông báo thành viên mới tới Giảng viên
        Repo-->>Student: Tham gia lớp học thành công
    end

    Teacher->>API: Đăng thông báo lớp đính kèm tệp PDF/Word/Excel hoặc link YouTube
    API->>Svc: Lưu thông báo và gửi tin tới các thành viên chính thức
    Student->>API: Mở xem trước hoặc tải tệp đính kèm lớp học
    API->>Svc: Xác minh tư cách thành viên chính thức trước khi cấp luồng tệp
    Svc-->>Student: Trả tệp tài liệu để xem trước trực tuyến hoặc tải về
```

### 5.4. Sequence 4: Quy trình Phúc khảo 4 trạng thái & Thông báo điều hướng sâu

```mermaid
sequenceDiagram
    autonumber
    actor Student as Sinh viên
    actor Teacher as Giảng viên
    participant API as Cổng API Phúc khảo
    participant Svc as Dịch vụ Phúc khảo & Thông báo
    participant Repo as Kho lưu trữ dữ liệu

    Student->>API: Gửi đơn phúc khảo cho bài thi đã nộp
    API->>Svc: Kiểm tra chính chủ, ca thi đã kết thúc, trong hạn 14 ngày và chưa có đơn
    Svc->>Repo: Lưu đơn phúc khảo ở trạng thái Chờ xử lý
    Svc->>Repo: Gửi thông báo kèm liên kết tới tab Phúc khảo cho Giảng viên
    Repo-->>Student: Xác nhận đã tiếp nhận đơn phúc khảo

    Teacher->>API: Mở thông báo và xem chi tiết bài làm kèm đơn phúc khảo
    API->>Repo: Tải đơn phúc khảo và chi tiết từng câu trả lời của thí sinh
    Repo-->>Teacher: Hiển thị thông tin đối chiếu

    Teacher->>API: Chốt xử lý đơn (Phản hồi / Từ chối / Chấp thuận kèm điểm mới)
    API->>Svc: Xác minh đơn chưa đóng và thực thi cập nhật trạng thái
    Svc->>Repo: Cập nhật đơn phúc khảo, lưu vết điểm cũ/mới và ghi Nhật ký kiểm toán
    Svc->>Repo: Gửi thông báo kết quả phúc khảo tới Sinh viên
    Repo-->>Teacher: Hoàn tất xử lý phúc khảo
```

### 5.5. Sequence 5: Sửa điểm, Cho thi lại (`?retake=CODE`) & Nhật ký kiểm toán

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as Giảng viên
    actor Student as Sinh viên
    participant API as Cổng API Giảng viên
    participant Svc as Dịch vụ Khảo thí & Thông báo
    participant Repo as Kho lưu trữ dữ liệu

    Note over Teacher, Repo: Trường hợp A - Hiệu chỉnh điểm bài thi đã nộp
    Teacher->>API: Gửi yêu cầu cập nhật điểm mới kèm lý do giải trình
    API->>Svc: Xác minh quyền sở hữu đề và điểm hợp lệ trong thang điểm
    Svc->>Repo: Cập nhật điểm trong giao dịch nguyên tử và ghi Nhật ký kiểm toán
    Svc->>Repo: Gửi thông báo hiệu chỉnh điểm trỏ tới lịch sử bài thi của Sinh viên
    Repo-->>Teacher: Xác nhận cập nhật điểm thành công

    Note over Teacher, Repo: Trường hợp B - Cấp quyền thi lại (Reset Attempt)
    Teacher->>API: Bấm Cho thi lại trên lượt thi của Sinh viên
    API->>Svc: Kiểm tra đề vẫn còn mở và lượt thi không còn đang làm dở
    Svc->>Repo: Xóa đơn phúc khảo, câu trả lời và lượt thi cũ trong 1 giao dịch + ghi Nhật ký kiểm toán
    Svc->>Repo: Gửi thông báo "Được phép thi lại" trỏ thẳng tới /student?retake=MÃ_ĐỀ
    Repo-->>Teacher: Xác nhận đã mở lại lượt thi cho Sinh viên

    Student->>API: Bấm chuông thông báo và mở trang chủ Sinh viên
    API-->>Student: Tự làm mới danh sách đề và hiển thị Banner xanh "Bắt đầu thi lại ngay"
```

### 5.6. Sequence 6: Giám sát trực tiếp, Gia hạn giờ, Buộc thu bài & Đồng bộ Heartbeat 10s (`v1.7.0`)

```mermaid
sequenceDiagram
    autonumber
    actor Teacher as Giảng viên (Live Proctoring)
    participant API as Cổng API Khảo thí
    participant Svc as Dịch vụ Giám sát & Phòng thi
    participant Repo as Kho lưu trữ dữ liệu
    participant StudentUI as Phòng thi Sinh viên (Heartbeat 10s)

    loop Tự động cập nhật mỗi 5 giây
        Teacher->>API: Tải danh sách giám sát trực tiếp của ca thi
        API->>Svc: Tổng hợp thí sinh đang thi, tiến độ câu đã chọn, vi phạm và thời gian còn lại
        Svc-->>Teacher: Cập nhật bảng điều khiển trực tiếp
    end

    Note over Teacher, StudentUI: Kịch bản 1 - Giảng viên gia hạn thêm thời gian làm bài
    Teacher->>API: Yêu cầu gia hạn thêm phút kèm lý do
    API->>Svc: Kiểm tra giới hạn cộng dồn tối đa 180 phút
    Svc->>Repo: Cộng phút gia hạn nguyên tử, ghi Nhật ký kiểm toán và gửi thông báo
    Repo-->>Teacher: Xác nhận hạn chót mới
    StudentUI->>API: Gửi nhịp Heartbeat kiểm tra trạng thái lượt thi
    API-->>StudentUI: Trả về thời gian còn lại mới đã cộng phút gia hạn
    StudentUI->>StudentUI: Tự động cập nhật đồng hồ đếm ngược và hiện thông báo

    Note over Teacher, StudentUI: Kịch bản 2 - Giảng viên buộc thu bài ngay lập tức
    Teacher->>API: Yêu cầu buộc thu bài kèm lý do
    API->>Svc: Khóa lượt thi đang diễn ra và tự động chấm điểm các đáp án đã lưu
    Svc->>Repo: Chốt trạng thái hoàn thành, ghi Nhật ký kiểm toán và gửi thông báo kết quả
    Repo-->>Teacher: Trả về điểm số đã chấm
    StudentUI->>API: Gửi nhịp Heartbeat tiếp theo
    API-->>StudentUI: Báo bài thi đã được giảng viên thu bài kèm điểm số
    StudentUI->>StudentUI: Tự động chuyển thẳng sang trang Kết quả bài thi
```

---

## 6. ĐẶC TẢ API (`89 ENDPOINTS`) VÀ CÁC LỚP BẢO MẬT

### 6.1. Danh mục API Endpoints (`v1.7.0`)

Các endpoint có xác thực yêu cầu header `Authorization: Bearer <jwt_token>`. Hỗ trợ `Accept-Language: vi | en` và `X-Trace-ID`.

#### A. Nhóm Hệ thống, Chia sẻ QR, Media & Xác thực (5 endpoints)
| Method | Endpoint | Quyền hạn | Mô tả chức năng |
| :--- | :--- | :--- | :--- |
| `GET`/`HEAD` | `/health` | Public | Kiểm tra trạng thái hoạt động của máy chủ |
| `GET` | `/api/system/share` | Public | Lấy link HTTPS công khai hiện tại từ dịch vụ `tunnel` cho nút **Chia sẻ QR** |
| `GET` | `/api/media/:filename` | Public | Phục vụ ảnh sơ đồ & âm thanh câu hỏi (hỗ trợ HTTP Range tua audio) |
| `POST` | `/api/auth/register` | Public | Đăng ký tài khoản sinh viên mới |
| `POST` | `/api/auth/login` | Public | Đăng nhập (Rate Limit theo cặp `(IP, email)` + Single Active Session) |

#### B. Nhóm Hồ sơ, Danh bạ & Phân quyền Admin (5 endpoints)
| Method | Endpoint | Quyền hạn | Mô tả chức năng |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/profile` | Auth | Xem hồ sơ cá nhân |
| `PUT` | `/api/profile` | Auth | Cập nhật thông tin học vụ, ảnh đại diện/ảnh bìa, đổi mật khẩu (tự thu hồi phiên cũ) |
| `POST` | `/api/profile/revoke-sessions` | Auth | Thu hồi toàn bộ phiên đăng nhập trên mọi thiết bị |
| `GET` | `/api/users/directory` | Auth | Tra cứu danh bạ toàn trường (lọc theo tên, mã số, vai trò, khoa, ngành, khóa) |
| `PATCH` | `/api/teacher/users/:id/role` | Admin | Chuyển đổi vai trò Giảng viên ↔ Sinh viên (tự thu hồi token phiên cũ của đối tượng) |

#### C. Nhóm Lớp học phần, Thông báo lớp, Tài liệu & Sổ điểm (18 endpoints)
| Method | Endpoint | Quyền hạn | Mô tả chức năng |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/classes` | Auth | Danh sách lớp học phần (có phân trang) |
| `GET` | `/api/classes/:id` | Auth | Chi tiết lớp (thành viên, đề thi, bảng tin) |
| `GET` | `/api/classes/:id/announcements` | Auth | Danh sách thông báo một chiều của lớp |
| `GET` | `/api/classes/:id/announcements/:announcementId/download` | Auth | Tải/xem trước tệp đính kèm thông báo lớp (chặn SV chưa `approved`) |
| `POST` | `/api/teacher/classes` | Teacher | Tạo lớp học phần (sinh mã 6 ký tự, tùy chọn khóa/duyệt) |
| `PUT` | `/api/teacher/classes/:id` | Teacher | Cập nhật thông tin & chế độ ghi danh |
| `POST` | `/api/teacher/classes/:id/rotate-code` | Teacher | Xoay mã tham gia lớp 6 ký tự mới |
| `DELETE` | `/api/teacher/classes/:id` | Teacher | Xóa lớp (chặn `409` nếu còn đề công bố / lượt thi — Quy tắc 6A) |
| `POST` | `/api/teacher/classes/:id/members` | Teacher | Thêm sinh viên trực tiếp vào lớp |
| `POST` | `/api/teacher/classes/:id/members/approve-all` | Teacher | Duyệt toàn bộ sinh viên đang chờ vào lớp |
| `PATCH` | `/api/teacher/classes/:id/members/:studentId/approve` | Teacher | Duyệt một sinh viên đang chờ vào lớp |
| `DELETE` | `/api/teacher/classes/:id/members/:studentId/reject` | Teacher | Từ chối yêu cầu tham gia lớp |
| `DELETE` | `/api/teacher/classes/:id/members/:studentId` | Teacher | Xóa sinh viên khỏi lớp |
| `POST` | `/api/teacher/classes/:id/announcements` | Teacher | Đăng thông báo lớp kèm tệp/YouTube/ghim bài |
| `PUT` | `/api/teacher/classes/:id/announcements/:announcementId` | Teacher | Chỉnh sửa thông báo lớp |
| `DELETE` | `/api/teacher/classes/:id/announcements/:announcementId` | Teacher | Xóa thông báo lớp |
| `GET` | `/api/teacher/classes/:id/gradebook` | Teacher | Lấy ma trận sổ điểm lớp (phục vụ hiển thị, CSV & Xem trước A4) |
| `POST` | `/api/student/classes/join` | Student | Ghi danh lớp học bằng mã 6 ký tự |

#### D. Nhóm Giảng viên — Đề thi, Kho câu hỏi, Giám sát trực tiếp, Điểm số, Phúc khảo & Sinh viên (43 endpoints)
| Method | Endpoint | Quyền hạn | Mô tả chức năng |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/teacher/uploads` | Teacher | Tải tệp ảnh/audio câu hỏi hoặc tài liệu lớp (kiểm tra magic bytes) |
| `GET` | `/api/teacher/exams` | Teacher | Danh sách đề của tôi (`scope=mine`) hoặc chia sẻ cùng Khoa (`scope=department`) |
| `POST` | `/api/teacher/exams` | Teacher | Tạo đề thi mới ở trạng thái `draft` |
| `GET` | `/api/teacher/exams/:id` | Teacher | Chi tiết đề thi và danh sách câu hỏi |
| `POST` | `/api/teacher/exams/:id/clone` | Teacher | Nhân bản đề của mình hoặc đề chia sẻ cùng Khoa sang bản nháp mới |
| `PUT` | `/api/teacher/exams/:id` | Teacher | Cập nhật đề thi (khóa `409` theo Quy tắc 1A) |
| `PATCH` | `/api/teacher/exams/:id/share` | Teacher | Bật/tắt chia sẻ mẫu đề cho đồng nghiệp cùng Khoa |
| `DELETE` | `/api/teacher/exams/:id` | Teacher | Xóa đề thi chưa có lượt làm bài |
| `PATCH` | `/api/teacher/exams/:id/publish` | Teacher | Xuất bản đề & tự động lưu câu hỏi mới vào Kho cá nhân |
| `POST` | `/api/teacher/exams/:id/questions` | Teacher | Thêm câu hỏi mới vào đề nháp |
| `POST` | `/api/teacher/exams/:id/questions/bulk` | Teacher | Nhập hàng loạt câu hỏi (Bulk Import) |
| `POST` | `/api/teacher/exams/:id/questions/copy` | Teacher | Sao chép câu hỏi từ Kho cá nhân / Kho chung cùng Khoa / đề cũ |
| `POST` | `/api/teacher/exams/:id/questions/random-draw` | Teacher | Rút ngẫu nhiên câu hỏi từ Kho theo ma trận độ khó |
| `POST` | `/api/teacher/exams/:id/questions/save-to-bank` | Teacher | Lưu câu hỏi của đề vào Kho cá nhân |
| `GET` | `/api/teacher/questions` | Teacher | Danh sách câu hỏi từ các đề của giảng viên |
| `PUT` | `/api/teacher/questions/:id` | Teacher | Sửa câu hỏi trong đề nháp |
| `DELETE` | `/api/teacher/questions/:question_id` | Teacher | Xóa câu hỏi trong đề nháp |
| `GET` | `/api/teacher/question-bank` | Teacher | Danh sách Kho câu hỏi cá nhân hoặc Kho chung cùng Khoa |
| `POST` | `/api/teacher/question-bank` | Teacher | Thêm câu hỏi vào Kho |
| `POST` | `/api/teacher/question-bank/bulk` | Teacher | Nhập hàng loạt vào Kho |
| `PUT` | `/api/teacher/question-bank/:id` | Teacher | Sửa câu hỏi trong Kho cá nhân |
| `PATCH` | `/api/teacher/question-bank/:id/share` | Teacher | Bật/tắt chia sẻ câu hỏi Kho cùng Khoa |
| `DELETE` | `/api/teacher/question-bank/:id` | Teacher | Xóa câu hỏi khỏi Kho cá nhân |
| `GET` | `/api/teacher/exams/:id/results` | Teacher | Bảng điểm chi tiết, thống kê & **Item Analysis** từng câu hỏi |
| `GET` | `/api/teacher/exams/:id/live` | Teacher | **Giám sát trực tiếp** tiến độ, thời gian còn lại & vi phạm thí sinh (`v1.7.0`) |
| `GET` | `/api/teacher/exams/:id/results/export` | Teacher | Xuất bảng điểm `.csv` UTF-8 BOM chống CSV Formula Injection |
| `GET` | `/api/teacher/attempts/:id` | Teacher | Xem chi tiết bài làm của một thí sinh |
| `PATCH` | `/api/teacher/attempts/:id/score` | Teacher | Hiệu chỉnh điểm kèm lý do + Audit Log |
| `POST` | `/api/teacher/attempts/:id/extend` | Teacher | **Gia hạn thời gian làm bài** (tối đa +180 phút tích lũy) (`v1.7.0`) |
| `POST` | `/api/teacher/attempts/:id/force-submit` | Teacher | **Buộc thu bài & chấm điểm tự động** ngay lập tức (`v1.7.0`) |
| `DELETE` | `/api/teacher/attempts/:id` | Teacher | Xóa lượt thi **Cho thi lại** (`target_url=/student?retake=CODE`) + Audit Log |
| `GET` | `/api/teacher/audit-logs` | Teacher | Tra cứu nhật ký kiểm toán phân trang |
| `GET` | `/api/teacher/students` | Teacher | Danh sách sinh viên trong phạm vi giảng viên |
| `POST` | `/api/teacher/students` | Teacher | Tạo tài khoản sinh viên mới |
| `PUT` | `/api/teacher/students/:id` | Teacher | Cập nhật thông tin sinh viên |
| `POST` | `/api/teacher/students/:id/reset-password` | Teacher | **Đặt lại mật khẩu SV 1 chạm** (`CMC-XXXXXX`) & thu hồi phiên cũ (`v1.7.0`) |
| `DELETE` | `/api/teacher/students/:id` | Teacher | Xóa mềm tài khoản sinh viên & thu hồi phiên |
| `GET` | `/api/teacher/exams/:id/appeals` | Teacher | Danh sách đơn phúc khảo theo đề (phân trang, lọc trạng thái) |
| `GET` | `/api/teacher/appeals/:appealId` | Teacher | Xem chi tiết đơn phúc khảo và bài làm |
| `PATCH` | `/api/teacher/appeals/:appealId/reply` | Teacher | Phản hồi trao đổi tạm (`REPLIED`) |
| `PATCH` | `/api/teacher/appeals/:appealId/reject` | Teacher | Từ chối đơn phúc khảo (`REJECTED`) |
| `PATCH` | `/api/teacher/appeals/:appealId/resolve` | Teacher | Chấp thuận đơn phúc khảo (`RESOLVED`) |

#### E. Nhóm Sinh viên — Phòng thi, Heartbeat, Lịch sử & Phúc khảo (12 endpoints)
| Method | Endpoint | Quyền hạn | Mô tả chức năng |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/student/exams/available` | Student | Danh sách đề thi được phép tham gia (công khai + lớp `approved`) |
| `GET` | `/api/student/exams/lookup` | Student | Tra cứu đề thi theo mã đề (Rate Limit) |
| `POST` | `/api/student/exams/:id/start` | Student | Bắt đầu hoặc tiếp tục làm bài (ẩn đáp án & xáo trộn theo seed) |
| `POST` | `/api/student/attempts/:id/save` | Student | Tự động lưu đáp án nguyên tử |
| `POST` | `/api/student/attempts/:id/violation` | Student | Ghi nhận vi phạm phòng thi (tự thu bài khi đạt 3 lần) |
| `POST` | `/api/student/attempts/:id/submit` | Student | Nộp bài và chấm điểm tự động nguyên tử |
| `GET` | `/api/student/attempts/:attempt_id/status` | Student | **Heartbeat 10s** đồng bộ gia hạn giờ & trạng thái thu bài (`v1.7.0`) |
| `GET` | `/api/student/attempts/:id/result` | Student | Xem kết quả sau khi nộp (ẩn đáp án đúng nếu chưa quá `end_time`) |
| `GET` | `/api/student/attempts` | Student | Danh sách các lượt thi của sinh viên |
| `GET` | `/api/student/history` | Student | Lịch sử bài thi & trạng thái phúc khảo (phân trang) |
| `GET` | `/api/student/history/:submissionId` | Student | Chi tiết bài làm (mở đáp án & giải thích sau `end_time`) |
| `POST` | `/api/student/appeals` | Student | Gửi đơn phúc khảo (sau `end_time`, trong hạn 14 ngày, tối đa 1 đơn/bài) |

#### F. Nhóm Lịch thi & Thông báo nội bộ (6 endpoints)
| Method | Endpoint | Quyền hạn | Mô tả chức năng |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/exams/schedule` | Auth | Thời khóa biểu ca thi (Đang mở / Sắp diễn ra / Đã kết thúc) |
| `GET` | `/api/notifications` | Auth | Lấy thông báo mới nhất kèm số chưa đọc |
| `PATCH` | `/api/notifications/:id/read` | Auth | Đánh dấu đã đọc 1 thông báo |
| `PATCH` | `/api/notifications/read-all` | Auth | Đánh dấu đã đọc toàn bộ |
| `DELETE` | `/api/notifications/:id` | Auth | Xóa 1 thông báo |
| `DELETE` | `/api/notifications/clear-read` | Auth | Dọn dẹp toàn bộ thông báo đã đọc |

*(Cộng thêm `/swagger/*any` phục vụ giao diện Swagger UI tương tác — tổng cộng **89 route** trong `backend/router/router.go`.)*

### 6.2. Tám lớp bảo mật cốt lõi

1. **Chống SQL Injection**: Tham số hóa 100% qua GORM và kiểm định chặt tham số ID (`ParseID`).
2. **Chống IDOR & Cô lập theo Khoa**: Mọi thao tác đều xác minh quyền sở hữu tài nguyên hoặc cùng Khoa (`utils.SameDepartment`) ở chế độ chỉ đọc; sinh viên không thể xem bài hoặc tải tài liệu của lớp chưa được duyệt.
3. **Single Active Session & Token Revocation (Quy tắc 2A)**: Đăng nhập thiết bị mới, đổi mật khẩu, đặt lại mật khẩu 1 chạm hay chuyển đổi vai trò đều thu hồi tức thì JWT cũ (`401 AUTH_SESSION_REVOKED`).
4. **Đồng hồ máy chủ & Ân hạn mạng**: Toàn bộ hạn chót (`AttemptDeadlineWithExtra`) tính theo đồng hồ server (`X-Server-Time`) kết hợp 5 giây ân hạn chống trễ mạng.
5. **Zero-Leak Đáp án (Quy tắc 3B)**: Đáp án chuẩn và giải thích bị loại bỏ khỏi DTO phòng thi và chỉ hiển thị sau khi ca thi kết thúc.
6. **Rate Limiting thân thiện NAT phòng thi**: Giới hạn đăng nhập theo cặp `(IP, email)` kèm ngưỡng tổng IP lớn để cả phòng thi cùng IP công cộng vẫn đăng nhập bình thường.
7. **HTTP Security Headers, Upload Magic Bytes & Chống CSV Formula Injection**: Đầy đủ `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `MaxBytesReader` 2 MB, kiểm tra magic bytes tệp tải lên và tiền tố an toàn `'` cho ô CSV.
8. **Nhật ký kiểm toán bất biến & Silent Rotating Logs**: Lưu vết mọi can thiệp vào `audit_logs` trong cùng giao dịch và ghi JSON log xoay vòng có `trace_id` vào `backend/logs/app.log`.

### 6.3. Kết quả kiểm thử tự động (`v1.7.0`)

- **Backend Go**: **114 hàm kiểm thử tự động** trên **17 tệp `*_test.go`** thuộc **11 package** (bao gồm `main_test.go`, `concurrency_test.go`, `security_rules_test.go`, `v16_features_test.go`, `v17_features_test.go` và unit test cho 10 package nội bộ) — `go vet ./...` và `go test -count=1 ./...` đạt **100% PASS**.
- **Frontend React**: `oxlint --deny-warnings src` đạt **0 cảnh báo / 0 lỗi** trên 72 tệp nguồn (105 quy tắc), `vite build` đóng gói production thành công.
- **Kiểm thử E2E Smoke (`scripts/e2e-smoke.mjs`)**: Vượt qua **11/11 bước kiểm thử luồng thật** trên Docker stack đang chạy.

---

## 7. KẾT LUẬN VÀ ĐỊNH HƯỚNG MỞ RỘNG

Phiên bản **`v1.7.0`** của **CUni Exam** đã hoàn thiện đầy đủ vòng đời khảo thí trực tuyến cấp đại học từ khâu tổ chức lớp học phần, phân phối tài liệu, soạn và dùng chung ngân hàng đề theo Khoa, coi thi trực tiếp thời gian thực, xuất biên bản A4 (Word/PDF), phân tích phổ điểm Histogram/Item Analysis, đến phúc khảo 4 trạng thái và chia sẻ nhanh qua mã QR.

**Định hướng phát triển ở giai đoạn sản phẩm thực tế sau này:**
- Triển khai lên máy chủ Cloud/VPS với tên miền cố định và chứng chỉ SSL Let's Encrypt.
- Tích hợp gửi thông báo qua Email SMTP thực cho các sự kiện cấp lại mật khẩu và kết quả phúc khảo.
- Bổ sung nhập câu hỏi trực tiếp từ định dạng `.docx` / `.xlsx` và hỗ trợ công thức toán học LaTeX/KaTeX.
