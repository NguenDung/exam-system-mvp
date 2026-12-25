# CUni Exam — Hệ thống Thi trắc nghiệm Trực tuyến (`exam-system-mvp`)

Hệ thống thi trắc nghiệm trực tuyến cấp đại học theo kiến trúc Client–Server tách biệt: **Backend REST API (Golang 1.22+, Gin, GORM)** và **Frontend SPA (React 19, Vite, TailwindCSS)**. Hệ thống hỗ trợ trọn vẹn quy trình đào tạo và khảo thí: quản lý lớp học phần, bảng tin tài liệu & bài giảng, kho câu hỏi cá nhân & chia sẻ cùng Khoa, soạn đề đa dạng định dạng, phòng thi trực tuyến thời gian thực chống gian lận, chấm điểm tự động, phân tích độ khó câu hỏi (Item Analysis), phúc khảo 4 trạng thái, bảng điểm CPA/GPA, đa ngôn ngữ VI/EN và nhật ký JSON xoay vòng.

---

## Tính năng chính (`v2.2.0`)

### 0. Điểm nhấn nâng cấp `v2.0 – v2.2.0` (Product Suite & Assessment Engine)
- **Đa dạng câu hỏi & Chấm điểm nâng cao (`v2.1.0`)**: Bổ sung **Câu trả lời ngắn (`short_answer`)** hỗ trợ nhiều đáp án chấp nhận ngăn cách `|` (không phân biệt hoa/thường), **Chùm câu hỏi Bài đọc hiểu (`group_key` + `passage_text`)**, **Chấm điểm từng phần cân bằng (`partial_credit`)** cho câu nhiều đáp án, **Chế độ Luyện tập (`practice`)**, **Ma trận rút đề động theo độ khó (`dynamic_easy/medium/hard_count`)**, hiển thị công thức Toán **KaTeX** và Import/Export **Excel (`.xlsx`)**.
- **Xuất Đề thi giấy trộn nhiều Mã đề (`101 / 102 / 103 / 104`) + Phiếu đáp án (`v2.2.0`)**: Sinh 1–6 mã đề trộn câu & trộn đáp án A/B/C/D (giữ nguyên chùm bài đọc hiểu) theo biểu mẫu ĐH CMC, in trực tiếp ra **PDF** (tự ngắt trang) hoặc tải file **Word (`.doc`)**.
- **Kho câu hỏi Power-User (`v2.2.0`)**: Chọn nhiều câu để **Cập nhật hàng loạt (Chủ đề / Độ khó / Chia sẻ Khoa)** hoặc **Xóa hàng loạt**, **Xuất Kho câu hỏi (`.xlsx` / `.json`)** tương thích 1-1 với Import, và **Cảnh báo câu hỏi trùng lặp / gần giống** tức thì khi soạn mới.
- **Sổ tay câu từng làm sai (`Mistake Notebook`) cho Sinh viên (`v2.2.0`)**: Tự động gom các câu làm sai từ đề luyện tập & đề chính thức đã đóng ca (tuyệt đối không rò rỉ đáp án đề đang thi), kèm chế độ **Ôn tập nhanh tương tác** không tính vào GPA.
- **Chấm nhanh gom nhóm câu Trả lời ngắn (`v2.2.0`)**: Gom toàn bộ câu trả lời text giống nhau của sinh viên theo từng câu hỏi → bấm **Chấp nhận 1 lần** để tự động cộng điểm lại cho cả nhóm, thông báo tới sinh viên và tùy chọn lưu luôn vào danh sách đáp án chuẩn.
- **Trung tâm Quản trị (`Admin Center`) & Biểu đồ Toàn trường (`v2.0 – v2.2.0`)**: Phân hệ `/admin` chuyên biệt với **Biểu đồ lượt thi 7 ngày gần nhất**, **Tỷ lệ Đạt & Điểm TB theo Khoa/Viện**, **Quản lý Danh mục Khoa & Học kỳ (`/admin/catalog`)**, **Kiểm toán Nghiệp vụ PostgreSQL (`/admin/audit-logs`)**, **Nhật ký Kỹ thuật JSON xoay vòng theo ngày (`/admin/logs`)**, và giao diện **Responsive** linh hoạt cho mọi kích cỡ cửa sổ (biểu đồ GPA ngang tự mở rộng, sidebar thu gọn & chuyển drawer ở màn hình chia đôi).

