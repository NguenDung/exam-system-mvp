# Hướng Dẫn Demo Trực Tiếp — Hệ Thống Khảo Thí Trực Tuyến (`exam-system-mvp`)

Tài liệu cầm tay chỉ việc dành cho buổi demo **10–15 phút**, đối chiếu trực tiếp theo mã nguồn thực tế của dự án tại thư mục gốc `exam-system-mvp/`.

---

## 1. Chuẩn bị môi trường

### Cách 1: Docker Compose (Khuyên dùng khi demo)

Chạy toàn bộ 5 dịch vụ (`postgres`, `redis`, `backend`, `frontend`, `tunnel`) chỉ với một lệnh tại thư mục gốc dự án:

```powershell
docker compose up --build -d
```

Theo [`docker-compose.yml`](../docker-compose.yml) và [`frontend/nginx.conf`](../frontend/nginx.conf):
- **PostgreSQL 15** (`exam_mvp_postgres`): cổng `5432`, DB `exam_mvp`, user/pass `postgres` / `postgres`, dữ liệu lưu trong volume `postgres_data`.
- **Redis 7** (`exam_mvp_redis`): Pub/Sub SSE phân tán và Rate Limiting đa tiến trình.
- **Backend Go** (`exam_mvp_backend`): cổng `8081`, chạy ở `APP_ENV=production` + `GIN_MODE=release` + `LOG_TO_STDOUT=false`. **Không in log ra CLI/stdout**; toàn bộ log HTTP, truy vấn chậm GORM và hệ thống được lưu trữ dạng JSON xoay vòng theo ngày (`app.log` & `error.log`) kèm `trace_id` và `user_email` ra thư mục **`backend/logs/`** (cộng thêm bảng `audit_logs` trong PostgreSQL). Mặc định bật `RESET_DEMO_DATA_ON_START=true`: mỗi lần khởi động lại backend, hệ thống tự khôi phục nguyên vẹn **31 tài khoản (8 GV · 23 SV)**, **18 lớp học phần**, **40 thông báo lớp**, **34 đề thi (201 câu — gồm `V21-SHOWCASE` đủ bài đọc hiểu + điền ngắn + chấm từng phần & `V21-MATRIX` ma trận động)**, **148 câu Kho câu hỏi**, **78 lượt thi (gồm 4 bài mẫu có câu trả lời ngắn cần duyệt gom nhóm trên `V21-SHOWCASE` và 9 ca đang thi live)**, **20 đơn phúc khảo**, **80 thông báo chuông**, **60 nhật ký kiểm toán**, **5 Khoa** và **3 Học kỳ**.

#### Kịch bản trải nghiệm nhanh các tính năng mới `v2.2.0`
1. **Xuất Đề thi giấy trộn nhiều Mã đề (`101–104`) + Phiếu đáp án:** Đăng nhập GV `teacher@test.com` → mở bất kỳ đề nào (VD: `V21-SHOWCASE` hoặc `IT2026`) → bấm **`Xuất đề giấy / Mã đề`** → chọn 4 mã đề → xem trước từng mã + *Phiếu đáp án tổng hợp* → bấm **In / Lưu PDF** hoặc **Tải Word (`.doc`)**.
2. **Chấm nhanh gom nhóm câu Trả lời ngắn:** Mở đề `V21-SHOWCASE` → chuyển sang tab **`Duyệt điền ngắn (3)`** → thấy ngay nhóm `"201 Created"` (2 SV) và `"pgvector HNSW"` (2 SV) → bấm **`✓ Chấp nhận`** để tự tính lại điểm cho cả nhóm & lưu luôn vào đáp án chuẩn.
3. **Kho câu hỏi Power-User:** Mở `/teacher/question-bank` → tích nhiều câu → thử **`Sửa hàng loạt (Chủ đề / Độ khó)`** hoặc **`Xóa đã chọn`**; bấm nút **`⋯`** để **Xuất Excel (`.xlsx`) / JSON**; bấm **`+ Thêm câu hỏi`** gõ nội dung giống câu có sẵn để xem cảnh báo trùng lặp tức thì.
4. **Sổ tay câu từng làm sai (Sinh viên):** Đăng nhập SV `student@test.com` → mở mục **`Sổ tay câu sai`** (`/student/mistakes`) → xem danh sách câu sai kèm giải thích → bấm **`▶ Ôn tập nhanh`** để luyện lại từng câu trực tiếp.
5. **Trung tâm Quản trị & Kiểm toán Nghiệp vụ:** Đăng nhập Admin `teacher@test.com` → bấm **`Trung tâm Quản trị →`** (`/admin`) để xem **Biểu đồ lượt thi 7 ngày** & **Tỷ lệ Đạt theo Khoa**, rồi mở **`Kiểm toán Nghiệp vụ`** (`/admin/audit-logs`) để lọc lịch sử sửa điểm, duyệt phúc khảo, cấu hình học kỳ.
- **Frontend Nginx** (`exam_mvp_frontend`): cổng mặc định `5173` (ánh xạ `${FRONTEND_PORT:-5173}:80` — tránh xung đột dải cổng Hyper-V/WinNAT trên Windows, có thể đổi nhanh qua biến `FRONTEND_PORT`), phục vụ React SPA và reverse-proxy `/api/` cũng như `/swagger/` tới `http://backend:8081`.
- **Public HTTPS & QR Tunnel** (`exam_mvp_tunnel`): tự khởi chạy ngay sau khi `frontend` healthy, cấp miễn phí 1 đường link HTTPS công khai (`https://...trycloudflare.com`), in sẵn **mã QR UTF-8** vào `docker compose logs tunnel` và đồng bộ lên nút **`Chia sẻ QR`** ngay trên thanh xanh đầu trang web (chạy `.\scripts\share-online.ps1` để hiện lại QR trên PowerShell + copy link, hoặc `.\scripts\share-online.ps1 -Stop` để tắt chia sẻ công khai).

Kiểm tra trạng thái healthy của các container (chờ `postgres` và `backend` báo `healthy`):

```powershell
docker compose ps
```

---

### Cách 2: Chạy Local (Go + Vite)

1. **Tạo file cấu hình `backend/.env` từ mẫu [`backend/.env.example`](../backend/.env.example):**

```powershell
Copy-Item backend\.env.example backend\.env
```

2. **Chọn cơ sở dữ liệu trong `backend/.env`:**
   - **Nếu dùng SQLite (nhanh nhất khi demo local không cài PostgreSQL):** sửa 2 dòng sau trong `backend/.env` (giữ nguyên `APP_ENV=development`):
     ```env
     DB_DRIVER=sqlite
     DB_PATH=exam_mvp.db
     ```
   - **Nếu dùng PostgreSQL local:** tạo sẵn database `exam_mvp` trên Postgres local và giữ nguyên:
     ```env
     DB_DRIVER=postgres
     DB_HOST=localhost
     DB_PORT=5432
     DB_USER=postgres
     DB_PASSWORD=postgres
     DB_NAME=exam_mvp
     ```
   > **Lưu ý:** File `.env.example` đã cấu hình sẵn `CORS_ALLOW_ORIGINS=http://localhost:5173,http://localhost:3000`, tương thích với cả Vite dev (`5173`) lẫn Docker Nginx (`5173` hoặc `3000` nếu override `FRONTEND_PORT=3000`).

3. **Khởi chạy Backend (Terminal 1):**

```powershell
cd backend
go run .
```

4. **Khởi chạy Frontend (Terminal 2):**

```powershell
cd frontend
npm install
npm run dev
```

*(Khi chạy local với Vite ở `http://localhost:5173`, `frontend/src/api/axios.js` tự trỏ API về `http://localhost:8081/api`.)*

---

### Bảng URL truy cập

| Thành phần | URL (Docker Compose) | URL (Local Go + Vite) | Ghi chú |
| :--- | :--- | :--- | :--- |
| **Web UI (Frontend)** | `http://localhost:5173` | `http://localhost:5173` | Giao diện đăng nhập, thi & quản lý *(đổi được bằng `FRONTEND_PORT`)* |
| **Backend API Base** | `http://localhost:8081` (hoặc qua proxy `http://localhost:5173/api`) | `http://localhost:8081` | Prefix API là `/api/...` |
| **Swagger UI** | `http://localhost:8081/swagger/index.html` (hoặc `http://localhost:5173/swagger/index.html`) | `http://localhost:8081/swagger/index.html` | Tài liệu OpenAPI tương tác |
| **Health Check (Backend)** | `http://localhost:8081/health` | `http://localhost:8081/health` | Trả JSON `{"service":"exam-system-mvp","status":"ok"}` |
| **Health Check (Nginx)** | `http://localhost:5173/health` | — | Trả text `healthy` |

---

### Bảng tài khoản demo & bộ dữ liệu mẫu QA (theo `backend/models/seed.go` & `seed_catalog.go`)

