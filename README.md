# Hệ thống Thi trắc nghiệm Trực tuyến (Online Exam System)

Đồ án xây dựng hệ thống thi trắc nghiệm trực tuyến phục vụ kiểm tra, đánh giá trong trường đại học. Hệ thống tách biệt giữa Backend (Golang, Gin API) và Frontend (React SPA), hỗ trợ quản lý lớp học phần, ngân hàng câu hỏi, tổ chức thi trắc nghiệm thời gian thực, chống gian lận, chấm điểm tự động, phúc khảo, quản lý hồ sơ và danh bạ người dùng.

---

## Các tính năng chính

### 1. Quản lý lớp học phần và ghi danh (Classrooms)
- **Tạo và quản lý lớp**: Giảng viên tạo lớp học phần, hệ thống cấp phát mã tham gia ngẫu nhiên 6 ký tự viết hoa (loại trừ các ký tự dễ nhầm lẫn như 0, O, 1, I).
- **Ghi danh bằng mã**: Sinh viên chủ động nhập mã lớp học để ghi danh tham gia lớp học phần.
- **Quản lý thành viên**: Giảng viên có thể tra cứu danh sách sinh viên trong lớp, thêm sinh viên theo email hoặc mã sinh viên, và xóa sinh viên khỏi lớp.
- **Phân bổ đề thi theo lớp**: Đề thi có thể được gán riêng cho từng lớp học (chỉ sinh viên đã ghi danh vào lớp mới được làm bài) hoặc công khai cho toàn bộ sinh viên.

### 2. Quản lý hồ sơ cá nhân và danh bạ người dùng (Profile & Directory)
- **Hồ sơ cá nhân**: Người dùng xem và cập nhật thông tin định danh gồm họ tên, khoa/bộ môn, mã số sinh viên/giảng viên, tiểu sử (bio).
- **Tải ảnh đại diện**: Hỗ trợ dán URL ảnh trực tiếp hoặc tải tệp ảnh từ máy tính (ảnh được chuyển đổi sang chuẩn Base64 Data URI lưu trữ an toàn trong cơ sở dữ liệu).
- **Đổi mật khẩu**: Người dùng tự đổi mật khẩu với xác thực tối thiểu 6 ký tự, mã hóa an toàn qua thuật toán Bcrypt.
- **Danh bạ người dùng**: Tra cứu thông tin giảng viên và sinh viên toàn trường, tìm kiếm đa trường (tên, email, mã số, khoa bộ môn), lọc theo vai trò.
- **Phân quyền người dùng (`is_admin`)**: Chỉ tài khoản giảng viên quản trị (`is_admin = true`, khởi tạo qua `PRIMARY_TEACHER_EMAIL`) mới có quyền chuyển đổi vai trò người dùng (Giảng viên <-> Sinh viên); cấm tự đổi vai trò chính mình và cấm hạ quyền tài khoản `is_admin`.

### 3. Quản lý đề thi, Ngân hàng câu hỏi & Tái sử dụng (CRUD, Clone & Reuse)
- **Đề thi**: Tạo, sửa thông tin (tiêu đề, mô tả, thời lượng, khung giờ mở/đóng ca thi, lớp học phần phụ trách), xuất bản đề thi (chặn xuất bản đề có `end_time` đã qua với `422 EXAM_END_TIME_IN_PAST`) và xóa đề thi (ghi nhật ký `DELETE_EXAM`). Khi đề **đang diễn ra** (`start_time <= now <= end_time`, `409 EXAM_IN_PROGRESS_LOCKED`), **đã có lượt thi** (`in_progress`/`completed`, `409 EXAM_HAS_ATTEMPTS_LOCKED`), hoặc **đã kết thúc** (`now > end_time`, `409 EXAM_ENDED_LOCKED`), hệ thống **khóa toàn bộ thông tin đề thi** (kể cả tiêu đề, mô tả, thời lượng, khung giờ, lớp, trạng thái) và cấm xóa khi đang thi/đã có lượt thi.
- **Tạo bản sao đề thi (Clone Exam)**: API `POST /api/teacher/exams/:id/clone` và nút **Tạo bản sao** (trên danh sách đề, chi tiết đề, chi tiết lớp học, lịch thi và modal tạo đề mới) cho phép sao chép nguyên đề kèm toàn bộ câu hỏi sang một bản nháp (`draft`) mới với mã đề mới, tự động gợi ý khung giờ tương lai và ghi `CLONE_EXAM` vào `audit_logs`.
- **Ngân hàng câu hỏi & Tái sử dụng câu hỏi**: Trang riêng `/teacher/question-bank` (`GET/POST/PUT/DELETE /api/teacher/question-bank`, `POST /api/teacher/question-bank/bulk`) hỗ trợ lưu trữ câu hỏi độc lập theo **chủ đề (`category`)** và **độ khó (`easy`/`medium`/`hard`)**, cách ly theo từng giảng viên (Rule 4B). Khi soạn đề nháp, giảng viên có thể mở **Chọn từ ngân hàng / đề cũ** (`GET /api/teacher/questions`, `POST /api/teacher/exams/:id/questions/copy`, ghi `COPY_QUESTIONS`) để chọn lọc câu hỏi từ ngân hàng hoặc từ các đề thi khác; đồng thời hỗ trợ **Lưu vào ngân hàng** (`POST /api/teacher/exams/:id/questions/save-to-bank`) và **Sao chép JSON** từ bất kỳ đề nào (kể cả đề đã xuất bản/kết thúc).
- **Câu hỏi**: Thêm câu hỏi thủ công (nội dung, 4 đáp án A/B/C/D, đáp án đúng, điểm số), sửa câu hỏi, xóa câu hỏi khi đề còn ở trạng thái nháp (`draft`).
- **Nhập câu hỏi hàng loạt (Bulk Import)**: Hỗ trợ copy/paste văn bản phân cách bằng dấu `---` hoặc mảng JSON để nhập nhiều câu hỏi cùng lúc qua API `POST /api/teacher/exams/:id/questions/bulk` và `POST /api/teacher/question-bank/bulk`.