### 1. Lớp học phần, Ghi danh & Bảng tin tài liệu (`Classrooms`)
- **3 chế độ ghi danh linh hoạt**: Mở tự do bằng mã lớp 6 ký tự / Link mời (`?join=CODE`), Bật xét duyệt sinh viên (`require_approval` — duyệt từng người hoặc duyệt tất cả), hoặc Khóa ghi danh (`is_enrollment_locked`). Hỗ trợ xoay mã lớp tức thời (`POST /api/teacher/classes/:id/rotate-code`).
- **Thông báo lớp & Tài liệu đính kèm (Xem trước trực tuyến)**: Giảng viên đăng/ghim thông báo một chiều kèm **tệp tài liệu tải về thật** (`.pdf`, `.docx`, `.pptx`, `.xlsx`, `.txt`, `.zip`, ảnh ≤ 20 MB) được kiểm soát quyền tải theo tư cách thành viên chính thức (`approved`), hỗ trợ **Xem trước trực tiếp trên trình duyệt** (PDF/Ảnh/TXT/MD/CSV/Word/Excel, file `.zip` tải về) và tự động nhúng trình phát **YouTube** (`youtube-nocookie.com`).
- **Sổ điểm tổng hợp lớp (Class Gradebook) & Biên bản A4**: Ma trận điểm toàn lớp theo từng đề thi, điểm trung bình, xếp loại học lực, cảnh báo sinh viên nguy cơ thi lại (`< 4.0`), xuất `.csv` chuẩn UTF-8 BOM và **Modal Xem trước Sổ điểm A4** (tự xoay khổ ngang khi ≥ 4 đề, cho phép sửa tiêu đề/ghi chú trực tiếp, tải **Word `.doc`** hoặc **In / Lưu PDF**).
- **Bảo vệ toàn vẹn lớp học (Quy tắc 6A)**: Chặn xóa lớp (`409 CLASSROOM_HAS_ACTIVE_EXAMS`) khi vẫn còn đề thi đã xuất bản hoặc đã có sinh viên làm bài.

### 2. Soạn đề thi, Ngân hàng câu hỏi & Chia sẻ cùng Khoa
- **Đa dạng 5 kiểu câu hỏi & Media**:
  - Trắc nghiệm **1 đáp án** (`single`), **nhiều đáp án** (`multiple` — chấm chính xác toàn phần All-or-Nothing), và **Đúng / Sai** (`true_false` — 2 phương án cố định).
  - Đính kèm **Hình ảnh sơ đồ** (phóng to Lightbox khi làm bài) và **Âm thanh Listening** (trình phát `<audio>` hỗ trợ HTTP Range tua nhanh) qua `POST /api/teacher/uploads` & `GET /api/media/:filename`.
  - Hỗ trợ trường **Giải thích đáp án (`explanation`)** chỉ hiển thị cho sinh viên sau khi ca thi kết thúc (`now > end_time`).
- **Soạn đề tốc độ cao & Tái sử dụng**:
  - **Dán nhanh hàng loạt (Bulk Import)** bằng văn bản (ngăn cách `---`) hoặc tải tệp `.txt` / JSON với xem trước trực tiếp (Live Preview).
  - **Rút ngẫu nhiên từ Kho câu hỏi** (`POST /api/teacher/exams/:id/questions/random-draw`) theo chủ đề và ma trận độ khó *Dễ / Trung bình / Khó*.
  - **Tự động lưu vào Kho khi Xuất bản**: Khi xuất bản đề thi, mọi câu hỏi mới chưa trùng nội dung tự động được lưu vào **Kho câu hỏi cá nhân** của giảng viên.
  - **Chia sẻ cùng Khoa (Same-Faculty Sharing)**: Giảng viên có thể bật/tắt chia sẻ từng đề thi mẫu (`PATCH /api/teacher/exams/:id/share`) hoặc từng câu hỏi trong Kho (`PATCH /api/teacher/question-bank/:id/share`). Đồng nghiệp **cùng Khoa** chỉ được xem ở chế độ chỉ đọc để **Nhân bản đề (Clone)** hoặc **Rút/Sao chép câu hỏi** sang đề của mình — hoàn toàn cô lập với Khoa khác và tuyệt đối không lộ mật khẩu phòng thi hay bảng điểm.
  - **Bật / tắt xáo trộn câu hỏi (`shuffle_questions`)** và **Mật khẩu phòng thi (`access_password`)** theo từng đề.
- **Khóa toàn vẹn đề thi (Quy tắc 1A)**: Khi đề đang diễn ra (`409 EXAM_IN_PROGRESS_LOCKED`), đã có lượt làm bài (`409 EXAM_HAS_ATTEMPTS_LOCKED`) hoặc đã kết thúc (`409 EXAM_ENDED_LOCKED`), hệ thống khóa toàn bộ chỉnh sửa và chặn xóa khi đang thi / có lượt thi; đồng thời chặn xuất bản đề rỗng hoặc `end_time` đã qua.