Tất cả tài khoản seed đều dùng chung mật khẩu **`123456`**. Hệ thống tự nạp idempotent **31 tài khoản** (**8 Giảng viên + 23 Sinh viên**, 100% ảnh đại diện riêng biệt); trên trang `/login` bấm **"Xem đủ 31 tài khoản demo (8 GV · 23 SV)"** kèm ô lọc/tìm kiếm nhanh 1-click, và kích hoạt sẵn **phân trang 2–4 trang** trên Danh bạ trường, Quản lý sinh viên, Kho câu hỏi và Nhật ký can thiệp:

| Nhãn | Email | Mật khẩu | Họ và tên | Mã số | Khoa · Chuyên ngành · Khóa | Kịch bản test khuyến nghị |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Giảng viên 1** | `teacher@test.com` | `123456` | Nguyễn Minh Tuấn | `GV001` | Khoa CNTT · Hệ thống & Mạng (`is_admin=true`) | Admin gốc; quản lý `WEB2026`, `DB2026`, `DSA2026`, **`LOAD2026` (14 SV)**, **`HONOR2026` (2 SV chờ duyệt)**, 9 đề (gồm `STRESS-2026`, `WEB-PASS`), 27 câu kho |
| **Giảng viên 2** | `teacher2@test.com` | `123456` | Đặng Thu Hương | `GV002` | Khoa CNTT · An toàn thông tin | Test cô lập dữ liệu (IDOR); lớp `SEC2026`, đề `SEC-LIVE`, 6 câu kho |
| **Giảng viên 3** | `teacher3@test.com` | `123456` | Phạm Quang Dũng | `GV003` | Khoa AI & KHDL · Học máy & KHDL | Lớp `AI2026`, đề `AI-GK`, đề công khai `AI-TEST`, 8 câu kho |
| **Giảng viên 4** | `teacher4@test.com` | `123456` | Trần Quốc Khánh | `GV004` | Khoa CNTT · KTPM & Cloud | Lớp **`SE2026` bật duyệt (3 SV chờ)**, đề **`SE-GK` (pass `SE2026`)**, đề nháp `CLOUD-DRAFT`, 8 câu kho |
| **Giảng viên 5** | `teacher5@test.com` | `123456` | Lê Thị Hồng Nhung | `GV005` | Khoa Vi điện tử & KTMT · HĐH & Mạng | Lớp **`OS2026` đã khóa ghi danh**, đề `OS-CK` (7 bài nộp + 2 phúc khảo), 10 câu kho |
| **Giảng viên 6** | `teacher6@test.com` | `123456` | Vũ Thị Minh Châu | `GV006` | Khoa Kinh tế số & TMĐT · Phân tích KD | Lớp `BIZ2026`, đề **`BIZ-GK` (pass `BIZ2026`)** có nhiều ĐA & Đ/S, 6 câu kho |
| **Giảng viên 7** | `teacher7@test.com` | `123456` | Hoàng Anh Tuấn | `GV007` | Khoa Ngoại ngữ & Kỹ năng số · TA CNTT | Lớp **`ENG2026` bật duyệt**, đề **`ENG-LISTEN` (không đảo câu, audio/ảnh)** & `ENG-DONE` (8 bài nộp, 3 phúc khảo), 6 câu kho |
| **Giảng viên 8** | `teacher8@test.com` | `123456` | Nguyễn Phương Linh | `GV008` | Khoa CNTT · Toán rời rạc & Thuật toán | **Tài khoản GV sạch** (chưa có lớp/đề) — test tạo lớp & soạn đề từ con số 0 |
| **Sinh viên 1** | `student@test.com` | `123456` | Trần Thu Hà | `SV2026001` | Khoa CNTT · ICT · `K68` | Thuộc 7 lớp; có bài điểm A+ (`DSA-CK`) + phúc khảo `PENDING` ở `NET-DONE`; vào ngay `STRESS-2026`, `WEB-PASS` |
| **Sinh viên 2** | `student2@test.com` | `123456` | Lê Văn Minh | `SV2026002` | Khoa CNTT · ICT · `K68` | Thuộc 7 lớp; có cảnh báo **2 lần vi phạm** ở `NET-DONE`, điểm B+ (`DSA-CK`) và 8.5 (`OS-CK`) |
| **Sinh viên 3** | `student3@test.com` | `123456` | Phạm Thị Lan | `SV2026003` | Khoa CNTT · HTTT · `K68` | Thuộc `WEB2026`, `DSA2026`, `OS2026`, `LOAD2026`; có phúc khảo `REJECTED` ở `DSA-CK`, **chưa vào `DB2026`** |
| **Sinh viên 4** | `student4@test.com` | `123456` | Hoàng Quốc Bảo | `SV2026004` | Khoa CNTT · CS · `K68` | Có bài nộp **đình chỉ (3 vi phạm)** ở `SEC-LIVE` và đơn phúc khảo `PENDING` ở `OS-CK` |
| **Sinh viên 5** | `student5@test.com` | `123456` | Vũ Ngọc Mai | `SV2026005` | Khoa CNTT · CyberSec · `K69` | **Tài khoản sạch** (chưa vào lớp nào, chưa thi) — test Link mời `?join=...`, test bị chặn vào `OS2026` đã khóa |
| **Sinh viên 6** | `student6@test.com` | `123456` | Nguyễn Đức Anh | `SV2026006` | Khoa CNTT · ICT · `K68` | Thuộc 7 lớp; đạt **10.0/10** ở `DSA-CK` |
| **Sinh viên 7** | `student7@test.com` | `123456` | Đỗ Khánh Linh | `SV2026007` | Khoa AI & KHDL · AI · `K69` | Thuộc `AI2026`, `LOAD2026`; **đang chờ duyệt `SE2026`** (test banner chờ duyệt & bị chặn vào `SE-GK`) |
| **Sinh viên 8** | `student8@test.com` | `123456` | Bùi Gia Huy | `SV2026008` | Khoa CNTT · SE · `K68` | Thuộc 6 lớp; điểm 4.0 + phúc khảo `PENDING` ở `DSA-CK`, 3.5 ở `OS-CK` |
| **Sinh viên 9** | `student9@test.com` | `123456` | Ngô Phương Thảo | `SV2026009` | Khoa AI & KHDL · DS · `K69` | Thuộc `DB2026`, `AI2026`, `LOAD2026` |
| **Sinh viên 10** | `student10@test.com` | `123456` | Trương Hoàng Nam | `SV2026010` | Khoa CNTT · CyberSec · `K70` | Thuộc `SEC2026`, `DSA2026`, `OS2026`, `LOAD2026`; 10.0 `SEC-LIVE` & 3.0 `DSA-CK` |
| **Sinh viên 11** | `student11@test.com` | `123456` | Đinh Tuấn Kiệt | `SV2026011` | Khoa CNTT · SE · `K69` | Thuộc 8 lớp (toàn bộ các lớp CNTT & `LOAD2026`); thuận tiện test tải đa đề |
| **Sinh viên 12** | `student12@test.com` | `123456` | Nguyễn Thanh Trúc | `SV2026012` | Khoa AI & KHDL · AI · `K70` | Thuộc `WEB2026`, `AI2026`, `SE2026`, `LOAD2026`; **đang chờ duyệt `HONOR2026`** |
| **Sinh viên 13** | `student13@test.com` | `123456` | Phan Minh Đức | `SV2026013` | Khoa Vi điện tử & KTMT · CE · `K68` | Thuộc 7 lớp; đạt **10.0/10** ở `OS-CK` (có phúc khảo `RESOLVED`) |
| **Sinh viên 14** | `student14@test.com` | `123456` | Võ Thị Quỳnh Anh | `SV2026014` | Khoa CNTT · IS · `K70` | Thuộc `WEB2026`, `DB2026`, `SEC2026`, `AI2026`, `LOAD2026`; **đang chờ duyệt `SE2026`** |
| **Sinh viên 15** | `student15@test.com` | `123456` | Lý Quang Vinh | `SV2026015` | Khoa Vi điện tử & KTMT · Mạng & Nhúng · `K70` | Thuộc `WEB2026`, `OS2026`, `LOAD2026`; **đang chờ duyệt cả `SE2026` và `HONOR2026`** |
| **Sinh viên 16–22** | `student16@test.com` .. `student22@test.com` | `123456` | Trần Minh Quang, Nguyễn Hải Yến, Phạm Đức Thắng, Lê Thùy Dương, Đặng Tuấn Anh, Vũ Hoàng Long, Đỗ Minh Ngọc | `SV2026016`–`SV2026022` | Đủ 5 Khoa & 4 Khóa (`K67`–`K70`) | Mở rộng `LOAD2026` lên **21 SV**, bổ sung bài nộp `MATH-GK`/`ENG-DONE`, đơn phúc khảo `RESOLVED` (`8.0 → 8.5`), chờ duyệt `ENG2026`/`HONOR2026` |
| **Sinh viên 23** | `student23@test.com` | `123456` | Ngô Gia Bảo | `SV2026023` | Khoa CNTT · CS · `K70` | **Tài khoản sạch #2** (chưa vào lớp nào, chưa thi) — test vào đề công khai `MIX-PUBLIC`, link mời `?join=...` |