### 4. Quản lý điểm số và lượt làm bài
- **Sửa điểm**: Giảng viên có thể điều chỉnh điểm của sinh viên kèm lý do vào trường `teacher_note`. Thao tác này chạy trong transaction `FOR UPDATE` kèm lưu vết `audit_logs` nguyên tử và gửi thông báo đến sinh viên.
- **Cho thi lại (Reset Attempt)**: Xóa lượt làm bài (kèm `Appeal` và `AttemptAnswer`) trong transaction `FOR UPDATE` để giải phóng ràng buộc `UNIQUE (exam_id, user_id)` và ghi vết `RESET_ATTEMPT` trong cùng transaction. Sinh viên được phép vào thi lại từ đầu khi gặp sự cố mạng hoặc lỗi thiết bị.

### 5. Quản lý tài khoản sinh viên
- Giảng viên có thể xem danh sách sinh viên trong phạm vi phụ trách (lớp/đề/tự tạo), tìm kiếm theo tên/email/mã SV (`?q=...`), và xem số lượt thi trên các đề của mình.
- Hỗ trợ thêm tài khoản sinh viên mới, cập nhật thông tin/đặt lại mật khẩu và xóa mềm tài khoản (thu hồi phiên đăng nhập ngay lập tức, dọn `classroom_members` trong transaction và giữ nguyên lịch sử bài thi/phúc khảo). Chỉ giảng viên quản trị (`is_admin`) hoặc đúng giảng viên đã tạo tài khoản SV đó mới được sửa/xóa tài khoản toàn cục.

### 6. Phòng thi trực tuyến (`CUni Exam` Portal) và giao diện làm bài
- **Trang chủ sinh viên**: Hiển thị các đề thi đang mở kèm trạng thái làm bài tương ứng (`not_attempted`, `in_progress`, `submitted`, `time_up`). Hỗ trợ tìm đề thi nhanh bằng mã đề.
- **Phòng thi 2 cột & Banner kết nối ngoại tuyến**:
  - Cột trái: Hiển thị nội dung câu hỏi, 4 phương án lựa chọn, nút đặt cờ xem lại, nút chuyển câu trước/sau.
  - Cột phải: Bảng số câu hỏi (Question Palette) hiển thị trạng thái từng câu (xanh: đã lưu, vàng: đặt cờ, xám: chưa làm, viền đậm: câu đang xem). Bấm vào số câu để chuyển nhanh.
  - Tự động lưu đáp án khi chọn phương án (UPSERT `ON CONFLICT DO UPDATE`) kết hợp bộ đệm ngoại tuyến `localStorage`: khi mất mạng hoặc lỗi API, giao diện hiển thị **banner cảnh báo mất kết nối / chờ đồng bộ** và tự động đồng bộ lại ngay khi có mạng trở lại.

### 7. Chống gian lận trong phòng thi
- **Trộn câu hỏi & trộn đáp án A/B/C/D theo seed**: Backend sử dụng `attempt.ID` làm seed ngẫu nhiên để xáo trộn thứ tự câu hỏi; Frontend (`frontend/src/utils/examShuffle.js`) tiếp tục xáo trộn thứ tự 4 phương án **A/B/C/D** theo seed `attempt.ID` kết hợp `question.id` và ánh xạ ngược về lựa chọn gốc trước khi gửi API. Khi sinh viên F5 hoặc đổi máy, thứ tự câu hỏi và đáp án vẫn giữ nguyên cố định cho lượt thi đó.
- **Phát hiện chuyển tab (Tab-switch Detection)**: Lắng nghe sự kiện `visibilitychange` và `window.onblur`. Mỗi lần sinh viên rời khỏi màn hình thi, hệ thống gọi API `POST /api/student/attempts/:id/violation` để tăng biến đếm `violation_count`. Nếu vi phạm từ 3 lần trở lên, bài thi sẽ bị tự động thu bài và chấm điểm ngay lập tức.
- **Đồng hồ đếm ngược từ server**: Server tính toán số giây còn lại (`remaining_seconds`) dựa trên `started_at` và `duration`, đồng bộ qua header `X-Server-Time` để ngăn gian lận bằng cách chỉnh đồng hồ máy trạm.
- **Không lộ đáp án đúng (Zero-Leak)**: API phòng thi sử dụng DTO `QuestionSafe` đã lọc bỏ trường `correct_option`. Đáp án đúng chỉ được trả về sau khi ca thi kết thúc (`now.After(exam.EndTime)`).

### 8. Phúc khảo bài thi và thông báo có điều hướng sâu
- **Quy trình phúc khảo 4 trạng thái**: Sinh viên xem lại bài làm sau khi thi và có thể gửi đơn phúc khảo (tối đa 1 đơn mỗi bài thi). Trạng thái xử lý tuân theo máy trạng thái: `PENDING` -> `REPLIED` -> `REJECTED` hoặc `RESOLVED`.
- **Thông báo điều hướng sâu (Deep-link Navigation)**: Tự động gửi thông báo khi có đơn phúc khảo mới, có phản hồi phúc khảo, sửa điểm, cấp quyền thi lại hoặc tham gia lớp học. Mỗi thông báo lưu kèm `target_url` cho phép bấm vào là chuyển hướng ngay đến đúng màn hình chi tiết tương ứng.
- **Quản lý danh sách thông báo**: Hỗ trợ đánh dấu đã đọc từng thông báo hoặc toàn bộ, xóa từng thông báo thủ công hoặc nút xóa nhanh toàn bộ thông báo đã đọc để tránh làm dài danh sách.
- **Polling thời gian thực**: Frontend kiểm tra thông báo nền định kỳ mỗi 5 giây để cập nhật tức thời số lượng thông báo mới.

### 9. Thời khóa biểu & Lịch thi trực quan (/schedule)
- **Phân nhóm thông minh theo mốc thời gian**: Tự động nhóm các kỳ thi thành 3 nhóm trạng thái: "Đang diễn ra", "Sắp diễn ra" và "Đã kết thúc".
- **Đồng hồ đếm ngược trực tiếp**: Hiển thị thời gian còn lại (đối với ca thi đang mở) hoặc thời gian chờ mở ca thi (đối với ca thi sắp diễn ra) cập nhật theo từng giây.
- **Lọc theo phạm vi & Lớp học**: Sinh viên chỉ thấy các ca thi toàn trường hoặc thuộc các lớp học phần mình đã ghi danh. Giảng viên theo dõi toàn bộ các ca thi do mình quản lý kèm số lượt sinh viên đã thi.
- **Điều hướng nhanh**: Cung cấp nút CTA "Vào phòng thi ngay", "Tiếp tục làm bài", "Xem kết quả" (Sinh viên) hoặc "Cấu hình đề", "Xem bảng điểm" (Giảng viên).