### 3. Phòng thi trực tuyến (`CUni Exam`) & Chống gian lận
- **Giao diện phòng thi 2 cột**: Danh sách câu hỏi trực quan (đã làm / đặt cờ / chưa làm / đang xem), đồng hồ đếm ngược đồng bộ server (`X-Server-Time`) chống chỉnh giờ máy trạm, hỗ trợ đặt cờ xem lại câu hỏi và hộp thoại xác nhận nộp bài.
- **Trộn câu hỏi & phương án A/B/C/D theo seed**: Backend trộn câu hỏi theo `attempt.ID` (khi `shuffle_questions = true`); Frontend (`examShuffle.js`) tiếp tục trộn thứ tự phương án A/B/C/D cho câu `single`/`multiple` (giữ cố định cho `true_false`) và ánh xạ ngược trước khi gửi API.
- **Chống mất bài ngoại tuyến (Offline Queue)**: Auto-save UPSERT (`ON CONFLICT DO UPDATE`) kết hợp bộ đệm `localStorage` và banner báo mất mạng / tự động đồng bộ lại khi kết nối phục hồi trong thời gian ân hạn (`EXAM_SAVE_GRACE_PERIOD_SECONDS`).
- **Giám sát phòng thi trực tiếp (Live Proctoring Console)**:
  - Tab **`● Giám sát trực tiếp`** (`GET /api/teacher/exams/:id/live`, tự cập nhật mỗi 5s) hiển thị tiến độ câu đã chọn, đồng hồ đếm ngược trực tiếp và cảnh báo vi phạm của từng thí sinh đang thi.
  - **Gia hạn giờ thi trực tiếp** (`POST /api/teacher/attempts/:id/extend`, `+5p` nhanh hoặc tùy chọn đến `+180p`) và **Buộc thu bài tức thời** (`POST /api/teacher/attempts/:id/force-submit`, tự chấm điểm & gửi thông báo) đồng bộ tức thì về phòng thi sinh viên qua heartbeat 10s (`GET /api/student/attempts/:attempt_id/status`).
  - Bắt buộc toàn màn hình (Fullscreen), khóa copy/chuột phải, phát hiện chuyển tab / thoát toàn màn hình (`POST /api/student/attempts/:id/violation`). Vi phạm đủ `EXAM_MAX_VIOLATIONS` (mặc định 3 lần) tự động khóa, thu bài, chấm điểm và ghi `CHEATING_VIOLATION_AUTO_SUBMIT`.
- **Zero-Leak đáp án (Quy tắc 3B)**: API phòng thi dùng `QuestionSafe` ẩn `correct_option` và `explanation`; cả trang kết quả tức thì và lịch sử chỉ mở đáp án đúng + giải thích sau `exam.end_time`.

### 4. Chấm điểm, Phổ điểm, Item Analysis, Biên bản A4, Phúc khảo & CPA/GPA
- **Phổ điểm Histogram (0–10) & Phân tích câu hỏi (Item Analysis)**: Biểu đồ cột phân bố điểm 10 khoảng kèm Trung vị (Median), Độ lệch chuẩn (Std Dev), Tỷ lệ đạt & phân loại A–F; kết hợp thống kê tỷ lệ đúng theo từng câu và cảnh báo tự động **`Quá khó / Nghi sai đáp án (< 20%)`**, **`Cần rà soát (20–30%)`** và **`Quá dễ (> 95%)`**.
- **Biên bản kết quả thi A4 (Xem trước, Word `.doc` & PDF)**: Modal xem trước chuẩn mẫu trường đại học cho phép chỉnh sửa trực tiếp *Khoa/Đơn vị*, *Cán bộ coi thi*, *Ghi chú chung* trước khi **Lưu file Word (`.doc`)** về máy hoặc **In / Lưu PDF**.
- **Sửa điểm, Cho thi lại (1-click banner) & Xuất CSV**: Điều chỉnh điểm kèm lý do (`UPDATE_SCORE`) hoặc xóa lượt thi cho thi lại (`RESET_ATTEMPT` — gửi thông báo dẫn thẳng `/student?retake=<MÃ_ĐỀ>` mở banner xanh **Bắt đầu thi lại ngay**), ghi nhật ký `audit_logs` nguyên tử và xuất `.csv` UTF-8 BOM an toàn.
- **Phúc khảo 4 trạng thái (Quy tắc 5A)**: Sinh viên gửi tối đa 1 đơn / bài thi (`UNIQUE (submission_id)`) sau `exam.end_time` trong hạn `APPEAL_WINDOW_DAYS` (14 ngày); quy trình `PENDING` → `REPLIED` → `REJECTED` / `RESOLVED` lưu rõ `old_score` / `new_score`.
- **Học bạ cá nhân (`/student/grades`) & Lịch thi (`/schedule`)**: Tự tính CPA/GPA thang 4.0 & 10.0, biểu đồ biến thiên điểm, cảnh báo học vụ 3 cấp độ, bộ dự báo mục tiêu GPA và thời khóa biểu ca thi đếm ngược thời gian thực.

