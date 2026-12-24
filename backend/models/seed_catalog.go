package models

import (
	"archive/zip"
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"time"

	"gorm.io/gorm"
)

func boolPtr(v bool) *bool { return &v }
func floatPtr(v float64) *float64 {
	return &v
}

// buildMinimalDemoPDF returns a small, spec-compliant PDF-1.4 document with ASCII text
// so seeded class attachments open cleanly in every PDF viewer and pass magic-byte checks.
func buildMinimalDemoPDF(title, line1, line2, line3 string) []byte {
	esc := func(s string) string {
		s = strings.ReplaceAll(s, `\`, `\\`)
		s = strings.ReplaceAll(s, "(", `\(`)
		s = strings.ReplaceAll(s, ")", `\)`)
		return s
	}
	stream := fmt.Sprintf(
		"BT\n/F1 16 Tf\n50 760 Td\n(%s) Tj\n/F1 11 Tf\n0 -28 Td\n(%s) Tj\n0 -18 Td\n(%s) Tj\n0 -18 Td\n(%s) Tj\nET\n",
		esc(title), esc(line1), esc(line2), esc(line3),
	)

	var b strings.Builder
	b.WriteString("%PDF-1.4\n")
	offsets := make([]int, 0, 5)
	writeObj := func(body string) {
		offsets = append(offsets, b.Len())
		b.WriteString(body)
	}
	writeObj("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
	writeObj("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n")
	writeObj("3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n")
	writeObj("4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")
	writeObj(fmt.Sprintf("5 0 obj\n<< /Length %d >>\nstream\n%sendstream\nendobj\n", len(stream), stream))

	xrefOffset := b.Len()
	b.WriteString(fmt.Sprintf("xref\n0 %d\n0000000000 65535 f \n", len(offsets)+1))
	for _, off := range offsets {
		b.WriteString(fmt.Sprintf("%010d 00000 n \n", off))
	}
	b.WriteString(fmt.Sprintf("trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", len(offsets)+1, xrefOffset))
	return []byte(b.String())
}

// buildMinimalDemoPNG generates a crisp CMC-branded 7-layer OSI color-band diagram PNG
// using Go's standard image/png package so image preview works offline in any environment.
func buildMinimalDemoPNG() []byte {
	const w, h = 720, 420
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	bg := color.RGBA{R: 7, G: 22, B: 56, A: 255}
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetRGBA(x, y, bg)
		}
	}
	fillRect := func(x0, y0, x1, y1 int, c color.RGBA) {
		for y := y0; y < y1; y++ {
			for x := x0; x < x1; x++ {
				if x >= 0 && x < w && y >= 0 && y < h {
					img.SetRGBA(x, y, c)
				}
			}
		}
	}
	// Top CMC blue header bar
	fillRect(0, 0, w, 52, color.RGBA{R: 0, G: 85, B: 184, A: 255})
	fillRect(0, 52, w, 56, color.RGBA{R: 0, G: 159, B: 227, A: 255})

	// 7 horizontal OSI layer color cards (L7 top -> L1 bottom)
	layerColors := []color.RGBA{
		{R: 0, G: 159, B: 227, A: 255},
		{R: 14, G: 132, B: 212, A: 255},
		{R: 0, G: 105, B: 194, A: 255},
		{R: 16, G: 185, B: 129, A: 255},
		{R: 245, G: 158, B: 11, A: 255},
		{R: 99, G: 102, B: 241, A: 255},
		{R: 236, G: 72, B: 153, A: 255},
	}
	for i, c := range layerColors {
		y0 := 76 + i*46
		fillRect(56, y0, w-56, y0+34, c)
		// Subtle accent strip on left of each layer bar
		fillRect(56, y0, 74, y0+34, color.RGBA{R: 255, G: 255, B: 255, A: 230})
		// Progress indicator block on right proportional to layer number (7..1)
		barWidth := 40 + (7-i)*28
		fillRect(w-74-barWidth, y0+11, w-74, y0+23, color.RGBA{R: 255, G: 255, B: 255, A: 185})
	}

	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	return buf.Bytes()
}

// buildMinimalDemoZIP creates a valid downloadable ZIP archive with sample lab files
// to test download-only attachments (non-previewable archives).
func buildMinimalDemoZIP() []byte {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	entries := map[string]string{
		"README.txt": "CMC University - WEB2026 Lab Starter Kit (v1.6.1)\n" +
			"1. Mo file starter-schema.sql trong PostgreSQL.\n" +
			"2. Chay thu cac truy van HTTP/REST trong Postman collection.\n" +
			"3. Tep .zip nay dung de kiem thu dinh kem chi tai ve (khong hien nut Xem truoc).\n",
		"starter-schema.sql": "-- Sample lab schema for WEB2026\n" +
			"CREATE TABLE IF NOT EXISTS lab_notes (\n" +
			"  id SERIAL PRIMARY KEY,\n" +
			"  topic VARCHAR(120) NOT NULL,\n" +
			"  created_at TIMESTAMPTZ DEFAULT NOW()\n" +
			");\n",
	}
	for name, body := range entries {
		if fw, err := zw.Create(name); err == nil {
			_, _ = fw.Write([]byte(body))
		}
	}
	_ = zw.Close()
	return buf.Bytes()
}

// ensureDemoClassAttachmentFiles materializes 8 real downloadable/previewable sample files
// (PDF, TXT, PNG, MD, CSV, ZIP) in UPLOAD_DIR/class_files for immediate UI & API testing.
func ensureDemoClassAttachmentFiles() map[string]int64 {
	dir := strings.TrimSpace(os.Getenv("UPLOAD_DIR"))
	if dir == "" {
		dir = "uploads"
	}
	targetDir := filepath.Join(dir, "class_files")
	if err := os.MkdirAll(targetDir, 0o755); err != nil {
		slog.Warn("Failed to create demo class_files directory", slog.String("dir", targetDir), slog.Any("error", err))
		return map[string]int64{}
	}

	files := map[string][]byte{
		"demo-web-syllabus.pdf": buildMinimalDemoPDF(
			"CMC University - WEB2026 Study Guide (v1.6.0)",
			"1. HTTP Idempotent Methods: GET, PUT, DELETE vs POST (201 Created).",
			"2. OSI 7 Layers: L2 Frame, L3 Packet (IP), L4 Segment (TCP/UDP), L7 HTTP.",
			"3. Browser CORS, JWT Bearer Auth, Fullscreen Exam Regulations.",
		),
		"demo-sql-cheatsheet.txt": []byte(strings.Join([]string{
			"CMC UNIVERSITY - DE CUONG ON TAP CO SO DU LIEU & SQL (DB2026)",
			"==============================================================",
			"1. 4 tinh chat ACID: Atomicity, Consistency, Isolation, Durability.",
			"2. Khoa dong giao dich PostgreSQL: SELECT ... FOR UPDATE (chong race condition).",
			"3. Chuan hoa: 1NF -> 2NF -> 3NF -> BCNF.",
			"4. Chi muc B-Tree giup truy van theo khoang (BETWEEN, ORDER BY) dat O(log n).",
			"5. Phan biet WHERE (loc truoc GROUP BY) va HAVING (loc sau GROUP BY).",
			"",
		}, "\n")),
		"demo-dsa-review.pdf": buildMinimalDemoPDF(
			"CMC University - DSA2026 Review Sheet",
			"1. Complexity: Binary Search O(log n), Merge Sort O(n log n), Hash Table O(1) avg.",
			"2. Graph Traversal: BFS uses Queue, DFS uses Stack, Dijkstra needs non-negative weights.",
			"3. Advanced Trees: Segment Tree & Fenwick Tree O(log n) range query/update.",
		),
		"demo-se-docker-guide.txt": []byte(strings.Join([]string{
			"CMC UNIVERSITY - TAI LIEU ON TAP DOCKER & KUBERNETES (SE2026)",
			"=============================================================",
			"- Multi-stage Dockerfile giup giam kich thuoc image production.",
			"- docker compose up -d --build khoi chay dong thoi PostgreSQL + Go API + Nginx.",
			"- Blue-Green Deployment & Circuit Breaker giup giam downtime khi phat hanh.",
			"- Luu y: Tep nay chi danh cho sinh vien da duoc DUYET vao lop SE2026.",
			"",
		}, "\n")),
		"demo-osi-architecture.png": buildMinimalDemoPNG(),
		"demo-syllabus-notes.md": []byte(strings.Join([]string{
			"# WEB2026 — Checklist Ôn Thi & Lịch Trình Thực Hành",
			"",
			"## 1. Trọng tâm kiến thức",
			"- [x] HTTP Methods: `GET`, `POST`, `PUT`, `PATCH`, `DELETE` & mã trạng thái `2xx/4xx/5xx`",
			"- [x] Mô hình OSI 7 tầng & giao thức TCP/UDP/DNS/TLS",
			"- [x] Bảo mật Web: JWT Single Active Session, CORS, CSRF, SQL Injection",
			"",
			"## 2. Quy chế phòng thi CUni Exam",
			"1. Bật chế độ Toàn màn hình (Fullscreen) trước khi bắt đầu.",
			"2. Không chuyển tab hoặc rời cửa sổ thi quá **3 lần** (hệ thống tự thu bài).",
			"3. Kiểm tra nút **Xem trước** (PDF, ảnh, Markdown, CSV) và **Tải về** (ZIP) ngay trong lớp.",
			"",
		}, "\n")),
		"demo-kpi-sample.csv": []byte(strings.Join([]string{
			"Thang,Nguoi_dung_moi,Don_hang,Doanh_thu_trieu_VND,Ty_le_chuyen_doi_%,CAC_nghin_VND,LTV_nghin_VND",
			"2026-01,1240,310,465.0,2.50,85,620",
			"2026-02,1380,368,552.0,2.67,82,645",
			"2026-03,1520,425,658.5,2.80,78,680",
			"2026-04,1690,492,762.6,2.91,74,715",
			"2026-05,1840,552,883.2,3.00,71,750",
			"2026-06,2050,656,1049.6,3.20,68,795",
			"",
		}, "\n")),
		"demo-lab-starter-kit.zip": buildMinimalDemoZIP(),
	}

	sizes := make(map[string]int64, len(files))
	for name, content := range files {
		fullPath := filepath.Join(targetDir, name)
		if info, err := os.Stat(fullPath); err == nil && info.Size() == int64(len(content)) {
			sizes[name] = info.Size()
			continue
		}
		if err := os.WriteFile(fullPath, content, 0o644); err != nil {
			slog.Warn("Failed to write demo class attachment", slog.String("file", fullPath), slog.Any("error", err))
			continue
		}
		sizes[name] = int64(len(content))
	}
	return sizes
}

func seedExtendedShowcaseData(
	db *gorm.DB,
	adminEmail string,
	users map[string]User,
	classrooms map[string]Classroom,
	seededExams map[string]Exam,
	now time.Time,
) {
	// 1. Add 11 additional users -> 31 total (8 teachers + 23 students), each with a distinct portrait.
	extraUserSpecs := []seedUserSpec{
		{
			email:       "teacher6@test.com",
			fullName:    "Vũ Thị Minh Châu",
			role:        RoleTeacher,
			avatarURL:   "/brand/avatar-teacher-6.jpg",
			studentCode: "GV006",
			department:  "Khoa Kinh tế số & TMĐT",
			major:       "Bộ môn Phân tích Dữ liệu Kinh doanh",
			bio:         "Giảng viên phụ trách môn Phân tích dữ liệu kinh doanh, BI và Thương mại điện tử.",
		},
		{
			email:       "teacher7@test.com",
			fullName:    "Hoàng Anh Tuấn",
			role:        RoleTeacher,
			avatarURL:   "/brand/avatar-teacher-7.jpg",
			studentCode: "GV007",
			department:  "Khoa Ngoại ngữ & Kỹ năng số",
			major:       "Bộ môn Tiếng Anh CNTT & Listening",
			bio:         "Giảng viên phụ trách Tiếng Anh chuyên ngành CNTT, kỹ năng nghe hiểu (Listening) và đọc tài liệu kỹ thuật.",
		},
		{
			email:       "teacher8@test.com",
			fullName:    "Nguyễn Phương Linh",
			role:        RoleTeacher,
			avatarURL:   "/brand/avatar-teacher-8.jpg",
			studentCode: "GV008",
			department:  "Khoa Công nghệ thông tin",
			major:       "Bộ môn Toán rời rạc & Thuật toán",
			bio:         "Giảng viên mới (tài khoản sạch tối giản để test tạo lớp, tạo đề và cô lập dữ liệu từ đầu).",
		},
		{
			email:       "student16@test.com",
			fullName:    "Trần Minh Quang",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-16.jpg",
			studentCode: "SV2026016",
			department:  "Khoa Công nghệ thông tin",
			major:       "Công nghệ thông tin (ICT)",
			cohort:      "K67",
			bio:         "Sinh viên năm cuối K67 CNTT, định hướng Kiến trúc hệ thống và Cloud.",
			creatorKey:  adminEmail,
		},
		{
			email:       "student17@test.com",
			fullName:    "Nguyễn Hải Yến",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-17.jpg",
			studentCode: "SV2026017",
			department:  "Khoa Công nghệ thông tin",
			major:       "Kỹ thuật phần mềm (SE)",
			cohort:      "K68",
			bio:         "Sinh viên K68 KTPM, phụ trách kiểm thử tự động và Frontend React.",
			creatorKey:  adminEmail,
		},
		{
			email:       "student18@test.com",
			fullName:    "Phạm Đức Thắng",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-18.jpg",
			studentCode: "SV2026018",
			department:  "Khoa Trí tuệ nhân tạo & KHDL",
			major:       "Khoa học dữ liệu (DS)",
			cohort:      "K68",
			bio:         "Sinh viên K68 Khoa học dữ liệu, tập trung Data Engineering và SQL tối ưu.",
			creatorKey:  adminEmail,
		},
		{
			email:       "student19@test.com",
			fullName:    "Lê Thùy Dương",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-19.jpg",
			studentCode: "SV2026019",
			department:  "Khoa Kinh tế số & TMĐT",
			major:       "Thương mại điện tử",
			cohort:      "K69",
			bio:         "Sinh viên K69 Thương mại điện tử, đam mê Phân tích kinh doanh & BI.",
			creatorKey:  "teacher6@test.com",
		},
		{
			email:       "student20@test.com",
			fullName:    "Đặng Tuấn Anh",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-20.jpg",
			studentCode: "SV2026020",
			department:  "Khoa Công nghệ thông tin",
			major:       "An toàn thông tin (CyberSec)",
			cohort:      "K67",
			bio:         "Sinh viên K67 ATTT, thành viên đội tuyển CTF CMC Cyber.",
			creatorKey:  adminEmail,
		},
		{
			email:       "student21@test.com",
			fullName:    "Vũ Hoàng Long",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-21.jpg",
			studentCode: "SV2026021",
			department:  "Khoa Vi điện tử & KTMT",
			major:       "Kỹ thuật máy tính (CE)",
			cohort:      "K67",
			bio:         "Sinh viên K67 Kỹ thuật máy tính, quan tâm hệ thống thời gian thực và mạng.",
			creatorKey:  adminEmail,
		},
		{
			email:       "student22@test.com",
			fullName:    "Đỗ Minh Ngọc",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-22.jpg",
			studentCode: "SV2026022",
			department:  "Khoa Ngoại ngữ & Kỹ năng số",
			major:       "Tiếng Anh CNTT",
			cohort:      "K70",
			bio:         "Sinh viên K70 Tiếng Anh CNTT, tham gia lớp ENG2026 và BIZ2026.",
			creatorKey:  "teacher7@test.com",
		},
		{
			email:       "student23@test.com",
			fullName:    "Ngô Gia Bảo",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-23.jpg",
			studentCode: "SV2026023",
			department:  "Khoa Công nghệ thông tin",
			major:       "Khoa học máy tính (CS)",
			cohort:      "K70",
			bio:         "Tài khoản sinh viên sạch thứ 2 (chưa tham gia lớp nào, chưa làm bài thi) để test đăng ký lớp & đề công khai.",
			creatorKey:  adminEmail,
		},
	}

	for _, spec := range extraUserSpecs {
		var creatorID *uint
		if spec.creatorKey != "" {
			if creator, ok := users[spec.creatorKey]; ok && creator.ID > 0 {
				cid := creator.ID
				creatorID = &cid
			}
		}
		u, err := ensureDemoUser(db, spec, creatorID)
		if err != nil {
			slog.Warn("Extended seed failed to ensure user", slog.String("email", spec.email), slog.Any("error", err))
			continue
		}
		users[spec.email] = u
	}

	primaryTeacher := users[adminEmail]
	teacher2 := users["teacher2@test.com"]
	teacher3 := users["teacher3@test.com"]
	teacher4 := users["teacher4@test.com"]
	teacher5 := users["teacher5@test.com"]
	teacher6 := users["teacher6@test.com"]
	teacher7 := users["teacher7@test.com"]

	// 2. Expand existing classrooms with new students (LOAD2026 reaches 21 students!) & add 3 new classrooms -> 12 total.
	expandMembers := map[string][]string{
		"LOAD2026": {"student16@test.com", "student17@test.com", "student18@test.com", "student19@test.com", "student20@test.com", "student21@test.com", "student22@test.com"},
		"WEB2026":  {"student16@test.com", "student17@test.com", "student20@test.com"},
		"DB2026":   {"student16@test.com", "student18@test.com", "student19@test.com"},
		"DSA2026":  {"student16@test.com", "student17@test.com", "student18@test.com", "student20@test.com"},
		"OS2026":   {"student20@test.com", "student21@test.com"},
		"SEC2026":  {"student16@test.com", "student20@test.com"},
	}
	for code, emails := range expandMembers {
		if cls, ok := classrooms[code]; ok {
			for _, em := range emails {
				if st, okSt := users[em]; okSt {
					ensureClassroomMember(db, cls.ID, st.ID)
				}
			}
		}
	}
	if honorCls, ok := classrooms["HONOR2026"]; ok {
		for _, em := range []string{"student20@test.com", "student21@test.com"} {
			if st, okSt := users[em]; okSt {
				ensureClassroomMemberWithStatus(db, honorCls.ID, st.ID, MemberStatusPending)
			}
		}
	}

	extraClassSpecs := []struct {
		code               string
		name               string
		description        string
		teacherID          uint
		isEnrollmentLocked bool
		requireApproval    bool
		members            []string
		pendingMembers     []string
	}{
		{
			code:            "ENG2026",
			name:            "Tiếng Anh Chuyên ngành CNTT & Listening",
			description:     "Luyện kỹ năng nghe hiểu tài liệu kỹ thuật (Listening), thuật ngữ CNTT quốc tế và đọc hiểu sơ đồ kiến trúc. Bật phê duyệt sinh viên.",
			teacherID:       teacher7.ID,
			requireApproval: true,
			members:         []string{"student@test.com", "student2@test.com", "student3@test.com", "student6@test.com", "student7@test.com", "student9@test.com", "student12@test.com", "student17@test.com", "student19@test.com", "student22@test.com"},
			pendingMembers:  []string{"student18@test.com", "student21@test.com"},
		},
		{
			code:        "BIZ2026",
			name:        "Phân tích Dữ liệu & Thương mại điện tử",
			description: "Ứng dụng SQL, chỉ số tăng trưởng (CTR, Conversion Rate, Cohort Retention) và trực quan hóa dữ liệu kinh doanh số.",
			teacherID:   teacher6.ID,
			members:     []string{"student@test.com", "student3@test.com", "student9@test.com", "student14@test.com", "student18@test.com", "student19@test.com", "student22@test.com"},
		},
		{
			code:        "MATH2026",
			name:        "Toán rời rạc & Lý thuyết Đồ thị",
			description: "Logic mệnh đề, tổ hợp, quan hệ tương đương, đồ thị Euler/Hamilton và cây khung nhỏ nhất cho sinh viên CNTT.",
			teacherID:   primaryTeacher.ID,
			members:     []string{"student@test.com", "student2@test.com", "student3@test.com", "student6@test.com", "student8@test.com", "student10@test.com", "student11@test.com", "student16@test.com", "student17@test.com", "student18@test.com", "student20@test.com", "student21@test.com"},
		},
	}
	for _, cs := range extraClassSpecs {
		cls, err := ensureDemoClassroom(db, cs.code, cs.name, cs.description, cs.teacherID, cs.isEnrollmentLocked, cs.requireApproval)
		if err != nil {
			slog.Warn("Extended seed failed to ensure classroom", slog.String("code", cs.code), slog.Any("error", err))
			continue
		}
		classrooms[cs.code] = cls
		for _, em := range cs.members {
			if st, okSt := users[em]; okSt {
				ensureClassroomMember(db, cls.ID, st.ID)
			}
		}
		for _, em := range cs.pendingMembers {
			if st, okSt := users[em]; okSt {
				ensureClassroomMemberWithStatus(db, cls.ID, st.ID, MemberStatusPending)
			}
		}
	}

	// 3. Real downloadable/previewable sample attachments (PDF, TXT, PNG, MD, CSV, ZIP)
	// + 13 additional announcements -> 27 total.
	fileSizes := ensureDemoClassAttachmentFiles()
	extraAnnouncements := []struct {
		classCode string
		teacherID uint
		title     string
		content   string
		url       string
		filePath  string
		fileName  string
		isPinned  bool
		ago       time.Duration
	}{
		{
			classCode: "WEB2026",
			teacherID: primaryTeacher.ID,
			title:     "Đề cương ôn tập & Tóm tắt 7 tầng OSI (Tệp PDF tải về)",
			content:   "Thầy gửi bản PDF tóm tắt trọng tâm thi giữa kỳ WEB-GK và WEB-FIXED. Các em bấm 'Xem trước' để đọc trực tiếp trên trình duyệt hoặc tải về máy.",
			filePath:  "demo-web-syllabus.pdf",
			fileName:  "De-cuong-on-tap-WEB2026-va-OSI.pdf",
			isPinned:  false,
			ago:       3 * time.Hour,
		},
		{
			classCode: "WEB2026",
			teacherID: primaryTeacher.ID,
			title:     "Sơ đồ màu trực quan 7 tầng OSI (Ảnh PNG xem trước trực tiếp)",
			content:   "Hình minh họa phân tầng màu OSI 7 lớp giúp ôn tập nhanh. Bấm 'Xem trước' để phóng to ảnh trực tiếp trong hộp thoại hoặc mở ở tab mới.",
			filePath:  "demo-osi-architecture.png",
			fileName:  "So-do-7-tang-OSI-WEB2026.png",
			isPinned:  false,
			ago:       3*time.Hour + 30*time.Minute,
		},
		{
			classCode: "WEB2026",
			teacherID: primaryTeacher.ID,
			title:     "Checklist ôn thi & Quy chế phòng thi (Tệp Markdown .md)",
			content:   "Danh sách kiểm tra các mục trọng tâm trước khi vào ca thi WEB-GK và WEB-PASS. Hỗ trợ xem trước nội dung văn bản trực tiếp trên web.",
			filePath:  "demo-syllabus-notes.md",
			fileName:  "Checklist-on-thi-WEB2026.md",
			isPinned:  false,
			ago:       4 * time.Hour,
		},
		{
			classCode: "WEB2026",
			teacherID: primaryTeacher.ID,
			title:     "Bộ mã nguồn & SQL thực hành Lab tuần 6 (Tệp nén .ZIP chỉ tải về)",
			content:   "Tệp nén .zip chứa README hướng dẫn và file starter-schema.sql để thực hành tại máy. Định dạng nén sẽ hiển thị duy nhất nút 'Tải về' (không có xem trước).",
			filePath:  "demo-lab-starter-kit.zip",
			fileName:  "Bo-tai-lieu-Thuc-hanh-WEB2026.zip",
			isPinned:  false,
			ago:       4*time.Hour + 30*time.Minute,
		},
		{
			classCode: "DB2026",
			teacherID: primaryTeacher.ID,
			title:     "Tài liệu tóm tắt SQL, Chuẩn hóa BCNF & Giao dịch ACID",
			content:   "Gửi lớp bảng tổng hợp nhanh các mệnh đề SQL, khóa dòng FOR UPDATE và chuẩn hóa cơ sở dữ liệu phục vụ bài thi cuối kỳ DB-CK.",
			filePath:  "demo-sql-cheatsheet.txt",
			fileName:  "Tong-hop-SQL-va-ACID-DB2026.txt",
			isPinned:  false,
			ago:       5 * time.Hour,
		},
		{
			classCode: "DSA2026",
			teacherID: primaryTeacher.ID,
			title:     "Phiếu tổng kết độ phức tạp & Hướng dẫn ôn thi lại DSA",
			content:   "Các bạn có điểm dưới trung bình ở DSA-CK tải tệp PDF tổng hợp thuật toán đồ thị, quy hoạch động và cây đoạn bên dưới để ôn tập bổ sung.",
			filePath:  "demo-dsa-review.pdf",
			fileName:  "On-tap-DSA-va-Do-phuc-tap.pdf",
			isPinned:  false,
			ago:       7 * time.Hour,
		},
		{
			classCode: "SE2026",
			teacherID: teacher4.ID,
			title:     "Tài liệu nội bộ Docker & Kubernetes (Chỉ dành cho SV đã duyệt)",
			content:   "Tài liệu thực hành triển khai Docker Compose & Blue-Green Deployment cho lớp SE2026. Lưu ý: sinh viên đang chờ duyệt chưa có quyền tải tệp này.",
			filePath:  "demo-se-docker-guide.txt",
			fileName:  "Tai-lieu-Docker-va-K8s-SE2026.txt",
			isPinned:  false,
			ago:       9 * time.Hour,
		},
		{
			classCode: "AI2026",
			teacherID: teacher3.ID,
			title:     "Video bài giảng trực quan về Mạng nơ-ron (Neural Networks)",
			content:   "Các em xem trước video giải thích trực quan về Perceptron, Backpropagation và Gradient Descent ngay trong khung phát dưới đây trước buổi học tuần sau.",
			url:       "https://www.youtube.com/watch?v=aircAruvnKk",
			isPinned:  false,
			ago:       11 * time.Hour,
		},
		{
			classCode: "ENG2026",
			teacherID: teacher7.ID,
			title:     "Hướng dẫn thi Listening ENG-LISTEN & Video luyện nghe CNTT",
			content:   "Bài thi ENG-LISTEN giữ cố định thứ tự câu hỏi (không đảo câu) để đảm bảo mạch nghe theo từng phần. Các em nhớ bật loa/tai nghe và xem video luyện thuật ngữ bên dưới.",
			url:       "https://www.youtube.com/watch?v=rfscVS0vtbw",
			isPinned:  true,
			ago:       4 * time.Hour,
		},
		{
			classCode: "ENG2026",
			teacherID: teacher7.ID,
			title:     "Công bố đáp án & Giải thích chi tiết bài thi ENG-DONE",
			content:   "Bài thi ENG-DONE đã kết thúc thời gian làm bài. Sinh viên vào mục Lịch sử thi để xem lại đáp án chuẩn và phần giải thích ngữ pháp/từ vựng cho từng câu.",
			isPinned:  false,
			ago:       26 * time.Hour,
		},
		{
			classCode: "BIZ2026",
			teacherID: teacher6.ID,
			title:     "Mở ca thi Giữa kỳ Phân tích Dữ liệu Kinh doanh (Pass: BIZ2026)",
			content:   "Ca thi BIZ-GK (6 câu, 30 phút) đã mở với mật khẩu phòng thi là BIZ2026. Đề có kết hợp câu chọn nhiều đáp án và câu Đúng/Sai.",
			isPinned:  true,
			ago:       6 * time.Hour,
		},
		{
			classCode: "BIZ2026",
			teacherID: teacher6.ID,
			title:     "Bộ chỉ số KPI thương mại điện tử cần nhớ (Kèm dữ liệu mẫu .CSV)",
			content:   "Ôn kỹ công thức tính Conversion Rate, Customer Acquisition Cost (CAC), Lifetime Value (LTV) và xem trước bảng số liệu 6 tháng đầu năm trong tệp CSV đính kèm.",
			filePath:  "demo-kpi-sample.csv",
			fileName:  "Du-lieu-mau-KPI-TMDT-BIZ2026.csv",
			isPinned:  false,
			ago:       32 * time.Hour,
		},
		{
			classCode: "MATH2026",
			teacherID: primaryTeacher.ID,
			title:     "Tổng kết kết quả thi Giữa kỳ MATH-GK & Phân tích câu khó",
			content:   "Điểm thi MATH-GK đã hoàn tất trên hệ thống. Hai câu về đồ thị Euler và tổ hợp lặp có tỷ lệ đúng dưới 30%, thầy sẽ chữa kỹ trên lớp và mở giải thích trên hệ thống.",
			isPinned:  true,
			ago:       14 * time.Hour,
		},
	}
	for _, a := range extraAnnouncements {
		cls, ok := classrooms[a.classCode]
		if !ok || a.teacherID == 0 {
			continue
		}
		ann := ClassAnnouncement{
			ClassroomID:   cls.ID,
			TeacherID:     a.teacherID,
			Title:         a.title,
			Content:       a.content,
			AttachmentURL: a.url,
			IsPinned:      a.isPinned,
			CreatedAt:     now.Add(-a.ago),
			UpdatedAt:     now.Add(-a.ago),
		}
		if a.filePath != "" {
			if sz, okFile := fileSizes[a.filePath]; okFile && sz > 0 {
				ann.AttachmentFilePath = a.filePath
				ann.AttachmentFileName = a.fileName
				ann.AttachmentFileSize = sz
			}
		}
		ensureDemoAnnouncement(db, ann)
	}

	// 4. Add 9 rich showcase exams -> 24 total exams (GV1 owns 15 exams!).
	extendedExamSpecs := []seedExamSpec{
		{
			examCode:    "MIX-PUBLIC",
			teacherKey:  adminEmail,
			title:       "Đề Công khai Tổng hợp v1.6.0 (Đủ 3 dạng câu + Ảnh + Audio)",
			description: "Đề công khai mở sẵn cho mọi sinh viên (kể cả tài khoản sạch student5 / student23) vào trải nghiệm đủ 1 đáp án, nhiều đáp án, Đúng/Sai, phóng to ảnh và nghe audio.",
			duration:    30,
			startOffset: -2 * time.Hour,
			endOffset:   10 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Giao thức nào dùng để phân giải tên miền sang địa chỉ IP trên Internet?",
					optionA:       "DHCP",
					optionB:       "DNS",
					optionC:       "ICMP",
					optionD:       "SMTP",
					correctOption: "B",
					explanation:   "DNS (Domain Name System) chịu trách nhiệm ánh xạ tên miền con người dễ đọc sang địa chỉ IP.",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ các phương thức HTTP có tính lũy đẳng (Idempotent):",
					optionA:       "GET",
					optionB:       "POST",
					optionC:       "PUT",
					optionD:       "DELETE",
					correctOption: "A,C,D",
					explanation:   "GET, PUT và DELETE gọi lặp lại nhiều lần cho cùng kết quả trạng thái tài nguyên; POST thì không lũy đẳng.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Chuỗi JWT (JWS) được ký số để đảm bảo toàn vẹn dữ liệu, nhưng Payload vẫn có thể đọc bằng Base64URL.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. JWS chỉ ký chống giả mạo chứ không mã hóa nội dung Payload (muốn mã hóa phải dùng JWE).",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Dựa vào sơ đồ mô hình OSI đính kèm, giao thức IP và thiết bị Router hoạt động chủ yếu ở tầng nào?",
					optionA:       "Tầng 1 — Physical",
					optionB:       "Tầng 2 — Data Link",
					optionC:       "Tầng 3 — Network",
					optionD:       "Tầng 6 — Presentation",
					correctOption: "C",
					explanation:   "Tầng 3 (Network) đảm nhiệm đánh địa chỉ logic IP và định tuyến gói tin (Packet) qua Router.",
					mediaURL:      "/brand/q-osi-diagram.png",
					mediaType:     MediaTypeImage,
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "[Listening] Nghe đoạn tín hiệu chuông mẫu và cho biết chuỗi âm thanh phát mấy nốt tăng dần?",
					optionA:       "2 nốt",
					optionB:       "3 nốt",
					optionC:       "4 nốt (hợp âm C-E-G-C)",
					optionD:       "6 nốt",
					correctOption: "C",
					explanation:   "Tệp âm thanh mẫu phát 4 nốt chuông tăng dần theo hợp âm Đô trưởng (C5-E5-G5-C6).",
					mediaURL:      "/brand/q-listening-sample.wav",
					mediaType:     MediaTypeAudio,
					points:        1.0,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ các biện pháp giúp bảo vệ ứng dụng Web khỏi tấn công SQL Injection & XSS:",
					optionA:       "Dùng Parameterized Queries / Prepared Statements",
					optionB:       "Nối chuỗi trực tiếp từ req.Query vào lệnh SQL",
					optionC:       "Escape / Sanitize dữ liệu đầu ra và bật Content-Security-Policy (CSP)",
					optionD:       "Lưu mật khẩu dạng plain text trong localStorage",
					correctOption: "A,C",
					explanation:   "Prepared Statements ngăn SQL Injection, còn output encoding + CSP giảm thiểu tấn công XSS.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Giao thức UDP yêu cầu bắt tay 3 bước (3-way handshake) trước khi gửi gói tin.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "B",
					explanation:   "Sai. TCP mới là giao thức hướng kết nối có bắt tay 3 bước; UDP là giao thức không kết nối (connectionless).",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Trong PostgreSQL, lệnh nào tạo giao dịch đảm bảo khóa dòng tránh 2 request nộp bài cùng lúc?",
					optionA:       "SELECT ... FOR UPDATE",
					optionB:       "SELECT DISTINCT",
					optionC:       "EXPLAIN ANALYZE",
					optionD:       "VACUUM FULL",
					correctOption: "A",
					explanation:   "SELECT ... FOR UPDATE đặt khóa bi quan mức dòng trong transaction để tuần tự hóa thao tác ghi cạnh tranh.",
					points:        1.5,
				},
			},
		},
		{
			examCode:         "WEB-FIXED",
			teacherKey:       adminEmail,
			classCode:        "WEB2026",
			title:            "Thực hành Web Thứ tự Cố định (Không đảo câu · WEB2026)",
			description:      "Đề thi tắt chế độ đảo câu hỏi (shuffle_questions=false) để kiểm thử thứ tự câu giữ nguyên từ Câu 1 → Câu 6, kèm đủ các dạng câu hỏi và media.",
			duration:         20,
			startOffset:      -1 * time.Hour,
			endOffset:        6 * 24 * time.Hour,
			status:           "published",
			shuffleQuestions: boolPtr(false),
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "[Phần 1 - Câu 1 cố định] Thẻ HTML nào khai báo phần tử tiêu đề cấp cao nhất của trang?",
					optionA:       "<h1>",
					optionB:       "<header-1>",
					optionC:       "<title-main>",
					optionD:       "<head>",
					correctOption: "A",
					explanation:   "Thẻ <h1> biểu diễn tiêu đề chính cấp 1 trong nội dung tài liệu HTML.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "[Phần 1 - Câu 2 cố định] Đúng hay Sai: Thuộc tính CSS `display: flex` kích hoạt Flexbox layout trên phần tử cha.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. `display: flex` biến phần tử thành Flex container để căn chỉnh các phần tử con theo trục chính/phụ.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "[Phần 2 - Câu 3 cố định] Chọn TẤT CẢ các hook cơ bản có sẵn trong React:",
					optionA:       "useState",
					optionB:       "useEffect",
					optionC:       "useDatabase",
					optionD:       "useCallback",
					correctOption: "A,B,D",
					explanation:   "useState, useEffect và useCallback là các built-in React Hooks; không có hook chuẩn tên useDatabase.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "[Phần 2 - Câu 4 cố định] Quan sát sơ đồ OSI bên dưới, Tầng 7 có tên tiếng Anh là gì?",
					optionA:       "Session",
					optionB:       "Presentation",
					optionC:       "Application",
					optionD:       "Physical",
					correctOption: "C",
					explanation:   "Tầng cao nhất (Layer 7) của mô hình OSI là Application Layer (HTTP, DNS, SMTP...).",
					mediaURL:      "/brand/q-osi-diagram.png",
					mediaType:     MediaTypeImage,
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "[Phần 3 - Câu 5 cố định] Nghe âm thanh mẫu đính kèm và xác định mã HTTP nào biểu thị 'Không tìm thấy tài nguyên'?",
					optionA:       "200",
					optionB:       "301",
					optionC:       "404",
					optionD:       "503",
					correctOption: "C",
					explanation:   "HTTP 404 Not Found biểu thị máy chủ không tìm thấy tài nguyên tại URI được yêu cầu.",
					mediaURL:      "/brand/q-listening-sample.wav",
					mediaType:     MediaTypeAudio,
					points:        1.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "[Phần 3 - Câu 6 cố định] Đúng hay Sai: HTTP/2 hỗ trợ ghép kênh (Multiplexing) nhiều request trên một kết nối TCP.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Multiplexing là nâng cấp cốt lõi của HTTP/2 giúp giảm hiện tượng Head-of-Line blocking ở tầng ứng dụng.",
					points:        2.0,
				},
			},
		},
		{
			examCode:    "MATH-GK",
			teacherKey:  adminEmail,
			classCode:   "MATH2026",
			title:       "Kiểm tra Giữa kỳ Toán rời rạc & Đồ thị (Đã kết thúc)",
			description: "Ca thi đã kết thúc của lớp MATH2026 có sẵn 10 bài nộp đủ phổ điểm, câu nhiều đáp án, Đúng/Sai và 2 câu khó <30% đúng để test Item Analysis.",
			duration:    45,
			startOffset: -6 * 24 * time.Hour,
			endOffset:   -5 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Biểu thức logic ¬(P ∧ Q) tương đương với biểu thức nào theo định luật De Morgan?",
					optionA:       "¬P ∨ ¬Q",
					optionB:       "¬P ∧ ¬Q",
					optionC:       "P ∨ Q",
					optionD:       "P → Q",
					correctOption: "A",
					explanation:   "Theo định luật De Morgan: phủ định của phép hội bằng phép tuyển của các phủ định: ¬(P ∧ Q) ≡ ¬P ∨ ¬Q.",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Mọi cây (Tree) có n đỉnh luôn có đúng n - 1 cạnh.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Một đồ thị vô hướng liên thông không có chu trình gồm n đỉnh luôn có chính xác n - 1 cạnh.",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Số tập con (kể cả tập rỗng) của một tập hợp gồm 5 phần tử là bao nhiêu?",
					optionA:       "10",
					optionB:       "25",
					optionC:       "32",
					optionD:       "64",
					correctOption: "C",
					explanation:   "Lực lượng tập lũy thừa |P(S)| = 2^n = 2^5 = 32.",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ các tính chất bắt buộc của một Quan hệ tương đương (Equivalence Relation):",
					optionA:       "Phản xạ (Reflexive)",
					optionB:       "Đối xứng (Symmetric)",
					optionC:       "Phản đối xứng (Antisymmetric)",
					optionD:       "Bắc cầu (Transitive)",
					correctOption: "A,B,D",
					explanation:   "Quan hệ tương đương cần 3 tính chất: Phản xạ, Đối xứng và Bắc cầu (phản đối xứng thuộc quan hệ thứ tự).",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Đồ thị vô hướng liên thông có chu trình Euler khi và chỉ khi nào?",
					optionA:       "Mọi đỉnh đều có bậc chẵn",
					optionB:       "Mọi đỉnh đều có bậc lẻ",
					optionC:       "Đồ thị có đúng 1 đỉnh bậc 0",
					optionD:       "Đồ thị là cây nhị phân đầy đủ",
					correctOption: "A",
					explanation:   "Định lý Euler: Đồ thị vô hướng liên thông có chu trình Euler ⇔ mọi đỉnh đều có bậc chẵn.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Đồ thị đầy đủ K5 là đồ thị phẳng (Planar Graph).",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "B",
					explanation:   "Sai. Theo định lý Kuratowski, K5 và K3,3 là hai đồ thị không phẳng cơ sở.",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "[Câu phân loại khó] Số nghiệm nguyên không âm của phương trình x1 + x2 + x3 = 6 là bao nhiêu?",
					optionA:       "15",
					optionB:       "21",
					optionC:       "28",
					optionD:       "36",
					correctOption: "C",
					explanation:   "Áp dụng bài toán chia kẹo Euler (Stars and Bars): C(6 + 3 - 1, 3 - 1) = C(8, 2) = 28.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "[Câu phân loại khó] Chọn TẤT CẢ các khẳng định đúng về đồ thị hai phía (Bipartite Graph):",
					optionA:       "Không chứa chu trình độ dài lẻ nào",
					optionB:       "Luôn tô màu được bằng tối đa 2 màu",
					optionC:       "Luôn chứa chu trình Hamilton",
					optionD:       "Luôn là đồ thị đầy đủ",
					correctOption: "A,B",
					explanation:   "Đồ thị là hai phía ⇔ 2-tô màu được ⇔ không chứa chu trình độ dài lẻ.",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "WEB-UPCOMING",
			teacherKey:  adminEmail,
			classCode:   "WEB2026",
			title:       "Thi cuối kỳ Lập trình Web Full-stack (Sắp mở)",
			description: "Đề cuối kỳ sắp mở sau 3 ngày cho lớp WEB2026 — dùng để test Lịch thi sắp tới, chặn thi sớm và sửa đề trước giờ mở.",
			duration:    45,
			startOffset: 3 * 24 * time.Hour,
			endOffset:   10 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Cơ chế nào giúp ngăn trình duyệt gửi cookie phiên từ trang web lạ trong tấn công CSRF?",
					optionA:       "Thuộc tính SameSite=Strict/Lax trên Cookie",
					optionB:       "Tăng kích thước file ảnh favicon",
					optionC:       "Xóa thẻ <meta charset>",
					optionD:       "Tắt CSS Grid",
					correctOption: "A",
					explanation:   "SameSite=Lax/Strict giới hạn việc trình duyệt tự động gắn cookie trong yêu cầu cross-site.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ các tiêu chuẩn/kỹ thuật thuộc tầng bảo mật HTTP hiện đại:",
					optionA:       "Strict-Transport-Security (HSTS)",
					optionB:       "Content-Security-Policy (CSP)",
					optionC:       "X-Content-Type-Options: nosniff",
					optionD:       "X-Allow-Plaintext-Password",
					correctOption: "A,B,C",
					explanation:   "HSTS, CSP và X-Content-Type-Options: nosniff là bộ header bảo mật tiêu chuẩn trên trình duyệt hiện đại.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Single Page Application (SPA) cần Nginx cấu hình `try_files $uri /index.html` để tránh lỗi 404 khi F5 ở route con.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Khi tải lại trang ở đường dẫn client-side, Nginx phải fallback về index.html để React Router xử lý.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Trong REST API, mã trạng thái nào báo hiệu yêu cầu hợp lệ nhưng vượt giới hạn tần suất (Rate Limit)?",
					optionA:       "400 Bad Request",
					optionB:       "409 Conflict",
					optionC:       "429 Too Many Requests",
					optionD:       "504 Gateway Timeout",
					correctOption: "C",
					explanation:   "HTTP 429 Too Many Requests là mã chuẩn khi client gửi quá nhiều request trong khung thời gian cho phép.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Dựa vào sơ đồ OSI, lớp nào chịu trách nhiệm nén và mã hóa dữ liệu trước khi chuyển xuống Session?",
					optionA:       "Tầng 6 — Presentation",
					optionB:       "Tầng 2 — Data Link",
					optionC:       "Tầng 1 — Physical",
					optionD:       "Tầng 3 — Network",
					correctOption: "A",
					explanation:   "Tầng 6 (Presentation) phụ trách định dạng, nén và mã hóa dữ liệu.",
					mediaURL:      "/brand/q-osi-diagram.png",
					mediaType:     MediaTypeImage,
					points:        1.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Gzip/Brotli giúp giảm dung lượng tệp JS/CSS truyền qua mạng mà không làm thay đổi nội dung mã nguồn.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Gzip và Brotli là chuẩn nén không mất dữ liệu (lossless) giúp tăng tốc tải trang.",
					points:        2.0,
				},
			},
		},
		{
			examCode:    "RANDOM-DRAFT",
			teacherKey:  adminEmail,
			classCode:   "MATH2026",
			title:       "[Nháp trống] Đề test Rút ngẫu nhiên từ Kho (MATH2026)",
			description: "Đề bản nháp 0 câu hỏi tạo sẵn để test nút 'Rút ngẫu nhiên từ Kho' theo ma trận Dễ/Trung bình/Khó và Dán nhanh nhiều câu hỏi.",
			duration:    30,
			startOffset: 4 * 24 * time.Hour,
			endOffset:   11 * 24 * time.Hour,
			status:      "draft",
			questions:   []seedQuestionSpec{},
		},
		{
			examCode:    "MULTI-DRAFT",
			teacherKey:  adminEmail,
			classCode:   "WEB2026",
			title:       "[Bản nháp] Đề tổng hợp 5 dạng câu hỏi (Sẵn sàng sửa & xuất bản)",
			description: "Đề bản nháp có sẵn đủ 5 kiểu câu (1 đáp án, nhiều đáp án, Đúng/Sai, kèm ảnh, kèm âm thanh) để test chỉnh sửa, tải lại media, lưu vào Kho hoặc xuất bản ngay.",
			duration:    25,
			startOffset: 1 * 24 * time.Hour,
			endOffset:   8 * 24 * time.Hour,
			status:      "draft",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Trong Go, package chuẩn nào hỗ trợ cấu trúc ghi log JSON có cấu trúc từ Go 1.21?",
					optionA:       "log/slog",
					optionB:       "fmt/json",
					optionC:       "net/log",
					optionD:       "os/trace",
					correctOption: "A",
					explanation:   "Từ Go 1.21, `log/slog` là thư viện chuẩn cho structured logging (JSON/Text).",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ các kiểu chỉ mục (Index) phổ biến trong PostgreSQL:",
					optionA:       "B-Tree",
					optionB:       "GIN (Generalized Inverted Index)",
					optionC:       "Hash",
					optionD:       "JPEG",
					correctOption: "A,B,C",
					explanation:   "PostgreSQL hỗ trợ B-Tree, GIN, GiST, BRIN và Hash index; JPEG là định dạng ảnh.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Trong React, `key` ổn định trong danh sách giúp thuật toán đối chiếu (reconciliation) cập nhật DOM hiệu quả.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Key duy nhất theo ID phần tử giúp React nhận diện đúng phần tử thêm/xóa/di chuyển.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Theo sơ đồ OSI đính kèm, địa chỉ MAC hoạt động ở tầng nào?",
					optionA:       "Tầng 1 — Physical",
					optionB:       "Tầng 2 — Data Link",
					optionC:       "Tầng 4 — Transport",
					optionD:       "Tầng 7 — Application",
					correctOption: "B",
					explanation:   "Địa chỉ vật lý MAC và Switch Ethernet hoạt động tại Tầng 2 (Data Link Layer).",
					mediaURL:      "/brand/q-osi-diagram.png",
					mediaType:     MediaTypeImage,
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "[Listening mẫu] Phát đoạn âm thanh kiểm thử và chọn định dạng âm thanh đang dùng:",
					optionA:       "WAV (Waveform Audio)",
					optionB:       "PDF",
					optionC:       "PNG",
					optionD:       "CSV",
					correctOption: "A",
					explanation:   "Tệp đính kèm là âm thanh định dạng `.wav` được phục vụ hỗ trợ HTTP Range.",
					mediaURL:      "/brand/q-listening-sample.wav",
					mediaType:     MediaTypeAudio,
					points:        2.0,
				},
			},
		},
		{
			examCode:         "ENG-LISTEN",
			teacherKey:       "teacher7@test.com",
			classCode:        "ENG2026",
			title:            "IT English Listening & Technical Reading (Fixed Order · ENG2026)",
			description:      "Đề thi Tiếng Anh CNTT của GV7 tắt đảo câu (shuffle_questions=false) gồm phần Nghe (Audio), Đọc sơ đồ (Image), Nhiều đáp án và Đúng/Sai.",
			duration:         25,
			startOffset:      -2 * time.Hour,
			endOffset:        6 * 24 * time.Hour,
			status:           "published",
			shuffleQuestions: boolPtr(false),
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Part 1 (Audio Check): Listen to the chime signal and pick the best meaning of 'Latency' in networking:",
					optionA:       "The time delay between sending a request and receiving a response",
					optionB:       "The maximum storage capacity of an SSD",
					optionC:       "The physical length of a keyboard cable",
					optionD:       "The color depth of a monitor",
					correctOption: "A",
					explanation:   "Latency measures the round-trip or one-way delay in data transmission across a network.",
					mediaURL:      "/brand/q-listening-sample.wav",
					mediaType:     MediaTypeAudio,
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Part 1 (True/False): 'Idempotent' means calling the same API operation multiple times produces the same server state as calling it once.",
					optionA:       "True",
					optionB:       "False",
					correctOption: "A",
					explanation:   "True. GET, PUT, and DELETE are defined as idempotent operations in HTTP.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Part 2 (Multi-select): Select ALL terms that describe cloud reliability practices:",
					optionA:       "High Availability (HA)",
					optionB:       "Automated Failover",
					optionC:       "Hardcoded Admin Passwords",
					optionD:       "Disaster Recovery (DR)",
					correctOption: "A,B,D",
					explanation:   "HA, Automated Failover, and DR strengthen system resilience; hardcoded passwords are a security flaw.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Part 2 (Diagram Reading): Referring to the OSI model diagram below, which layer encapsulates data into Frames?",
					optionA:       "Layer 1 — Physical",
					optionB:       "Layer 2 — Data Link",
					optionC:       "Layer 4 — Transport",
					optionD:       "Layer 7 — Application",
					correctOption: "B",
					explanation:   "Layer 2 (Data Link) uses Frames as its Protocol Data Unit (PDU).",
					mediaURL:      "/brand/q-osi-diagram.png",
					mediaType:     MediaTypeImage,
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Part 3 (Vocabulary): What does 'Scalability' refer to in software architecture?",
					optionA:       "Ability of a system to handle growing workload by adding resources",
					optionB:       "Drawing vector icons in SVG format",
					optionC:       "Compressing audio tracks into MP3",
					optionD:       "Renaming database columns manually",
					correctOption: "A",
					explanation:   "Scalability measures how gracefully a system grows vertically or horizontally under higher traffic.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Part 3 (True/False): A 'Rollback' restores a system or database to a previous stable state after a failed change.",
					optionA:       "True",
					optionB:       "False",
					correctOption: "A",
					explanation:   "True. Rollbacks protect data consistency and uptime when transactions or deployments fail.",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "ENG-DONE",
			teacherKey:  "teacher7@test.com",
			classCode:   "ENG2026",
			title:       "IT English Quiz 01 — Terminology & Architecture (Đã kết thúc)",
			description: "Bài kiểm tra đã kết thúc của GV7 gồm 8 bài nộp, minh họa chấm All-or-Nothing cho câu nhiều đáp án và hiển thị giải thích sau giờ thi.",
			duration:    20,
			startOffset: -4 * 24 * time.Hour,
			endOffset:   -3 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "What does API stand for?",
					optionA:       "Application Programming Interface",
					optionB:       "Automated Protocol Index",
					optionC:       "Active Process Integration",
					optionD:       "Advanced Package Installer",
					correctOption: "A",
					explanation:   "API stands for Application Programming Interface.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "True or False: 'Throughput' measures the amount of data or requests processed per unit of time.",
					optionA:       "True",
					optionB:       "False",
					correctOption: "A",
					explanation:   "True. Throughput is commonly expressed in requests/second or Mbps.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Select ALL valid relational database concepts (All-or-Nothing):",
					optionA:       "Primary Key",
					optionB:       "Foreign Key",
					optionC:       "CSS Flexbox",
					optionD:       "ACID Transaction",
					correctOption: "A,B,D",
					explanation:   "Primary Key, Foreign Key, and ACID Transactions are relational DB fundamentals; CSS Flexbox is for web UI layout.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Based on the OSI diagram, which layer provides end-to-end reliable transport via TCP?",
					optionA:       "Layer 4 — Transport",
					optionB:       "Layer 1 — Physical",
					optionC:       "Layer 5 — Session",
					optionD:       "Layer 2 — Data Link",
					correctOption: "A",
					explanation:   "Layer 4 (Transport) includes TCP and UDP.",
					mediaURL:      "/brand/q-osi-diagram.png",
					mediaType:     MediaTypeImage,
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "[Listening Review] What is the main purpose of a 'Load Balancer'?",
					optionA:       "Distribute incoming traffic across multiple backend servers",
					optionB:       "Edit source code syntax automatically",
					optionC:       "Replace HTML templates with PNG images",
					optionD:       "Disable HTTPS certificates",
					correctOption: "A",
					explanation:   "A Load Balancer spreads requests across backend instances to maximize availability and throughput.",
					mediaURL:      "/brand/q-listening-sample.wav",
					mediaType:     MediaTypeAudio,
					points:        2.0,
				},
			},
		},
		{
			examCode:       "BIZ-GK",
			teacherKey:     "teacher6@test.com",
			classCode:      "BIZ2026",
			title:          "Kiểm tra Giữa kỳ Phân tích Dữ liệu Kinh doanh (Pass: BIZ2026)",
			description:    "Ca thi đang mở của lớp BIZ2026 (GV6) có mật khẩu phòng thi BIZ2026, kết hợp câu chọn nhiều đáp án và Đúng/Sai.",
			duration:       30,
			startOffset:    -2 * time.Hour,
			endOffset:      7 * 24 * time.Hour,
			status:         "published",
			accessPassword: "BIZ2026",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Chỉ số Conversion Rate (Tỷ lệ chuyển đổi) trong thương mại điện tử được tính bằng công thức nào?",
					optionA:       "(Số đơn hàng hoàn tất / Tổng số lượt truy cập) × 100%",
					optionB:       "Tổng doanh thu chia cho số nhân viên",
					optionC:       "Số lượt xem trang nhân với chi phí quảng cáo",
					optionD:       "Chi phí lưu kho trừ đi lợi nhuận ròng",
					correctOption: "A",
					explanation:   "Conversion Rate đo phần trăm khách truy cập thực hiện hành động mục tiêu (như đặt hàng thành công).",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ các chỉ số thuộc phễu tăng trưởng sản phẩm số (AARRR Pirate Metrics):",
					optionA:       "Acquisition (Thu hút)",
					optionB:       "Retention (Giữ chân)",
					optionC:       "Revenue (Doanh thu)",
					optionD:       "Compiler Optimization",
					correctOption: "A,B,C",
					explanation:   "Mô hình AARRR gồm Acquisition, Activation, Retention, Referral và Revenue.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Phân tích Cohort (Cohort Analysis) nhóm người dùng theo thời điểm bắt đầu sử dụng để theo dõi mức độ giữ chân theo thời gian.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Cohort Analysis giúp nhìn rõ sự khác biệt hành vi giữa các nhóm khách hàng đăng ký ở các tuần/tháng khác nhau.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Để so sánh hiệu quả của 2 phiên bản nút 'Mua ngay' trên trang bán hàng, phương pháp thử nghiệm nào phù hợp nhất?",
					optionA:       "A/B Testing (Thử nghiệm phân tách ngẫu nhiên)",
					optionB:       "Xóa toàn bộ dữ liệu lịch sử đơn hàng",
					optionC:       "Tắt Google Analytics trong 1 tháng",
					optionD:       "Chỉ hỏi ý kiến nội bộ 2 lập trình viên",
					correctOption: "A",
					explanation:   "A/B Testing phân chia lưu lượng ngẫu nhiên để kiểm định giả thuyết thống kê khách quan.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Trong SQL phân tích kinh doanh, hàm cửa sổ (Window Function) nào giúp xếp hạng doanh thu từng sản phẩm theo nhóm?",
					optionA:       "RANK() OVER (PARTITION BY ... ORDER BY ...)",
					optionB:       "DROP TABLE",
					optionC:       "ALTER USER",
					optionD:       "TRUNCATE",
					correctOption: "A",
					explanation:   "Hàm cửa sổ RANK()/DENSE_RANK()/ROW_NUMBER() cho phép xếp hạng theo phân vùng mà không gộp mất dòng chi tiết.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Nếu LTV (Customer Lifetime Value) nhỏ hơn CAC (Customer Acquisition Cost) kéo dài, mô hình kinh doanh sẽ gặp rủi ro lỗ đơn vị.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Thông thường doanh nghiệp số hướng tới tỷ lệ LTV / CAC >= 3 để tăng trưởng bền vững.",
					points:        1.5,
				},
			},
		},
	}

	for _, es := range extendedExamSpecs {
		owner, okOwner := users[es.teacherKey]
		if !okOwner {
			continue
		}
		var clsID *uint
		if es.classCode != "" {
			if cls, okCls := classrooms[es.classCode]; okCls {
				id := cls.ID
				clsID = &id
			}
		}
		ex, err := ensureDemoExam(db, es, owner.ID, clsID, now)
		if err != nil {
			slog.Warn("Extended seed failed to ensure exam", slog.String("exam_code", es.examCode), slog.Any("error", err))
			continue
		}
		seededExams[es.examCode] = ex
	}

	// 5. Add 26 more completed attempts -> 47 total graded attempts (rich Gradebook + Item Analysis!).
	extraAttempts := []seedAttemptSpec{
		// More NET-DONE (+2 -> 8 total)
		{examCode: "NET-DONE", studentEmail: "student16@test.com", violationCount: 0, submittedAgo: 58 * time.Hour, choices: []string{"A", "B", "A", "A", "B", "A"}},
		{examCode: "NET-DONE", studentEmail: "student17@test.com", violationCount: 1, submittedAgo: 59 * time.Hour, choices: []string{"A", "C", "A", "A", "B", "A"}},
		// More DSA-CK (+4 -> 12 total; keeps Q8 < 30% for Item Analysis!)
		{examCode: "DSA-CK", studentEmail: "student16@test.com", violationCount: 0, submittedAgo: 98 * time.Hour, choices: []string{"A", "B", "B", "B", "B", "A", "A", "C", "B", "A"}}, // 9/10
		{examCode: "DSA-CK", studentEmail: "student17@test.com", violationCount: 0, submittedAgo: 99 * time.Hour, choices: []string{"A", "B", "B", "B", "A", "A", "B", "B", "B", "A"}}, // 7/10
		{examCode: "DSA-CK", studentEmail: "student18@test.com", violationCount: 1, submittedAgo: 97 * time.Hour, choices: []string{"A", "B", "B", "C", "A", "A", "B", "C", "B", "A"}}, // 6/10
		{examCode: "DSA-CK", studentEmail: "student20@test.com", violationCount: 0, submittedAgo: 96 * time.Hour, choices: []string{"A", "B", "A", "C", "A", "B", "B", "C", "A", "A"}}, // 3/10
		// More OS-CK (+2 -> 7 total)
		{examCode: "OS-CK", studentEmail: "student20@test.com", violationCount: 0, submittedAgo: 78 * time.Hour, choices: []string{"A", "A", "A", "A", "A", "A"}},
		{examCode: "OS-CK", studentEmail: "student21@test.com", violationCount: 0, submittedAgo: 79 * time.Hour, choices: []string{"A", "A", "B", "A", "A", "A"}},
		// MATH-GK (10 attempts: Q7 & Q8 intentionally < 30% correct to trigger Item Analysis red alerts!)
		{examCode: "MATH-GK", studentEmail: "student6@test.com", violationCount: 0, submittedAgo: 122 * time.Hour, choices: []string{"A", "A", "C", "A,B,D", "A", "B", "C", "A,B"}},     // 10.0
		{examCode: "MATH-GK", studentEmail: "student@test.com", violationCount: 0, submittedAgo: 123 * time.Hour, choices: []string{"A", "A", "C", "A,B,D", "A", "B", "C", "A,B,C"}},   // 8.5 (Q8 partial)
		{examCode: "MATH-GK", studentEmail: "student16@test.com", violationCount: 0, submittedAgo: 124 * time.Hour, choices: []string{"A", "A", "C", "A,B,D", "A", "B", "B", "A,B"}},   // 8.5
		{examCode: "MATH-GK", studentEmail: "student2@test.com", violationCount: 0, submittedAgo: 125 * time.Hour, choices: []string{"A", "A", "C", "A,B,D", "A", "B", "B", "A"}},      // 7.0
		{examCode: "MATH-GK", studentEmail: "student11@test.com", violationCount: 0, submittedAgo: 126 * time.Hour, choices: []string{"A", "A", "C", "A,B", "A", "B", "B", "A"}},       // 5.5 (Q4 partial)
		{examCode: "MATH-GK", studentEmail: "student17@test.com", violationCount: 1, submittedAgo: 127 * time.Hour, choices: []string{"A", "A", "C", "A,B,D", "A", "A", "A", "A"}},     // 6.0
		{examCode: "MATH-GK", studentEmail: "student18@test.com", violationCount: 0, submittedAgo: 128 * time.Hour, choices: []string{"A", "A", "C", "A,B", "B", "B", "B", "B"}},       // 4.0
		{examCode: "MATH-GK", studentEmail: "student3@test.com", violationCount: 0, submittedAgo: 129 * time.Hour, choices: []string{"A", "A", "B", "A,B,D", "A", "B", "A", "A,C"}},    // 6.0
		{examCode: "MATH-GK", studentEmail: "student8@test.com", violationCount: 2, submittedAgo: 130 * time.Hour, choices: []string{"A", "B", "C", "A,C", "B", "A", "A", ""}},         // 2.0
		{examCode: "MATH-GK", studentEmail: "student20@test.com", violationCount: 0, submittedAgo: 131 * time.Hour, choices: []string{"A", "A", "C", "A,B,D", "A", "A", "B", "A,C"}},   // 6.0
		// ENG-DONE (8 attempts including partial multi-choice misses under All-or-Nothing)
		{examCode: "ENG-DONE", studentEmail: "student@test.com", violationCount: 0, submittedAgo: 74 * time.Hour, choices: []string{"A", "A", "A,B,D", "A", "A"}},  // 10.0
		{examCode: "ENG-DONE", studentEmail: "student22@test.com", violationCount: 0, submittedAgo: 75 * time.Hour, choices: []string{"A", "A", "A,B,D", "A", "A"}}, // 10.0
		{examCode: "ENG-DONE", studentEmail: "student6@test.com", violationCount: 0, submittedAgo: 76 * time.Hour, choices: []string{"A", "A", "A,B", "A", "A"}},    // 8.0 (Q3 partial -> 0!)
		{examCode: "ENG-DONE", studentEmail: "student7@test.com", violationCount: 0, submittedAgo: 77 * time.Hour, choices: []string{"A", "A", "A,B,D", "B", "A"}},  // 8.0
		{examCode: "ENG-DONE", studentEmail: "student12@test.com", violationCount: 0, submittedAgo: 78 * time.Hour, choices: []string{"A", "A", "A,B,C", "A", "A"}}, // 8.0 (Q3 wrong extra)
		{examCode: "ENG-DONE", studentEmail: "student17@test.com", violationCount: 1, submittedAgo: 79 * time.Hour, choices: []string{"A", "B", "A,B,D", "A", "A"}}, // 8.0
		{examCode: "ENG-DONE", studentEmail: "student19@test.com", violationCount: 0, submittedAgo: 80 * time.Hour, choices: []string{"A", "A", "A,B", "B", "A"}},   // 6.0
		{examCode: "ENG-DONE", studentEmail: "student2@test.com", violationCount: 0, submittedAgo: 81 * time.Hour, choices: []string{"A", "B", "A,B", "C", "A"}},    // 4.0
	}

	seededExtAttempts := make(map[string]ExamAttempt, len(extraAttempts))
	for _, as := range extraAttempts {
		ex, okEx := seededExams[as.examCode]
		st, okSt := users[as.studentEmail]
		if !okEx || !okSt {
			continue
		}
		att, err := ensureCompletedDemoAttempt(db, ex, st.ID, as, now)
		if err != nil {
			slog.Warn("Extended seed failed to ensure attempt", slog.String("exam_code", as.examCode), slog.String("student", as.studentEmail), slog.Any("error", err))
			continue
		}
		seededExtAttempts[as.examCode+":"+as.studentEmail] = att
	}

	// 5b. Seed 3 live `in_progress` attempts on WEB-GK so Teacher Live Proctoring Dashboard
	// has active students with live progress bars, countdowns & violation badges immediately!
	// (Keeps student@test.com and student2@test.com untouched so QA can also take WEB-GK fresh.)
	if webGK, ok := seededExams["WEB-GK"]; ok {
		var webGKQuestions []Question
		_ = db.Where("exam_id = ?", webGK.ID).Order("sort_order ASC, id ASC").Find(&webGKQuestions).Error
		liveSpecs := []struct {
			email          string
			startedAgo     time.Duration
			violationCount int
			answeredCount  int
		}{
			{"student3@test.com", 4 * time.Minute, 0, 5},
			{"student4@test.com", 8 * time.Minute, 1, 3},
			{"student5@test.com", 11 * time.Minute, 2, 6},
		}
		for _, ls := range liveSpecs {
			st, okSt := users[ls.email]
			if !okSt {
				continue
			}
			var existingCount int64
			_ = db.Model(&ExamAttempt{}).Where("exam_id = ? AND user_id = ?", webGK.ID, st.ID).Count(&existingCount).Error
			if existingCount > 0 {
				continue
			}
			lastSaved := now.Add(-35 * time.Second)
			liveAtt := ExamAttempt{
				ExamID:         webGK.ID,
				UserID:         st.ID,
				Status:         "in_progress",
				ViolationCount: ls.violationCount,
				StartedAt:      now.Add(-ls.startedAgo),
				LastSavedAt:    &lastSaved,
			}
			if err := db.Create(&liveAtt).Error; err != nil {
				continue
			}
			limit := ls.answeredCount
			if limit > len(webGKQuestions) {
				limit = len(webGKQuestions)
			}
			for i := 0; i < limit; i++ {
				q := webGKQuestions[i]
				choice := q.CorrectOption
				if i%3 == 2 {
					choice = "B"
				}
				_ = db.Create(&AttemptAnswer{
					AttemptID:    liveAtt.ID,
					QuestionID:   q.ID,
					ChosenOption: &choice,
					UpdatedAt:    lastSaved,
				}).Error
			}
		}
	}

	// 6. Add 6 more appeals -> 12 total covering ALL 4 statuses (PENDING, REPLIED, RESOLVED w/ OldScore->NewScore, REJECTED).
	if mathExam, ok := seededExams["MATH-GK"]; ok {
		if att, okA := seededExtAttempts["MATH-GK:student11@test.com"]; okA {
			reply := "Thầy đang đối chiếu lại nhật ký chọn đáp án câu 4 (nhiều đáp án) và sẽ chốt kết quả phúc khảo vào cuối ngày."
			tResp := now.Add(-6 * time.Hour)
			ensureDemoAppeal(db, Appeal{
				ExamID:          mathExam.ID,
				SubmissionID:    att.ID,
				StudentID:       users["student11@test.com"].ID,
				TeacherID:       primaryTeacher.ID,
				Title:           "Xin hỏi về cách tính điểm câu 4 (Chọn nhiều đáp án)",
				Content:         "Em chọn được 2 trong 3 đáp án đúng ở câu 4 (A, B), em muốn hỏi quy chế chấm toàn phần hay tính điểm thành phần ạ?",
				Status:          AppealStatusReplied,
				TeacherResponse: &reply,
				RespondedAt:     &tResp,
			})
		}
		if att, okA := seededExtAttempts["MATH-GK:student2@test.com"]; okA {
			reply := "Đã chấp thuận cộng điểm thưởng rà soát sau khi kiểm tra biên bản phòng thi. Điểm cập nhật từ 7.00 lên 8.00."
			tResp := now.Add(-12 * time.Hour)
			oldS := 7.0
			newS := 8.0
			ensureDemoAppeal(db, Appeal{
				ExamID:          mathExam.ID,
				SubmissionID:    att.ID,
				StudentID:       users["student2@test.com"].ID,
				TeacherID:       primaryTeacher.ID,
				Title:           "Đề nghị xem lại câu 7 về bài toán chia kẹo Euler",
				Content:         "Em có trình bày bổ sung bước tính C(8,2) trong giờ chữa bài, kính mong thầy xem xét phúc khảo ạ.",
				Status:          AppealStatusResolved,
				TeacherResponse: &reply,
				OldScore:        floatPtr(oldS),
				NewScore:        floatPtr(newS),
				RespondedAt:     &tResp,
			})
			_ = db.Model(&ExamAttempt{}).Where("id = ?", att.ID).Updates(map[string]interface{}{
				"score":        newS,
				"teacher_note": "Điều chỉnh điểm sau phúc khảo (7.00 → 8.00)",
			}).Error
		}
		if att, okA := seededExtAttempts["MATH-GK:student17@test.com"]; okA {
			ensureDemoAppeal(db, Appeal{
				ExamID:       mathExam.ID,
				SubmissionID: att.ID,
				StudentID:    users["student17@test.com"].ID,
				TeacherID:    primaryTeacher.ID,
				Title:        "Xin phúc khảo câu 6 (Đồ thị phẳng K5)",
				Content:      "Mong thầy kiểm tra lại câu 6 trong bài thi MATH-GK giúp em với ạ.",
				Status:       AppealStatusPending,
			})
		}
	}
	if engExam, ok := seededExams["ENG-DONE"]; ok {
		if att, okA := seededExtAttempts["ENG-DONE:student6@test.com"]; okA {
			reply := "Question 3 is multiple-select graded All-or-Nothing (A, B, D). Missing D results in 0 points; keeping score at 8.00/10."
			tResp := now.Add(-10 * time.Hour)
			ensureDemoAppeal(db, Appeal{
				ExamID:          engExam.ID,
				SubmissionID:    att.ID,
				StudentID:       users["student6@test.com"].ID,
				TeacherID:       teacher7.ID,
				Title:           "Appeal Question 3 (Multi-select All-or-Nothing)",
				Content:         "I selected A and B on Question 3 and missed option D. Could you confirm if partial credit applies?",
				Status:          AppealStatusRejected,
				TeacherResponse: &reply,
				RespondedAt:     &tResp,
			})
		}
		if att, okA := seededExtAttempts["ENG-DONE:student19@test.com"]; okA {
			ensureDemoAppeal(db, Appeal{
				ExamID:       engExam.ID,
				SubmissionID: att.ID,
				StudentID:    users["student19@test.com"].ID,
				TeacherID:    teacher7.ID,
				Title:        "Xin xem lại câu 4 (Sơ đồ OSI Layer 4)",
				Content:      "Em nhìn nhầm Layer 4 trên màn hình nhỏ trước khi bấm phóng to ảnh, nhờ thầy xem lại bài giúp em ạ.",
				Status:       AppealStatusPending,
			})
		}
		if att, okA := seededExtAttempts["ENG-DONE:student17@test.com"]; okA {
			reply := "Thầy đã kiểm tra kỹ log phòng thi và điều chỉnh điểm thưởng chuyên cần theo quy chế môn học (8.00 → 8.50)."
			tResp := now.Add(-8 * time.Hour)
			ensureDemoAppeal(db, Appeal{
				ExamID:          engExam.ID,
				SubmissionID:    att.ID,
				StudentID:       users["student17@test.com"].ID,
				TeacherID:       teacher7.ID,
				Title:           "Xác nhận sự cố mạng nhẹ ở câu 2 (ENG-DONE)",
				Content:         "Trong lúc làm câu 2 mạng trường bị chập chờn 5 giây, mong thầy kiểm tra giúp em lịch sử lưu đáp án ạ.",
				Status:          AppealStatusResolved,
				TeacherResponse: &reply,
				OldScore:        floatPtr(8.0),
				NewScore:        floatPtr(8.5),
				RespondedAt:     &tResp,
			})
			_ = db.Model(&ExamAttempt{}).Where("id = ?", att.ID).Updates(map[string]interface{}{
				"score":        8.5,
				"teacher_note": "Đã phúc khảo & điều chỉnh điểm (8.00 → 8.50)",
			}).Error
		}
	}

	// 7. Add 58 rich multi-type Question Bank items -> 115 total (GV1 has 65 items = 4 pages!).
	// Covers single, multiple, true_false, image, audio, explanations, and >=3 Easy/Medium/Hard per core subject!
	richBankItems := []QuestionBankItem{
		// --- GV1: Mạng máy tính (fill to >=3 Easy, >=3 Medium, >=3 Hard + image + audio + multiple + true_false) ---
		{
			TeacherID: primaryTeacher.ID, Category: "Mạng máy tính", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Giao thức TCP đảm bảo thứ tự gói tin và truyền lại gói tin bị mất.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "TCP sử dụng số thứ tự (Sequence Number), ACK và cơ chế truyền lại (Retransmission) để đảm bảo tin cậy.",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Mạng máy tính", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Quan sát sơ đồ mô hình OSI, đơn vị dữ liệu (PDU) ở Tầng 2 (Data Link) gọi là gì?",
			OptionA:      "Frame", OptionB: "Packet", OptionC: "Segment", OptionD: "Bit", CorrectOption: "A",
			Explanation: "Tầng 2 (Data Link) đóng gói dữ liệu thành Frame gắn địa chỉ MAC nguồn/đích.",
			MediaURL:    "/brand/q-osi-diagram.png", MediaType: MediaTypeImage,
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Mạng máy tính", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các giao thức hoạt động ở Tầng Ứng dụng (Layer 7) của mô hình OSI:",
			OptionA:      "HTTP / HTTPS", OptionB: "DNS", OptionC: "ARP", OptionD: "SMTP", CorrectOption: "A,B,D",
			Explanation: "HTTP, DNS và SMTP là giao thức tầng Ứng dụng; ARP hoạt động giữa tầng 2 và tầng 3.",
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Mạng máy tính", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeSingle,
			Prompt:       "[Audio mẫu] Nghe tín hiệu thử nghiệm và chọn giao thức dùng để tự động cấp phát địa chỉ IP trong mạng LAN:",
			OptionA:      "DHCP", OptionB: "FTP", OptionC: "Telnet", OptionD: "SNMP", CorrectOption: "A",
			Explanation: "DHCP (Dynamic Host Configuration Protocol) cấp phát tự động IP, Subnet Mask, Gateway và DNS.",
			MediaURL:    "/brand/q-listening-sample.wav", MediaType: MediaTypeAudio,
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Mạng máy tính", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các dải địa chỉ IPv4 dành riêng cho mạng nội bộ (Private IP theo RFC 1918):",
			OptionA:      "10.0.0.0/8", OptionB: "172.16.0.0/12", OptionC: "192.168.0.0/16", OptionD: "8.8.8.0/24", CorrectOption: "A,B,C",
			Explanation: "RFC 1918 quy định 3 dải Private IP: 10.0.0.0/8, 172.16.0.0/12 và 192.168.0.0/16. 8.8.8.0/24 là Public IP của Google.",
			Points:      2.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Mạng máy tính", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Theo sơ đồ OSI, quá trình bắt tay 3 bước SYN → SYN-ACK → ACK diễn ra tại tầng nào?",
			OptionA:      "Tầng 2 — Data Link", OptionB: "Tầng 3 — Network", OptionC: "Tầng 4 — Transport", OptionD: "Tầng 7 — Application", CorrectOption: "C",
			Explanation: "Bắt tay 3 bước của giao thức TCP thuộc Tầng 4 (Transport Layer).",
			MediaURL:    "/brand/q-osi-diagram.png", MediaType: MediaTypeImage,
			Points:      2.0,
		},

		// --- GV1: Lập trình Web (fill to >=3 Easy, >=3 Medium, >=3 Hard + multi + T/F) ---
		{
			TeacherID: primaryTeacher.ID, Category: "Lập trình Web", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Mã trạng thái HTTP 204 No Content báo hiệu yêu cầu thành công nhưng không trả về phần thân (body).",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "HTTP 204 thường dùng sau thao tác DELETE hoặc cập nhật mà client không cần tải lại nội dung.",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Lập trình Web", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Thuộc tính nào trên thẻ <input> giúp giới hạn loại tệp người dùng được chọn khi upload?",
			OptionA:      "accept", OptionB: "allow-file", OptionC: "mime-only", OptionD: "filetype", CorrectOption: "A",
			Explanation: "Thuộc tính `accept` gợi ý bộ lọc định dạng tệp trên hộp thoại chọn file của hệ điều hành (vẫn cần kiểm tra ở server).",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Lập trình Web", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các phương thức HTTP an toàn (Safe — không làm thay đổi trạng thái tài nguyên trên server):",
			OptionA:      "GET", OptionB: "HEAD", OptionC: "OPTIONS", OptionD: "DELETE", CorrectOption: "A,B,C",
			Explanation: "GET, HEAD và OPTIONS chỉ dùng để đọc/tra cứu nên là Safe methods; DELETE xóa tài nguyên.",
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Lập trình Web", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Gửi tệp multipart/form-data bằng Axios cần trình duyệt tự gắn boundary thay vì gán cứng `Content-Type: application/json`.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation:   "Đúng. Nếu giữ `application/json` hoặc thiếu boundary trong `multipart/form-data`, server không thể tách được tệp upload.",
			Points:        1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Lập trình Web", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các cờ bảo mật nên bật cho Cookie chứa phiên đăng nhập quan trọng:",
			OptionA:      "HttpOnly", OptionB: "Secure", OptionC: "SameSite=Lax hoặc Strict", OptionD: "WorldReadable", CorrectOption: "A,B,C",
			Explanation: "HttpOnly chặn JavaScript đọc cookie (giảm XSS), Secure chỉ gửi qua HTTPS, SameSite chống CSRF.",
			Points:      2.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Lập trình Web", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Header HTTP nào cho phép trình phát <audio>/<video> tua (seek) giữa chừng mà không cần tải toàn bộ tệp?",
			OptionA:      "Range / Accept-Ranges: bytes (HTTP 206 Partial Content)", OptionB: "Content-Language", OptionC: "X-Powered-By", OptionD: "Referer", CorrectOption: "A",
			Explanation: "HTTP Range Requests (206 Partial Content) cho phép phát và tua từng đoạn byte trên trình duyệt.",
			Points:      2.0,
		},

		// --- GV1: Cơ sở dữ liệu (fill to >=3 Easy, >=3 Medium, >=3 Hard + multi + T/F) ---
		{
			TeacherID: primaryTeacher.ID, Category: "Cơ sở dữ liệu", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Mệnh đề UNIQUE cho phép các dòng khác nhau có giá trị trùng nhau trên cột đó.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "B",
			Explanation: "Sai. Ràng buộc UNIQUE cấm hai bản ghi có cùng giá trị không rỗng trên cột (hoặc tổ hợp cột) đó.",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cơ sở dữ liệu", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Câu lệnh SQL nào dùng để đếm tổng số dòng trong bảng `users`?",
			OptionA:      "SELECT COUNT(*) FROM users;", OptionB: "SELECT SUM(*) FROM users;", OptionC: "SELECT SIZE(users);", OptionD: "SELECT LEN(*) FROM users;", CorrectOption: "A",
			Explanation: "COUNT(*) đếm toàn bộ số bản ghi thỏa mãn điều kiện truy vấn.",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cơ sở dữ liệu", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các tính chất nằm trong bộ nguyên tắc ACID của giao dịch CSDL:",
			OptionA:      "Atomicity (Nguyên tử)", OptionB: "Consistency (Nhất quán)", OptionC: "Isolation (Cô lập)", OptionD: "Availability (Sẵn sàng mọi lúc)", CorrectOption: "A,B,C",
			Explanation: "ACID gồm Atomicity, Consistency, Isolation, Durability. Availability thuộc định lý CAP.",
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cơ sở dữ liệu", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các nguyên nhân có thể làm truy vấn SQL không tận dụng được B-Tree Index trên cột `email`:",
			OptionA:      "Viết `WHERE LOWER(email) = ...` khi chưa có functional index", OptionB: "Dùng `LIKE '%@test.com'` bắt đầu bằng ký tự đại diện `%`", OptionC: "Dùng `WHERE email = 'a@b.com'` khớp chính xác", OptionD: "Ép kiểu cột khác loại dữ liệu trong điều kiện so sánh", CorrectOption: "A,B,D",
			Explanation: "Bọc hàm quanh cột, wildcard đầu chuỗi `%...` và ép kiểu cột khiến B-Tree thông thường không tìm kiếm trực tiếp được.",
			Points:      2.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cơ sở dữ liệu", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Mức cô lập `READ COMMITTED` là mức cô lập mặc định của PostgreSQL.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. PostgreSQL sử dụng READ COMMITTED làm mức cô lập mặc định và cung cấp REPEATABLE READ / SERIALIZABLE khi cần.",
			Points:      2.0,
		},

		// --- GV1: Cấu trúc dữ liệu (fill to >=3 Easy, >=3 Medium, >=3 Hard + multi + T/F) ---
		{
			TeacherID: primaryTeacher.ID, Category: "Cấu trúc dữ liệu", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Duyệt cây tìm kiếm nhị phân (BST) theo thứ tự giữa (In-order) cho ra dãy khóa tăng dần.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. Quy tắc Trái → Gốc → Phải trên BST luôn duyệt các phần tử theo thứ tự không giảm.",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cấu trúc dữ liệu", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các thuật toán sắp xếp có độ phức tạp trường hợp xấu nhất là O(n log n):",
			OptionA:      "Merge Sort", OptionB: "Heap Sort", OptionC: "Quick Sort (chọn pivot cố định đầu mảng)", OptionD: "Bubble Sort", CorrectOption: "A,B",
			Explanation: "Merge Sort và Heap Sort luôn đảm bảo O(n log n) ở mọi trường hợp; Quick Sort xấu nhất O(n^2) khi mảng đã sắp xếp.",
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cấu trúc dữ liệu", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các cấu trúc dữ liệu cây tự cân bằng (Self-Balancing BST):",
			OptionA:      "AVL Tree", OptionB: "Red-Black Tree", OptionC: "B-Tree", OptionD: "Singly Linked List", CorrectOption: "A,B,C",
			Explanation: "AVL, Red-Black Tree và B-Tree đều tự cân bằng chiều cao O(log n) sau thao tác chèn/xóa.",
			Points:      2.0,
		},

		// --- GV1: Toán rời rạc (brand new category with 3 Easy + 3 Medium + 3 Hard!) ---
		{
			TeacherID: primaryTeacher.ID, Category: "Toán rời rạc", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Mệnh đề kéo theo P → Q chỉ nhận giá trị SAI khi nào?",
			OptionA:      "P đúng và Q sai", OptionB: "P sai và Q đúng", OptionC: "P sai và Q sai", OptionD: "P đúng và Q đúng", CorrectOption: "A",
			Explanation: "Theo bảng chân trị, P → Q chỉ sai duy nhất ở trường hợp tiền đề P đúng nhưng kết luận Q sai.",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Toán rời rạc", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Tổng bậc của tất cả các đỉnh trong một đồ thị vô hướng luôn là một số chẵn.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Theo bổ đề Bắt tay (Handshaking Lemma): ∑deg(v) = 2|E|, luôn chia hết cho 2.",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Toán rời rạc", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Có bao nhiêu hoán vị của 4 phần tử khác nhau?",
			OptionA:      "12", OptionB: "16", OptionC: "24", OptionD: "64", CorrectOption: "C",
			Explanation: "Số hoán vị của n phần tử khác nhau là n! = 4! = 24.",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Toán rời rạc", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các thuật toán dùng để tìm Cây khung nhỏ nhất (MST) của đồ thị vô hướng liên thông có trọng số:",
			OptionA:      "Kruskal", OptionB: "Prim", OptionC: "Bellman-Ford", OptionD: "Binary Search", CorrectOption: "A,B",
			Explanation: "Kruskal và Prim tìm cây khung nhỏ nhất (MST); Bellman-Ford tìm đường đi ngắn nhất từ một đỉnh nguồn.",
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Toán rời rạc", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Nguyên lý Dirichlet (Pigeonhole Principle) khẳng định: đặt 13 chim bồ câu vào 12 chuồng thì chắc chắn có ít nhất một chuồng chứa tối thiểu bao nhiêu con?",
			OptionA:      "1", OptionB: "2", OptionC: "3", OptionD: "12", CorrectOption: "B",
			Explanation: "Với ⌈13/12⌉ = 2, chắc chắn tồn tại ít nhất một chuồng chứa từ 2 con trở lên.",
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Toán rời rạc", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Một ánh xạ vừa đơn ánh (Injective) vừa toàn ánh (Surjective) gọi là song ánh (Bijective).",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. Song ánh thiết lập tương ứng 1-1 và luôn có ánh xạ ngược.",
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Toán rời rạc", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Với đồ thị phẳng liên thông có V đỉnh, E cạnh và F miền (kể cả miền ngoài), công thức Euler nào đúng?",
			OptionA:      "V - E + F = 2", OptionB: "V + E + F = 2", OptionC: "V - E - F = 0", OptionD: "V × E = F", CorrectOption: "A",
			Explanation: "Công thức đa diện/đồ thị phẳng của Euler: V - E + F = 2.",
			Points:      2.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Toán rời rạc", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các cặp tính chất xác định một Quan hệ thứ tự bộ phận (Partial Order):",
			OptionA:      "Phản xạ (Reflexive)", OptionB: "Phản đối xứng (Antisymmetric)", OptionC: "Bắc cầu (Transitive)", OptionD: "Đối xứng (Symmetric)", CorrectOption: "A,B,C",
			Explanation: "Quan hệ thứ tự bộ phận gồm 3 tính chất: Phản xạ, Phản đối xứng và Bắc cầu (ví dụ quan hệ ≤ hoặc ⊆).",
			Points:      2.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Toán rời rạc", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Số cách chọn 3 sinh viên từ nhóm 10 sinh viên không xét thứ tự là bao nhiêu?",
			OptionA:      "30", OptionB: "120", OptionC: "720", OptionD: "1000", CorrectOption: "B",
			Explanation: "Tổ hợp chập 3 của 10: C(10, 3) = (10 × 9 × 8) / (3 × 2 × 1) = 120.",
			Points:      2.0,
		},

		// --- GV1: Hệ điều hành & An toàn thông tin & Trí tuệ nhân tạo (+9 items to round out matrix) ---
		{
			TeacherID: primaryTeacher.ID, Category: "Hệ điều hành", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các điều kiện cần (Coffman) để xảy ra bế tắc (Deadlock):",
			OptionA:      "Loại trừ tương hỗ (Mutual Exclusion)", OptionB: "Giữ và chờ (Hold and Wait)", OptionC: "Không trưng dụng (No Preemption)", OptionD: "Chờ vòng tròn (Circular Wait)", CorrectOption: "A,B,C,D",
			Explanation: "Cả 4 điều kiện Coffman phải đồng thời xảy ra mới phát sinh Deadlock.",
			Points:      2.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Hệ điều hành", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Bộ nhớ ảo (Virtual Memory) cho phép tiến trình chạy ngay cả khi kích thước tiến trình lớn hơn RAM vật lý trống.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. Nhờ phân trang theo nhu cầu (Demand Paging), chỉ các trang đang cần dùng mới phải nạp vào RAM.",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "An toàn thông tin", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Hàm băm mật khẩu như bcrypt tự động tạo salt ngẫu nhiên để chống bảng cầu vồng (Rainbow Table).",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. Mỗi lần băm bcrypt sinh salt ngẫu nhiên và tích hợp sẵn hệ số độ khó (cost factor).",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "An toàn thông tin", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các rủi ro nằm trong OWASP Top 10 ứng dụng Web:",
			OptionA:      "Broken Access Control (IDOR / Vượt quyền)", OptionB: "Injection (SQLi / Command Injection)", OptionC: "Cryptographic Failures", OptionD: "Dark Mode Theme Switching", CorrectOption: "A,B,C",
			Explanation: "Broken Access Control, Injection và Cryptographic Failures đều thuộc nhóm lỗ hổng trọng yếu của OWASP Top 10.",
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "An toàn thông tin", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Khi kiểm tra tệp upload từ người dùng, tại sao chỉ kiểm tra đuôi tệp (.png, .pdf) là chưa đủ?",
			OptionA:      "Kẻ tấn công có thể đổi đuôi tệp độc hại thành .png; cần đọc Magic Bytes thực tế của nội dung tệp", OptionB: "Hệ điều hành không đọc được đuôi tệp dài 3 ký tự", OptionC: "Trình duyệt tự động xóa đuôi tệp", OptionD: "Đuôi tệp làm tăng dung lượng gấp đôi", CorrectOption: "A",
			Explanation: "Kiểm tra Magic Bytes đầu tệp (như %PDF, 89 50 4E 47) kết hợp đổi tên ngẫu nhiên chống giả mạo định dạng và Path Traversal.",
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Kỹ thuật phần mềm", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các nguyên lý thuộc bộ SOLID trong thiết kế hướng đối tượng:",
			OptionA:      "Single Responsibility Principle", OptionB: "Open/Closed Principle", OptionC: "Dependency Inversion Principle", OptionD: "Single File Monolith Principle", CorrectOption: "A,B,C",
			Explanation: "SOLID gồm SRP, OCP, LSP, ISP và DIP.",
			Points:      2.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Trí tuệ nhân tạo", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Overfitting xảy ra khi mô hình đạt độ chính xác rất cao trên tập huấn luyện nhưng kém trên dữ liệu mới.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. Mô hình học thuộc lòng cả nhiễu trong tập train nên khả năng tổng quát hóa (generalization) thấp.",
			Points:      1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Trí tuệ nhân tạo", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các kỹ thuật giúp giảm Overfitting trong mạng nơ-ron sâu:",
			OptionA:      "Dropout", OptionB: "Data Augmentation", OptionC: "Early Stopping", OptionD: "Lặp lại đúng 1 mẫu dữ liệu 1000 lần", CorrectOption: "A,B,C",
			Explanation: "Dropout, tăng cường dữ liệu (Data Augmentation) và dừng sớm (Early Stopping) đều giúp hạn chế học vẹt.",
			Points:      1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Lập trình Web", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeSingle,
			Prompt:       "[Audio mẫu] Nghe đoạn tín hiệu kiểm thử và cho biết chuẩn dữ liệu nào phổ biến nhất trong REST API hiện đại?",
			OptionA:      "JSON", OptionB: "BMP", OptionC: "MIDI", OptionD: "WAV", CorrectOption: "A",
			Explanation: "JSON gọn nhẹ, dễ đọc với cả người và máy, được hỗ trợ trực tiếp trên JavaScript và mọi ngôn ngữ backend.",
			MediaURL:    "/brand/q-listening-sample.wav", MediaType: MediaTypeAudio,
			Points:      1.0,
		},

		// --- GV2, GV3, GV4, GV5: add multi-type & media items for every teacher ---
		{
			TeacherID: teacher2.ID, Category: "An toàn thông tin", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các thuật toán băm mật khẩu chuyên dụng có cơ chế làm chậm brute-force:",
			OptionA:      "bcrypt", OptionB: "Argon2id", OptionC: "MD5 không salt", OptionD: "scrypt", CorrectOption: "A,B,D",
			Explanation: "bcrypt, Argon2id và scrypt là hàm dẫn xuất khóa chống brute-force; MD5 quá nhanh và không còn an toàn cho mật khẩu.",
			Points:      1.5,
		},
		{
			TeacherID: teacher2.ID, Category: "An toàn thông tin", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Nguyên tắc đặc quyền tối thiểu (Principle of Least Privilege) yêu cầu chỉ cấp đúng quyền cần thiết cho từng vai trò.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. Giới hạn quyền giúp giảm thiểu phạm vi ảnh hưởng khi một tài khoản bị lộ.",
			Points:      1.0,
		},
		{
			TeacherID: teacher3.ID, Category: "Trí tuệ nhân tạo", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các độ đo phù hợp khi đánh giá bài toán phân loại dữ liệu mất cân bằng (Imbalanced Dataset):",
			OptionA:      "F1-Score", OptionB: "Precision & Recall", OptionC: "PR-AUC (Area Under Precision-Recall Curve)", OptionD: "Chỉ nhìn mỗi Accuracy thuần", CorrectOption: "A,B,C",
			Explanation: "Trên tập dữ liệu lệch lớp (ví dụ 99% âm tính), Accuracy dễ gây ảo giác tốt; cần dùng Precision, Recall, F1 và PR-AUC.",
			Points:      1.5,
		},
		{
			TeacherID: teacher3.ID, Category: "Khoa học dữ liệu", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Trung vị (Median) ít bị ảnh hưởng bởi giá trị ngoại lai (Outlier) hơn trung bình cộng (Mean).",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. Median chỉ phụ thuộc vào vị trí giữa của dãy đã sắp xếp.",
			Points:      1.0,
		},
		{
			TeacherID: teacher4.ID, Category: "DevOps & Cloud", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các lợi ích chính của Multi-stage Docker Build:",
			OptionA:      "Giảm mạnh kích thước image production cuối cùng", OptionB: "Loại bỏ công cụ biên dịch (compiler) khỏi runtime container để giảm bề mặt tấn công", OptionC: "Tự động tăng băng thông mạng Internet lên 10 lần", OptionD: "Tách biệt rõ bước build và bước chạy ứng dụng", CorrectOption: "A,B,D",
			Explanation: "Multi-stage build chỉ copy binary/static dist sang ảnh runtime tối giản (như Alpine/Nginx).",
			Points:      1.5,
		},
		{
			TeacherID: teacher4.ID, Category: "Kỹ thuật phần mềm", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Semantic Versioning (SemVer) tuân theo định dạng MAJOR.MINOR.PATCH.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. MAJOR cho thay đổi breaking, MINOR cho tính năng mới tương thích ngược, PATCH cho sửa lỗi.",
			Points:      1.0,
		},
		{
			TeacherID: teacher5.ID, Category: "Mạng máy tính", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Quan sát sơ đồ OSI đính kèm, giao thức nào đóng gói dữ liệu thành Packet tại Tầng 3?",
			OptionA:      "IP (IPv4/IPv6)", OptionB: "Ethernet", OptionC: "UDP", OptionD: "TLS", CorrectOption: "A",
			Explanation: "Tầng 3 (Network) sử dụng giao thức IP và đơn vị dữ liệu Packet.",
			MediaURL:    "/brand/q-osi-diagram.png", MediaType: MediaTypeImage,
			Points:      1.5,
		},
		{
			TeacherID: teacher5.ID, Category: "Hệ điều hành", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Lập lịch CPU theo thuật toán Round-Robin sử dụng một khoảng thời gian lượng tử (time quantum) cố định.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. Round-Robin xoay vòng cấp phát time quantum công bằng cho mọi tiến trình trong hàng đợi sẵn sàng.",
			Points:      1.0,
		},

		// --- GV6 (Business Analytics): 6 bank items ---
		{
			TeacherID: teacher6.ID, Category: "Phân tích kinh doanh", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Chỉ số GMV (Gross Merchandise Value) trong sàn thương mại điện tử phản ánh điều gì?",
			OptionA:      "Tổng giá trị hàng hóa giao dịch qua sàn trong một kỳ nhất định", OptionB: "Lợi nhuận sau thuế của nhân viên", OptionC: "Số lượng máy chủ đang chạy", OptionD: "Tốc độ tải trang web", CorrectOption: "A",
			Explanation: "GMV đo tổng quy mô giá trị giao dịch hàng hóa trước khi khấu trừ phí/chiết khấu.",
			Points:      1.0,
		},
		{
			TeacherID: teacher6.ID, Category: "Phân tích kinh doanh", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "Đúng hay Sai: Tỷ lệ rời bỏ (Churn Rate) càng thấp chứng tỏ khả năng giữ chân khách hàng càng tốt.",
			OptionA:      "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation: "Đúng. Churn Rate là tỷ lệ khách hàng ngừng sử dụng dịch vụ trong kỳ.",
			Points:      1.0,
		},
		{
			TeacherID: teacher6.ID, Category: "Phân tích kinh doanh", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các thành phần cấu thành mô hình phân khúc khách hàng RFM:",
			OptionA:      "Recency (Mức độ mua gần đây)", OptionB: "Frequency (Tần suất mua hàng)", OptionC: "Monetary (Giá trị chi tiêu)", OptionD: "Resolution (Độ phân giải màn hình)", CorrectOption: "A,B,C",
			Explanation: "RFM chấm điểm khách hàng dựa trên Recency, Frequency và Monetary value.",
			Points:      1.5,
		},
		{
			TeacherID: teacher6.ID, Category: "Phân tích kinh doanh", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Biểu đồ nào phù hợp nhất để theo dõi xu hướng doanh thu theo từng tháng trong 2 năm?",
			OptionA:      "Biểu đồ đường (Line Chart)", OptionB: "Biểu đồ tròn (Pie Chart)", OptionC: "Biểu đồ mạng nhện", OptionD: "Sơ đồ Gantt", CorrectOption: "A",
			Explanation: "Line Chart thể hiện rõ biến động chuỗi thời gian và tính mùa vụ.",
			Points:      1.5,
		},
		{
			TeacherID: teacher6.ID, Category: "Phân tích kinh doanh", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Trong phân tích A/B Testing, giá trị p-value < 0.05 thường cho phép kết luận điều gì?",
			OptionA:      "Có bằng chứng thống kê bác bỏ giả thuyết không (H0) ở mức ý nghĩa 5%", OptionB: "Chắc chắn 100% doanh thu sẽ tăng gấp 10 lần", OptionC: "Thử nghiệm bị lỗi dữ liệu và phải xóa ngay", OptionD: "Hai phiên bản hoàn toàn giống nhau", CorrectOption: "A",
			Explanation: "p-value < alpha (0.05) cho thấy sự khác biệt quan sát được khó xảy ra chỉ do ngẫu nhiên.",
			Points:      2.0,
		},
		{
			TeacherID: teacher6.ID, Category: "Phân tích kinh doanh", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Chọn TẤT CẢ các nguồn sai lệch thường gặp khi phân tích dữ liệu kinh doanh:",
			OptionA:      "Survivorship Bias (Thiên kiến kẻ sống sót)", OptionB: "Selection Bias (Thiên kiến chọn mẫu)", OptionC: "Simpson's Paradox", OptionD: "UTF-8 BOM Encoding", CorrectOption: "A,B,C",
			Explanation: "Survivorship Bias, Selection Bias và Simpson's Paradox có thể dẫn đến quyết định kinh doanh sai nếu không kiểm soát.",
			Points:      2.0,
		},

		// --- GV7 (IT English & Listening): 6 bank items (with image & audio!) ---
		{
			TeacherID: teacher7.ID, Category: "Tiếng Anh CNTT", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeSingle,
			Prompt:       "[Listening] Listen to the sample chime and choose the synonym of 'Deprecated' in software documentation:",
			OptionA:      "Discouraged and scheduled for future removal", OptionB: "Newly released flagship feature", OptionC: "Hardware accelerated", OptionD: "Encrypted with TLS", CorrectOption: "A",
			Explanation: "'Deprecated' warns developers to migrate away because an API will be removed in a future version.",
			MediaURL:    "/brand/q-listening-sample.wav", MediaType: MediaTypeAudio,
			Points:      1.0,
		},
		{
			TeacherID: teacher7.ID, Category: "Tiếng Anh CNTT", Difficulty: DifficultyEasy,
			QuestionType: QuestionTypeTrueFalse,
			Prompt:       "True or False: 'Open-source software' makes its source code publicly inspectable under an approved license.",
			OptionA:      "True", OptionB: "False", CorrectOption: "A",
			Explanation: "True. Open-source licenses (MIT, Apache-2.0, GPL) allow inspection, modification, and redistribution.",
			Points:      1.0,
		},
		{
			TeacherID: teacher7.ID, Category: "Tiếng Anh CNTT", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Select ALL English terms directly related to software debugging and observability:",
			OptionA:      "Stack Trace", OptionB: "Structured Logging", OptionC: "Distributed Tracing (Trace ID)", OptionD: "Font Kerning", CorrectOption: "A,B,C",
			Explanation: "Stack traces, structured logs, and trace IDs are core observability tools for diagnosing errors.",
			Points:      1.5,
		},
		{
			TeacherID: teacher7.ID, Category: "Tiếng Anh CNTT", Difficulty: DifficultyMedium,
			QuestionType: QuestionTypeSingle,
			Prompt:       "Look at the OSI diagram attached. Which English phrase matches Layer 1?",
			OptionA:      "Physical Layer", OptionB: "Application Layer", OptionC: "Session Layer", OptionD: "Transport Layer", CorrectOption: "A",
			Explanation: "Layer 1 is the Physical Layer handling electrical/optical signaling and cables.",
			MediaURL:    "/brand/q-osi-diagram.png", MediaType: MediaTypeImage,
			Points:      1.5,
		},
		{
			TeacherID: teacher7.ID, Category: "Tiếng Anh CNTT", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeSingle,
			Prompt:       "What does 'Graceful Shutdown' mean for a backend HTTP server?",
			OptionA:      "Stop accepting new connections and wait for in-flight requests to complete cleanly before exiting", OptionB: "Force-kill the process immediately with SIGKILL", OptionC: "Delete all database tables before rebooting", OptionD: "Disable TLS encryption during restarts", CorrectOption: "A",
			Explanation: "Graceful shutdown prevents dropped student submissions or corrupted writes during rolling deployments.",
			Points:      2.0,
		},
		{
			TeacherID: teacher7.ID, Category: "Tiếng Anh CNTT", Difficulty: DifficultyHard,
			QuestionType: QuestionTypeMultiple,
			Prompt:       "Select ALL phrases accurately describing 'Zero-Downtime Deployment':",
			OptionA:      "Users experience uninterrupted service during version upgrades", OptionB: "Often implemented via Rolling Updates or Blue-Green switching", OptionC: "Requires shutting down the server for 4 hours overnight", OptionD: "Relies on health-check probes before shifting traffic", CorrectOption: "A,B,D",
			Explanation: "Zero-downtime releases verify health probes and shift traffic smoothly without service outages.",
			Points:      2.0,
		},
	}

	for _, item := range richBankItems {
		ensureQuestionBankItem(db, item)
	}

	// 8. Seed initial Notifications (16 items — unread & read) so the Notification Bell is alive out of the box!
	webClsID := classrooms["WEB2026"].ID
	mathClsID := classrooms["MATH2026"].ID
	seClsID := classrooms["SE2026"].ID
	netExamID := seededExams["NET-DONE"].ID
	dsaExamID := seededExams["DSA-CK"].ID
	mathExamID := seededExams["MATH-GK"].ID

	notifSpecs := []struct {
		email     string
		title     string
		message   string
		targetURL string
		isRead    bool
		ago       time.Duration
	}{
		{adminEmail, "Đơn phúc khảo mới từ Trần Thu Hà", "Sinh viên gửi đơn phúc khảo bài thi NET-DONE (Câu 3 TCP).", fmt.Sprintf("/teacher/exams/%d?tab=appeals", netExamID), false, 20 * time.Minute},
		{adminEmail, "Đơn phúc khảo mới từ Bùi Gia Huy", "Sinh viên đề nghị kiểm tra lại Câu 4 & Câu 7 bài thi DSA-CK.", fmt.Sprintf("/teacher/exams/%d?tab=appeals", dsaExamID), false, 45 * time.Minute},
		{adminEmail, "Đơn phúc khảo mới từ Nguyễn Hải Yến", "Sinh viên gửi đơn phúc khảo Câu 6 bài thi MATH-GK.", fmt.Sprintf("/teacher/exams/%d?tab=appeals", mathExamID), false, 90 * time.Minute},
		{adminEmail, "4 yêu cầu tham gia lớp chờ duyệt", "Lớp Tài năng HONOR2026 đang có 4 sinh viên chờ phê duyệt danh sách.", fmt.Sprintf("/classes/%d?tab=members", classrooms["HONOR2026"].ID), false, 2 * time.Hour},
		{adminEmail, "Phát hiện 2 câu hỏi tỷ lệ đúng < 30%", "Bài thi MATH-GK có 2 câu khó cần rà soát trong mục Phân tích câu hỏi (Item Analysis).", fmt.Sprintf("/teacher/exams/%d/results", mathExamID), true, 12 * time.Hour},
		{adminEmail, "Hoàn tất ca thi cuối kỳ DSA-CK", "12 sinh viên lớp DSA2026 đã hoàn thành nộp bài và có sổ điểm tổng hợp.", fmt.Sprintf("/teacher/exams/%d/results", dsaExamID), true, 36 * time.Hour},

		{"student@test.com", "Tài liệu PDF mới trong lớp WEB2026", "GV Nguyễn Minh Tuấn đã đính kèm đề cương ôn tập WEB2026 & OSI (PDF).", fmt.Sprintf("/classes/%d", webClsID), false, 30 * time.Minute},
		{"student@test.com", "Đề công khai mới: MIX-PUBLIC", "Ca thi tổng hợp v1.6.0 (nhiều đáp án, Đúng/Sai, ảnh & audio) đang mở.", "/student", false, 2 * time.Hour},
		{"student@test.com", "Đã mở đáp án & Giải thích bài MATH-GK", "Ca thi MATH-GK đã kết thúc. Bạn có thể xem lại đáp án chuẩn và lời giải chi tiết.", "/student/history", false, 5 * time.Hour},
		{"student@test.com", "Mật khẩu phòng thi WEB-PASS", "Thông báo lớp WEB2026: mật khẩu phòng thi ca thực hành là CMC2026.", fmt.Sprintf("/classes/%d", webClsID), true, 6 * time.Hour},
		{"student@test.com", "Công bố điểm cuối kỳ DSA-CK", "Điểm của bạn: 9.00/10.00 (Xếp loại A+). Xem chi tiết tại Bảng điểm & GPA.", "/student/grades", true, 48 * time.Hour},

		{"student2@test.com", "Phúc khảo MATH-GK đã được chấp thuận", "Giảng viên đã điều chỉnh điểm MATH-GK của bạn từ 7.00 → 8.00.", "/student/history", false, 12 * time.Hour},
		{"student2@test.com", "Phúc khảo NET-DONE đã có kết quả", "Giảng viên Nguyễn Minh Tuấn đã phản hồi đơn phúc khảo của bạn.", "/student/history", true, 24 * time.Hour},
		{"student2@test.com", "Lịch thi sắp tới: DB-CK", "Đề cuối kỳ Cơ sở dữ liệu & SQL sẽ mở sau 2 ngày nữa.", "/schedule", false, 8 * time.Hour},

		{"student7@test.com", "Yêu cầu vào lớp SE2026 đang chờ duyệt", "Giảng viên Trần Quốc Khánh sẽ sớm xem xét yêu cầu tham gia lớp SE2026 của bạn.", fmt.Sprintf("/classes/%d", seClsID), false, 3 * time.Hour},
		{"student11@test.com", "Phản hồi tạm cho đơn phúc khảo MATH-GK", "Giảng viên đã phản hồi trao đổi đơn phúc khảo Câu 4 của bạn.", fmt.Sprintf("/classes/%d", mathClsID), false, 6 * time.Hour},
	}
	for _, ns := range notifSpecs {
		if u, ok := users[ns.email]; ok {
			ensureDemoNotification(db, Notification{
				UserID:    u.ID,
				Title:     ns.title,
				Message:   ns.message,
				TargetURL: ns.targetURL,
				IsRead:    ns.isRead,
				CreatedAt: now.Add(-ns.ago),
			})
		}
	}

	// 9. Seed 26 realistic Audit Logs (22 for GV1 -> 2 FULL PAGES on Audit Logs!)
	auditSpecs := []struct {
		actorEmail string
		action     string
		targetID   uint
		details    string
		ago        time.Duration
	}{
		{adminEmail, "CREATE_EXAM", seededExams["WEB-GK"].ID, "Tạo đề thi WEB-GK (Lập trình Web giữa kỳ, 30 phút)", 72 * time.Hour},
		{adminEmail, "ADD_QUESTIONS", seededExams["WEB-GK"].ID, "Thêm 8 câu hỏi đủ dạng (1 ĐA, nhiều ĐA, Đúng/Sai, ảnh OSI, audio mẫu) vào WEB-GK", 71 * time.Hour},
		{adminEmail, "PUBLISH_EXAM", seededExams["WEB-GK"].ID, "Xuất bản ca thi WEB-GK cho lớp WEB2026", 70 * time.Hour},
		{adminEmail, "CREATE_EXAM", seededExams["WEB-FIXED"].ID, "Tạo đề thi WEB-FIXED (tắt đảo thứ tự câu hỏi)", 68 * time.Hour},
		{adminEmail, "PUBLISH_EXAM", seededExams["WEB-FIXED"].ID, "Xuất bản ca thi WEB-FIXED (shuffle_questions=false)", 67 * time.Hour},
		{adminEmail, "CREATE_EXAM", seededExams["MIX-PUBLIC"].ID, "Tạo đề công khai tổng hợp MIX-PUBLIC (8 câu v1.6.0)", 65 * time.Hour},
		{adminEmail, "PUBLISH_EXAM", seededExams["MIX-PUBLIC"].ID, "Xuất bản đề công khai MIX-PUBLIC", 64 * time.Hour},
		{adminEmail, "CREATE_EXAM", mathExamID, "Tạo đề thi giữa kỳ MATH-GK cho lớp MATH2026", 150 * time.Hour},
		{adminEmail, "RANDOM_DRAW_QUESTIONS", mathExamID, "Rút ngẫu nhiên 8 câu từ Kho (3 Dễ, 3 Trung bình, 2 Khó) chủ đề Toán rời rạc", 148 * time.Hour},
		{adminEmail, "PUBLISH_EXAM", mathExamID, "Xuất bản đề thi MATH-GK (12 sinh viên lớp MATH2026)", 146 * time.Hour},
		{adminEmail, "CREATE_EXAM", dsaExamID, "Tạo đề cuối kỳ DSA-CK (10 câu, 60 phút)", 120 * time.Hour},
		{adminEmail, "COPY_QUESTIONS", dsaExamID, "Sao chép 6 câu hỏi từ Kho câu hỏi sang đề DSA-CK", 119 * time.Hour},
		{adminEmail, "PUBLISH_EXAM", dsaExamID, "Xuất bản đề cuối kỳ DSA-CK cho lớp DSA2026", 118 * time.Hour},
		{adminEmail, "CHEATING_VIOLATION_AUTO_SUBMIT", dsaExamID, "Tự động thu bài sinh viên Trương Hoàng Nam (SV2026010) do đạt 3/3 vi phạm rời màn hình", 107 * time.Hour},
		{adminEmail, "SAVE_TO_BANK", netExamID, "Lưu 6 câu hỏi từ đề NET-DONE vào Kho câu hỏi cá nhân", 90 * time.Hour},
		{adminEmail, "CLONE_EXAM", seededExams["MULTI-DRAFT"].ID, "Nhân bản khung đề mẫu tạo bản nháp MULTI-DRAFT (5 dạng câu hỏi)", 50 * time.Hour},
		{adminEmail, "CREATE_EXAM", seededExams["RANDOM-DRAFT"].ID, "Tạo bản nháp trống RANDOM-DRAFT phục vụ rút đề theo ma trận độ khó", 48 * time.Hour},
		{adminEmail, "APPROVE_MEMBER", classrooms["HONOR2026"].ID, "Phê duyệt 5 sinh viên chính thức vào Lớp Tài năng HONOR2026", 40 * time.Hour},
		{adminEmail, "REJECT_APPEAL", dsaExamID, "Từ chối đơn phúc khảo của Phạm Thị Lan (SV2026003) sau khi đối chiếu bài làm DSA-CK", 36 * time.Hour},
		{adminEmail, "RESOLVE_APPEAL", netExamID, "Giải quyết đơn phúc khảo của Lê Văn Minh (SV2026002) cho bài NET-DONE", 24 * time.Hour},
		{adminEmail, "UPDATE_SCORE", mathExamID, "Điều chỉnh điểm bài MATH-GK cho Lê Văn Minh (SV2026002): 7.00 → 8.00 sau phúc khảo", 12 * time.Hour},
		{adminEmail, "REPLY_APPEAL", mathExamID, "Gửi phản hồi tạm cho đơn phúc khảo câu 4 của Đinh Tuấn Kiệt (SV2026011)", 6 * time.Hour},

		{"teacher2@test.com", "CHEATING_VIOLATION_AUTO_SUBMIT", seededExams["SEC-LIVE"].ID, "Hệ thống tự thu bài Hoàng Quốc Bảo (SV2026004) do vượt 3 lần vi phạm ở SEC-LIVE", 45 * time.Minute},
		{"teacher4@test.com", "PUBLISH_EXAM", seededExams["SE-GK"].ID, "Xuất bản đề SE-GK kèm mật khẩu phòng thi SE2026", 30 * time.Hour},
		{"teacher5@test.com", "RESOLVE_APPEAL", seededExams["OS-CK"].ID, "Xác nhận bài nộp 10.00/10 của Phan Minh Đức (SV2026013) ở OS-CK", 18 * time.Hour},
		{"teacher7@test.com", "UPDATE_SCORE", seededExams["ENG-DONE"].ID, "Điều chỉnh điểm bài ENG-DONE cho Nguyễn Hải Yến (SV2026017): 8.00 → 8.50", 8 * time.Hour},
	}
	for _, al := range auditSpecs {
		if actor, ok := users[al.actorEmail]; ok {
			ensureDemoAuditLog(db, AuditLog{
				ActorID:   actor.ID,
				Action:    al.action,
				TargetID:  al.targetID,
				Details:   al.details,
				CreatedAt: now.Add(-al.ago),
			})
		}
	}

	// 10. Enable curated Same-Faculty Sharing showcase across Khoa Công nghệ thông tin (GV001, GV002, GV004).
	// GV001/GV002/GV004/GV008 share "Khoa Công nghệ thông tin" so they can immediately test borrowing templates & questions,
	// while GV003 (Khoa AI), GV005 (Khoa Vi điện tử), GV006 (Khoa Kinh tế số), GV007 (Khoa Ngoại ngữ) remain strictly isolated.
	sharedExamCodes := []string{"NET-DONE", "DSA-CK", "SEC-LIVE", "SE-GK"}
	_ = db.Model(&Exam{}).Where("exam_code IN ?", sharedExamCodes).Update("is_shared", true).Error

	for _, tID := range []uint{primaryTeacher.ID, teacher2.ID, teacher4.ID} {
		if tID == 0 {
			continue
		}
		var itemIDs []uint
		if err := db.Model(&QuestionBankItem{}).
			Where("teacher_id = ?", tID).
			Order("id ASC").
			Limit(4).
			Pluck("id", &itemIDs).Error; err == nil && len(itemIDs) > 0 {
			_ = db.Model(&QuestionBankItem{}).Where("id IN ?", itemIDs).Update("is_shared", true).Error
		}
	}

	// 11. Top up comprehensive v1.8.0 QA dataset (18 classrooms, 32 exams, 186 questions, 145 bank items,
	// 74 attempts including 9 live/extended, 20 appeals, 80 notifications, 60 audit logs).
	seedV18RichDataset(db, adminEmail, users, classrooms, seededExams, fileSizes, now)
}

func ensureDemoNotification(db *gorm.DB, n Notification) {
	var count int64
	if err := db.Model(&Notification{}).
		Where("user_id = ? AND title = ?", n.UserID, n.Title).
		Count(&count).Error; err != nil || count > 0 {
		return
	}
	_ = db.Create(&n).Error
}

func ensureDemoAuditLog(db *gorm.DB, a AuditLog) {
	var count int64
	if err := db.Model(&AuditLog{}).
		Where("actor_id = ? AND action = ? AND details = ?", a.ActorID, a.Action, a.Details).
		Count(&count).Error; err != nil || count > 0 {
		return
	}
	_ = db.Create(&a).Error
}