### 10. Xuất bảng điểm CSV, chống Injection & Bảo mật nâng cao
- **Xuất CSV UTF-8 BOM + chống CSV Formula Injection**: API `GET /api/teacher/exams/:id/results/export` xuất bảng điểm CSV gắn UTF-8 BOM (`\xef\xbb\xbf`) và tự động trung hòa (`sanitizeCSVCell`) các ô bắt đầu bằng `=`, `+`, `-`, `@`, `\t`, `\r` để tránh tấn công thực thi công thức Excel.
- **Rate Limiting & Trusted Proxies**: Giới hạn 15 request/phút/IP trên `/api/auth/login` và `/api/student/exams/lookup` bằng sliding window in-memory; cấu hình `r.SetTrustedProxies` (mặc định `nil` qua `TRUSTED_PROXIES`) để ngăn giả mạo `X-Forwarded-For`.
- **Single Active Session & Revocation (`2A`)**: Mỗi lần đăng nhập tạo `session_id` + `token_version` trong JWT và DB; đăng nhập ở thiết bị mới lập tức vô hiệu hóa phiên cũ (`401 AUTH_SESSION_REVOKED`); đổi mật khẩu hoặc bị GV đặt lại mật khẩu sẽ tăng `token_version` để thu hồi toàn bộ token cũ.
- **Khóa đề khi đang thi / đã có thí sinh / đã kết thúc (`1A`) & Bảo vệ lớp học (`6A`)**: Khi đề đang diễn ra (`start_time <= now <= end_time`, `409 EXAM_IN_PROGRESS_LOCKED`), đã có sinh viên làm bài (`409 EXAM_HAS_ATTEMPTS_LOCKED`), hoặc đã kết thúc (`409 EXAM_ENDED_LOCKED`), hệ thống khóa **toàn bộ các trường** của đề thi (kể cả tiêu đề & mô tả) và khóa toàn bộ chỉnh sửa câu hỏi (`409 EXAM_NOT_DRAFT`); đồng thời chặn xuất bản đề có `end_time` đã qua (`422 EXAM_END_TIME_IN_PAST`). Giảng viên tái sử dụng đề bằng nút **Tạo bản sao** (`CLONE_EXAM`) và tái sử dụng câu hỏi qua **Ngân hàng câu hỏi** / **Copy câu hỏi** (`COPY_QUESTIONS`). Khi xóa đề hợp lệ sẽ ghi nhật ký `DELETE_EXAM`. Cấm xóa lớp học khi còn đề đã xuất bản hoặc đã có lượt làm bài (`409 CLASSROOM_HAS_ACTIVE_EXAMS`).
- **Phân quyền ngang theo phạm vi GV (`4B`) & Quản trị (`is_admin`)**: Giảng viên chỉ xem/quản lý đề thi, lớp học, sinh viên và `AuditLog` trong phạm vi của mình; thao tác sửa/xóa tài khoản SV chỉ cho phép `is_admin` hoặc đúng GV tạo tài khoản đó; thao tác đổi vai trò (`PATCH /api/teacher/users/:id/role`) chỉ dành cho `is_admin`.
- **Ẩn đáp án trước giờ đóng ca (`3B`) & Quy chế phúc khảo (`5A`)**: Trước `exam.end_time`, cả kết quả tức thì và lịch sử thi đều ẩn `correct_option`, `is_correct`, `points_awarded`; đơn phúc khảo chỉ được gửi sau `exam.end_time` (tối đa `APPEAL_WINDOW_DAYS`, mặc định 14 ngày) và tối đa **1 đơn / bài thi** (`UNIQUE (submission_id)`).
- **HTTP Security Headers & Body Limit**: Middleware gắn `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, giới hạn body tối đa 2MB (vượt ngưỡng trả `413 PAYLOAD_TOO_LARGE`).
- **SQLite Integrity & Concurrency**: Bật `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode=WAL`, `PRAGMA busy_timeout=5000` và `_txlock=immediate` để test song song bắt đủ lỗi khóa ngoại như PostgreSQL và không gặp deadlock `SQLITE_BUSY`.

### 11. Bảng điểm cá nhân & Cảnh báo học vụ (/student/grades)
- **Học bạ tín chỉ chuẩn đại học**: Tự động tải toàn bộ các trang kết quả thi qua `fetchAllPages` (không bị cắt cụt ở giới hạn phân trang 20 dòng) để tính CPA và GPA theo thang 4.0/10. *(Lưu ý MVP: các đề thi/môn hiện quy ước đồng nhất hệ số 3 tín chỉ do bảng `exams` chưa tách trường tín chỉ riêng).*
- **Biểu đồ trực quan hóa**: Cung cấp chế độ xem biến thiên điểm số theo môn học và biểu đồ phân bổ tín chỉ học lực theo thang chữ (A, B+, B, C+, C, D, F).
- **Hệ thống Cảnh báo học vụ 3 cấp độ**: Tự động rà soát điểm số và số lượng học phần chưa đạt, phát cảnh báo học vụ Mức 1, 2 hoặc 3 theo quy chế đào tạo tín chỉ.
- **Bộ dự báo mục tiêu GPA**: Hỗ trợ sinh viên tính toán số tín chỉ và điểm cần đạt để nâng hạng học lực tốt nghiệp (Khá, Giỏi, Xuất sắc).

### 12. Sổ điểm lớp học tổng hợp (Class Gradebook)
- **Bảng ma trận điểm số chi tiết**: Giảng viên theo dõi toàn bộ thành viên trong lớp kèm điểm số từng bài thi, điểm trung bình lớp và xếp loại học lực.
- **Thống kê tổng quan thời gian thực**: Đo lường điểm trung bình lớp, biên độ điểm ($Max / Min$) và số lượng sinh viên có nguy cơ phải thi lại (Điểm TB $< 4.0$).
- **Bộ lọc đa tiêu chí**: Tra cứu nhanh theo tên, email, mã số sinh viên hoặc lọc theo danh mục học lực (*Xuất sắc*, *Giỏi*, *Khá*, *Trung bình*, *Yếu / Cảnh báo*).
- **Xuất báo cáo lớp học**: Một click xuất toàn bộ sổ điểm ra file `.csv` chuẩn UTF-8 BOM mở bằng Microsoft Excel.

### 13. Giao diện `CUni Exam` (Trường Đại học CMC) & Chế độ Sáng / Tối (Dark / Light Mode)
- **Hệ thống nhận diện `CUni Exam`**: Thiết kế đồng bộ theo bảng màu Trường Đại học CMC (`#0055B8`, `#009FE3`), sử dụng font **`Be Vietnam Pro`** kết hợp **`JetBrains Mono`** cho đồng hồ thi và mã định danh; tích hợp nền mạng chòm sao **`CmcConstellationCanvas`** (60fps Canvas tại trang `/login` 2 tầng phong cách Cổng đào tạo IU và footer gọn trong không gian làm việc), bản đồ tương tác 5 cơ sở Campus và widget hỗ trợ trực tuyến.
- **Chuyển đổi tức thời (Zero-flicker)**: Hỗ trợ Dark / Light Mode toàn diện trên tất cả các trang, thanh sidebar, modal và biểu đồ SVG.
- **Lưu trữ trạng thái người dùng**: Tự động lưu lựa chọn theme vào `localStorage` và đồng bộ với cài đặt hệ điều hành.