### 5. Hồ sơ, Danh bạ, Trải nghiệm `CUni Exam` & Bảo mật Hệ thống
- **Hồ sơ, Đặt lại MK 1 chạm & Danh bạ trường**: Quản lý Khoa, Chuyên ngành (`major`), Khóa học (`cohort`), Mã số, ảnh đại diện / ảnh bìa, đổi mật khẩu, thu hồi toàn bộ phiên (`POST /api/profile/revoke-sessions`) và **Đặt lại mật khẩu sinh viên 1 chạm** (`POST /api/teacher/students/:id/reset-password`, sinh mật khẩu tạm `CMC-XXXXXX` + lập tức thu hồi phiên cũ). Chỉ giảng viên quản trị (`is_admin = true`) mới có quyền đổi vai trò người dùng (tự thu hồi token phiên cũ ngay khi nâng/hạ quyền).
- **Nhận diện `CUni Exam`, 6 Giao diện Lễ hội & Trợ lý hỗ trợ v2**: Sáng/Tối tức thời, song ngữ **Tiếng Việt / English** đồng bộ backend, **6 Giao diện Lễ hội Full-Skin** (*Giáng sinh, Tết, Trung thu, Halloween, Valentine, Tốt nghiệp*, tự tắt hiệu ứng khi vào Phòng thi/In A4), nền chòm sao `CmcConstellationCanvas`, bản đồ 5 cơ sở, **Trợ lý hỗ trợ v2** (offline 32 chủ đề + chống gõ sai chính tả Damerau-Levenshtein + hiểu teencode), `ErrorBoundary` chống trắng trang và modal **Ủng hộ dự án (Donate VietQR)**.
- **Chia sẻ nhanh qua điện thoại / máy khác (Auto Public HTTPS + QR Code)**: Khi chạy `docker compose up -d`, container `exam_mvp_tunnel` tự tạo link HTTPS công khai (`trycloudflare.com`), in sẵn **mã QR quét được ngay trên terminal** và cung cấp nút **`Chia sẻ QR`** ngay trên thanh xanh đầu trang web (`/api/system/share`). *(Tự động tắt trong `docker-compose.prod.yml`.)*
- **Bảo mật & Observability chuẩn Production**:
  - **Single Active Session (Quy tắc 2A)**: Đăng nhập thiết bị mới hoặc đổi mật khẩu lập tức thu hồi JWT cũ (`401 AUTH_SESSION_REVOKED`).
  - **Rate Limiting & Security Headers**: Sliding window chống brute-force đăng nhập `(IP, email)` thân thiện NAT phòng thi, `SetTrustedProxies`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `MaxBytesReader` (2 MB, `413`), chặn `JWT_SECRET` yếu khi `APP_ENV=production`.
  - **Silent Rotating JSON Logging + Trace ID**: Lan truyền `X-Trace-ID` / `X-Request-ID` xuyên suốt `HTTP -> Service -> Repository -> GORM`. Mặc định `LOG_TO_STDOUT=false` giữ terminal/CLI sạch sẽ và ghi toàn bộ log JSON xoay vòng (10 MB × 5 bản) vào `backend/logs/app.log`.

---

## Sơ đồ Use-Case tổng quan (`v1.7.0`)