**12 Lớp học phần mẫu (phủ đủ 3 chế độ ghi danh + 27 Thông báo lớp gồm 8 tệp mẫu đủ định dạng PDF/PNG/MD/TXT/CSV/ZIP & 3 video YouTube nhúng sẵn):**
- `WEB2026` — *Lập trình Web & Mạng máy tính (K68)* (`GV001`, mở tự do) — **13 SV** · 7 thông báo (**trọn bộ Xem trước PDF + Ảnh PNG + Markdown `.md` + Tải về `.zip` + YouTube OSI**)
- `DB2026` — *Cơ sở dữ liệu & SQL Nâng cao* (`GV001`, mở tự do) — **10 SV** · 2 thông báo (**có tệp `.txt` SQL/ACID tải về**)
- `SEC2026` — *An toàn thông tin cơ bản* (`GV002`, mở tự do) — **8 SV** · 1 thông báo
- `AI2026` — *Nhập môn Trí tuệ nhân tạo & Học máy* (`GV003`, mở tự do) — **8 SV** · 3 thông báo (**có YouTube Neural Network**)
- `DSA2026` — *Cấu trúc dữ liệu & Giải thuật* (`GV001`, mở tự do) — **12 SV** · 2 thông báo (**có PDF ôn tập DSA tải về**)
- `SE2026` — *Kỹ thuật phần mềm & Kiến trúc Cloud* (`GV004`, **bật duyệt SV**) — **6 SV chính thức + 3 SV chờ duyệt** · 3 thông báo (**có tệp Docker `.txt` để test chặn tải 403 với SV chờ duyệt!**)
- `OS2026` — *Hệ điều hành & Mạng nâng cao* (`GV005`, **đã khóa ghi danh**) — **9 SV** · 1 thông báo *(test chặn SV sạch tự nhập mã -> `403 CLASSROOM_ENROLLMENT_LOCKED`)*
- `LOAD2026` — *Phòng thi Tổng hợp K67–K70 (Stress Test)* (`GV001`, mở tự do) — **21 SV** (tất cả trừ 2 tài khoản sạch `SV5`/`SV23`) · 2 thông báo *(test tải đồng thời & phân trang danh sách)*
- `HONOR2026` — *Lớp Tài năng CNTT K68–K70 (Xét duyệt)* (`GV001`, **bật duyệt SV**) — **5 SV chính thức + 4 SV chờ duyệt** · 1 thông báo
- `ENG2026` — *Tiếng Anh Chuyên ngành CNTT & Listening* (`GV007`, **bật duyệt SV**) — **10 SV chính thức + 2 SV chờ duyệt** · 2 thông báo (**có YouTube luyện nghe**)
- `BIZ2026` — *Phân tích Dữ liệu & Thương mại điện tử* (`GV006`, mở tự do) — **7 SV** · 2 thông báo (**có tệp `.csv` KPI để test Xem trước CSV**)
- `MATH2026` — *Toán rời rạc & Lý thuyết Đồ thị* (`GV001`, mở tự do) — **12 SV** · 1 thông báo

**24 Đề thi mẫu phủ đủ mọi trạng thái & tình huống kiểm thử (140 câu hỏi đề · 47 bài nộp · 12 phúc khảo đủ 4 trạng thái · 16 thông báo chuông · 26 audit logs):**

| Mã đề | Giảng viên | Lớp | Trạng thái | Thời lượng / Số câu | Mật khẩu phòng | Mục đích demo / test bug |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`IT2026`** | GV1 | Công khai | **Đang mở** | 15p · 5 câu | — | Đề công khai vào thi ngay (đáp án: `C, B, D, B, C`) |
| **`STRESS-2026`** | GV1 | `LOAD2026` | **Đang mở** | 60p · 10 câu | — | **Ca kiểm thử tải 14 SV thi đồng thời**, autosave, nộp bài đồng thời & Fullscreen |
| **`WEB-GK`** | GV1 | `WEB2026` | **Đang mở** | 30p · 8 câu | — | Phủ đủ **3 loại câu** (1 đáp án, **nhiều đáp án `A,C`**, **Đúng/Sai**), **ảnh sơ đồ OSI** (phóng to), **file nghe `.wav`**, **giải thích đáp án** & khóa quyền lớp |
| **`WEB-PASS`** | GV1 | `WEB2026` | **Đang mở** | 30p · 6 câu | **`CMC2026`** | Test xác thực **Mật khẩu phòng thi** trước khi vào phòng |
| **`DB-CK`** | GV1 | `DB2026` | **Sắp mở** (+2 ngày) | 45p · 6 câu | — | Test lịch thi sắp tới, chặn thi sớm, GV vẫn sửa được trước giờ mở |
| **`SQL-DRAFT`** | GV1 | `DB2026` | **Bản nháp** | 30p · 4 câu | — | Test soạn câu, ngăn kéo lấy từ Kho, Dán nhanh Live Preview & Xuất bản |
| **`EMPTY-DRAFT`** | GV1 | Công khai | **Bản nháp trống** | 20p · 0 câu | — | Test 3 thẻ bắt đầu, chặn Xuất bản đề 0 câu, nhận câu từ Kho câu hỏi |
| **`NET-DONE`** | GV1 | `WEB2026` | **Đã kết thúc** | 20p · 6 câu | — | Có sẵn **6 bài nộp + 2 phúc khảo**, **ảnh sơ đồ OSI** & **giải thích đáp án** ở cả 6 câu — test xem lại đáp án sau `end_time`, CSV, Dùng lại đề |
| **`DSA-CK`** | GV1 | `DSA2026` | **Đã kết thúc** | 60p · 10 câu | — | Có sẵn **8 bài nộp đủ phổ điểm (10 → 3) + 2 phúc khảo + Item Analysis** (Câu 8 tỷ lệ đúng `< 30%` bật cờ **Cần rà soát**) |
| **`SEC-LIVE`** | GV2 | `SEC2026` | **Đang mở** | 25p · 5 câu | — | Test cô lập quyền GV1/GV2, bài nộp đình chỉ 3 vi phạm (SV4) & 10.0 (SV10) |
| **`AI-GK`** | GV3 | `AI2026` | **Đang mở** | 45p · 8 câu | — | Đề đang mở chuyên ngành AI của GV3 dành riêng cho lớp `AI2026` |
| **`AI-TEST`** | GV3 | Công khai | **Đang mở** | 20p · 6 câu | — | Đề luyện tập công khai về AI & Khoa học dữ liệu cho mọi tài khoản |
| **`SE-GK`** | GV4 | `SE2026` | **Đang mở** | 45p · 6 câu | **`SE2026`** | Test kết hợp **Mật khẩu phòng thi** + **chặn 3 SV đang chờ duyệt (`pending`)** |
| **`CLOUD-DRAFT`** | GV4 | `SE2026` | **Bản nháp** | 30p · 4 câu | — | Đề nháp của GV4 về Docker/K8s/CI-CD để test soạn & xuất bản độc lập |
| **`OS-CK`** | GV5 | `OS2026` | **Đã kết thúc** | 45p · 6 câu | — | Có sẵn **7 bài nộp + 2 phúc khảo** (`PENDING`/`RESOLVED`) cho GV5 |
| **`MIX-PUBLIC`** | GV1 | Công khai | **Đang mở** | 30p · 8 câu | — | **Đề công khai tổng hợp v1.6.0** (1 ĐA, nhiều ĐA, Đ/S, ảnh OSI, audio `.wav`, giải thích) cho mọi SV kể cả SV sạch |
| **`WEB-FIXED`** | GV1 | `WEB2026` | **Đang mở** | 20p · 6 câu | — | **Tắt đảo câu (`shuffle_questions=false`)** — test giữ nguyên thứ tự Câu 1 → 6 + đủ dạng câu & media |
| **`MATH-GK`** | GV1 | `MATH2026` | **Đã kết thúc** | 45p · 8 câu | — | **10 bài nộp + 2 câu `<30%` Item Analysis + 3 phúc khảo** (`PENDING`, `REPLIED`, `RESOLVED 7.0→8.0`) |
| **`WEB-UPCOMING`** | GV1 | `WEB2026` | **Sắp mở** (+3 ngày) | 45p · 6 câu | — | Test lịch thi sắp tới & chỉnh sửa câu hỏi trước giờ G |
| **`RANDOM-DRAFT`** | GV1 | `MATH2026` | **Nháp trống** | 30p · 0 câu | — | Bản nháp trống riêng để test **Rút ngẫu nhiên từ Kho** theo ma trận Dễ/TB/Khó |
| **`MULTI-DRAFT`** | GV1 | `WEB2026` | **Bản nháp** | 25p · 5 câu | — | Bản nháp có sẵn đủ 5 kiểu câu (1 ĐA, nhiều ĐA, Đ/S, ảnh, audio) để test sửa/xuất bản/clone |
| **`ENG-LISTEN`** | GV7 | `ENG2026` | **Đang mở** | 25p · 6 câu | — | **Tiếng Anh CNTT Listening** (`shuffle_questions=false`, audio + ảnh + nhiều ĐA + Đ/S) |
| **`ENG-DONE`** | GV7 | `ENG2026` | **Đã kết thúc** | 20p · 5 câu | — | **8 bài nộp** (có bài chọn thiếu ý câu nhiều ĐA bị 0đ All-or-Nothing) + **3 phúc khảo** (`PENDING`, `REJECTED`, `RESOLVED 8.0→8.5`) |
| **`BIZ-GK`** | GV6 | `BIZ2026` | **Đang mở** | 30p · 6 câu | **`BIZ2026`** | Đề Khoa Kinh tế số có mật khẩu `BIZ2026` + câu nhiều ĐA & Đ/S |