### 14. Bảo mật giao dịch, Log cấu trúc, Trace ID & Đa ngôn ngữ (i18n EN–VI)
- **Giao dịch nguyên tử & Row Locking**: Toàn bộ thao tác `StartAttemptAtomic`, `SaveAnswersAtomic`, `RecordViolationAtomic`, `SubmitAttemptAtomic`, `GradeAttemptAtomic`, `PublishExamAtomic`, `UpdateExamAtomic`, `DeleteExamAtomic` và `DeleteAttempt` (dọn kèm `Appeal` tránh lỗi khóa ngoại) chạy trong GORM transaction với cập nhật điều kiện `WHERE status = 'in_progress'`, loại bỏ race condition mất lượt vi phạm hoặc mở lại bài đã nộp.
- **Bộ đệm Offline LocalStorage**: Tự động sao lưu đáp án đang chọn vào máy trạm, tự phục hồi khi tải lại trang và hỗ trợ nộp bài an toàn trong khoảng ân hạn (`EXAM_SAVE_GRACE_PERIOD_SECONDS`).
- **Error Catalog & Response Envelope thống nhất**: Phân tách rõ lỗi nghiệp vụ an toàn (`apperror.AppError`) với lỗi hệ thống/DB (chỉ log đầy đủ ở server; client chỉ nhận thông báo chung kèm `request_id`/`trace_id`), chuẩn hóa đầy đủ HTTP code (`400`, `401`, `403`, `404`, `409`, `413`, `422`, `428`, `429`, `500`).
- **Đa ngôn ngữ Backend (`Accept-Language: vi | en`)**: Toàn bộ thông báo lỗi và phản hồi API tự động dịch theo header `Accept-Language` (mặc định `vi`), đồng thời trả về header `Content-Language`.
- **Logging cấu trúc `slog` + Trace ID + Log File Rotation**: Middleware gắn `trace_id` (nhận từ `X-Trace-ID` / `X-Request-ID` hoặc tự sinh) vào `context.Context` và truyền xuyên suốt `handler -> service -> repository -> GORM` (`logger.GormSlogLogger`). `slog` ghi đồng thời ra `os.Stdout` và file log (`logs/app.log`) có xoay vòng theo dung lượng (`LOG_MAX_SIZE_MB`, `LOG_MAX_BACKUPS`).

---

## Sơ đồ Use-Case tổng quan

```mermaid
flowchart LR
    Admin["Giảng viên Quản trị (Admin)"]
    Teacher["Giảng viên (Teacher)"]
    Student["Sinh viên (Student)"]

    subgraph SG_Auth["Xác thực & Hồ sơ"]
        UC1["Đăng ký / Đăng nhập (Single Active Session)"]
        UC2["Hồ sơ cá nhân, Danh bạ & Phân quyền is_admin"]
    end

    subgraph SG_Class["Lớp học phần"]
        UC3["Tạo lớp, Mã 6 ký tự, Thành viên & Sổ điểm"]
        UC4["Sinh viên ghi danh lớp bằng mã tham gia"]
    end

    subgraph SG_Exam["Đề thi & Ngân hàng câu hỏi"]
        UC5["Soạn đề, Bulk Import, Xuất bản & Khóa 409"]
        UC6["Clone đề & Ngân hàng câu hỏi tái sử dụng"]
    end

    subgraph SG_Room["Phòng thi & Chống gian lận"]
        UC7["Trộn câu + Đáp án A/B/C/D theo seed"]
        UC8["Auto-save, Offline Queue & Chặn chuyển tab 3 lần"]
    end

    subgraph SG_Grade["Điểm & Phúc khảo"]
        UC9["Chấm tự động, CPA/GPA, Sửa điểm, Reset & CSV"]
        UC10["Phúc khảo 4 trạng thái & Thông báo Deep-link"]
    end

    Admin --> UC2
    Admin -. "Kế thừa quyền GV" .-> Teacher

    Teacher --> UC1
    Teacher --> UC2
    Teacher --> UC3
    Teacher --> UC5
    Teacher --> UC6
    Teacher --> UC9
    Teacher --> UC10

    Student --> UC1
    Student --> UC2
    Student --> UC4
    Student --> UC7
    Student --> UC8
    Student --> UC9
    Student --> UC10
```

> Xem đầy đủ sơ đồ **ERD 11 bảng**, **Flowchart**, và các **Sequence Diagram** (Luồng thi trực tuyến + Offline Sync + Trộn đáp án, Vòng đời đề thi & Khóa 409) tại [`ARCHITECTURE_AND_REPORT.md`](ARCHITECTURE_AND_REPORT.md).

---

## Cấu trúc thư mục dự án