```mermaid
flowchart LR
    Admin["Giảng viên Quản trị (Admin)"]
    Teacher["Giảng viên (Teacher)"]
    Student["Sinh viên (Student)"]

    subgraph SG_Auth["Xác thực, Hồ sơ & Danh bạ"]
        UC1["Đăng ký / Đăng nhập phiên duy nhất"]
        UC2["Hồ sơ học vụ, Danh bạ, Phân quyền & Đặt lại MK SV 1 chạm"]
    end

    subgraph SG_Class["Lớp học phần & Tài liệu"]
        UC3["Tạo lớp 3 chế độ ghi danh, Xoay mã, Duyệt SV & Sổ điểm A4"]
        UC4["Thông báo lớp kèm tệp PDF/Word/Excel xem trước & YouTube"]
        UC5["Sinh viên ghi danh lớp qua mã 6 ký tự / Link mời"]
    end

    subgraph SG_Exam["Đề thi & Kho câu hỏi"]
        UC6["Soạn 3 dạng câu + Ảnh/Audio, Bulk Import, Rút ngẫu nhiên & Xuất bản"]
        UC7["Tự động lưu Kho, Chia sẻ cùng Khoa & Nhân bản đề"]
    end

    subgraph SG_Room["Phòng thi & Giám sát trực tiếp"]
        UC8["Mật khẩu phòng, Fullscreen, Trộn câu & Đáp án theo seed"]
        UC9["Tự lưu bài, Hàng đợi ngoại tuyến & Chặn vi phạm 3 lần"]
        UC10["Giám sát trực tiếp: Gia hạn giờ, Buộc thu bài & Heartbeat 10s"]
    end

    subgraph SG_Grade["Chấm điểm, Phân tích, Biên bản & Phúc khảo"]
        UC11["Phổ điểm Histogram, Item Analysis, Biên bản A4 Word/PDF & CPA/GPA"]
        UC12["Sửa điểm, Cho thi lại (Banner 1 chạm), Phúc khảo & Chia sẻ QR"]
    end

    Admin --> UC2
    Admin -. "Kế thừa quyền GV" .-> Teacher

    Teacher --> UC1
    Teacher --> UC2
    Teacher --> UC3
    Teacher --> UC4
    Teacher --> UC6
    Teacher --> UC7
    Teacher --> UC10
    Teacher --> UC11
    Teacher --> UC12

    Student --> UC1
    Student --> UC2
    Student --> UC4
    Student --> UC5
    Student --> UC8
    Student --> UC9
    Student --> UC11
    Student --> UC12
```

> Xem đầy đủ **Sơ đồ kiến trúc 4 tầng**, **ERD 12 bảng**, **13 đặc tả Use-Case**, **3 Flowcharts nghiệp vụ** và **6 Sequence Diagrams chuẩn UML** tại [`docs/ARCHITECTURE_AND_REPORT.md`](docs/ARCHITECTURE_AND_REPORT.md), cùng tài liệu kỹ thuật chuyên sâu tại [`docs/TECHNICAL_DOCUMENTATION.md`](docs/TECHNICAL_DOCUMENTATION.md).

---

## Cấu trúc thư mục dự án