**Kho câu hỏi, Tự động lưu Kho & Chia sẻ cùng Khoa:**
- **115 câu hỏi mẫu** trải đều cả **7 Giảng viên có dữ liệu** (**65 câu của GV1 = 4 trang phân trang**, 8 câu GV2, 10 câu GV3, 10 câu GV4, 10 câu GV5, 6 câu GV6, 6 câu GV7) trên **13 chủ đề** (mỗi chủ đề cốt lõi của GV1 đều có tối thiểu `3 Dễ · 3 Trung bình · 3 Khó` để test rút đề ngẫu nhiên thoải mái), phủ đủ câu **1 đáp án, Nhiều đáp án (≥15 câu), Đúng/Sai (≥14 câu), Ảnh sơ đồ (≥4 câu), Âm thanh Listening (≥3 câu) và Giải thích chi tiết**.
- **Tự động lưu vào Kho khi Xuất bản đề:** Khi Giảng viên bấm **Xuất bản đề** (ví dụ mở nháp `MULTI-DRAFT` hoặc `SQL-DRAFT` rồi xuất bản), toàn bộ câu hỏi mới chưa trùng nội dung trong đề sẽ tự động được lưu vào **Kho câu hỏi cá nhân** (không cần bấm lưu thủ công từng câu).
- **Chia sẻ Kho câu hỏi & Mẫu đề cùng Khoa (mặc định riêng tư, chỉ chia sẻ trong cùng Khoa):**
  - Dữ liệu mẫu đã bật chia sẻ sẵn **4 mẫu đề (`NET-DONE`, `DSA-CK`, `SEC-LIVE`, `SE-GK`)** và **12 câu hỏi Kho** giữa các Giảng viên **Khoa Công nghệ thông tin** (`GV1`, `GV2`, `GV4`).
  - Đăng nhập **`teacher8@test.com`** (`GV8`, tài khoản sạch thuộc Khoa CNTT) hoặc **`teacher@test.com`** (`GV1`) → chuyển sang tab **Kho đề chung cùng Khoa** / **Kho chung cùng Khoa** để nhân bản đề hoặc rút ngẫu nhiên câu hỏi từ đồng nghiệp cùng Khoa.
  - Đăng nhập **`teacher3@test.com`** (`GV3`, Khoa Trí tuệ nhân tạo & KHDL) → tab **Kho chung cùng Khoa** hiển thị trống (cô lập hoàn toàn giữa các Khoa khác nhau; không thể sửa/xóa bản gốc hay xem mật khẩu phòng thi/điểm của đồng nghiệp).
- Tệp văn bản mẫu sẵn để test nút **Tải file `.txt`** trong modal Dán nhanh (đủ cả 5 kiểu câu): [`docs/sample-questions-import.txt`](sample-questions-import.txt).

---

## 2. Phần A — Demo sức khỏe hệ thống & Test tự động (~1 phút)

Chạy nhanh trên terminal PowerShell để chứng minh chất lượng mã nguồn Backend & Frontend trước khi demo API/UI.

### Kiểm tra Backend (Go)

```powershell
cd backend
go vet ./...
go build ./...
go test -count=1 ./...
```

**Cách đọc kết quả:**
- `go vet ./...` và `go build ./...`: thoát với mã `0`, không có lỗi cú pháp hay cảnh báo tĩnh.
- `go test -count=1 ./...` (`-count=1` tắt cache kết quả test của Go): chạy toàn bộ bộ test tự động (**112 hàm kiểm thử** trên 16 file `*_test.go` thuộc 11 package: `exam-system-mvp`, `apperror`, `config`, `handlers`, `i18n`, `logger`, `middleware`, `models`, `response`, `server`, `validator`).
  - Các package `docs`, `dto`, `repository`, `router`, `service`, `utils` hiển thị `? ... [no test files]` (vì chỉ chứa schema/struct/routing/wiring và được test tích hợp xuyên suốt qua `main_test.go`, `concurrency_test.go`, `security_rules_test.go`, `v16_features_test.go`).

**Chạy Race Detector (kiểm tra tranh chấp dữ liệu đa luồng / concurrency lock):**

```powershell
cd backend
go test -race -count=1 ./...
```

> **Lưu ý trên Windows:** Cờ `-race` yêu cầu `CGO_ENABLED=1` và trình biên dịch `gcc` (như MSYS2/MinGW). Nếu máy demo chưa cài `gcc`, chạy trên Linux/WSL hoặc chạy lại `go test -count=1 ./...`.

### Kiểm tra Frontend (React + Vite)

```powershell
cd frontend
npm run lint
npm run build
```

**Cách đọc kết quả:**
- `npm run lint` (`oxlint --deny-warnings`): quét toàn bộ frontend với 104 rules, kết quả chuẩn là **`0 warnings, 0 errors`**.
- `npm run build` (`vite build`): transform **143 modules** và xuất bundle production ra `frontend/dist/` thành công.

---

## 3. Phần B — Demo API, Swagger, Postman, i18n EN–VI, Validation & Trace ID (~3 phút)

> **Lưu ý quan trọng cho Windows PowerShell:**
> Trong PowerShell, lệnh `curl` mặc định là alias của `Invoke-WebRequest`, **không phải** `curl.exe` gốc. Hãy luôn gọi **`curl.exe`** và dùng here-string `@' ... '@ | curl.exe ... --data-binary "@-"` để PowerShell truyền nguyên vẹn chuỗi JSON qua stdin mà không bị lỗi mất dấu ngoặc kép `"` khi escape.

### B1. Demo i18n (`Accept-Language: vi` vs `en`) & `X-Trace-ID`

Gửi cùng một request đăng nhập **sai mật khẩu** tới `/api/auth/login` với 2 ngôn ngữ khác nhau và gắn `X-Trace-ID` tự chọn:

**1) Tiếng Việt (`Accept-Language: vi`):**

```powershell
@'
{"email":"teacher@test.com","password":"sai-mat-khau"}
'@ | curl.exe -s -i -X POST http://localhost:8081/api/auth/login `
  -H "Content-Type: application/json" `
  -H "Accept-Language: vi" `
  -H "X-Trace-ID: demo-trace-vi-001" `
  --data-binary "@-"
```

Kết quả kỳ vọng (`HTTP/1.1 401 Unauthorized`):
- Response headers có `Content-Language: vi`, `X-Trace-ID: demo-trace-vi-001`, `X-Request-Id: demo-trace-vi-001`.
- Body JSON:
  ```json
  {"status":401,"code":"AUTH_INVALID_CREDENTIALS","error":"Email hoặc mật khẩu không chính xác","request_id":"demo-trace-vi-001","trace_id":"demo-trace-vi-001"}
  ```

**2) Tiếng Anh (`Accept-Language: en`):**

```powershell
@'
{"email":"teacher@test.com","password":"wrong-password"}
'@ | curl.exe -s -i -X POST http://localhost:8081/api/auth/login `
  -H "Content-Type: application/json" `
  -H "Accept-Language: en" `
  -H "X-Trace-ID: demo-trace-en-002" `
  --data-binary "@-"
```

Kết quả kỳ vọng (`HTTP/1.1 401 Unauthorized`):
- Response headers có `Content-Language: en`, `X-Trace-ID: demo-trace-en-002`.
- Body JSON giữ nguyên mã lỗi máy đọc `code: "AUTH_INVALID_CREDENTIALS"` nhưng đổi thông điệp sang `"Invalid email or password"`.

---

### B2. Demo Validation Package mới (Tên trường JSON chuẩn, không lộ struct Go)

**1) `POST /api/auth/register` với tên toàn dấu cách, email sai định dạng, mật khẩu 6 dấu cách:**

```powershell
@'
{"full_name":"   ","email":"khong-hop-le","password":"      "}
'@ | curl.exe -s -i -X POST http://localhost:8081/api/auth/register `
  -H "Content-Type: application/json" `
  -H "Accept-Language: vi" `
  -H "X-Trace-ID: demo-val-register-001" `
  --data-binary "@-"
```