```
exam-system-mvp/
├── .github/
│   └── workflows/
│       └── ci.yml                    # GitHub Actions CI (Backend go vet/test + Frontend lint/build)
├── .env.example                      # Mẫu biến môi trường gốc cho Docker / Production
├── ARCHITECTURE_AND_REPORT.md        # Báo cáo kiến trúc, ERD 11 bảng, Use-Case & Sequence Diagrams
├── README.md                         # Tài liệu hướng dẫn sử dụng và khởi chạy
├── docker-compose.yml                # Cấu hình container 3 tầng (Dev/Demo)
├── docker-compose.prod.yml           # Cấu hình Docker Compose chuẩn Production Hardening
├── scripts/
│   ├── backup-postgres.ps1           # Script sao lưu PostgreSQL (Windows PowerShell)
│   ├── backup-postgres.sh            # Script sao lưu PostgreSQL (Linux/macOS)
│   └── e2e-smoke.mjs                 # Kịch bản kiểm thử E2E Smoke toàn luồng
├── docs/
│   ├── DEMO_GUIDE.md                 # Hướng dẫn demo trực tiếp 10–15 phút
│   ├── TECHNICAL_DOCUMENTATION.md    # Tài liệu kỹ thuật tổng hợp
│   ├── TEAM_HANDOVER_CHANGES.md      # Ghi chú bàn giao giữa các nhánh/thành viên
│   ├── sample-questions-import.txt   # File .txt mẫu để test Bulk Import
│   ├── openapi.yaml                  # Đặc tả OpenAPI 3.0.3
│   └── exam_system_postman_collection.json # Postman Collection
├── backend/                          # Backend API (Golang Gin)
│   ├── Dockerfile                    # Multi-stage Docker build cho Backend
│   ├── .env.example                  # Mẫu biến môi trường Backend đầy đủ
│   ├── apperror/
│   │   ├── catalog.go                # Danh mục mã lỗi tập trung & phân tách lỗi nội bộ/client
│   │   └── catalog_test.go
│   ├── config/
│   │   ├── config.go                 # Config tập trung & Config.Validate() (chặn JWT yếu ở prod)
│   │   ├── config_test.go
│   │   └── database.go               # Kết nối PostgreSQL/SQLite, pool, SQLite FK/WAL/busy_timeout
│   ├── docs/                         # Tài liệu Swagger tự sinh từ swag init
│   │   ├── docs.go
│   │   ├── swagger.json
│   │   └── swagger.yaml
│   ├── dto/                          # Typed Request/Response DTOs (auth, exam, classroom, appeal, user, notification)
│   ├── handlers/                     # HTTP Handlers nhận Service qua DI
│   │   ├── appeal_handler.go
│   │   ├── auth.go
│   │   ├── classroom.go
│   │   ├── exam_handler.go
│   │   ├── exam_taking_handler.go
│   │   ├── helpers.go                # parseUintParam, bindOptionalJSON
│   │   ├── notifications.go
│   │   └── user.go
│   ├── i18n/
│   │   ├── i18n.go                   # Parse Accept-Language & middleware Content-Language
│   │   ├── messages.go               # Từ điển thông báo VI / EN
│   │   └── i18n_test.go
│   ├── logger/
│   │   ├── trace.go                  # TraceID context helpers
│   │   ├── logger.go                 # slog dual stdout + rotating file writer & traceHandler
│   │   ├── gorm.go                   # GORM slog adapter gắn trace_id & slow query threshold
│   │   └── logger_test.go
│   ├── middleware/
│   │   ├── auth.go                   # AuthRequired (JWT + kiểm tra Single Active Session/token_version) & RequireRole
│   │   ├── logger.go                 # RequestIDMiddleware (X-Trace-ID / X-Request-ID), LoggerMiddleware, RecoveryMiddleware
│   │   ├── ratelimit.go              # Rate limiter theo IP (sliding window)
│   │   ├── security.go               # Security headers & MaxBytesReader (413)
│   │   └── middleware_test.go
│   ├── models/
│   │   ├── migrate.go                # AutoMigrate 11 bảng, tạo unique indexes (kể cả submission_id)
│   │   ├── models.go                 # GORM Structs (Users, Exams, Questions, QuestionBankItems, ExamAttempts, Appeals, Classrooms,...)
│   │   └── seed.go                   # Dữ liệu mẫu QA (8 tài khoản, 3 lớp, 7 đề đủ trạng thái, 22 câu kho, bài nộp & phúc khảo)
│   ├── repository/                   # Data Access Layer & Transaction nguyên tử (WithContext)
│   ├── response/
│   │   ├── response.go               # Envelope chuẩn, i18n & Error Catalog mapper (413/400/403/409/500)
│   │   └── response_test.go
│   ├── router/
│   │   └── router.go                 # Định tuyến API, SetTrustedProxies, CORS (Accept-Language, X-Trace-ID)
│   ├── server/
│   │   ├── server.go                 # Khởi tạo Engine, http.Server timeouts, DI handlers & workers
│   │   └── server_test.go
│   ├── service/                      # Tầng logic nghiệp vụ độc lập
│   ├── utils/
│   │   └── helpers.go                # JWT với SessionID/TokenVersion & crypto/rand ExamCode
│   ├── validator/
│   │   ├── rules.go                  # Tập trung các rule kiểm tra dữ liệu đầu vào
│   │   ├── binding.go                # Custom Gin validators & format lỗi theo json tag
│   │   └── validator_test.go
│   ├── main.go                       # Entrypoint server (cổng 8081)
│   ├── main_test.go                  # Kiểm thử tích hợp toàn luồng
│   ├── concurrency_test.go           # Kiểm thử concurrency (Save/Submit/Violation/Start/Publish) & SQLite FK
│   └── security_rules_test.go        # Kiểm thử chốt nghiệp vụ 1A–6A, CSV Injection & TrustedProxies
└── frontend/                         # Frontend SPA (React 19 Vite)
    ├── Dockerfile                    # Multi-stage Docker build cho Frontend
    ├── nginx.conf                    # Nginx reverse proxy, security headers & Gzip
    ├── src/
    │   ├── api/
    │   │   ├── axios.js              # Axios BaseURL, Accept-Language, AUTH_SESSION_REVOKED & trace_id on 5xx
    │   │   └── endpoints.js          # API wrappers có phân trang & helper fetchAllPages
    │   ├── components/
    │   │   ├── CmcBrand.jsx             # Logo, Banner carousel & hiệu ứng thương hiệu CUni Exam
    │   │   ├── CmcConstellationCanvas.jsx # Nền mạng chòm sao Canvas 60fps
    │   │   ├── CmcUniversityFooter.jsx  # Footer 2 tầng/gọn, bản đồ 5 cơ sở & hỗ trợ trực tuyến
    │   │   ├── NotificationDropdown.jsx # Menu thông báo (polling 5s, tải thêm theo trang, deep-link)
    │   │   ├── PaginationBar.jsx        # Thanh phân trang tái sử dụng
    │   │   ├── ProtectedRoute.jsx       # Bảo vệ route theo vai trò đăng nhập
    │   │   ├── ReuseQuestionsModal.jsx  # Modal chọn lọc & sao chép câu hỏi từ Ngân hàng / đề khác
    │   │   ├── Spinner.jsx              # Loading spinner
    │   │   ├── StudentLayout.jsx        # Layout Sidebar sinh viên kèm theme toggle
    │   │   ├── TeacherLayout.jsx        # Layout Sidebar giảng viên kèm theme toggle
    │   │   └── ThemeToggle.jsx          # Nút chuyển đổi Dark / Light mode
    │   ├── contexts/
    │   │   ├── AuthContext.jsx       # Quản lý phiên đăng nhập & đồng bộ forced-logout
    │   │   ├── ThemeContext.jsx      # Quản lý trạng thái theme Dark / Light toàn cục
    │   │   ├── useAuth.js            # Hook truy cập AuthContext
    │   │   └── useTheme.js           # Hook truy cập ThemeContext
    │   ├── data/
    │   │   └── cmcUniversityInfo.js  # Dữ liệu cơ sở Campus, khoa, liên kết cổng IU
    │   ├── utils/
    │   │   ├── classTheme.js         # Bảng màu & slide giới thiệu lớp học phần
    │   │   ├── examShuffle.js        # Trộn phương án A/B/C/D theo seed & ánh xạ ngược đáp án
    │   │   └── questionParser.js     # Bộ phân tích nhập nhanh câu hỏi (--- / JSON)
    │   ├── pages/
    │   │   ├── LoginPage.jsx            # Đăng nhập 2 cột CUni Exam, điền nhanh demo & bản đồ 5 cơ sở
    │   │   ├── RegisterPage.jsx         # Đăng ký tài khoản sinh viên
    │   │   ├── ProfilePage.jsx          # Hồ sơ cá nhân & tự động đăng xuất khi đổi mật khẩu
    │   │   ├── DirectoryPage.jsx        # Danh bạ người dùng có phân trang
    │   │   ├── ClassroomsPage.jsx       # Danh sách lớp học có phân trang
    │   │   ├── ClassDetailPage.jsx      # Chi tiết lớp (Thành viên, Đề thi & Sổ điểm tổng hợp)
    │   │   ├── ExamSchedulePage.jsx     # Thời khóa biểu và lịch thi
    │   │   ├── student/
    │   │   │   ├── ExamResultPage.jsx          # Kết quả thi (ẩn đáp án/is_correct trước end_time)
    │   │   │   ├── ExamTakingPage.jsx          # Phòng thi, trộn đáp án, Offline Queue/Banner & đồng bộ 409
    │   │   │   ├── StudentGradesPage.jsx       # Bảng điểm cá nhân (tải đủ trang), biểu đồ GPA & Cảnh báo
    │   │   │   ├── StudentHistoryDetailPage.jsx# Xem lại bài làm (3B), lịch sử phúc khảo
    │   │   │   ├── StudentHistoryPage.jsx      # Lịch sử bài thi & giới hạn 1 đơn phúc khảo (5A)
    │   │   │   └── StudentHomePage.jsx         # Đề thi đang mở có phân trang, vào thi bằng mã đề
    │   │   └── teacher/
    │   │       ├── ExamAppealsTab.jsx          # Xử lý đơn phúc khảo
    │   │       ├── TeacherExamDetailPage.jsx   # Chi tiết đề thi, câu hỏi, tái sử dụng câu hỏi, bảng điểm
    │   │       ├── TeacherExamsPage.jsx        # Danh sách đề thi, Tạo bản sao (Clone) & khóa chỉnh sửa 1A
    │   │       ├── TeacherQuestionBankPage.jsx # Ngân hàng câu hỏi độc lập (CRUD, lọc chủ đề/độ khó, Bulk Import)
    │   │       ├── TeacherResultsPage.jsx      # Bảng điểm, sửa điểm, reset bài, xuất CSV
    │   │       └── TeacherStudentsPage.jsx     # Quản lý sinh viên trong phạm vi GV (có phân trang)
    │   ├── App.jsx                   # Cấu hình routes và SharedRoleLayout
    │   └── main.jsx                  # React entrypoint
    ├── package.json
    └── vite.config.js                # Vite dev server (cổng 5173)
```