```text
exam-system-mvp/
├── .github/workflows/ci.yml              # GitHub Actions CI (Backend go vet/test/race + Frontend lint/build)
├── .env.example                          # Mẫu biến môi trường cho Docker / Production
├── docker-compose.yml                    # Stack 4 dịch vụ Dev/Demo (Postgres + Backend + Frontend + Auto Public QR Tunnel)
├── docker-compose.prod.yml               # Override chuẩn Production (tắt seed/reset/tunnel, giới hạn tài nguyên)
├── README.md                             # Tổng quan & hướng dẫn khởi chạy nhanh
├── docs/
│   ├── ARCHITECTURE_AND_REPORT.md        # Báo cáo kiến trúc, ERD 12 bảng, Use-Case & Sequence Diagrams
│   ├── TECHNICAL_DOCUMENTATION.md        # Tài liệu kỹ thuật (DB, API, Concurrency, Security, Clean Code)
│   ├── DEMO_GUIDE.md                     # Kịch bản demo 10–15 phút & bảng 31 tài khoản / 24 đề thi QA
│   ├── openapi.yaml                      # Đặc tả OpenAPI 3.0.3 (đồng bộ 89 routes v1.7.0)
│   ├── exam_system_postman_collection.json # Postman Collection sẵn biến môi trường & auto-token
│   └── sample-questions-import.txt       # File .txt mẫu đủ 5 dạng câu hỏi để test Bulk Import
├── scripts/
│   ├── tunnel/                           # Dockerfile & entrypoint tự động tạo Cloudflare HTTPS Tunnel + QR UTF-8
│   ├── share-online.ps1 / .sh            # Hiện nhanh link HTTPS công khai + mã QR trên terminal & copy clipboard
│   ├── backup-postgres.ps1               # Sao lưu PostgreSQL định kỳ (Windows PowerShell)
│   ├── backup-postgres.sh                # Sao lưu PostgreSQL định kỳ (Linux/macOS)
│   └── e2e-smoke.mjs                     # Kiểm thử E2E Smoke 11 bước
├── backend/                              # Backend REST API (Golang 1.22+, Gin, GORM)
│   ├── Dockerfile                        # Multi-stage build (golang:1.22-alpine -> alpine:3.19 appuser)
│   ├── .env.example                      # Đầy đủ 48 biến môi trường Backend
│   ├── apperror/                         # Error Catalog tập trung & tách lỗi nội bộ / client
│   ├── config/                           # Load & Validate cấu hình (chặn JWT yếu ở prod) + DB pool/SQLite pragmas
│   ├── docs/                             # Swagger 2.0 tự sinh bởi swag init (docs.go, swagger.json/yaml)
│   ├── dto/                              # Request / Response DTOs chuẩn hóa theo từng miền nghiệp vụ
│   ├── handlers/                         # HTTP Handlers mỏng (auth, user, classroom, exam, exam_taking, appeal, notifications, upload)
│   ├── i18n/                             # Đa ngôn ngữ Backend (Accept-Language: vi | en)
│   ├── logger/                           # slog JSON rotating file writer, trace_id & GORM slow-query logger
│   ├── middleware/                       # JWT Single Active Session, Rate Limit, Security Headers, Recovery, TraceID
│   ├── models/                           # 12 GORM models, AutoMigrate + 10 indexes, bộ seed 31 user (seed.go + seed_catalog.go)
│   ├── repository/                       # Tầng truy vấn & Transaction nguyên tử (FOR UPDATE / UPSERT)
│   ├── response/                         # Envelope phản hồi & ánh xạ Error Catalog thống nhất
│   ├── router/                           # Định tuyến 82 REST endpoints, CORS, TrustedProxies & Swagger UI
│   ├── server/                           # Composition Root (DI), HTTP timeouts, auto-submit worker & graceful shutdown
│   ├── service/                          # Logic nghiệp vụ độc lập (1A–6A, chấm điểm, chia sẻ cùng Khoa, phúc khảo)
│   ├── utils/                            # JWT helpers, mã ngẫu nhiên, so sánh Khoa, rút gọn chuỗi
│   ├── validator/                        # Custom Gin validators (password, avatar_url, question_choices, URL)
│   ├── main.go                           # Entrypoint server (:8081)
│   └── *_test.go                         # Integration, Concurrency, Security Rules & v1.6.0 Feature Tests
└── frontend/                             # Frontend SPA (React 19, Vite, TailwindCSS, React Router v7)
    ├── Dockerfile                        # Multi-stage build (node:22-alpine -> nginx:alpine)
    ├── nginx.conf                        # Reverse proxy /api/ & /swagger/, Gzip, cache immutable & security headers
    ├── public/brand/                     # Ảnh thương hiệu CMC, 31 avatar riêng biệt & media mẫu (OSI PNG, Listening WAV)
    └── src/
        ├── api/                          # Axios client (clock sync, i18n, 401 session revoke) & endpoints.js
        ├── components/                   # PortalLayout, Teacher/StudentLayout, Modals dùng chung (Create/EditExam, EditScore, BulkImport, RandomDraw, Reuse, Donate), Media & Analytics
        ├── contexts/                     # AuthContext, LanguageContext (VI/EN), ThemeContext (Dark/Light)
        ├── data/                         # Thông tin 5 cơ sở CMC, bảng tin & danh mục khoa/ngành
        ├── hooks/                        # useToast (auto-dismiss an toàn không chồng timer)
        ├── i18n/                         # Lưu trữ ngôn ngữ giao diện
        ├── pages/                        # Màn hình dùng chung (Login, Register, Profile, Directory, Classrooms, ClassDetail, Schedule), student/ & teacher/
        └── utils/                        # examTime, download, examShuffle, questionParser, classTheme, cmcSupportBot, userPreferences
```

---

## Công nghệ sử dụng

- **Backend**: Golang 1.22+ (`gin-gonic/gin`, `gorm.io/gorm`, `golang-jwt/jwt/v5`, `bcrypt`, `swaggo/swag`, `log/slog`).
- **Cơ sở dữ liệu**: PostgreSQL 15 (Docker/Production) & SQLite WAL mode + `PRAGMA foreign_keys = ON` (Dev/Testing).
- **Frontend**: React 19, Vite 8, TailwindCSS 3, React Router v7, Axios, Oxlint.
- **Kiểm thử**: **114 hàm kiểm thử tự động Go** trên 17 tệp `*_test.go` (Unit, Integration, Concurrency/Race, Security Rules 1A–6A, v1.6 & v1.7 Features), `oxlint --deny-warnings`, `vite build` và `scripts/e2e-smoke.mjs`.

---

## Hướng dẫn khởi chạy

### Cách 1: Docker Compose — Chạy ngay sau `git clone` + Tự động phát link QR công khai

Toàn bộ dịch vụ (**PostgreSQL 15**, **Golang Backend**, **Nginx + React Frontend**, **Cloudflare Public QR Tunnel**) đã cấu hình sẵn giá trị mặc định trong `docker-compose.yml` (không cần tạo `.env`) và tự cấp quyền thư mục log/upload trên mọi hệ điều hành (Windows / macOS / Linux / WSL2). Chỉ cần kéo code về và chạy duy nhất 1 lệnh tại thư mục gốc:

```bash
docker compose up --build -d
```