Kết quả kỳ vọng (`HTTP/1.1 400 Bad Request`):
- Tag `binding:"required,password"` trên `dto.RegisterRequest` chặn ngay mật khẩu toàn khoảng trắng, trả về `code: "VALIDATION_FAILED"`, mảng `details: ["password failed 'password' validation"]`, `error: "Dữ liệu không hợp lệ: password failed 'password' validation"` (chỉ hiện tên trường JSON `password`, không lộ tên struct Go).
- Nếu thử thay `"password":"123456"` (hợp lệ) nhưng giữ `"full_name":"   "`, service kiểm tra tiếp `full_name` và trả `400` với `code: "AUTH_INVALID_FULL_NAME"` (`"Họ và tên phải có từ 2 đến 100 ký tự"`). Nếu `full_name` hợp lệ mà `"email":"khong-hop-le"`, trả `400` với `code: "AUTH_INVALID_EMAIL"`.

**2) `GET /api/classes?page=0` và `?page_size=-1` (lấy JWT token trước):**

```powershell
$loginResp = @'
{"email":"teacher@test.com","password":"123456"}
'@ | curl.exe -s -X POST http://localhost:8081/api/auth/login -H "Content-Type: application/json" --data-binary "@-" | ConvertFrom-Json
$TOKEN = $loginResp.token

curl.exe -s "http://localhost:8081/api/classes?page=0" -H "Authorization: Bearer $TOKEN"
curl.exe -s "http://localhost:8081/api/classes?page_size=-1" -H "Authorization: Bearer $TOKEN"
```

Kết quả kỳ vọng (`HTTP/1.1 400 Bad Request`):
- `?page=0` → `code: "VALIDATION_FAILED"`, `details: ["page failed 'min=1' validation"]` (đã loại bỏ hoàn toàn prefix struct nhúng `PaginationQuery.`).
- `?page_size=-1` → `code: "VALIDATION_FAILED"`, `details: ["page_size failed 'min=1' validation"]`.

---

### B3. Đối chiếu `trace_id` trong hệ thống lưu trữ Log (`backend/logs/app.log`)

Hệ thống mặc định tắt log ra CLI (`LOG_TO_STDOUT=false`, `GIN_MODE=release`) và ghi toàn bộ log JSON có xoay vòng vào tệp **`backend/logs/app.log`** (cả khi chạy Docker Compose nhờ bind-mount `./backend/logs:/app/logs` lẫn chạy Local):

- **Tra cứu nhanh theo `X-Trace-ID`:**
  ```powershell
  Select-String -Path backend\logs\app.log -Pattern "demo-trace-vi-001"
  ```
- **Xem 20 dòng log mới nhất:**
  ```powershell
  Get-Content backend\logs\app.log -Tail 20
  ```
- **Kiểm chứng CLI hoàn toàn sạch (không hiện log trên stdout trong Docker):**
  ```powershell
  docker compose logs backend
  ```

Bạn sẽ thấy bản ghi log JSON trong `backend/logs/app.log` có cùng `"trace_id":"demo-trace-vi-001"`, `"request_id":"demo-trace-vi-001"`, `"method":"POST"`, `"path":"/api/auth/login"`, `"status":401`, `"latency_ms":...`, `"level":"WARN"`.

---

### B4. Swagger UI & Postman Collection

1. **Swagger UI:**
   - Mở trình duyệt tại `http://localhost:8081/swagger/index.html` (hoặc `http://localhost:5173/swagger/index.html` khi chạy Docker).
   - Bấm nút **Authorize** ở góc trên bên phải → dán token theo đúng định dạng `Bearer <JWT_TOKEN>` (lấy từ `POST /api/auth/login`) → bấm **Authorize** → thử **Try it out** trên `GET /api/profile` hoặc `GET /api/classes`.
2. **Postman Collection:**
   - Mở Postman → **Import** file [`docs/exam_system_postman_collection.json`](../docs/exam_system_postman_collection.json).
   - Collection đã khai báo sẵn biến `baseUrl = http://localhost:8081`.
   - Chạy thử `0. Health Check -> Health Check`, sau đó chạy `1. Authentication -> Login - Teacher` và `Login - Student`: script `test` gắn sẵn trong collection sẽ tự động trích xuất JWT và lưu vào biến `teacherToken` / `studentToken` cho các request phía sau.

---

## 4. Phần C — Demo trực tiếp trên Web UI (`http://localhost:5173`) (~8–10 phút)

*(Cả Docker Compose lẫn Local Vite đều dùng mặc định `http://localhost:5173`. Dùng 2 cửa sổ trình duyệt — ví dụ Chrome thường cho **Giảng viên** và Chrome ẩn danh/Edge cho **Sinh viên** — để thao tác mượt mà.)*

> **Lưu ý giao diện `CUni Exam` (`v1.2.1+`):**
> - **Trang `/login` (Public Portal Showcase):** Trình bày dạng 2 khối thẻ nổi theo phong cách cổng đào tạo IU của Trường Đại học CMC, kèm thanh tiện ích trên cùng, 3 bước hướng dẫn + banner trượt 3 slide, bản đồ 5 cơ sở tương tác, slider đánh giá sinh viên và **footer 2 tầng** (`CmcConstellationCanvas` + bản đồ 2 miền Hà Nội / TP. HCM).
> - **Không gian làm việc sau đăng nhập (`/teacher/*`, `/student/*`):** Tinh gọn tối đa với **compact constellation footer** (`variant="compact"`), nút chuyển đổi **Dark / Light Mode** (`ThemeToggle`) ở góc trên bên phải và widget hỗ trợ trực tuyến **Hỗ trợ CMCU**.
> - **Phòng thi (`ExamTakingPage.jsx`):** Câu hỏi được backend xáo trộn theo `attempt.ID`, đồng thời các phương án **A/B/C/D** tiếp tục được `examShuffle.js` xáo trộn theo seed `attempt.ID + question.id` (khi F5 thứ tự vẫn giữ nguyên); nếu mất mạng hoặc API lỗi tạm thời, màn hình hiển thị **banner mất kết nối / chờ đồng bộ** và tự động đồng bộ lại hàng đợi `localStorage` khi có mạng trở lại.

### Luồng 1: Luồng chuẩn E2E (Tạo lớp → Tạo đề → Thi → Xuất CSV an toàn → Bảng điểm/CPA) (~3 phút)

1. **GV tạo lớp học phần:**
   - Tại `/login`, bấm thẻ thử nghiệm **Giảng viên** (`teacher@test.com` / `123456`) → bấm **Đăng nhập**.
   - Trên sidebar bên trái, chọn **Lớp học phần** → bấm **Tạo lớp học mới**.
   - Nhập **Tên lớp học \*** (VD: `An toàn thông tin K18`), **Mô tả lớp học** → bấm **Tạo lớp**.
   - Ghi lại **mã lớp 6 ký tự** (nút **Chép** nằm ngay cạnh mã lớp trên thẻ lớp).
2. **GV tạo đề thi gắn với lớp & thêm câu hỏi & xuất bản:**
   - Trên sidebar, chọn **Ngân hàng đề thi** → bấm **Tạo đề thi**.
   - Điền **Tên đề thi / môn thi \*** (VD: `Kiểm tra Giữa kỳ ATTT`), ở mục **Gán cho Lớp học (tùy chọn)** chọn lớp vừa tạo, **Thời lượng làm bài (phút) \*** = `15`, **Thời gian bắt đầu \*** = trước giờ hiện tại vài phút, **Thời gian kết thúc \*** = sau giờ hiện tại vài ngày → bấm **Tạo đề thi**.
   - Hệ thống chuyển vào chi tiết đề thi: chọn tab **Câu hỏi & Đáp án** → bấm **Thêm câu hỏi mới** (hoặc **Nhập nhanh câu hỏi** rồi bấm **Tải văn bản mẫu** để nạp nhanh 2 câu chuẩn format `---` → **Tiến hành nhập dữ liệu**).
   - Bấm nút **Xuất bản đề** ở góc trên bên phải → xác nhận hộp thoại. Trạng thái đổi thành **Đã xuất bản**. Ghi nhớ **Mã đề**.
3. **SV tham gia lớp bằng mã & làm bài thi:**
   - Ở cửa sổ ẩn danh, vào `/login` → bấm thẻ **Sinh viên 1** (`student@test.com`) → **Đăng nhập**.
   - Chọn menu **Lớp học phần** → bấm **Tham gia lớp học** → nhập **mã lớp 6 ký tự** → bấm **Tham gia**.
   - Chọn menu **Đề thi của tôi** → tìm đề vừa xuất bản (hoặc nhập vào ô **Nhập mã đề thi...** → **Tra cứu**) → bấm **Bắt đầu làm bài** (hoặc **Vào thi ngay**) → trong modal *Xác nhận vào phòng thi*, bấm **Bắt đầu làm bài**.
   - Chọn đáp án cho các câu hỏi (góc trên hiện `Đã lưu tự động`), thử bấm **Đặt cờ câu này** → bấm **Nộp bài** (hoặc **Hoàn thành & Nộp bài**) → trong modal *Xác nhận nộp bài thi*, bấm **Xác nhận nộp bài**.