---

## Cấu hình biến môi trường (Backend)

Sao chép `backend/.env.example` thành `backend/.env` khi chạy local hoặc cấu hình trong `docker-compose.yml`:

| Nhóm | Biến môi trường | Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| **Ứng dụng** | `APP_ENV` | `development` | `development` \| `staging` \| `production` \| `test` (`production` chặn `JWT_SECRET` yếu) |
| **HTTP Server** | `SERVER_PORT`, `SERVER_*_TIMEOUT_SECONDS` | `8081`, `10`/`30`/`30`/`60`/`5` | Cổng và timeout `ReadHeader`, `Read`, `Write`, `Idle`, `Shutdown` |
| **Database** | `DB_DRIVER`, `DB_PATH`, `DB_HOST`..`DB_NAME` | `postgres` (Docker) / `sqlite` | Driver CSDL và thông số kết nối |
| **DB Pool / SQLite** | `DB_MAX_OPEN_CONNS`, `DB_MAX_IDLE_CONNS`, `DB_BUSY_TIMEOUT_MS`, `DB_SLOW_QUERY_THRESHOLD_MS` | `25`, `5`, `5000`, `200` | Giới hạn connection pool, SQLite `busy_timeout`, ngưỡng log slow query (ms) |
| **JWT** | `JWT_SECRET`, `JWT_EXPIRY_HOURS` | dev default / `change_me_in_production` (`.env.example`), `24` | Khóa ký HS256 (bắt buộc tối thiểu 32 ký tự và khác mặc định ở `production`) |
| **Bảo mật & Proxy** | `SECURITY_MAX_BODY_BYTES`, `TRUSTED_PROXIES`, `PRIMARY_TEACHER_EMAIL`, `RATE_LIMIT_*` | `2097152`, rỗng, `teacher@test.com`, `15`/`60s` | Giới hạn body (2MB), danh sách IP/CIDR proxy tin cậy, email GV quản trị `is_admin` khi seed, ngưỡng rate limit |
| **Nghiệp vụ thi** | `EXAM_SAVE_GRACE_PERIOD_SECONDS`, `EXAM_MAX_VIOLATIONS`, `APPEAL_WINDOW_DAYS` | `5`, `3`, `14` | Thời gian ân hạn lưu bài, ngưỡng vi phạm thu bài, số ngày mở phúc khảo |
| **Logging** | `LOG_LEVEL`, `LOG_FORMAT`, `LOG_FILE_PATH`, `LOG_MAX_SIZE_MB`, `LOG_MAX_BACKUPS` | `info`, `json`, rỗng (`main.go` dùng `logs/app.log`), `10`, `5` | Mức log, định dạng `json`/`text`, file log ghi song song stdout + xoay vòng |