Sau khi các container ở trạng thái `healthy`:
- **Frontend (Web UI)**: `http://localhost:5173` *(ánh xạ `${FRONTEND_PORT:-5173}:80` để tránh đụng cổng `3000` trên Windows Hyper-V/WinNAT; có thể đổi bằng `$env:FRONTEND_PORT=8080; docker compose up -d`)*
- **Mở trên điện thoại / máy khác (tự động kèm mã QR)**:
  - Bấm ngay nút **`Chia sẻ QR`** trên thanh xanh đầu trang web để hiện mã QR quét bằng camera điện thoại (dùng được qua 4G/5G/WiFi mọi nơi).
  - Hoặc chạy `.\scripts\share-online.ps1` (Windows) / `./scripts/share-online.sh` (macOS/Linux) để in thẳng mã QR ra terminal & tự copy link HTTPS vào clipboard *(tắt chia sẻ công khai: `.\scripts\share-online.ps1 -Stop`)*.
- **Backend API**: `http://localhost:8081` (health check: `http://localhost:8081/health`, share info: `http://localhost:8081/api/system/share`)
- **Swagger UI**: `http://localhost:8081/swagger/index.html` hoặc `http://localhost:5173/swagger/index.html`
- **Log Backend (Silent JSON Rotating)**: `backend/logs/app.log` (CLI giữ im lặng do `LOG_TO_STDOUT=false`).

> **Chế độ dữ liệu mẫu trong Docker Demo (`docker-compose.yml`)**: Mặc định bật `SEED_DEMO_DATASET=true` và `RESET_DEMO_DATA_ON_START=true`, tự động khôi phục bộ dữ liệu QA nguyên vẹn (**31 tài khoản, 12 lớp, 24 đề thi, 115 câu Kho**) mỗi lần khởi động lại backend. Để giữ dữ liệu test qua các lần restart, đặt `RESET_DEMO_DATA_ON_START=false`.

Dừng hệ thống:

```bash
docker compose down
```

### Cách 2: Khởi chạy Local (Go + Vite)

Yêu cầu: Golang 1.22+, Node.js 20+ (và Docker nếu muốn chạy PostgreSQL thay cho SQLite).

1. **Cấu hình Backend**:
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```
   - Chạy nhanh với **SQLite**: đặt `DB_DRIVER=sqlite` và `DB_PATH=exam_mvp.db` trong `backend/.env`.
   - Hoặc bật **PostgreSQL**: chạy `docker compose up postgres -d` và giữ `DB_DRIVER=postgres`.
2. **Chạy Backend** (tự động migrate 12 bảng & nạp dữ liệu mẫu, lắng nghe cổng `8081`):
   ```bash
   cd backend
   go run main.go
   ```
3. **Chạy Frontend** (lắng nghe tại `http://localhost:5173`):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

---

## Bộ dữ liệu mẫu QA (31 tài khoản · Mật khẩu chung: `123456`)

Trang `/login` tích hợp bảng chọn nhanh 1-click **"Xem đủ 31 tài khoản demo (8 GV · 23 SV)"** kèm ô lọc/tìm kiếm:

| Nhóm | Tài khoản tiêu biểu | Vai trò / Kịch bản kiểm thử chính |
| :--- | :--- | :--- |
| **Giảng viên Quản trị** | `teacher@test.com` (`GV001`, Khoa CNTT) | `is_admin=true`; quản lý 6 lớp (`WEB2026`, `DB2026`, `DSA2026`, `LOAD2026`, `HONOR2026`, `MATH2026`), 15 đề, 65 câu Kho (4 trang), phân quyền danh bạ |
| **Giảng viên cùng Khoa** | `teacher2@test.com` (`GV002`), `teacher4@test.com` (`GV004`), `teacher8@test.com` (`GV008`, tài khoản sạch) | Test cô lập dữ liệu (IDOR) & **Chia sẻ Kho câu hỏi / Mẫu đề cùng Khoa CNTT** (`NET-DONE`, `DSA-CK`, `SEC-LIVE`, `SE-GK`) |
| **Giảng viên khác Khoa** | `teacher3@test.com` (AI & KHDL), `teacher5@test.com` (KTMT), `teacher6@test.com` (Kinh tế số), `teacher7@test.com` (Ngoại ngữ) | Test **cô lập hoàn toàn giữa các Khoa**, lớp bật duyệt (`ENG2026`), lớp khóa ghi danh (`OS2026`), đề Listening audio/ảnh (`ENG-LISTEN`) |
| **Sinh viên tiêu biểu** | `student@test.com` .. `student23@test.com` | Đủ 5 Khoa & 4 Khóa (`K67`–`K70`); có SV đạt 10.0, SV bị đình chỉ 3 vi phạm (`student4`), SV đang chờ duyệt lớp (`student7`), SV tài khoản sạch (`student5`, `student23`) |