4. **GV xem bảng điểm, sửa điểm & xuất CSV (chống CSV Formula Injection):**
   - Quay lại cửa sổ GV → **Ngân hàng đề thi** → bấm **Bảng điểm** trên thẻ đề thi (hoặc vào **Chi tiết & Soạn đề** → tab **Bảng điểm**).
   - Bấm **Sửa điểm** trên dòng của `Trần Thu Hà` → nhập **Điểm số mới \*** và **Ghi chú của giảng viên (Lý do sửa điểm)** → bấm **Lưu điểm số**.
   - Bấm **Xuất CSV** (hoặc vào **Lớp học phần** → **Vào lớp học** → tab **Sổ điểm tổng hợp** → bấm **Xuất Excel (CSV)** / **Tải bảng điểm CSV (Excel)**).
   - **Kết quả kỳ vọng:** Tải xuống file `.csv` có UTF-8 BOM (mở Excel không lỗi font tiếng Việt); hàm `sanitizeCSVCell` ở backend/frontend tự thêm dấu `'` trước mọi ô bắt đầu bằng `=`, `+`, `-`, `@`, tab hoặc CR để chống lỗ hổng **CSV Formula Injection**.
5. **SV xem Bảng điểm & CPA:**
   - Ở cửa sổ SV, chọn menu **Bảng điểm & GPA** → quan sát 4 thẻ chỉ số (**Điểm tích lũy (CPA)** hệ 4.0 và hệ 10, **Xếp loại học lực dự kiến**, **Tín chỉ tích lũy (Đạt)**, **Môn nợ / Cần thi lại**), biểu đồ **Từng môn học** / **Phân bố học lực**, bảng điểm chi tiết và **Công Cụ Dự Báo Kéo Điểm & Nâng Hạng Tốt Nghiệp (GPA Simulator)**.

---

### Luồng 2: Single Active Session (2A) & Đổi mật khẩu (~1 phút)

1. Mở **Cửa sổ 1** đăng nhập tài khoản `student@test.com`, đứng ở trang **Đề thi của tôi**.
2. Mở **Cửa sổ 2** (trình duyệt khác hoặc profile khác) đăng nhập **cùng** `student@test.com`.
3. Quay lại **Cửa sổ 1**, bấm **Làm mới dữ liệu** (hoặc bấm sang menu **Lịch thi** / **Hồ sơ cá nhân**):
   - **Kết quả kỳ vọng:** API trả `401` (`AUTH_SESSION_REVOKED`), **Cửa sổ 1** lập tức bị đẩy về `/login` và hiện banner cảnh báo màu vàng ở đầu form: *"Phiên đăng nhập đã hết hiệu lực do đăng nhập trên thiết bị khác hoặc mật khẩu đã được thay đổi"*.
4. Trên **Cửa sổ 2**, vào menu **Hồ sơ cá nhân** → kéo xuống mục **Đổi mật khẩu (tùy chọn)** → nhập **Mật khẩu mới** và **Xác nhận mật khẩu mới** → bấm **Lưu thay đổi**.
   - **Kết quả kỳ vọng:** `token_version` tăng trong DB, **Cửa sổ 2** tự đăng xuất về `/login` kèm banner: *"Đổi mật khẩu thành công. Toàn bộ phiên đăng nhập cũ đã bị thu hồi — vui lòng đăng nhập lại bằng mật khẩu mới."*
   - *(Mẹo demo: đổi lại mật khẩu về `123456` nếu muốn tiếp tục dùng `student@test.com` với nút điền nhanh.)*

---

### Luồng 3: Chống lộ đáp án sớm trước `end_time` (3B) (~1 phút)

1. Đăng nhập bằng **Sinh viên 2** (`student2@test.com` / `123456`).
2. Tại **Đề thi của tôi**, tìm đề mẫu `IT2026` (đề seed mở sẵn 7 ngày nên `end_time` vẫn ở tương lai) → bấm **Bắt đầu làm bài** → **Bắt đầu làm bài**.
3. Chọn đáp án tùy ý (có thể cố tình chọn sai câu 1 là `A` thay vì `C`) → bấm **Nộp bài** → **Xác nhận nộp bài**.
4. **Kết quả kỳ vọng:**
   - Trang **Kết quả bài thi** vẫn hiển thị tổng điểm, `Số câu đúng`, `Số câu sai`, `Bỏ qua`, nhưng hiện cảnh báo vàng: *"Đáp án chuẩn sẽ được hiển thị sau khi kỳ thi chính thức kết thúc thời gian làm bài."*
   - Danh sách câu hỏi bên dưới hiện tiêu đề `(Chưa mở đáp án đúng)`, mỗi câu chỉ gắn nhãn trung tính **`Chưa mở đáp án`** và đánh dấu `(Bạn chọn)` — tuyệt đối không tô đỏ "Sai" hay hé lộ `(Đáp án)` đúng khi kỳ thi chưa kết thúc.

---

### Luồng 4: Khóa đề đang thi / đã có lượt thi (1A) & Tái sử dụng đề / câu hỏi (~1.5 phút)

1. Đăng nhập **Giảng viên** (`teacher@test.com`) → vào **Ngân hàng đề thi** → tìm đề `IT2026` (đang diễn ra và đã có lượt thi của `student2@test.com` ở Luồng 3).
2. Quan sát thẻ đề `IT2026` và mở **Chi tiết & Soạn đề**:
   - **Khóa toàn bộ chỉnh sửa & xóa (`409`):** Trên thẻ đề hiện nhãn **`Đang diễn ra`** và nút **Đã khóa sửa** / **Xóa** bị khóa hoàn toàn (khi gọi API `PUT`/`DELETE /api/teacher/exams/:id` đều bị chặn với `409 EXAM_HAS_ATTEMPTS_LOCKED` hoặc `409 EXAM_IN_PROGRESS_LOCKED`, kể cả tiêu đề/mô tả; mọi thao tác sửa/thêm/copy câu hỏi trả `409 EXAM_NOT_DRAFT`). Trong trang chi tiết đề hiển thị banner đỏ giải thích rõ lý do khóa kèm nút **Tạo bản sao để tái sử dụng**.
   - **Tái sử dụng nguyên đề (Clone Exam):** Bấm **Tạo bản sao** → hệ thống tự gợi ý tiêu đề `[Bản sao] ...` và khung giờ tương lai hợp lệ → bấm **Tạo bản sao** → chuyển ngay sang đề **Bản nháp** mới có mã đề mới và toàn bộ câu hỏi đã được sao chép (`CLONE_EXAM`).
   - **Tái sử dụng câu hỏi & Ngân hàng câu hỏi:**
     - Trên tab **Câu hỏi & Đáp án** của đề `IT2026` (dù đang khóa sửa), bấm **Lưu ngân hàng** trên từng câu hoặc **Lưu tất cả vào ngân hàng** để lưu vào kho câu hỏi cá nhân.
     - Vào menu **Ngân hàng câu hỏi** (`/teacher/question-bank`) để xem, lọc theo chủ đề/độ khó, thêm/sửa/nhập hàng loạt câu hỏi độc lập.
     - Mở đề **Bản nháp** vừa tạo → tab **Câu hỏi & Đáp án** → bấm **Chọn từ ngân hàng / đề cũ** → chọn câu hỏi từ tab *Ngân hàng câu hỏi* và *Từ đề thi khác* → bấm **Thêm vào đề** (`COPY_QUESTIONS`).

---

### Luồng 5: Phân quyền Admin (`is_admin`) & Cô lập phạm vi GV (4B) (~1.5 phút)

1. Đang đăng nhập Admin (`teacher@test.com`, `is_admin: true`), vào menu **Danh bạ trường**.
2. Tìm thẻ **Phạm Thị Lan** (`student3@test.com`) → ở chân thẻ mục `Phân quyền:`, bấm **Nâng lên Giảng viên** → trong modal *Xác nhận thay đổi vai trò*, bấm **Xác nhận**.
   - *(Lưu ý: thẻ của `teacher@test.com` hiện `Tài khoản quản trị gốc` và không thể bị hạ quyền.)*
3. Đăng xuất (`Đăng xuất tài khoản`) → đăng nhập lại bằng `student3@test.com` / `123456`:
   - Giao diện mở ra ở **Phân hệ Giảng viên**.
   - Vào **Danh bạ trường**: **không** thấy nút `Nâng lên Giảng viên` / `Chuyển sang Sinh viên` (vì `student3@test.com` chỉ là giảng viên thường, `is_admin: false`).
   - Vào **Quản lý sinh viên**: không thấy các sinh viên thuộc phạm vi tạo/lớp/đề của `teacher@test.com` (nếu gọi API sửa/xóa sinh viên của GV khác sẽ bị chặn `403 PERMISSION_DENIED`).
   - Vào **Ngân hàng đề thi**: danh sách đề và **Nhật ký can thiệp** (Audit Log) tách biệt hoàn toàn với `teacher@test.com`.