---

## Công nghệ sử dụng

- **Backend**: Golang 1.22+ (Gin Web Framework, GORM ORM, `golang-jwt/jwt/v5`, `bcrypt`).
- **Cơ sở dữ liệu**: PostgreSQL 15 (Docker), hỗ trợ transaction ACID, khóa dòng `SELECT ... FOR UPDATE`, lệnh nguyên tử `ON CONFLICT DO UPDATE` và cascade foreign key.
- **Frontend**: React 19, Vite, TailwindCSS, React Router v7, Axios.
- **Kiểm thử**: Gói `testing` và `net/http/httptest` của Go, chạy 102 hàm kiểm thử đơn vị, tích hợp, concurrency và bảo mật trên SQLite với `PRAGMA foreign_keys = ON` và WAL mode, kết hợp kịch bản E2E Smoke (`scripts/e2e-smoke.mjs`).

---

## Hướng dẫn khởi chạy

### Cách 1: Khởi chạy bằng Docker Compose

Hệ thống (PostgreSQL 15, Golang Backend, Nginx + React Frontend) được cấu hình chạy đồng bộ qua Docker Compose. Tại thư mục gốc của dự án:

```bash
docker compose up --build -d
```

Sau khi các container ở trạng thái sẵn sàng:
- **Frontend**: `http://localhost:5173` *(mặc định ánh xạ `${FRONTEND_PORT:-5173}:80` để tránh đụng dải cổng Hyper-V/WinNAT thường chiếm cổng `3000` trên Windows; có thể đổi cổng qua biến môi trường, ví dụ PowerShell: `$env:FRONTEND_PORT=8080; docker compose up -d`)*
- **Backend API**: `http://localhost:8081` (kiểm tra health check tại `http://localhost:8081/health`)
- **PostgreSQL**: cổng `5432` (`User: postgres`, `Password: postgres`, `Database: exam_mvp`)

Dừng hệ thống:
```bash
docker compose down
```

---

### Cách 2: Khởi chạy thủ công từng dịch vụ

Yêu cầu môi trường: Docker (để chạy PostgreSQL), Golang 1.22+ và Node.js 20+.

#### Bước 1: Khởi động cơ sở dữ liệu (PostgreSQL)
Chạy lệnh sau tại thư mục gốc của dự án:
```bash
docker compose up postgres -d
```
PostgreSQL sẽ chạy tại cổng `5432` (`User: postgres`, `Password: postgres`, `Database: exam_mvp`).

#### Bước 2: Khởi động Backend (Golang)
Mở terminal tại thư mục `backend`:
```bash
cd backend
go run main.go
```
Backend tự động chạy AutoMigrate 11 bảng và tạo dữ liệu mẫu, lắng nghe tại cổng **`8081`** (`http://localhost:8081`).

#### Bước 3: Khởi động Frontend (React)
Mở terminal tại thư mục `frontend`:
```bash
cd frontend
npm install
npm run dev
```
Truy cập giao diện tại: **`http://localhost:5173`**.

---

## Tài khoản thử nghiệm mẫu

Hệ thống có sẵn các tài khoản demo:

| Vai trò | Email | Mật khẩu | Mô tả kịch bản kiểm thử |
| :--- | :--- | :--- | :--- |
| **Giảng viên 1 (Admin)** | `teacher@test.com` | `123456` | Quản trị gốc (`is_admin=true`): quản lý lớp `WEB2026`, `DB2026`, 6 đề đủ trạng thái, 18 câu trong Kho, phân quyền danh bạ |
| **Giảng viên 2** | `teacher2@test.com` | `123456` | Giảng viên thường (`is_admin=false`): quản lý lớp `SEC2026`, đề `SEC-LIVE`, 4 câu kho — dùng test cô lập quyền (IDOR) |
| **Sinh viên 1** | `student@test.com` | `123456` | Thuộc `WEB2026`, `DB2026`; có bài nộp + đơn phúc khảo `PENDING` ở đề `NET-DONE` |
| **Sinh viên 2** | `student2@test.com` | `123456` | Thuộc cả 3 lớp; có bài nộp cảnh báo 2 lần vi phạm ở đề `NET-DONE` |
| **Sinh viên 3** | `student3@test.com` | `123456` | Thuộc `WEB2026`, chưa vào `DB2026` (test chặn lớp & nhập mã `DB2026` tham gia lớp) |
| **Sinh viên 4** | `student4@test.com` | `123456` | Thuộc `SEC2026`; có bài nộp bị đình chỉ 3 vi phạm ở đề `SEC-LIVE` |
| **Sinh viên 5** | `student5@test.com` | `123456` | Tài khoản sạch (chưa vào lớp nào, chưa thi bài nào) — test trải nghiệm lần đầu |
| **Sinh viên 6** | `student6@test.com` | `123456` | Thuộc `DB2026` — phục vụ sổ điểm tổng hợp lớp |

- **Mã lớp mẫu:** `WEB2026`, `DB2026`, `SEC2026`.
- **Mã đề mẫu phủ đủ trạng thái:** `IT2026` (đang mở công khai), `WEB-GK` (đang mở theo lớp), `DB-CK` (sắp mở), `SQL-DRAFT` (nháp có câu hỏi), `EMPTY-DRAFT` (nháp trống), `NET-DONE` (đã kết thúc có sẵn bài nộp & phúc khảo), `SEC-LIVE` (đề của GV2).
- **File `.txt` mẫu để test tải file nhập nhanh:** [`docs/sample-questions-import.txt`](docs/sample-questions-import.txt).

---

## Chạy kiểm thử tự động