> Xem danh sách đầy đủ **31 tài khoản, 12 lớp học phần, 24 đề thi và 9 kịch bản demo chi tiết** tại [`docs/DEMO_GUIDE.md`](docs/DEMO_GUIDE.md).

---

## Kiểm thử tự động & Tài liệu API

### Kiểm thử Backend & Frontend

```bash
# Backend: static check, build & 112 tests (SQLite WAL + foreign_keys=ON)
cd backend
go vet ./...
go build ./...
go test -count=1 ./...

# Frontend: zero-warning lint & production build
cd frontend
npm run lint
npm run build
```

### Tài liệu API (Swagger / OpenAPI / Postman)

- **Swagger UI** (trực tiếp từ code): `http://localhost:8081/swagger/index.html` (sinh lại sau khi sửa handler bằng `go run github.com/swaggo/swag/cmd/swag@v1.16.4 init -g main.go -o docs --parseDependency --parseInternal`).
- **OpenAPI 3.0.3**: [`docs/openapi.yaml`](docs/openapi.yaml).
- **Postman Collection**: [`docs/exam_system_postman_collection.json`](docs/exam_system_postman_collection.json) (import trực tiếp, tự lưu `teacherToken` / `studentToken`).

---

## Triển khai Production, Backup & E2E Smoke

1. **Production Docker Stack (`docker-compose.prod.yml`)**:
   - Sao chép `.env.example` → `.env`, đặt `POSTGRES_PASSWORD`, `JWT_SECRET` (ngẫu nhiên ≥ 32 ký tự), `CORS_ALLOW_ORIGINS` và `TRUSTED_PROXIES`.
   - `docker-compose.prod.yml` tự động khóa an toàn `RESET_DEMO_DATA_ON_START=false`, `SEED_DEMO_DATASET=false`, đóng cổng `5432` ra ngoài host, giới hạn CPU/RAM và bật `no-new-privileges`:
     ```bash
     docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
     ```
2. **Sao lưu PostgreSQL**:
   - Windows PowerShell: `.\scripts\backup-postgres.ps1`
   - Linux/macOS: `./scripts/backup-postgres.sh`
3. **E2E Smoke Test** (khi stack đang chạy):
   ```bash
   node scripts/e2e-smoke.mjs
   ```

---

## Lịch sử phiên bản

| Phiên bản | Nội dung chính |
| :--- | :--- |
| **`v1.0.0`** | MVP khảo thí, Ngân hàng câu hỏi, Clone đề, chốt bảo mật 1A–6A, seed QA & tài liệu demo |
| **`v1.1.0` – `v1.2.1`** | Hệ nhận diện **CUni Exam** (Trường Đại học CMC), `Be Vietnam Pro` & `JetBrains Mono`, `CmcConstellationCanvas`, bản đồ 5 cơ sở |
| **`v1.3.0`** | Trộn đáp án A/B/C/D theo seed, Offline Queue & banner đồng bộ lại, GitHub Actions CI, `docker-compose.prod.yml`, backup script & E2E Smoke |
| **`v1.4.0`** | Đa ngôn ngữ **Tiếng Việt / English** toàn hệ thống (`LanguageContext` + đồng bộ `Accept-Language`) |
| **`v1.5.0`** | Mở rộng hồ sơ (Khoa/Chuyên ngành/Khóa), 3 chế độ ghi danh lớp học, Thông báo lớp 1 chiều, phòng thi Fullscreen chống gian lận, Silent Rotating JSON Logging (`LOG_TO_STDOUT=false`) & tự reset dữ liệu demo |
| **`v1.6.0`** | 5 dạng câu hỏi (nhiều đáp án, Đúng/Sai, ảnh Lightbox, âm thanh Listening), giải thích đáp án, rút câu hỏi ngẫu nhiên theo độ khó, Item Analysis, tệp đính kèm lớp học & nhúng YouTube, tự động lưu Kho khi xuất bản, chia sẻ Kho & mẫu đề cùng Khoa, modal Donate VietQR, bộ dữ liệu Mega QA 31 tài khoản, dọn sạch & chuẩn hóa Clean Code toàn dự án |
| **`v1.6.1`** | Thu hồi phiên tức thời (`401 AUTH_SESSION_REVOKED`) & đồng bộ giao diện khi nâng/hạ vai trò GV ↔ SV, hộp thoại **Xem trước trực tiếp** (PDF, ảnh, TXT/MD/CSV) cho tài liệu lớp học qua JWT, và đóng gói Docker zero-config (tự phân quyền `appuser` qua `docker-entrypoint.sh`, `.gitattributes` LF, linh hoạt mọi cổng) để `git clone` về chạy ngay không cần `.env` |