---

### Luồng 6: Quy tắc Phúc khảo (5A) (~45 giây)

1. Đăng nhập **Sinh viên 2** (`student2@test.com`, đã nộp bài `IT2026` ở Luồng 3).
2. Vào menu **Lịch sử làm bài** → tại dòng bài `IT2026`, bấm nút **Phúc khảo**.
3. Nhập **Tiêu đề (tùy chọn)** và **Nội dung giải trình \*** (tối thiểu 10 ký tự) → bấm **Gửi đơn phúc khảo**.
4. **Kết quả kỳ vọng:** Vì đề `IT2026` chưa tới `end_time` (còn mở 7 ngày), backend trả `409` (`APPEAL_BEFORE_EXAM_END`) với thông báo: *"Chỉ được gửi đơn phúc khảo sau khi kết thúc thời gian làm bài của đề thi"*.
5. *(Ghi chú bổ sung khi trình bày)*: Sau khi qua `end_time` (trong vòng `14` ngày), sinh viên chỉ gửi được **tối đa 1 đơn phúc khảo/bài thi** (nút chuyển sang **Đang phúc khảo** / **Đã phúc khảo** ở trạng thái disabled); giảng viên xử lý tại **Chi tiết đề thi** → tab **Phúc khảo** (**Xem chi tiết** → **Gửi phản hồi** / **Chấp thuận** / **Từ chối phúc khảo**).

---

### Luồng 7: Bảo vệ lớp học đang gắn đề công bố (6A) (~30 giây)

1. Đăng nhập **Giảng viên** (`teacher@test.com`) → vào menu **Lớp học phần**.
2. Tìm lớp học đã tạo ở Luồng 1 (đang gắn đề thi trạng thái `published`).
3. Bấm **Xóa** ở góc dưới bên phải thẻ lớp → bấm **OK** trong hộp thoại xác nhận.
4. **Kết quả kỳ vọng:** Hệ thống chặn với mã `409` (`CLASSROOM_HAS_ACTIVE_EXAMS`) và hiển thị thông báo đỏ: *"Không thể xóa lớp học khi vẫn còn đề thi đã công bố hoặc đã có sinh viên làm bài"*.

---

### Luồng 8: Anti-cheat (chuyển tab 3 lần) & Phân trang (`PaginationBar`) (~1 phút)

1. **Chuẩn bị thí sinh thi thử Anti-cheat:**
   - Dùng một tài khoản SV chưa thi `IT2026` (ví dụ bấm **Đăng ký sinh viên mới** ở `/login` để tạo nhanh `sv_anticheat@test.com`, hoặc dùng GV vào bảng điểm `IT2026` bấm **Cho thi lại** cho `student2@test.com`).
2. **Kích hoạt cảnh báo chuyển tab / mất focus:**
   - Vào thi đề `IT2026` (`Bắt đầu làm bài` → `Bắt đầu làm bài`).
   - Chuyển sang tab trình duyệt khác (hoặc click sang ứng dụng khác, chờ tối thiểu 2 giây giữa mỗi lần vì frontend có throttle 2s chống double-event):
     - **Lần 1 & Lần 2:** Quay lại tab thi thấy modal **Cảnh báo vi phạm quy chế thi** ghi `Số lần vi phạm đã ghi nhận: 1 / 3 lần` (rồi `2 / 3 lần`) → bấm **Tôi đã hiểu và tiếp tục làm bài**.
     - **Lần 3:** Hệ thống tự động khóa và thu bài ngay lập tức (`auto_submitted: true`), chuyển sang **Kết quả bài thi** kèm banner đỏ: *"Bài thi đã tự động khóa và thu bài do phát hiện rời khỏi màn hình làm bài thi 3 lần."*
3. **Kiểm tra Audit Log phía Giảng viên:**
   - Đăng nhập `teacher@test.com` → **Ngân hàng đề thi** → **Chi tiết & Soạn đề** của `IT2026` → tab **Bảng điểm** thấy cột `Số lần vi phạm` hiện badge đỏ **`3 (Đình chỉ)`** → bấm **Nhật ký can thiệp** thấy bản ghi `CHEATING_VIOLATION_AUTO_SUBMIT`.
4. **Phân trang (`PaginationBar`):**
   - Các màn **Ngân hàng đề thi**, **Lớp học phần**, **Quản lý sinh viên**, **Danh bạ trường**, **Đề thi của tôi**, **Nhật ký can thiệp** đều tích hợp `PaginationBar` (mặc định `page_size=20`; tự hiển thị `Tổng số: X <mục> · Trang 1/Y` cùng nút **Trước** / **Sau** khi `total_pages > 1`, và ẩn gọn khi dữ liệu vừa 1 trang).

---

### Luồng 9: Tính năng mới `v1.6.0` — Đa dạng câu hỏi, Media, Giải thích, Rút đề ngẫu nhiên, Item Analysis & Tài liệu lớp (~3 phút)

1. **Câu hỏi nhiều đáp án, Đúng/Sai, Hình ảnh & Âm thanh (SV thi `WEB-GK`):**
   - Đăng nhập **Sinh viên 1** (`student@test.com`) → vào thi đề **`WEB-GK`** (lớp `WEB2026`).
   - Quan sát các dạng câu mới trong phòng thi:
     - **Câu chọn nhiều đáp án (`multiple`):** hiển thị checkbox tích chọn nhiều phương án (`A, C`), bấm lại để bỏ chọn; chấm **All-or-Nothing** (chỉ tính điểm khi khớp đủ tập đáp án).
     - **Câu Đúng / Sai (`true_false`):** chỉ hiển thị đúng 2 phương án cố định `A` / `B` (không bị xáo trộn vị trí và không hiện ô trống C/D).
     - **Câu kèm hình ảnh sơ đồ OSI (`/brand/q-osi-diagram.png`):** bấm vào ảnh để phóng to Lightbox ngay trong phòng thi.
     - **Câu kèm file nghe (`/brand/q-listening-sample.wav`):** phát trực tiếp trên trình phát `<audio controls>` hỗ trợ tua (HTTP Range).
   - Nộp bài: kiểm tra **Giải thích đáp án (`explanation`)** hoàn toàn bị ẩn khi `WEB-GK` chưa hết hạn `end_time`.
2. **Xem Giải thích đáp án sau khi ca thi kết thúc & Phân tích độ khó Item Analysis:**
   - Với `student@test.com`, mở **Lịch sử làm bài** → xem chi tiết **`NET-DONE`** hoặc **`DSA-CK`** (đều đã qua `end_time`): hiển thị đầy đủ hộp **Giải thích đáp án** màu xanh cho từng câu kèm hình minh họa.
   - Đăng nhập **Giảng viên 1** (`teacher@test.com`) → mở kết quả đề **`DSA-CK`** (`/teacher/exams/.../results` hoặc tab **Kết quả & Chấm điểm**): quan sát khung **Phân tích câu hỏi (Item Analysis)** hiển thị `% đúng` từng câu, thống kê số SV chọn A/B/C/D và nhãn đỏ **`Cần rà soát (< 30%)`** ở câu khó (Câu 8).
3. **Rút ngẫu nhiên từ Kho theo ma trận độ khó & Bật/tắt đảo câu hỏi:**
   - Vào đề nháp **`EMPTY-DRAFT`** (hoặc **`SQL-DRAFT`**) → tab **Câu hỏi & Đáp án** → bấm **Rút ngẫu nhiên từ Kho** → chọn chủ đề + số câu *Dễ / Trung bình / Khó* → bấm **Rút vào đề**. Nếu kho không đủ số câu yêu cầu ở mức nào, hệ thống vẫn nạp đủ số câu hiện có và báo rõ mức thiếu.
   - Trong modal **Tạo đề mới** / **Chỉnh sửa đề** / **Dùng lại đề**, thử bật/tắt tùy chọn **Xáo trộn thứ tự câu hỏi cho mỗi sinh viên** (`shuffle_questions`).
4. **Tài liệu đính kèm lớp học & Nhúng YouTube bài giảng (`WEB2026`):**
   - Với `teacher@test.com`, mở lớp **`WEB2026`** → tab **Thông báo lớp**:
     - Thông báo #3 có sẵn link YouTube tự động hiển thị khung phát video `youtube-nocookie.com` nhúng sẵn.
     - Bấm **+ Đăng thông báo** → đính kèm 1 tệp tài liệu (`.pdf`, `.docx`, `.pptx`, `.xlsx`, `.zip` hoặc ảnh ≤ 20 MB) → đăng thông báo.
   - Kiểm chứng phân quyền tải tệp: thành viên chính thức lớp `WEB2026` (VD `student@test.com`) bấm **Tải về** thành công; sinh viên ngoài lớp hoặc đang chờ duyệt (`pending`) gọi trực tiếp `/api/classes/:id/announcements/:announcementId/download` sẽ bị chặn `403`.