Chạy kiểm tra tĩnh, build và toàn bộ bộ test tích hợp + đơn vị + concurrency/security trong backend:
```bash
cd backend
go vet ./...
go build ./...
go test -count=1 ./...
go test -race -count=1 ./apperror ./config ./handlers ./i18n ./logger ./middleware ./response ./server ./validator
```
Tất cả các test case đều chạy cô lập trên SQLite với `PRAGMA foreign_keys = ON`, WAL mode và các ràng buộc tương tự PostgreSQL.

Kiểm tra lint & build cho Frontend:
```bash
cd frontend
npm run lint
npm run build
```

---

## Tài liệu API & Kiểm thử với Postman / Swagger

Tài liệu đặc tả API được đặt trong thư mục `docs/`:

1. **Postman Collection (`docs/exam_system_postman_collection.json`)**:
   - Tập hợp các request mẫu phân nhóm theo nghiệp vụ (Auth, Exam Management, Exam Taking Flow, History & Appeals, Profile, Notifications).
   - Thiết lập sẵn biến `baseUrl` (`http://localhost:8081`) và script tự lưu Bearer JWT token sau khi đăng nhập.
   - **Cách sử dụng**: Mở Postman -> chọn **Import** -> chọn tệp `docs/exam_system_postman_collection.json`.

2. **Swagger UI & OpenAPI Specification (`swaggo/swag` + `gin-swagger`)**:
   - Tài liệu OpenAPI tự động sinh trực tiếp từ DTO & Swagger annotations trong code tại `backend/docs/swagger.json` và `backend/docs/swagger.yaml` (bên cạnh bản đặc tả `docs/openapi.yaml`).
   - Truy cập giao diện **Swagger UI** trực tiếp khi hệ thống chạy:
     - Backend trực tiếp: **`http://localhost:8081/swagger/index.html`**
     - Qua Nginx Docker: **`http://localhost:5173/swagger/index.html`**
   - Sinh lại Swagger docs sau khi sửa API:
     ```bash
     cd backend
     swag init -g main.go -o docs --parseInternal --parseDependency=false
     ```

---

## Triển khai Production, Backup & Kiểm thử CI / E2E Smoke

1. **Cấu hình & Triển khai Production (`docker-compose.prod.yml`)**:
   - Tạo file `.env` tại thư mục gốc từ mẫu [`.env.example`](.env.example), thiết lập bắt buộc `POSTGRES_PASSWORD`, `JWT_SECRET` tối thiểu 32 ký tự (khác giá trị mặc định, được kiểm tra bởi `config.Validate()` khi `APP_ENV=production`), `CORS_ALLOW_ORIGINS` và `TRUSTED_PROXIES`.
   - Khởi chạy stack production (override `docker-compose.prod.yml` lên trên `docker-compose.yml`, giới hạn tài nguyên CPU/RAM, tắt port `5432` ra ngoài host, bật `no-new-privileges` và xoay vòng log):
     ```bash
     docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
     ```
2. **Sao lưu cơ sở dữ liệu PostgreSQL (`scripts/backup-postgres.*`)**:
   - Sao lưu DB từ container `exam_mvp_postgres` ra `./backups/exam_mvp_YYYYMMDD_HHMMSS.sql.gz` và tự dọn bản sao lưu quá hạn (mặc định 14 ngày):
   - Trên Windows PowerShell:
     ```powershell
     .\scripts\backup-postgres.ps1
     ```
   - Trên Linux/macOS:
     ```bash
     ./scripts/backup-postgres.sh
     ```
3. **Tích hợp liên tục CI (`.github/workflows/ci.yml`)**:
   - Tự động kiểm tra mã nguồn khi push / pull request vào nhánh `main`: chạy `go vet`, `go build`, `go test -count=1 ./...` và `go test -race` ở `backend/`, đồng thời chạy `npx oxlint --deny-warnings` và `npm run build` ở `frontend/`.
4. **Kiểm thử Smoke E2E (`scripts/e2e-smoke.mjs`)**:
   - Kiểm tra nhanh 11 bước E2E (healthcheck, đăng nhập GV, tạo đề, thêm câu hỏi, xuất bản, clone, khóa 409, đăng ký SV, vào thi không lộ `correct_option`, lưu đáp án, nộp bài & đối chiếu bảng điểm):
     ```bash
     node scripts/e2e-smoke.mjs
     ```

---

## Lịch sử phiên bản

| Phiên bản | Mốc / Commit | Nội dung chính |
| :--- | :--- | :--- |
| **`v1.0.0`** | `ae7dee6` (2026-12-15) | Hoàn thiện MVP khảo thí 11 bảng, Ngân hàng câu hỏi (`question_bank_items`), nhân bản đề (`Clone`), chốt bảo mật `1A–6A`, dữ liệu seed QA (8 tài khoản, 3 lớp, 7 đề, 22 câu kho) và tài liệu demo |
| **`v1.1.0`** | `5b38694` (2026-12-15) | Áp dụng nhận diện **CUni Exam** (Trường Đại học CMC), banner động, trang đăng nhập cổng đào tạo IU và bản đồ 5 cơ sở tương tác |
| **`v1.2.0`** | `f405d86` (2026-12-15) | Nâng cấp hệ chữ `Be Vietnam Pro` & `JetBrains Mono`, hiệu ứng chòm sao `CmcConstellationCanvas`, bản đồ 2 miền & slider đánh giá sinh viên |
| **`v1.2.1`** | `7126388` (2026-12-15) | Tinh gọn không gian làm việc với compact constellation footer và loại bỏ quick strip trùng lặp |
| **`v1.3.0`** | `dab69f4` (2026-12-15) | Dọn sạch 0 warning `oxlint`, bổ sung xáo trộn phương án A/B/C/D theo seed (`examShuffle.js`), banner cảnh báo mất mạng & tự đồng bộ (`ExamTakingPage.jsx`), chia lại sidebar 3 nhóm trực quan + tooltip, sơ đồ Mermaid Use-Case/Sequence/ERD 11 bảng, GitHub Actions CI, `docker-compose.prod.yml`, `.env.example`, script backup PostgreSQL & E2E Smoke (`scripts/e2e-smoke.mjs`) |
| **`v1.4.0`** | `main` (2026-12-15) | Chuyển đổi ngôn ngữ giao diện **VI / EN** toàn hệ thống (`LanguageContext`, nút chuyển ngôn ngữ trên thanh tiện ích CMC, lưu `localStorage`, đồng bộ header `Accept-Language` với backend, dịch toàn bộ trang Giảng viên / Sinh viên / Phòng thi) |