5. **Tự động lưu Kho khi Xuất bản & Chia sẻ cùng Khoa:**
   - Mở bản nháp **`MULTI-DRAFT`** → bấm **Xuất bản đề** → hệ thống tự động nạp các câu mới vào Kho câu hỏi cá nhân của `GV1` và hiện thông báo số câu vừa lưu vào Kho.
   - Đăng nhập **`teacher8@test.com`** (`GV8`, tài khoản sạch cùng Khoa CNTT) → vào **Đề thi & Kết quả** → tab **Kho đề chung cùng Khoa** để nhân bản mẫu đề chia sẻ (`NET-DONE`, `DSA-CK`, `SEC-LIVE`, `SE-GK`) và vào **Kho câu hỏi** → tab **Kho chung cùng Khoa** để sử dụng 12 câu hỏi dùng chung (khi đăng nhập `teacher3@test.com` thuộc Khoa AI & KHDL thì tab này trống do cô lập theo Khoa).
   - Ở thanh sidebar / footer, thử mở nút **Ủng hộ dự án** để xem modal mã VietQR.

---

### Luồng 10: Tính năng mới `v1.7.0` — Giám sát trực tiếp, Biên bản A4 (Word/PDF), Phổ điểm, Đặt lại MK 1 chạm & Chia sẻ QR (~3 phút)

1. **Giám sát phòng thi trực tiếp (Live Proctoring) trên đề `WEB-GK`:**
   - Đăng nhập **Giảng viên 1** (`teacher@test.com`) → mở chi tiết đề **`WEB-GK`** → chuyển sang tab **`● Giám sát trực tiếp`** (dữ liệu mẫu nạp sẵn **3 thí sinh đang làm bài live**: `student3`, `student4`, `student5`).
   - Mở thêm một cửa sổ ẩn danh đăng nhập `student3@test.com` vào tiếp tục làm bài `WEB-GK`:
     - Bên GV bấm **`+5p`** (hoặc **Gia hạn giờ**) → trong vòng vài giây đồng hồ đếm ngược bên SV tự động cộng thêm giờ mà không cần F5!
     - Bên GV bấm **`Buộc thu bài`** kèm lý do → bài của SV tự động chấm điểm và chuyển sang trang Kết quả kèm thông báo chuông trỏ đúng `/student/attempts/:id/result`.
     - Bên GV sang tab **Bảng điểm** bấm **`Cho thi lại`** cho `student3@test.com` → bên SV bấm vào thông báo *"Được phép thi lại"* nhảy thẳng về `/student?retake=WEB-GK`, hiện banner xanh **Bắt đầu thi lại ngay →**!
2. **Xem trước Biên bản A4 & Lưu file Word (`.doc`) + Phổ điểm Histogram:**
   - Mở đề **`DSA-CK`** (hoặc **`MATH-GK`**) → tab **Bảng điểm**:
     - Quan sát **Biểu đồ Phổ điểm Histogram (0–10)** kèm Trung vị, Độ lệch chuẩn, phân loại chữ A–F và cảnh báo câu **`Quá khó / Nghi sai đáp án (<20%)`** / **`Quá dễ (>95%)`**.
     - Bấm **`Xem & Xuất biên bản A4`** → thử bấm **Chỉnh thông tin đơn** sửa Khoa / Cán bộ coi thi / Ghi chú xem trang A4 cập nhật trực tiếp → bấm **`Lưu về máy (.doc Word)`** hoặc **`In / Lưu PDF`**.
   - Tương tự tại **Lớp học phần** (`WEB2026`) → tab **Sổ điểm lớp** → bấm **`Xem & Xuất sổ điểm A4`**.
3. **Đặt lại mật khẩu SV 1 chạm, 6 Giao diện Lễ hội, Chatbot v2 & Quét mã QR trên điện thoại:**
   - Vào **Tài khoản sinh viên** (`/teacher/students`) → bấm **`Đặt lại MK`** trên 1 sinh viên → nhận mật khẩu tạm `CMC-XXXXXX` và phiên đăng nhập cũ của SV đó lập tức bị thu hồi (`401 AUTH_SESSION_REVOKED`).
   - Thử đổi **6 Giao diện Lễ hội** (Noel, Tết, Trung thu, Halloween, Valentine, Tốt nghiệp) trên thanh tiêu đề và hỏi thử **Trợ lý CMCU** bằng teencode / lỗi chính tả (VD: `"phsuc khao"`, `"cho thii laij"`, `"luu bieen ban word"`).
   - Bấm nút **`Chia sẻ QR`** ngay trên thanh xanh đầu trang web → dùng camera điện thoại quét trực tiếp mã QR để mở CUni Exam qua 4G/5G/WiFi!

---

## 5. Xử lý sự cố thường gặp khi demo

| Sự cố | Nguyên nhân | Cách khắc phục nhanh trên PowerShell |
| :--- | :--- | :--- |
| **Đụng cổng `5173`, `8081`, `5432` hoặc lỗi Windows `bind: access permissions`** | Đã có tiến trình cũ (Vite, `go run`, Postgres Windows service) chiếm cổng hoặc Windows Hyper-V/WinNAT đặt cổng vào `excludedportrange` | Kiểm tra PID: `Get-NetTCPConnection -LocalPort 5173,8081,5432 -State Listen \| Select-Object LocalPort,OwningProcess`<br>Kiểm tra dải cổng bị Windows chặn: `netsh interface ipv4 show excludedportrange protocol=tcp`<br>Đổi nhanh cổng frontend Docker: `$env:FRONTEND_PORT=8080; docker compose up -d` (hoặc dừng PID chiếm cổng bằng `Stop-Process -Id <PID> -Force`). |
| **Muốn reset sạch DB để seed lại từ đầu** | Dữ liệu test từ lần demo trước còn lưu trong volume/file DB | **Docker:** `docker compose down -v` rồi `docker compose up --build`<br>**Local SQLite:** Dừng backend → xóa `backend\exam_mvp.db*` (`Remove-Item backend\exam_mvp.db*`) → chạy lại `go run .`. |
| **Chạy local báo `Failed to connect database`** | Quên tạo `backend/.env` nên `DB_DRIVER` mặc định dùng `postgres` ở `localhost:5432` | `Copy-Item backend\.env.example backend\.env`, rồi đổi `DB_DRIVER=sqlite` trong `backend/.env` (hoặc bật Postgres local và tạo DB `exam_mvp`). |
| **Sửa code nhưng Docker vẫn chạy bản cũ** | Docker layer cache giữ binary/dist cũ | Build lại không dùng cache: `docker compose build --no-cache` rồi `docker compose up -d`. |
| **Backend thoát ngay khi `APP_ENV=production`** | `config.Validate()` chặn `JWT_SECRET` yếu/mặc định (`change_me_in_production`, `exam_mvp_super_secret_key_2026`, `changeme`, `secret`, hoặc `< 32` ký tự) | Khi chạy local hãy để `APP_ENV=development`; nếu chạy `APP_ENV=production`, đặt `JWT_SECRET` ngẫu nhiên tối thiểu **32 ký tự** trong `.env` hoặc biến môi trường. |

---

## 6. Kiểm thử Smoke E2E tự động (`node scripts/e2e-smoke.mjs`)

Sau khi các dịch vụ (`postgres`, `backend`, `frontend`) đã khởi chạy và ở trạng thái `healthy`, chạy kịch bản smoke test 11 bước (healthcheck, login GV, tạo/xuất bản/clone đề, khóa 409, đăng ký SV, vào thi không lộ `correct_option`, lưu/nộp bài & đối chiếu bảng điểm):

```powershell
node scripts/e2e-smoke.mjs
```

---

## 7. Triển khai Production (`docker-compose.prod.yml`) & Sao lưu DB (`scripts/backup-postgres.ps1`)

1. **Chuẩn bị biến môi trường Production:**
   ```powershell
   Copy-Item .env.example .env
   ```
   Cập nhật `POSTGRES_PASSWORD`, `JWT_SECRET` (ngẫu nhiên tối thiểu 32 ký tự), `CORS_ALLOW_ORIGINS` và `TRUSTED_PROXIES` trong `.env`.
2. **Khởi chạy Production Stack (override trên `docker-compose.yml`):**
   ```powershell
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
   ```
3. **Sao lưu cơ sở dữ liệu PostgreSQL (xuất `.sql.gz` vào `./backups/` và tự xoay vòng 14 ngày):**
   ```powershell
   .\scripts\backup-postgres.ps1
   ```
   *(Trên Linux/macOS dùng `./scripts/backup-postgres.sh`.)*
