package models

import (
	"fmt"
	"log/slog"
	"time"

	"gorm.io/gorm"
)

// seedV18RichDataset adds a comprehensive multi-page v1.8.0 dataset on top of seedExtendedShowcaseData:
//   - +6 classrooms (18 total, all using 8-char Base32 codes & RFC 9562 UUID v7 invite tokens)
//   - +66 classroom memberships (196 total, including 15 pending approval requests)
//   - +13 class announcements (40 total) + UploadedFile ownership records for demo attachments
//   - +8 exams (32 total) with +46 rich questions (186 total) covering live, password, upcoming, ended, draft, public & shared
//   - +30 question bank items (145 total, 18 shared across Khoa CNTT)
//   - +24 exam attempts (74 total: +18 completed, +6 live in_progress including extended-time & warning states)
//   - +8 appeals (20 total across all 4 statuses)
//   - +64 notifications (80 total: 32 for teacher@test.com, 31 for student@test.com -> multi-page keyset cursor pagination!)
//   - +34 audit logs (60 total: 48 for teacher@test.com -> 3 full pages for keyset cursor pagination!)
//
// Keeps teacher8@test.com (GV008) 100% clean (0 owned resources) for demote/isolation QA,
// and keeps student@test.com / student2@test.com fresh on all live exams so QA can start exams immediately.
func seedV18RichDataset(
	db *gorm.DB,
	adminEmail string,
	users map[string]User,
	classrooms map[string]Classroom,
	seededExams map[string]Exam,
	fileSizes map[string]int64,
	now time.Time,
) {
	primaryTeacher := users[adminEmail]
	teacher2 := users["teacher2@test.com"]
	teacher3 := users["teacher3@test.com"]
	teacher4 := users["teacher4@test.com"]
	teacher5 := users["teacher5@test.com"]

	// 0. Backfill UploadedFile ownership records for the 8 seeded downloadable class attachments.
	attachmentOwners := []struct {
		storedName   string
		originalName string
		ownerID      uint
	}{
		{"demo-web-syllabus.pdf", "De-cuong-on-tap-WEB2026-va-OSI.pdf", primaryTeacher.ID},
		{"demo-sql-cheatsheet.txt", "Tom-tat-SQL-ACID-va-Index-DB2026.txt", primaryTeacher.ID},
		{"demo-dsa-review.pdf", "Tong-hop-Do-phuc-tap-Thuat-toan-DSA2026.pdf", primaryTeacher.ID},
		{"demo-se-docker-guide.txt", "Huong-dan-Docker-Kubernetes-SE2026.txt", teacher4.ID},
		{"demo-osi-architecture.png", "So-do-Kien-truc-7-Tang-OSI.png", primaryTeacher.ID},
		{"demo-syllabus-notes.md", "Checklist-On-Thi-WEB2026.md", primaryTeacher.ID},
		{"demo-kpi-sample.csv", "Du-lieu-KPI-TMĐT-6-Thang-2026.csv", users["teacher6@test.com"].ID},
		{"demo-lab-starter-kit.zip", "Bo-code-mau-Lab-REST-API-WEB2026.zip", primaryTeacher.ID},
	}
	for _, ao := range attachmentOwners {
		if ao.ownerID == 0 {
			continue
		}
		var count int64
		if err := db.Model(&UploadedFile{}).Where("stored_name = ?", ao.storedName).Count(&count).Error; err == nil && count == 0 {
			_ = db.Create(&UploadedFile{
				StoredName:   ao.storedName,
				OwnerID:      ao.ownerID,
				Purpose:      "class_attachment",
				OriginalName: ao.originalName,
				Size:         fileSizes[ao.storedName],
				CreatedAt:    now.Add(-5 * 24 * time.Hour),
			}).Error
		}
	}

	// 1. Add 6 new classrooms using 8-character Crockford-style Base32 codes (12 -> 18 total).
	v18ClassSpecs := []struct {
		code               string
		name               string
		description        string
		teacherID          uint
		isEnrollmentLocked bool
		requireApproval    bool
	}{
		{
			code:               "CLD26A8K",
			name:               "Điện toán Đám mây & DevOps (K68)",
			description:        "Học phần thiết kế kiến trúc Cloud-Native, CI/CD, Docker multi-stage và giám sát hệ thống phân tán.",
			teacherID:          primaryTeacher.ID,
			isEnrollmentLocked: false,
			requireApproval:    false,
		},
		{
			code:               "K8S26M4P",
			name:               "Container, Docker & Kubernetes Thực chiến",
			description:        "Lớp chuyên sâu triển khai Microservices trên Kubernetes (bật phê duyệt để test hàng chờ duyệt & link mời UUID v7).",
			teacherID:          primaryTeacher.ID,
			isEnrollmentLocked: false,
			requireApproval:    true,
		},
		{
			code:               "SOC26X9R",
			name:               "Giám sát An ninh mạng & SOC (Blue Team)",
			description:        "Phân tích nhật ký SIEM, săn tìm mối đe dọa (Threat Hunting), ứng cứu sự cố và bảo vệ ứng dụng Web.",
			teacherID:          teacher2.ID,
			isEnrollmentLocked: false,
			requireApproval:    true,
		},
		{
			code:               "LLM26Q7V",
			name:               "Ứng dụng AI Tạo sinh & Kỹ thuật RAG",
			description:        "Xây dựng trợ lý AI dựa trên Embedding, Vector Database, đánh giá Hallucination và kiểm soát an toàn mô hình.",
			teacherID:          teacher3.ID,
			isEnrollmentLocked: false,
			requireApproval:    false,
		},
		{
			code:               "MOB26T3N",
			name:               "Phát triển Ứng dụng Di động đa nền tảng",
			description:        "Lập trình ứng dụng iOS/Android với kiến trúc Clean Architecture, đồng bộ Offline-first và tối ưu hiệu năng UI.",
			teacherID:          teacher4.ID,
			isEnrollmentLocked: false,
			requireApproval:    false,
		},
		{
			code:               "IOT26W5H",
			name:               "Hệ thống Nhúng & IoT Công nghiệp (Đã khóa)",
			description:        "Lớp học phần đã chốt sĩ số cuối kỳ (khóa tự tham gia để test thông báo khóa lớp).",
			teacherID:          teacher5.ID,
			isEnrollmentLocked: true,
			requireApproval:    false,
		},
	}

	for _, cs := range v18ClassSpecs {
		if cs.teacherID == 0 {
			continue
		}
		cls, err := ensureDemoClassroom(db, cs.code, cs.name, cs.description, cs.teacherID, cs.isEnrollmentLocked, cs.requireApproval)
		if err != nil {
			slog.Warn("v1.8 seed failed to ensure classroom", slog.String("code", cs.code), slog.Any("error", err))
			continue
		}
		classrooms[cs.code] = cls
	}

	// 2. Enroll 60 approved + 6 pending students across the 6 new classrooms (+66 -> 196 total, 15 pending).
	enrollApproved := func(code string, emails ...string) {
		cls, ok := classrooms[code]
		if !ok {
			return
		}
		for _, em := range emails {
			if u, okU := users[em]; okU {
				ensureClassroomMember(db, cls.ID, u.ID)
			}
		}
	}
	enrollPending := func(code string, emails ...string) {
		cls, ok := classrooms[code]
		if !ok {
			return
		}
		for _, em := range emails {
			if u, okU := users[em]; okU {
				ensureClassroomMemberWithStatus(db, cls.ID, u.ID, MemberStatusPending)
			}
		}
	}

	enrollApproved("CLD26A8K",
		"student@test.com", "student2@test.com", "student3@test.com", "student4@test.com",
		"student5@test.com", "student6@test.com", "student7@test.com", "student8@test.com",
		"student9@test.com", "student10@test.com", "student11@test.com", "student12@test.com",
	)
	enrollApproved("K8S26M4P",
		"student@test.com", "student2@test.com", "student3@test.com", "student4@test.com",
		"student5@test.com", "student6@test.com", "student7@test.com", "student8@test.com",
	)
	enrollPending("K8S26M4P", "student16@test.com", "student17@test.com", "student18@test.com")

	enrollApproved("SOC26X9R",
		"student@test.com", "student2@test.com", "student4@test.com", "student5@test.com",
		"student6@test.com", "student9@test.com", "student10@test.com", "student13@test.com",
		"student14@test.com", "student15@test.com",
	)
	enrollPending("SOC26X9R", "student19@test.com", "student20@test.com", "student21@test.com")

	enrollApproved("LLM26Q7V",
		"student@test.com", "student2@test.com", "student3@test.com", "student6@test.com",
		"student11@test.com", "student12@test.com", "student16@test.com", "student17@test.com",
		"student22@test.com", "student23@test.com",
	)
	enrollApproved("MOB26T3N",
		"student@test.com", "student3@test.com", "student4@test.com", "student7@test.com",
		"student8@test.com", "student14@test.com", "student15@test.com", "student18@test.com",
		"student19@test.com", "student20@test.com",
	)
	enrollApproved("IOT26W5H",
		"student2@test.com", "student5@test.com", "student9@test.com", "student10@test.com",
		"student11@test.com", "student12@test.com", "student13@test.com", "student21@test.com",
		"student22@test.com", "student23@test.com",
	)

	// 3. Add 13 realistic class announcements (+13 -> 40 total).
	v18Announcements := []struct {
		classCode     string
		teacherID     uint
		title         string
		content       string
		attachmentURL string
		isPinned      bool
		ago           time.Duration
	}{
		{
			classCode: "CLD26A8K", teacherID: primaryTeacher.ID, isPinned: true, ago: 6 * time.Hour,
			title:   "Mở ca thi trực tiếp CLD-LIVE — Kiểm tra Cloud-Native & DevOps",
			content: "Các bạn vào thẳng mục Đề thi của lớp CLD26A8K để bấm bắt đầu bài thi CLD-LIVE (40 phút, 6 câu hỏi đủ dạng). Nhớ kiểm tra mạng ổn định trước khi vào chế độ toàn màn hình.",
		},
		{
			classCode: "CLD26A8K", teacherID: primaryTeacher.ID, isPinned: false, ago: 32 * time.Hour,
			title:         "Tài liệu Docker Multi-Stage Build & CGO_ENABLED=0",
			content:       "Tài liệu ôn nhanh cách tối ưu Docker image Go từ ~800MB xuống ~15MB với Alpine, phân biệt ENTRYPOINT và CMD trong container production.",
			attachmentURL: "https://docs.docker.com/build/building/multi-stage/",
		},
		{
			classCode: "CLD26A8K", teacherID: primaryTeacher.ID, isPinned: false, ago: 52 * time.Hour,
			title:   "Đã mở đáp án & công bố sổ điểm bài CLD-DONE",
			content: "Bài thi đánh giá giữa kỳ CLD-DONE đã kết thúc. Sinh viên có thể xem đáp án chi tiết và gửi đơn phúc khảo nếu phát hiện sai sót.",
		},
		{
			classCode: "K8S26M4P", teacherID: primaryTeacher.ID, isPinned: true, ago: 4 * time.Hour,
			title:   "Mật khẩu phòng thi thực hành K8S-PASS: K8S2026",
			content: "Ca thi K8S-PASS yêu cầu nhập mật khẩu phòng thi là K8S2026. Lớp bật chế độ phê duyệt và hỗ trợ mời nhanh bằng mã 8 ký tự K8S26M4P hoặc mã mời UUID v7.",
		},
		{
			classCode: "K8S26M4P", teacherID: primaryTeacher.ID, isPinned: false, ago: 40 * time.Hour,
			title:         "Checklist Liveness Probe, Readiness Probe & Graceful Shutdown",
			content:       "Sinh viên đọc kỹ phần cấu hình SIGTERM graceful shutdown và healthcheck probe trước buổi thực hành tuần này.",
			attachmentURL: "https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/",
		},
		{
			classCode: "SOC26X9R", teacherID: teacher2.ID, isPinned: true, ago: 3 * time.Hour,
			title:   "Ca thi giám sát trực tiếp SOC-LIVE đang mở — Lưu ý quy chế chống gian lận",
			content: "Hệ thống đang mở giám sát phòng thi trực tiếp (SSE real-time). Sinh viên rời khỏi màn hình quá 3 lần sẽ bị hệ thống tự thu bài.",
		},
		{
			classCode: "SOC26X9R", teacherID: teacher2.ID, isPinned: false, ago: 38 * time.Hour,
			title:   "Công bố kết quả và mở phúc khảo bài SOC-DONE",
			content: "8 sinh viên đã hoàn thành bài SOC-DONE. Các em xem lại phần phân tích log SIEM và OWASP Top 10 trong trang Lịch sử thi.",
		},
		{
			classCode: "LLM26Q7V", teacherID: teacher3.ID, isPinned: true, ago: 10 * time.Hour,
			title:   "Đề công khai LLM-PUBLIC đã mở cho toàn trường tham gia",
			content: "Bài kiểm tra nhanh kiến thức AI Tạo sinh & RAG (LLM-PUBLIC) được mở công khai tại trang Chủ sinh viên (bộ lọc Đề công khai).",
		},
		{
			classCode: "LLM26Q7V", teacherID: teacher3.ID, isPinned: false, ago: 48 * time.Hour,
			title:         "Tài liệu tuần 8: Đánh giá RAG bằng Precision@K và Faithfulness",
			content:       "Các nhóm thực hành lưu ý tách tập dữ liệu đánh giá (eval set) độc lập trước khi tinh chỉnh chunk size và top-k retrieval.",
			attachmentURL: "https://arxiv.org/abs/2005.11401",
		},
		{
			classCode: "MOB26T3N", teacherID: teacher4.ID, isPinned: true, ago: 14 * time.Hour,
			title:   "Lịch thi sắp mở: MOB-UPCOMING (Tuần tới)",
			content: "Đề kiểm tra kiến thức phát triển ứng dụng di động MOB-UPCOMING sẽ tự động mở sau 3 ngày nữa. Các em theo dõi mục Lịch thi.",
		},
		{
			classCode: "MOB26T3N", teacherID: teacher4.ID, isPinned: false, ago: 60 * time.Hour,
			title:   "Hướng dẫn tổ chức State Management & Offline Caching",
			content: "Tập trung vào mô hình Optimistic UI, hàng đợi đồng bộ cục bộ (local sync queue) và xử lý xung đột phiên bản dữ liệu.",
		},
		{
			classCode: "IOT26W5H", teacherID: teacher5.ID, isPinned: true, ago: 24 * time.Hour,
			title:   "Thông báo chốt sĩ số và khóa tự đăng ký lớp IOT26W5H",
			content: "Danh sách lớp đã được chốt để gửi Phòng Đào tạo. Sinh viên cần bổ sung vui lòng liên hệ trực tiếp giảng viên phụ trách.",
		},
		{
			classCode: "WEB2026", teacherID: primaryTeacher.ID, isPinned: false, ago: 5 * time.Hour,
			title:   "Cập nhật v1.8.0: Hỗ trợ Keyset Pagination, SSE thời gian thực & mã mời UUID v7",
			content: "Hệ thống CUni Exam đã nâng cấp thông báo thời gian thực qua Server-Sent Events (SSE), phân trang cursor không trôi trang và mã mời lớp học chuẩn RFC 9562 UUID v7.",
		},
	}

	for _, a := range v18Announcements {
		cls, ok := classrooms[a.classCode]
		if !ok || a.teacherID == 0 {
			continue
		}
		ensureDemoAnnouncement(db, ClassAnnouncement{
			ClassroomID:   cls.ID,
			TeacherID:     a.teacherID,
			Title:         a.title,
			Content:       a.content,
			AttachmentURL: a.attachmentURL,
			IsPinned:      a.isPinned,
			CreatedAt:     now.Add(-a.ago),
		})
	}

	// 4. Add 8 new exams (+8 -> 32 total) with 46 rich questions (+46 -> 186 total).
	v18Exams := []seedExamSpec{
		{
			examCode:    "CLD-LIVE",
			teacherKey:  adminEmail,
			classCode:   "CLD26A8K",
			title:       "Kiểm tra Cloud-Native, Docker & Keyset SQL (Đang mở)",
			description: "Đề lớp CLD26A8K đang mở trực tiếp: gồm câu 1 đáp án, nhiều đáp án, Đúng/Sai và câu hỏi sơ đồ mạng để test thi trực tiếp từ lớp & Live Proctoring.",
			duration:    40,
			startOffset: -1 * time.Hour,
			endOffset:   48 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Vì sao phân trang Keyset (Cursor: WHERE (created_at, id) < (?, ?)) vượt trội hơn OFFSET lớn trên PostgreSQL?",
					optionA:       "Duy trì tốc độ O(log N) nhờ Composite B-Tree Index và không bị trôi/trùng bản ghi khi có dữ liệu mới chèn vào",
					optionB:       "Không cần bất kỳ chỉ mục (index) nào vẫn luôn chạy O(1)",
					optionC:       "Tự động nén toàn bộ bảng giảm 90% dung lượng ổ đĩa",
					optionD:       "Cho phép nhảy tức thì tới trang bất kỳ mà không cần cursor",
					correctOption: "A",
					explanation:   "OFFSET 100000 buộc DB quét và bỏ qua 100.000 dòng; Keyset seek trực tiếp trên B-Tree index nên ổn định O(log N) và chống trôi trang.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ lợi ích của việc dùng RFC 9562 UUID v7 thay cho UUID v4 làm khóa/mã mời trong PostgreSQL:",
					optionA:       "Chứa 48-bit timestamp ở đầu nên tăng dần theo thời gian, giảm phân mảnh B-Tree Index (page splits)",
					optionB:       "Vẫn giữ không gian 128-bit chống trùng lặp toàn cục cực cao",
					optionC:       "Có độ dài chỉ 4 byte nhỏ hơn số nguyên 32-bit",
					optionD:       "Sắp xếp tự nhiên theo thứ tự thời gian tạo bản ghi",
					correctOption: "A,B,D",
					explanation:   "UUID v7 vẫn dài 128-bit (16 byte) nhưng sắp xếp theo thời gian nhờ 48-bit Unix ms prefix nên tối ưu ghi tuần tự trên B-Tree.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Biên dịch Go với CGO_ENABLED=0 giúp tạo binary tĩnh (static binary) chạy gọn trên Alpine/Distroless mà không cần glibc.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. CGO_ENABLED=0 tắt liên kết thư viện C động, giúp binary Go tự chứa và tương thích tối đa với image container tối giản.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Quan sát sơ đồ mô hình OSI đính kèm: Reverse Proxy Nginx xử lý TLS Termination và Server-Sent Events (SSE) hoạt động ở tầng nào?",
					optionA:       "Tầng 7 (Application Layer)",
					optionB:       "Tầng 2 (Data Link Layer)",
					optionC:       "Tầng 1 (Physical Layer)",
					optionD:       "Tầng 3 (Network Layer)",
					correctOption: "A",
					explanation:   "Nginx HTTP/HTTPS reverse proxy và SSE (text/event-stream) hoạt động ở tầng Ứng dụng (Layer 7).",
					mediaURL:      "/brand/q-osi-diagram.png",
					mediaType:     MediaTypeImage,
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ nguyên tắc cần cấu hình khi chạy Server-Sent Events (SSE) qua Nginx reverse proxy:",
					optionA:       "Đặt proxy_buffering off và header X-Accel-Buffering: no để đẩy event tức thì",
					optionB:       "Cấu hình proxy_http_version 1.1 và xóa Connection header cho keep-alive",
					optionC:       "Đặt proxy_read_timeout đủ dài kết hợp heartbeat định kỳ",
					optionD:       "Bắt buộc tắt HTTPS và chuyển về HTTP/1.0",
					correctOption: "A,B,C",
					explanation:   "SSE yêu cầu tắt buffering, dùng HTTP/1.1 keep-alive và giữ timeout dài kèm ping/heartbeat; SSE chạy tốt nhất qua HTTPS/HTTP2.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Trong Dockerfile, sự khác biệt chính giữa ENTRYPOINT và CMD là gì?",
					optionA:       "ENTRYPOINT định nghĩa lệnh gốc cố định của container, còn CMD cung cấp tham số mặc định có thể ghi đè khi docker run",
					optionB:       "CMD chạy lúc docker build còn ENTRYPOINT chạy lúc docker push",
					optionC:       "Không thể sử dụng đồng thời ENTRYPOINT và CMD trong cùng một Dockerfile",
					optionD:       "ENTRYPOINT chỉ hỗ trợ hệ điều hành Windows",
					correctOption: "A",
					explanation:   "Kết hợp ENTRYPOINT (executable/script khởi động) và CMD (default flags) là chuẩn best practice để container linh hoạt mà an toàn.",
					points:        1.5,
				},
			},
		},
		{
			examCode:       "K8S-PASS",
			teacherKey:     adminEmail,
			classCode:      "K8S26M4P",
			title:          "Thực hành Docker & Kubernetes (Có mật khẩu: K8S2026)",
			description:    "Ca thi lớp K8S26M4P có bảo vệ mật khẩu phòng thi (K8S2026) để test đồng thời phân quyền lớp duyệt + mật khẩu đề thi.",
			duration:       35,
			startOffset:    -30 * time.Minute,
			endOffset:      36 * time.Hour,
			status:         "published",
			accessPassword: "K8S2026",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Trong Kubernetes, thành phần nào kiểm tra xem Pod đã sẵn sàng nhận traffic từ Service hay chưa?",
					optionA:       "Readiness Probe",
					optionB:       "Liveness Probe",
					optionC:       "ConfigMap",
					optionD:       "CronJob",
					correctOption: "A",
					explanation:   "Readiness Probe quyết định việc thêm/gỡ Pod khỏi Service Endpoints; Liveness Probe quyết định việc khởi động lại container.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ kỹ thuật giúp tận dụng Docker Build Cache hiệu quả khi build ứng dụng Go/Node:",
					optionA:       "COPY go.mod go.sum (hoặc package.json) và tải dependencies trước khi COPY toàn bộ mã nguồn",
					optionB:       "Dùng .dockerignore để loại bỏ .git, logs, node_modules và file tạm",
					optionC:       "Đặt lệnh COPY . . lên dòng đầu tiên ngay sau FROM",
					optionD:       "Tách bước biên dịch (builder stage) khỏi image chạy thực tế (runtime stage)",
					correctOption: "A,B,D",
					explanation:   "Đặt COPY . . quá sớm sẽ làm mất cache toàn bộ layer tải dependencies mỗi khi sửa 1 dòng code.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Trong Docker Compose, các container thuộc cùng một network mặc định có thể gọi nhau trực tiếp bằng tên service (ví dụ postgres:5432).",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Docker Embedded DNS tự phân giải tên service sang IP nội bộ của container trong cùng user-defined bridge network.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Khi triển khai ứng dụng Go chạy dưới quyền non-root user trong Alpine container, lợi ích bảo mật lớn nhất là gì?",
					optionA:       "Giảm thiểu thiệt hại (blast radius) nếu ứng dụng bị lỗ hổng RCE bên trong container",
					optionB:       "Tăng gấp đôi tốc độ CPU của container",
					optionC:       "Miễn cần xác thực JWT cho các API nội bộ",
					optionD:       "Tự động sao lưu database PostgreSQL hàng ngày",
					correctOption: "A",
					explanation:   "Nguyên tắc Least Privilege (chạy non-root appuser) ngăn tiến trình ứng dụng ghi đè file hệ thống hoặc leo thang đặc quyền dễ dàng.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Đối tượng Kubernetes nào phù hợp nhất để chạy PostgreSQL cần định danh mạng ổn định và PersistentVolume riêng cho từng replica?",
					optionA:       "StatefulSet",
					optionB:       "DaemonSet",
					optionC:       "ReplicaSet không gắn volume",
					optionD:       "Ingress",
					correctOption: "A",
					explanation:   "StatefulSet cung cấp stable network ID (pod-0, pod-1) và PersistentVolumeClaim độc lập theo thứ tự cho workload có trạng thái.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Nên hardcode JWT_SECRET và mật khẩu PostgreSQL trực tiếp trong Dockerfile để dễ triển khai.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "B",
					explanation:   "Sai. Secret phải được truyền lúc runtime qua biến môi trường, Docker Secrets hoặc Kubernetes Secrets/Vault, tuyệt đối không bake vào image.",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "CLD-DONE",
			teacherKey:  adminEmail,
			classCode:   "CLD26A8K",
			title:       "Đánh giá Giữa kỳ Kiến trúc Cloud & Observability (Đã kết thúc)",
			description: "Đề đã kết thúc kèm 10 bài làm, sổ điểm đầy đủ, phân tích câu hỏi và 5 đơn phúc khảo đủ 4 trạng thái (được chia sẻ trong Khoa CNTT).",
			duration:    45,
			startOffset: -52 * time.Hour,
			endOffset:   -48 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Ba trụ cột chính của Observability trong hệ thống phân tán hiện đại là gì?",
					optionA:       "Logs, Metrics và Distributed Traces",
					optionB:       "HTML, CSS và JavaScript",
					optionC:       "Backup, Restore và Archive",
					optionD:       "DNS, DHCP và ARP",
					correctOption: "A",
					explanation:   "Logs (sự kiện chi tiết), Metrics (chỉ số định lượng) và Traces (dấu vết luồng request qua trace_id) là 3 trụ cột Observability.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ lý do nên ghi Structured JSON Logs xoay vòng ra file (lumberjack) thay vì chỉ in text tự do ra stdout CLI:",
					optionA:       "Dễ dàng truy vấn, lọc theo trace_id, response_code, user_id bằng công cụ log aggregator",
					optionB:       "Kiểm soát dung lượng ổ đĩa nhờ cơ chế rotation, nén gzip và giới hạn số ngày lưu trữ",
					optionC:       "Lưu vết kiểm toán bền vững ngay cả khi terminal/container khởi động lại",
					optionD:       "Biến mọi lỗi 500 thành mã 200 OK tự động",
					correctOption: "A,B,C",
					explanation:   "Structured JSON log + file rotation vừa đảm bảo audit trail bền vững vừa chống đầy ổ đĩa và dễ tích hợp ELK/Loki.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Một API trả về mã chuẩn hóa (ví dụ SUCCESS_OK cho 2xx, BAD_REQUEST cho 4xx, INTERNAL_ERROR cho 5xx) giúp frontend và hệ thống giám sát phân loại đồng nhất.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Mã phản hồi máy đọc được (machine-readable response_code) tách biệt hoàn toàn khỏi câu chữ hiển thị i18n.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Trường hợp nào sau đây nên dùng HTTP Status 409 Conflict thay vì 400 Bad Request?",
					optionA:       "Dữ liệu đầu vào đúng cú pháp nhưng xung đột trạng thái nghiệp vụ (ví dụ xóa câu hỏi đang thuộc đề thi đã mở hoặc trùng email)",
					optionB:       "JSON gửi lên bị thiếu dấu ngoặc đóng",
					optionC:       "Người dùng chưa đính kèm JWT Authorization header",
					optionD:       "Đường dẫn URL không tồn tại trên server",
					correctOption: "A",
					explanation:   "409 Conflict biểu thị xung đột trạng thái tài nguyên hiện hành; 400 là sai cú pháp/validation, 401 là chưa xác thực, 404 là không tìm thấy.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Mục đích của Correlation / Trace ID (X-Trace-ID) đi xuyên suốt HTTP middleware tới câu lệnh SQL là gì?",
					optionA:       "Liên kết mọi log ứng dụng và truy vấn chậm DB thuộc cùng một HTTP request để khoanh vùng sự cố nhanh chóng",
					optionB:       "Thay thế hoàn toàn khóa chính (Primary Key) trong database",
					optionC:       "Mã hóa mật khẩu người dùng thay cho bcrypt",
					optionD:       "Tăng băng thông đường truyền mạng LAN",
					correctOption: "A",
					explanation:   "Trace ID giúp kỹ sư truy ngược toàn bộ hành trình của một request từ client -> API -> SQL query chỉ bằng một mã duy nhất.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ phương thức HTTP có tính lũy đẳng (Idempotent) theo đặc tả RFC 9110:",
					optionA:       "GET",
					optionB:       "PUT",
					optionC:       "DELETE",
					optionD:       "POST",
					correctOption: "A,B,C",
					explanation:   "GET, PUT và DELETE có tính lũy đẳng (gọi lặp lại cho cùng kết quả trạng thái); POST nói chung không lũy đẳng.",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "SOC-LIVE",
			teacherKey:  "teacher2@test.com",
			classCode:   "SOC26X9R",
			title:       "Thực hành Giám sát SOC & Phòng thủ Web App (Đang mở)",
			description: "Đề lớp SOC26X9R đang diễn ra kèm 3 thí sinh đang thi trực tiếp (có thí sinh đã được gia hạn +15 phút) và chia sẻ mẫu trong Khoa CNTT.",
			duration:    45,
			startOffset: -1 * time.Hour,
			endOffset:   48 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Lỗ hổng Stored XSS khi phục vụ file tải lên (file upload) có thể phát sinh khi nào?",
					optionA:       "Server tin vào đuôi file do người dùng đặt hoặc trả về Content-Type text/html / image/svg+xml mà không kiểm duyệt allowlist",
					optionB:       "Server luôn ép Content-Disposition: attachment và header X-Content-Type-Options: nosniff",
					optionC:       "File được lưu ngoài thư mục web root với tên ngẫu nhiên UUID",
					optionD:       "Người dùng tải xuống tệp .txt thuần túy với Content-Type: text/plain",
					correctOption: "A",
					explanation:   "Nếu trả về text/html hoặc SVG không kiểm soát MIME trên cùng origin, script nhúng trong tệp có thể thực thi trong trình duyệt nạn nhân.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ biện pháp phòng chống hiệu quả lỗ hổng IDOR (Insecure Direct Object Reference):",
					optionA:       "Luôn kiểm tra quyền sở hữu tài nguyên (owner_id == current_user_id) ở tầng server trước khi đọc/sửa/xóa",
					optionB:       "Áp dụng danh sách cho phép (ownership table) với tệp đính kèm được upload trước khi gắn vào tài nguyên khác",
					optionC:       "Chỉ ẩn nút Xóa trên giao diện Frontend là đủ bảo mật",
					optionD:       "Kiểm tra phạm vi lớp học / khoa của người dùng trong mọi truy vấn chi tiết",
					correctOption: "A,B,D",
					explanation:   "Ẩn nút ở Frontend không ngăn kẻ tấn công gọi thẳng REST API bằng curl/Postman; bắt buộc kiểm tra authorization ở Backend.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Truy vấn SQL dùng tham số hóa (Parameterized Query với placeholder `?` hoặc `$1`) ngăn chặn triệt để SQL Injection ở giá trị điều kiện.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Parameterized Query tách biệt cấu trúc lệnh SQL khỏi dữ liệu người dùng nhập vào.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Khi giảng viên đổi vai trò tài khoản hoặc thu hồi phiên (Single Active Session), cơ chế nào buộc kết nối SSE cũ bị ngắt ngay lập tức?",
					optionA:       "Tăng token_version + xóa active_session_id trong DB và gọi DisconnectUser trên SSE Hub",
					optionB:       "Chờ JWT cũ tự hết hạn sau 24 giờ",
					optionC:       "Chỉ xóa localStorage ở tab trình duyệt hiện tại",
					optionD:       "Đổi tên hiển thị của người dùng",
					correctOption: "A",
					explanation:   "Kết hợp tăng token_version (vô hiệu hóa mọi HTTP request kế tiếp) và đóng kênh SSE đang mở đảm bảo thu hồi quyền tức thời.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Vì sao API đổi mật khẩu (PUT /api/profile) bắt buộc xác minh mật khẩu hiện tại (current_password) ngay cả khi người dùng đã có JWT hợp lệ?",
					optionA:       "Ngăn kẻ tấn công chiếm quyền máy tính bỏ quên hoặc đánh cắp phiên tạm thời đổi mật khẩu để chiếm đoạt tài khoản vĩnh viễn",
					optionB:       "Để tăng độ dài payload JSON gửi lên server",
					optionC:       "Vì bcrypt không cho phép hash mật khẩu mới nếu thiếu mật khẩu cũ",
					optionD:       "Để giảm số lượng câu lệnh SELECT trên bảng users",
					correctOption: "A",
					explanation:   "Yêu cầu re-authentication bằng current_password là chuẩn OWASP ASVS cho các thao tác nhạy cảm như đổi mật khẩu.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Rate Limiting nên được áp dụng cho các endpoint nhạy cảm như đăng nhập, đăng ký, bắt đầu thi và tham gia lớp bằng mã.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Rate Limiting chặn tấn công brute-force mật khẩu, dò mã lớp và spam tạo tài khoản/lượt thi.",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "SOC-DONE",
			teacherKey:  "teacher2@test.com",
			classCode:   "SOC26X9R",
			title:       "Kiểm tra Phân tích Log SIEM & OWASP Top 10 (Đã kết thúc)",
			description: "Bài thi đã hoàn tất của lớp SOC26X9R kèm 8 bài nộp và 3 đơn phúc khảo để test báo cáo lớp và luồng xử lý phúc khảo GV002.",
			duration:    40,
			startOffset: -40 * time.Hour,
			endOffset:   -36 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Mục tiêu chính của hệ thống SIEM trong trung tâm điều hành an ninh mạng (SOC) là gì?",
					optionA:       "Thu thập, chuẩn hóa, tương quan log tập trung và phát cảnh báo sự cố theo thời gian thực",
					optionB:       "Biên dịch mã nguồn frontend React sang bundle tĩnh",
					optionC:       "Thay thế hoàn toàn tường lửa mạng vật lý",
					optionD:       "Lưu trữ video bài giảng trực tuyến",
					correctOption: "A",
					explanation:   "SIEM (Security Information and Event Management) gom log từ nhiều nguồn và chạy correlation rules để phát hiện bất thường.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ hạng mục thuộc danh sách OWASP Top 10 (2021):",
					optionA:       "A01: Broken Access Control",
					optionB:       "A03: Injection",
					optionC:       "A07: Identification and Authentication Failures",
					optionD:       "A99: Slow CSS Animation",
					correctOption: "A,B,C",
					explanation:   "Broken Access Control (#1), Injection (#3) và Auth Failures (#7) là các nhóm rủi ro cốt lõi trong OWASP Top 10.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Ghi nhật ký mật khẩu người dùng dạng plaintext vào file app.log giúp debug nhanh hơn và hoàn toàn an toàn.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "B",
					explanation:   "Sai. Tuyệt đối không ghi mật khẩu, JWT token hay secret vào log; luôn sanitize/mask dữ liệu nhạy cảm.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Trong kiểm thử bảo mật, tấn công Brute-Force mã tham gia lớp học bị triệt tiêu hiệu quả nhất nhờ kết hợp yếu tố nào?",
					optionA:       "Tăng không gian khóa (Base32 8 ký tự / UUID v7 128-bit) kết hợp Rate Limiting theo IP/tài khoản",
					optionB:       "Giảm mã lớp xuống còn 3 chữ số để dễ nhớ",
					optionC:       "Công khai danh sách tất cả mã lớp trên trang đăng nhập",
					optionD:       "Tắt HTTPS để tăng tốc kiểm tra mã",
					correctOption: "A",
					explanation:   "Không gian mã đủ lớn (32^8 ~ 1.1 nghìn tỷ hoặc 128-bit UUID) cộng Rate Limiting khiến brute-force bất khả thi.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Header bảo mật nào yêu cầu trình duyệt KHÔNG tự đoán (MIME-sniff) kiểu nội dung khác với Content-Type server trả về?",
					optionA:       "X-Content-Type-Options: nosniff",
					optionB:       "Accept-Language: vi",
					optionC:       "Cache-Control: public",
					optionD:       "ETag: strong",
					correctOption: "A",
					explanation:   "X-Content-Type-Options: nosniff ngăn trình duyệt thực thi file văn bản/ảnh giả mạo thành script/HTML.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Nguyên tắc Zero Trust giả định rằng mọi yêu cầu mạng — kể cả bên trong mạng nội bộ — đều cần được xác thực và phân quyền rõ ràng.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. 'Never trust, always verify' là triết lý nền tảng của kiến trúc Zero Trust.",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "LLM-PUBLIC",
			teacherKey:  "teacher3@test.com",
			classCode:   "",
			title:       "Đánh giá Công khai: AI Tạo sinh, RAG & Vector Embeddings",
			description: "Đề thi CÔNG KHAI (mọi sinh viên đều thấy ở tab Đề công khai) gồm câu hỏi nhiều đáp án, Đúng/Sai và âm thanh mẫu.",
			duration:    30,
			startOffset: -2 * time.Hour,
			endOffset:   72 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Kỹ thuật RAG (Retrieval-Augmented Generation) giúp cải thiện mô hình ngôn ngữ lớn (LLM) chủ yếu ở khía cạnh nào?",
					optionA:       "Bổ sung tri thức cập nhật và tài liệu nội bộ vào ngữ cảnh truy vấn để giảm bịa đặt (hallucination)",
					optionB:       "Loại bỏ hoàn toàn nhu cầu sử dụng GPU hoặc CPU khi suy luận",
					optionC:       "Tự động biên dịch mã Python sang hợp ngữ x86",
					optionD:       "Nén ảnh JPEG thành âm thanh WAV",
					correctOption: "A",
					explanation:   "RAG truy xuất các đoạn tài liệu liên quan từ kho tri thức rồi đưa vào prompt giúp câu trả lời bám sát nguồn sự thật và có trích dẫn.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ độ đo khoảng cách / tương đồng phổ biến khi tìm kiếm Vector Embedding:",
					optionA:       "Cosine Similarity",
					optionB:       "Dot Product (Tích vô hướng)",
					optionC:       "Euclidean Distance (L2)",
					optionD:       "CRC32 Checksum",
					correctOption: "A,B,C",
					explanation:   "Cosine Similarity, Dot Product và L2 Distance là 3 metric chuẩn trong vector search (pgvector, Qdrant, Milvus, FAISS).",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Giảm nhiệt độ (temperature) của LLM về gần 0 thường giúp câu trả lời mang tính xác định (deterministic) và ổn định hơn.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Temperature thấp làm sắc nét phân phối xác suất token, ưu tiên lựa chọn có xác suất cao nhất.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "[Audio Check] Nghe tín hiệu kiểm tra loa và chọn cơ chế cốt lõi của kiến trúc Transformer (Vaswani et al., 2017):",
					optionA:       "Self-Attention (Multi-Head Attention)",
					optionB:       "Bubble Sort Loop",
					optionC:       "Fixed-window Token Bucket",
					optionD:       "Two-Phase Commit Protocol",
					correctOption: "A",
					explanation:   "Multi-Head Self-Attention cho phép Transformer nắm bắt phụ thuộc xa giữa mọi token song song thay vì tuần tự như RNN.",
					mediaURL:      "/brand/q-listening-sample.wav",
					mediaType:     MediaTypeAudio,
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Hiện tượng 'Prompt Injection' trong ứng dụng LLM xảy ra khi nào?",
					optionA:       "Dữ liệu đầu vào không đáng tin cậy chứa chỉ thị ẩn đánh lừa mô hình bỏ qua hướng dẫn hệ thống ban đầu",
					optionB:       "Tốc độ mạng chậm khiến request API timeout",
					optionC:       "Tệp trọng số mô hình bị nén thành định dạng 4-bit",
					optionD:       "Người dùng đặt câu hỏi bằng tiếng Việt có dấu",
					correctOption: "A",
					explanation:   "Prompt Injection (trực tiếp hoặc gián tiếp qua tài liệu RAG) cố tình chèn chỉ thị trái phép vào ngữ cảnh mô hình.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Chia nhỏ văn bản (chunking) có phần gối đầu (chunk overlap) giúp hạn chế mất ngữ cảnh ở ranh giới giữa hai đoạn.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Chunk overlap (ví dụ 10–20%) bảo toàn câu/định nghĩa nằm vắt ngang ranh giới hai chunk liên tiếp.",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "MOB-UPCOMING",
			teacherKey:  "teacher4@test.com",
			classCode:   "MOB26T3N",
			title:       "Kiểm tra Kiến trúc Ứng dụng Di động (Sắp mở)",
			description: "Đề thi sắp mở sau 3 ngày của lớp MOB26T3N để test giao diện Lịch thi và bộ đếm ngược trước giờ G.",
			duration:    50,
			startOffset: 72 * time.Hour,
			endOffset:   144 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Trong phát triển ứng dụng di động, kiến trúc Offline-First mang lại trải nghiệm gì cho người dùng?",
					optionA:       "Ứng dụng vẫn đọc/ghi dữ liệu cục bộ mượt mà khi mất mạng và tự đồng bộ khi có kết nối trở lại",
					optionB:       "Ứng dụng chỉ chạy được khi tắt hoàn toàn Wi-Fi và 4G",
					optionC:       "Không cần lưu bất kỳ dữ liệu nào trên thiết bị",
					optionD:       "Chỉ hoạt động trên trình duyệt máy tính để bàn",
					correctOption: "A",
					explanation:   "Offline-First ưu tiên local database (SQLite/Room/Drift) làm nguồn hiển thị tức thì và đồng bộ nền với server.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ biện pháp tối ưu hiệu năng cuộn danh sách dài (infinite list) trên di động:",
					optionA:       "Ảo hóa / tái sử dụng item hiển thị trong viewport (RecyclerView / ListView.builder / FlatList)",
					optionB:       "Phân trang theo cursor và cache ảnh thumbnail đã resize",
					optionC:       "Render cùng lúc toàn bộ 50.000 phần tử ngay khi mở màn hình",
					optionD:       "Tránh tính toán nặng trên UI Main Thread",
					correctOption: "A,B,D",
					explanation:   "Ảo hóa viewport, tải theo trang và giữ Main Thread nhẹ giúp duy trì 60/120fps ổn định.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Refresh Token và Access Token trên ứng dụng di động nên được lưu trong Keychain (iOS) / Keystore (Android) thay vì file text thường.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Lưu token trong kho khóa phần cứng/mã hóa của hệ điều hành giúp bảo vệ thông tin phiên khỏi trích xuất trái phép.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Deep Linking / Universal Links trên ứng dụng di động dùng để làm gì?",
					optionA:       "Mở thẳng một màn hình cụ thể trong ứng dụng (ví dụ trang tham gia lớp học bằng mã mời UUID) từ một đường dẫn URL",
					optionB:       "Nén kích thước tệp APK xuống dưới 1MB",
					optionC:       "Tắt thông báo đẩy Push Notification",
					optionD:       "Thay đổi độ phân giải màn hình thiết bị",
					correctOption: "A",
					explanation:   "Deep Link định tuyến trực tiếp từ URL/QR sang màn hình đích bên trong app.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Cơ chế Optimistic UI Update hoạt động như thế nào?",
					optionA:       "Cập nhật giao diện ngay lập tức khi người dùng thao tác và hoàn tác (rollback) nếu API server trả về lỗi",
					optionB:       "Khóa toàn bộ màn hình 10 giây sau mỗi lần bấm nút",
					optionC:       "Bỏ qua hoàn toàn phản hồi lỗi từ server",
					optionD:       "Tự động khởi động lại ứng dụng sau mỗi yêu cầu POST",
					correctOption: "A",
					explanation:   "Optimistic UI mang lại cảm giác phản hồi tức thì, đồng thời đảm bảo tính nhất quán khi biết rollback nếu server từ chối.",
					points:        2.0,
				},
			},
		},
		{
			examCode:    "DEVOPS-DRAFT",
			teacherKey:  adminEmail,
			classCode:   "K8S26M4P",
			title:       "[Bản nháp] Đề thực hành CI/CD & SQL Hardening (Sẵn sàng sửa/xóa câu)",
			description: "Bản nháp 5 câu thuộc lớp K8S26M4P tạo sẵn để test sửa câu hỏi, xóa câu hỏi (tự nén sort_order 1..N), ghi audit log và xuất bản đề.",
			duration:    45,
			startOffset: 24 * time.Hour,
			endOffset:   96 * time.Hour,
			status:      "draft",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Khi xóa một câu hỏi ở vị trí số 2 trong bản nháp có 5 câu, hệ thống nên xử lý cột sort_order của các câu còn lại như thế nào?",
					optionA:       "Tự động nén (compact) sort_order của các câu phía sau giảm đi 1 trong cùng transaction để luôn liên tục 1..4",
					optionB:       "Giữ nguyên lỗ hổng sort_order 1, 3, 4, 5",
					optionC:       "Xóa luôn toàn bộ các câu phía sau",
					optionD:       "Đặt toàn bộ sort_order về 0",
					correctOption: "A",
					explanation:   "Nén sort_order bằng SQL trong cùng transaction giúp thứ tự câu hỏi luôn sạch đẹp và nhất quán.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Đúng hay Sai: Một đề thi đã xuất bản (published) hoặc đã có sinh viên làm bài KHÔNG được phép xóa hoặc sửa nội dung câu hỏi trực tiếp.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. Khóa cứng đề đã xuất bản/có bài làm (trả 409 Conflict) bảo toàn tính công bằng và toàn vẹn khóa ngoại chấm điểm.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ bước kiểm thử tự động nên chạy trong CI Pipeline trước khi build image production:",
					optionA:       "go vet ./... và go test -count=1 ./...",
					optionB:       "Static linter frontend (oxlint --deny-warnings) và npm run build",
					optionC:       "Kiểm tra biên dịch đa tầng Docker image",
					optionD:       "Tắt toàn bộ test để deploy nhanh hơn",
					correctOption: "A,B,C",
					explanation:   "CI gate chạy static analysis, unit/integration test và production build giúp chặn lỗi trước khi phát hành.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Cloudflare Quick Tunnel nên dùng giao thức truyền tải nào khi mạng trường/công ty chặn UDP?",
					optionA:       "HTTP/2 (--protocol http2) qua TCP cổng 443",
					optionB:       "FTP chủ động trên cổng 21",
					optionC:       "ICMP Echo Request",
					optionD:       "Telnet cổng 23",
					correctOption: "A",
					explanation:   "Ép --protocol http2 giúp cloudflared thiết lập tunnel ổn định qua TCP/443 khi QUIC (UDP/7844) bị firewall chặn.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Vì sao không nên quay ngược trạng thái một đề thi từ 'published' về 'draft'?",
					optionA:       "Tránh phá vỡ lịch thi đã thông báo, gây race condition với sinh viên đang vào phòng thi hoặc sửa lén đề đã công bố",
					optionB:       "Vì PostgreSQL không cho cập nhật cột kiểu varchar",
					optionC:       "Vì bản nháp không thể lưu trong database",
					optionD:       "Vì giảng viên không thể nhân bản (clone) đề thi",
					correctOption: "A",
					explanation:   "Thay vì unpublish đề đã phát hành, giảng viên nên nhân bản (clone) sang đề nháp mới để chỉnh sửa an toàn.",
					points:        2.0,
				},
			},
		},
		// 8b. V21-SHOWCASE (Public Practice Showcase for v2.1.0: Reading Passage Cluster + Short Answer + Partial Credit)
		{
			examCode:      "V21-SHOWCASE",
			teacherKey:    adminEmail,
			classCode:     "",
			title:         "[v2.1 Công khai] Khảo thí Nâng cao: Bài đọc hiểu, Điền ngắn & Chấm từng phần",
			description:   "Đề mẫu công khai trình diễn trọn bộ tính năng v2.1.0: chùm câu hỏi bài đọc hiểu chung ngữ cảnh (cluster), câu điền đáp án ngắn và chấm điểm từng phần cân bằng.",
			duration:      25,
			startOffset:   -1 * time.Hour,
			endOffset:     21 * 24 * time.Hour,
			status:        "published",
			partialCredit: true,
			examMode:      ExamModePractice,
			maxAttempts:   func() *int { z := 0; return &z }(),
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					difficulty:    DifficultyEasy,
					groupKey:      "PASSAGE-RAG-1",
					passageText:   "[Tình huống kiến trúc hệ thống CUni RAG v2]\nHệ thống tìm kiếm tài liệu học phần sử dụng pipeline Hybrid Retrieval: văn bản PDF được tách thành các đoạn 512 tokens với overlap 64 tokens, tạo vector embeddings chuẩn hóa L2 và lưu trên PostgreSQL pgvector (HNSW). Khi truy vấn, hệ thống kết hợp tìm kiếm ngữ nghĩa (Cosine Similarity) với từ khóa BM25 rồi đưa Top-5 kết quả qua mô hình Cross-Encoder reranker.",
					prompt:        "[Bài đọc 1/3] Kích thước mỗi đoạn văn bản (chunk) và phần chồng lấn (overlap) trong pipeline trên lần lượt là bao nhiêu?",
					optionA:       "512 tokens và overlap 64 tokens",
					optionB:       "1024 tokens và overlap 128 tokens",
					optionC:       "256 tokens và không có overlap",
					optionD:       "128 tokens và overlap 32 tokens",
					correctOption: "A",
					explanation:   "Theo đoạn ngữ cảnh chung, tài liệu được tách thành chunk 512 tokens với overlap 64 tokens để giữ mạch ngữ cảnh.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeShortAnswer,
					difficulty:    DifficultyMedium,
					groupKey:      "PASSAGE-RAG-1",
					passageText:   "[Tình huống kiến trúc hệ thống CUni RAG v2]\nHệ thống tìm kiếm tài liệu học phần sử dụng pipeline Hybrid Retrieval: văn bản PDF được tách thành các đoạn 512 tokens với overlap 64 tokens, tạo vector embeddings chuẩn hóa L2 và lưu trên PostgreSQL pgvector (HNSW). Khi truy vấn, hệ thống kết hợp tìm kiếm ngữ nghĩa (Cosine Similarity) với từ khóa BM25 rồi đưa Top-5 kết quả qua mô hình Cross-Encoder reranker.",
					prompt:        "[Bài đọc 2/3 - Điền ngắn] Chỉ mục vector được cấu hình trên PostgreSQL pgvector trong kiến trúc trên tên viết tắt là gì?",
					correctOption: "HNSW | Hierarchical Navigable Small World",
					explanation:   "Đoạn ngữ cảnh ghi rõ vector embeddings được lưu trên PostgreSQL pgvector sử dụng chỉ mục HNSW.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					difficulty:    DifficultyHard,
					groupKey:      "PASSAGE-RAG-1",
					passageText:   "[Tình huống kiến trúc hệ thống CUni RAG v2]\nHệ thống tìm kiếm tài liệu học phần sử dụng pipeline Hybrid Retrieval: văn bản PDF được tách thành các đoạn 512 tokens với overlap 64 tokens, tạo vector embeddings chuẩn hóa L2 và lưu trên PostgreSQL pgvector (HNSW). Khi truy vấn, hệ thống kết hợp tìm kiếm ngữ nghĩa (Cosine Similarity) với từ khóa BM25 rồi đưa Top-5 kết quả qua mô hình Cross-Encoder reranker.",
					prompt:        "[Bài đọc 3/3 - Chấm từng phần] Chọn TẤT CẢ các kỹ thuật được kết hợp trong giai đoạn truy xuất và xếp hạng lại của pipeline trên:",
					optionA:       "Tìm kiếm ngữ nghĩa bằng Cosine Similarity trên vector L2",
					optionB:       "Tìm kiếm từ khóa theo thuật toán BM25",
					optionC:       "Xếp hạng lại Top-5 kết quả bằng Cross-Encoder reranker",
					optionD:       "Huấn luyện lại toàn bộ mô hình ngôn ngữ lớn (Pretraining) cho mỗi câu truy vấn",
					correctOption: "A,B,C",
					explanation:   "Pipeline kết hợp Cosine Similarity + BM25 (Hybrid Retrieval) và dùng Cross-Encoder reranker cho Top-5; câu có bật chấm từng phần cân bằng.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeShortAnswer,
					difficulty:    DifficultyEasy,
					prompt:        "[Điền ngắn] Mã trạng thái HTTP chuẩn trả về khi tạo tài nguyên mới thành công (Created) là số bao nhiêu?",
					correctOption: "201 | HTTP 201",
					explanation:   "HTTP 201 Created biểu thị yêu cầu thành công và đã tạo mới một tài nguyên trên server.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeShortAnswer,
					difficulty:    DifficultyMedium,
					prompt:        "[Điền ngắn] Trong SQL, từ khóa viết tắt dùng để sắp xếp kết quả theo thứ tự giảm dần (ví dụ ORDER BY score ___) là gì?",
					correctOption: "DESC | DESCENDING",
					explanation:   "ORDER BY column DESC sắp xếp bản ghi theo thứ tự giảm dần; hệ thống chấp nhận DESC hoặc DESCENDING không phân biệt hoa thường.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					difficulty:    DifficultyHard,
					prompt:        "[Chấm từng phần] Chọn TẤT CẢ phương thức HTTP có tính chất lũy đẳng (Idempotent) theo chuẩn RFC 9110:",
					optionA:       "GET",
					optionB:       "PUT",
					optionC:       "DELETE",
					optionD:       "POST",
					correctOption: "A,B,C",
					explanation:   "GET, PUT và DELETE là lũy đẳng (gọi lặp lại vẫn giữ cùng trạng thái tài nguyên cuối), còn POST thường tạo bản ghi mới mỗi lần gọi.",
					points:        2.0,
				},
			},
		},
		// 8c. V21-MATRIX (Public Practice Showcase for v2.1.0 Dynamic Difficulty Matrix: 9 Qs -> draws 1 Easy + 2 Medium + 1 Hard = 4 Qs / 10 pts)
		{
			examCode:           "V21-MATRIX",
			teacherKey:         adminEmail,
			classCode:          "",
			title:              "[v2.1 Công khai] Ma trận đề động theo Độ khó (Rút 1 Dễ · 2 TB · 1 Khó)",
			description:        "Ngân hàng đề gồm 9 câu (3 Dễ, 3 Trung bình, 3 Khó). Mỗi lượt thi máy chủ tự động rút ngẫu nhiên đúng 4 câu (1 Dễ + 2 Trung bình + 1 Khó = 10 điểm) để trải nghiệm tính năng rút đề theo ma trận.",
			duration:           15,
			startOffset:        -1 * time.Hour,
			endOffset:          21 * 24 * time.Hour,
			status:             "published",
			partialCredit:      true,
			examMode:           ExamModePractice,
			maxAttempts:        func() *int { z := 0; return &z }(),
			dynamicEasyCount:   1,
			dynamicMediumCount: 2,
			dynamicHardCount:   1,
			questions: []seedQuestionSpec{
				// 3 Easy questions (2.5 pts each)
				{
					questionType:  QuestionTypeSingle,
					difficulty:    DifficultyEasy,
					prompt:        "[Dễ #1] Giao thức nào chịu trách nhiệm phân giải tên miền sang địa chỉ IP?",
					optionA:       "DNS",
					optionB:       "DHCP",
					optionC:       "ICMP",
					optionD:       "ARP",
					correctOption: "A",
					explanation:   "DNS (Domain Name System) ánh xạ tên miền như cmcu.edu.vn sang địa chỉ IP.",
					points:        2.5,
				},
				{
					questionType:  QuestionTypeShortAnswer,
					difficulty:    DifficultyEasy,
					prompt:        "[Dễ #2 - Điền ngắn] Cổng TCP mặc định của giao thức SSH là số bao nhiêu?",
					correctOption: "22 | TCP 22",
					explanation:   "SSH sử dụng cổng chuẩn TCP 22.",
					points:        2.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					difficulty:    DifficultyEasy,
					prompt:        "[Dễ #3] Đúng hay Sai: Hàng đợi (Queue) hoạt động theo nguyên tắc FIFO (Vào trước, Ra trước).",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Queue là cấu trúc FIFO; Stack mới là LIFO.",
					points:        2.5,
				},
				// 3 Medium questions (2.5 pts each)
				{
					questionType:  QuestionTypeSingle,
					difficulty:    DifficultyMedium,
					prompt:        "[TB #1] Độ phức tạp thời gian trung bình của tìm kiếm nhị phân (Binary Search) trên mảng đã sắp xếp là bao nhiêu?",
					optionA:       "$O(\\log n)$",
					optionB:       "$O(n)$",
					optionC:       "$O(n \\log n)$",
					optionD:       "$O(1)$",
					correctOption: "A",
					explanation:   "Mỗi bước chia đôi khoảng tìm kiếm nên chi phí là O(log n).",
					points:        2.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					difficulty:    DifficultyMedium,
					prompt:        "[TB #2 - Chấm từng phần] Chọn TẤT CẢ các thuộc tính của giao dịch ACID trong cơ sở dữ liệu quan hệ:",
					optionA:       "Atomicity (Tính nguyên tử)",
					optionB:       "Consistency (Tính nhất quán)",
					optionC:       "Isolation (Tính cô lập)",
					optionD:       "Compression (Tính nén ảnh)",
					correctOption: "A,B,C",
					explanation:   "ACID gồm Atomicity, Consistency, Isolation và Durability.",
					points:        2.5,
				},
				{
					questionType:  QuestionTypeShortAnswer,
					difficulty:    DifficultyMedium,
					prompt:        "[TB #3 - Điền ngắn] Trong HTTP, mã trạng thái nào báo hiệu 'Không tìm thấy tài nguyên' (Not Found)?",
					correctOption: "404 | HTTP 404",
					explanation:   "HTTP 404 Not Found chỉ ra server không tìm thấy tài nguyên tương ứng URL.",
					points:        2.5,
				},
				// 3 Hard questions (2.5 pts each)
				{
					questionType:  QuestionTypeSingle,
					difficulty:    DifficultyHard,
					prompt:        "[Khó #1] Trong PostgreSQL, khóa `SELECT ... FOR UPDATE` trong transaction giúp ngăn chặn vấn đề đồng thời nào khi chấm/nộp bài?",
					optionA:       "Lost Update và Race Condition khi hai request cập nhật đồng thời cùng một bản ghi attempt",
					optionB:       "Lỗi tràn bộ nhớ CSS trên trình duyệt",
					optionC:       "Lỗi DNS không phân giải được localhost",
					optionD:       "Mất chứng chỉ TLS của Nginx",
					correctOption: "A",
					explanation:   "FOR UPDATE khóa mức dòng (row-level lock) cho đến hết transaction để đảm bảo cập nhật tuần tự an toàn.",
					points:        2.5,
				},
				{
					questionType:  QuestionTypeMultiple,
					difficulty:    DifficultyHard,
					prompt:        "[Khó #2 - Chấm từng phần] Chọn TẤT CẢ các đặc điểm đúng về Keyset (Cursor) Pagination so với OFFSET lớn:",
					optionA:       "Tránh chi phí quét bỏ hàng trăm nghìn dòng đầu của OFFSET",
					optionB:       "Không bị nhảy lặp/sót bản ghi khi có dữ liệu mới chèn vào đầu danh sách",
					optionC:       "Tận dụng trực tiếp Composite Index theo cột sắp xếp và khóa chính (created_at, id)",
					optionD:       "Yêu cầu phải xóa toàn bộ chỉ mục B-Tree trong bảng",
					correctOption: "A,B,C",
					explanation:   "Keyset pagination giữ hiệu năng ổn định O(log N) nhờ Composite B-Tree Index và không trôi trang.",
					points:        2.5,
				},
				{
					questionType:  QuestionTypeShortAnswer,
					difficulty:    DifficultyHard,
					prompt:        "[Khó #3 - Điền ngắn] Giao thức đẩy sự kiện một chiều từ server xuống trình duyệt qua Content-Type `text/event-stream` viết tắt là gì?",
					correctOption: "SSE | Server-Sent Events | Server Sent Events",
					explanation:   "SSE (Server-Sent Events) chạy trên HTTP chuẩn và hỗ trợ tự động kết nối lại qua EventSource.",
					points:        2.5,
				},
			},
		},
	}

	for _, spec := range v18Exams {
		tUser, okT := users[spec.teacherKey]
		if !okT {
			continue
		}
		var clsID *uint
		if spec.classCode != "" {
			if cls, okC := classrooms[spec.classCode]; okC {
				idCopy := cls.ID
				clsID = &idCopy
			}
		}
		ex, err := ensureDemoExam(db, spec, tUser.ID, clsID, now)
		if err != nil {
			slog.Warn("v1.8 seed failed to ensure exam", slog.String("exam_code", spec.examCode), slog.Any("error", err))
			continue
		}
		seededExams[spec.examCode] = ex
	}

	// Mark CLD-DONE and SOC-LIVE as same-faculty shared (Khoa CNTT -> 6 shared exams total).
	_ = db.Model(&Exam{}).Where("exam_code IN ?", []string{"CLD-DONE", "SOC-LIVE"}).Update("is_shared", true).Error

	// Enable v2.0.0 & v2.1.0 showcase flags: LLM-PUBLIC as unlimited Practice + Shuffle + Partial Credit,
	// and CLD-LIVE with shuffled A/B/C/D options so QA can test all modes immediately!
	_ = db.Model(&Exam{}).Where("exam_code = ?", "LLM-PUBLIC").Updates(map[string]interface{}{
		"exam_mode":       ExamModePractice,
		"max_attempts":    0,
		"shuffle_options": true,
		"partial_credit":  true,
	}).Error
	_ = db.Model(&Exam{}).Where("exam_code = ?", "CLD-LIVE").Update("shuffle_options", true).Error

	// Seed normalized CMC University Departments & Semesters catalog and bind active classrooms to HK1 2026-2027.
	deptSpecs := []Department{
		{Code: "FIT", Name: "Khoa Công nghệ thông tin", Description: "CNTT (ICT), Khoa học máy tính, An toàn thông tin & Kỹ thuật phần mềm", IsActive: true},
		{Code: "FAI", Name: "Khoa Trí tuệ nhân tạo & Khoa học dữ liệu", Description: "Trí tuệ nhân tạo, Học máy, Khoa học dữ liệu & RAG", IsActive: true},
		{Code: "FME", Name: "Khoa Vi điện tử & Viễn thông", Description: "Thiết kế vi mạch, Hệ thống nhúng, Hệ điều hành & IoT", IsActive: true},
		{Code: "FDE", Name: "Khoa Kinh tế số & TMĐT", Description: "Thương mại điện tử, Phân tích dữ liệu kinh doanh & BI", IsActive: true},
		{Code: "FFL", Name: "Khoa Ngoại ngữ & Kỹ năng số", Description: "Tiếng Anh CNTT, Nhật ngữ công nghệ & Kỹ năng học thuật", IsActive: true},
	}
	for _, d := range deptSpecs {
		var c int64
		if err := db.Model(&Department{}).Where("code = ?", d.Code).Count(&c).Error; err == nil && c == 0 {
			_ = db.Create(&d).Error
		}
	}

	semStartPrev := now.AddDate(0, -6, 0)
	semEndPrev := now.AddDate(0, -2, 0)
	semStartCur := now.AddDate(0, -1, 0)
	semEndCur := now.AddDate(0, 3, 0)
	semStartNext := now.AddDate(0, 4, 0)
	semEndNext := now.AddDate(0, 8, 0)
	semSpecs := []Semester{
		{Code: "2025-HK2", Name: "Học kỳ 2 năm học 2025-2026", StartDate: &semStartPrev, EndDate: &semEndPrev, IsCurrent: false, IsArchived: true},
		{Code: "2026-HK1", Name: "Học kỳ 1 năm học 2026-2027", StartDate: &semStartCur, EndDate: &semEndCur, IsCurrent: true, IsArchived: false},
		{Code: "2026-HK2", Name: "Học kỳ 2 năm học 2026-2027", StartDate: &semStartNext, EndDate: &semEndNext, IsCurrent: false, IsArchived: false},
	}
	var currentSem Semester
	for _, s := range semSpecs {
		var existing Semester
		if err := db.Where("code = ?", s.Code).First(&existing).Error; err != nil {
			_ = db.Create(&s).Error
			existing = s
		}
		if existing.IsCurrent {
			currentSem = existing
		}
	}
	if currentSem.ID > 0 {
		_ = db.Model(&Classroom{}).Where("semester_id IS NULL").Update("semester_id", currentSem.ID).Error
	}

	// 5. Add 30 rich Question Bank Items (+30 -> 145 total, +6 shared Khoa CNTT -> 18 shared total).
	v18BankItems := []QuestionBankItem{
		// --- GV001 (Cloud & DevOps / Architecture — 12 items, 4 shared) ---
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyEasy, QuestionType: QuestionTypeSingle, IsShared: true,
			Prompt:        "[v1.8] Lệnh Docker nào hiển thị danh sách tất cả container bao gồm cả container đã dừng?",
			OptionA:       "docker ps -a", OptionB: "docker images -q", OptionC: "docker volume ls", OptionD: "docker build .", CorrectOption: "A",
			Explanation:   "docker ps mặc định chỉ hiện container đang chạy; thêm cờ -a (all) sẽ hiện cả container đã dừng.",
			Points:        1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyEasy, QuestionType: QuestionTypeTrueFalse, IsShared: true,
			Prompt:        "[v1.8] Đúng hay Sai: Multi-stage Dockerfile giúp tách công cụ biên dịch (Go compiler, npm) khỏi image production cuối cùng.",
			OptionA:       "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation:   "Đúng. Image cuối chỉ chứa binary/dist đã build nên nhỏ gọn và ít bề mặt tấn công hơn.",
			Points:        1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyMedium, QuestionType: QuestionTypeSingle, IsShared: true,
			Prompt:        "[v1.8] Trong PostgreSQL, lệnh EXPLAIN ANALYZE giúp kỹ sư kiểm tra điều gì?",
			OptionA:       "Kế hoạch thực thi thực tế (Index Scan vs Seq Scan), số dòng xử lý và thời gian chạy từng bước của câu SQL", OptionB: "Danh sách mật khẩu người dùng", OptionC: "Dung lượng RAM trống của máy client", OptionD: "Tốc độ mạng Wi-Fi của trình duyệt", CorrectOption: "A",
			Explanation:   "EXPLAIN ANALYZE thực thi truy vấn và báo cáo chi tiết chi phí, index được dùng và độ trễ thực tế.",
			Points:        1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyMedium, QuestionType: QuestionTypeMultiple, IsShared: true,
			Prompt:        "[v1.8] Chọn TẤT CẢ đặc điểm của giao thức Server-Sent Events (SSE):",
			OptionA:       "Truyền sự kiện một chiều từ Server xuống Client trên HTTP với Content-Type: text/event-stream", OptionB: "Hỗ trợ tự động kết nối lại khi đứt mạng", OptionC: "Bắt buộc dùng giao thức nhị phân tùy biến không qua HTTP", OptionD: "Hoạt động thân thiện với tường lửa HTTP/HTTPS chuẩn", CorrectOption: "A,B,D",
			Explanation:   "SSE dùng chuẩn HTTP thuần text/event-stream, rất nhẹ cho thông báo và live dashboard một chiều.",
			Points:        1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyMedium, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Khi thiết kế Composite Index cho truy vấn Keyset `WHERE user_id = ? ORDER BY created_at DESC, id DESC`, thứ tự cột tối ưu nhất là gì?",
			OptionA:       "(user_id, created_at DESC, id DESC)", OptionB: "(id ASC, user_id)", OptionC: "(message, title)", OptionD: "(is_read)", CorrectOption: "A",
			Explanation:   "Đặt cột lọc đẳng thức (user_id) trước, tiếp theo là các cột sắp xếp (created_at DESC, id DESC) để PostgreSQL dùng Index Scan không cần sort.",
			Points:        1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyHard, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Vì sao nên dùng SELECT ... FOR UPDATE kết hợp thứ tự khóa nhất quán (lock ordering) giữa bảng classrooms và exams?",
			OptionA:       "Ngăn chặn đồng thời Race Condition và Deadlock vòng tròn giữa các transaction song song trên PostgreSQL", OptionB: "Để tắt toàn bộ kiểm tra khóa ngoại", OptionC: "Để bỏ qua bước kiểm tra quyền giảng viên", OptionD: "Để giảm độ chính xác của điểm số", CorrectOption: "A",
			Explanation:   "Khóa cùng thứ tự (ví dụ classrooms FOR SHARE trước exams FOR UPDATE) triệt tiêu điều kiện chu trình chờ gây Deadlock.",
			Points:        2.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyEasy, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Mục đích của file .dockerignore trong thư mục dự án là gì?",
			OptionA:       "Loại trừ các tệp không cần thiết (.git, logs, uploads, node_modules) khỏi Docker build context để build nhanh và sạch hơn", OptionB: "Tự động xóa mã nguồn sau khi build", OptionC: "Chặn container kết nối tới PostgreSQL", OptionD: "Khóa không cho chạy docker compose up", CorrectOption: "A",
			Explanation:   ".dockerignore giảm kích thước build context và tránh rò rỉ file cục bộ (.env, logs) vào image.",
			Points:        1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyMedium, QuestionType: QuestionTypeTrueFalse,
			Prompt:        "[v1.8] Đúng hay Sai: Dùng docker-entrypoint.sh với lệnh `exec \"$@\"` giúp tiến trình ứng dụng nhận trực tiếp tín hiệu SIGTERM (PID 1) để Graceful Shutdown.",
			OptionA:       "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation:   "Đúng. `exec` thay thế tiến trình shell bằng binary Go nên SIGTERM từ Docker đi thẳng vào server để đóng kết nối an toàn.",
			Points:        1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyHard, QuestionType: QuestionTypeMultiple,
			Prompt:        "[v1.8] Chọn TẤT CẢ lý do mã lớp Base32 8 ký tự (bỏ 0/O, 1/I) kết hợp UUID v7 hiệu quả cho quy mô hàng triệu lớp:",
			OptionA:       "Không gian 32^8 (~1.1 nghìn tỷ mã) cho mã ngắn dễ đọc khi chiếu lên máy chiếu", OptionB:       "UUID v7 128-bit loại bỏ hoàn toàn nguy cơ trùng khi chia sẻ link/QR mời tự động", OptionC:       "Giảm lỗi gõ nhầm giữa số 0 với chữ O hoặc số 1 với chữ I", OptionD:       "Chỉ cho phép tạo tối đa 100 lớp học trong cả hệ thống", CorrectOption: "A,B,C",
			Explanation:   "Crockford-style Base32 tối ưu cho con người đọc/nhập tay, còn UUID v7 tối ưu cho link/QR và B-Tree index.",
			Points:        2.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyHard, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Khi nào worker tự động chấm bài hết giờ cần cộng thêm khoảng ân hạn (SaveGracePeriod) trước khi chốt điểm?",
			OptionA:       "Để các gói tin lưu bài cuối cùng đang trên đường truyền kịp về server trước khi hệ thống khóa bài thi", OptionB:       "Để cho phép sinh viên làm bài thêm 2 tiếng không giới hạn", OptionC:       "Để bỏ qua câu trả lời của sinh viên ở câu cuối cùng", OptionD:       "Để tắt hoàn toàn kiểm tra hết giờ trên server", CorrectOption: "A",
			Explanation:   "Grace period ngắn (vài giây) hấp thụ độ trễ mạng (network jitter) ở giây cuối mà không ảnh hưởng công bằng kỳ thi.",
			Points:        2.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyMedium, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Trong kiến trúc 3-tier Docker Compose (Nginx Frontend + Go API + PostgreSQL), healthcheck `service_healthy` giúp gì?",
			OptionA:       "Đảm bảo PostgreSQL sẵn sàng nhận kết nối trước khi Backend khởi động và chạy migration", OptionB:       "Tự động tạo chứng chỉ SSL wildcard trên Internet", OptionC:       "Thay thế hoàn toàn bước chạy unit test", OptionD:       "Gộp tất cả 3 container thành 1 tiến trình duy nhất", CorrectOption: "A",
			Explanation:   "depends_on với condition: service_healthy tránh lỗi crash loop lúc boot khi DB chưa mở cổng.",
			Points:        1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Cloud & DevOps", Difficulty: DifficultyEasy, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Header HTTP nào giúp client nhận biết mã kết quả chuẩn hóa (ví dụ SUCCESS_OK, VALIDATION_FAILED) ngay ở lớp HTTP header?",
			OptionA:       "X-Response-Code", OptionB: "X-Powered-By", OptionC: "Accept-Encoding", OptionD: "User-Agent", CorrectOption: "A",
			Explanation:   "X-Response-Code đồng bộ với trường `code` trong JSON payload và trường `response_code` trong structured log.",
			Points:        1.0,
		},

		// --- GV002 (SOC & AppSec — 6 items, 2 shared) ---
		{
			TeacherID: teacher2.ID, Category: "SOC & AppSec", Difficulty: DifficultyEasy, QuestionType: QuestionTypeSingle, IsShared: true,
			Prompt:        "[v1.8] Tấn công CSRF (Cross-Site Request Forgery) khó xảy ra hơn khi ứng dụng sử dụng cơ chế xác thực nào?",
			OptionA:       "JWT gửi qua header Authorization: Bearer (không tự động đính kèm bởi trình duyệt như cookie mặc định)", OptionB: "Lưu mật khẩu plaintext trên URL query string", OptionC: "Tắt toàn bộ CORS policy bằng wildcard * kèm credentials", OptionD: "Dùng HTTP GET cho thao tác xóa tài khoản", CorrectOption: "A",
			Explanation:   "Trình duyệt không tự gửi custom Authorization header từ trang cross-site độc hại như cookie thông thường.",
			Points:        1.0,
		},
		{
			TeacherID: teacher2.ID, Category: "SOC & AppSec", Difficulty: DifficultyMedium, QuestionType: QuestionTypeMultiple, IsShared: true,
			Prompt:        "[v1.8] Chọn TẤT CẢ biện pháp an toàn khi phục vụ tệp đính kèm do người dùng tải lên:",
			OptionA:       "Lưu file bằng tên sinh ngẫu nhiên (UUID) và xác định MIME từ phần mở rộng chuẩn hóa lưu trên server", OptionB:       "Chỉ cho phép inline preview với danh sách định dạng an toàn (PDF, PNG/JPG, TXT/CSV/MD) kèm nosniff", OptionC:       "Kiểm tra bảng ownership trước khi cho phép gắn tệp đã upload vào thông báo lớp", OptionD:       "Cho phép phục vụ file .html và .svg inline trực tiếp trên cùng domain chứa JWT", CorrectOption: "A,B,C",
			Explanation:   "Allowlist MIME + nosniff + ownership table chặn cả Stored XSS lẫn đánh cắp/gắn chéo file giữa các giảng viên.",
			Points:        1.5,
		},
		{
			TeacherID: teacher2.ID, Category: "SOC & AppSec", Difficulty: DifficultyEasy, QuestionType: QuestionTypeTrueFalse,
			Prompt:        "[v1.8] Đúng hay Sai: Khi tài khoản bị thu hồi phiên hoặc đổi vai trò, nên ngắt cả kết nối SSE đang mở bên cạnh việc tăng token_version.",
			OptionA:       "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation:   "Đúng. Kết nối SSE là long-lived stream nên cần đóng chủ động ở Hub ngay khi quyền thay đổi.",
			Points:        1.0,
		},
		{
			TeacherID: teacher2.ID, Category: "SOC & AppSec", Difficulty: DifficultyMedium, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Khi một sinh viên đang làm bài có thời gian gia hạn (extra_minutes > 0) sau exam.EndTime, quy tắc Rule 3B yêu cầu hệ thống làm gì?",
			OptionA:       "Tiếp tục ẩn đáp án đúng/giải thích và tạm chặn tạo đơn phúc khảo cho đến khi lượt thi gia hạn hoàn tất hoặc hết hạn", OptionB:       "Công bố ngay toàn bộ đáp án đúng cho các sinh viên đã nộp trước", OptionC:       "Hủy bỏ bài thi của sinh viên được gia hạn", OptionD:       "Cho phép giảng viên sửa đáp án đúng giữa lúc đang thi", CorrectOption: "A",
			Explanation:   "Ẩn đáp án cho tới khi mọi thí sinh (kể cả thí sinh được gia hạn) hoàn tất giúp ngăn lộ đề tuyệt đối.",
			Points:        1.5,
		},
		{
			TeacherID: teacher2.ID, Category: "SOC & AppSec", Difficulty: DifficultyHard, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Vì sao cần giới hạn số kết nối SSE đồng thời trên mỗi user (per-user connection cap)?",
			OptionA:       "Chống cạn kiệt file descriptor / goroutine / bộ nhớ khi một tài khoản mở hàng trăm tab hoặc bị lạm dụng DoS", OptionB:       "Để ngăn user nhận quá 1 thông báo mỗi ngày", OptionC:       "Vì giao thức HTTP/1.1 chỉ cho phép 1 user trên toàn server", OptionD:       "Để vô hiệu hóa tính năng thông báo", CorrectOption: "A",
			Explanation:   "Per-user cap (ví dụ tối đa 5 kết nối SSE/user, đẩy kết nối cũ nhất khi vượt) giữ server ổn định trước lạm dụng.",
			Points:        2.0,
		},
		{
			TeacherID: teacher2.ID, Category: "SOC & AppSec", Difficulty: DifficultyHard, QuestionType: QuestionTypeMultiple,
			Prompt:        "[v1.8] Chọn TẤT CẢ sự kiện nên được ghi vào bảng AuditLog để phục vụ truy vết khiếu nại thi cử:",
			OptionA:       "Cập nhật điểm sau phúc khảo, buộc thu bài, gia hạn thời gian, cấp quyền thi lại", OptionB:       "Sửa/xóa câu hỏi trong bản nháp và sự kiện vi phạm rời màn hình của thí sinh", OptionC:       "Đặt lại mật khẩu sinh viên bởi giảng viên/quản trị viên", OptionD:       "Di chuyển con trỏ chuột trên trang đăng nhập chưa đăng nhập", CorrectOption: "A,B,C",
			Explanation:   "AuditLog ghi các hành động làm thay đổi trạng thái nghiệp vụ, điểm số, đề thi và tính toàn vẹn phòng thi.",
			Points:        2.0,
		},

		// --- GV003 (AI Tạo sinh & RAG — 6 items) ---
		{
			TeacherID: teacher3.ID, Category: "AI Tạo sinh & RAG", Difficulty: DifficultyEasy, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Embedding vector của hai câu văn có ý nghĩa gần giống nhau thường có đặc điểm gì?",
			OptionA:       "Cosine Similarity gần 1 (nằm gần nhau trong không gian vector)", OptionB: "Độ dài ký tự bắt buộc bằng nhau tuyệt đối", OptionC: "Luôn có giá trị bằng 0 ở mọi chiều", OptionD: "Không thể lưu trong cơ sở dữ liệu", CorrectOption: "A",
			Explanation:   "Mô hình Embedding ánh xạ ngữ nghĩa tương đồng về các điểm gần nhau trong không gian nhiều chiều.",
			Points:        1.0,
		},
		{
			TeacherID: teacher3.ID, Category: "AI Tạo sinh & RAG", Difficulty: DifficultyEasy, QuestionType: QuestionTypeTrueFalse,
			Prompt:        "[v1.8] Đúng hay Sai: Context Window là giới hạn tổng số token (đầu vào + đầu ra) mà LLM có thể xử lý trong một lượt suy luận.",
			OptionA:       "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation:   "Đúng. Quản lý context window và chọn lọc tài liệu truy xuất là yếu tố then chốt khi xây dựng ứng dụng LLM.",
			Points:        1.0,
		},
		{
			TeacherID: teacher3.ID, Category: "AI Tạo sinh & RAG", Difficulty: DifficultyMedium, QuestionType: QuestionTypeMultiple,
			Prompt:        "[v1.8] Chọn TẤT CẢ kỹ thuật kết hợp giúp tăng chất lượng truy xuất (Retrieval) trong hệ thống RAG:",
			OptionA:       "Hybrid Search kết hợp BM25 (từ khóa) và Dense Vector Search (ngữ nghĩa)", OptionB:       "Reranking bằng Cross-Encoder cho top-K ứng viên", OptionC:       "Lọc metadata (khoa, môn học, thời gian) trước hoặc trong lúc truy vấn", OptionD:       "Xáo trộn ngẫu nhiên toàn bộ tài liệu và lấy 1 đoạn bất kỳ", CorrectOption: "A,B,C",
			Explanation:   "Hybrid search + metadata filtering + reranking cải thiện rõ rệt cả Recall lẫn Precision.",
			Points:        1.5,
		},
		{
			TeacherID: teacher3.ID, Category: "AI Tạo sinh & RAG", Difficulty: DifficultyMedium, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Chỉ số Faithfulness trong đánh giá hệ thống RAG đo lường điều gì?",
			OptionA:       "Mức độ câu trả lời được tạo ra bám sát hoàn toàn vào ngữ cảnh tài liệu đã truy xuất, không tự bịa thêm thông tin", OptionB:       "Tốc độ tải trang HTML trên trình duyệt", OptionC:       "Số lượng GPU trong cụm máy chủ", OptionD:       "Độ dài tên tệp PDF nguồn", CorrectOption: "A",
			Explanation:   "Faithfulness kiểm tra tính trung thực của câu trả lời đối với ngữ cảnh nguồn nhằm kiểm soát Hallucination.",
			Points:        1.5,
		},
		{
			TeacherID: teacher3.ID, Category: "AI Tạo sinh & RAG", Difficulty: DifficultyHard, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Thuật toán HNSW (Hierarchical Navigable Small World) trong Vector Database dùng để làm gì?",
			OptionA:       "Lập chỉ mục tìm kiếm láng giềng gần nhất xấp xỉ (ANN) cực nhanh với độ chính xác cao trên hàng triệu vector", OptionB:       "Mã hóa dữ liệu đối xứng thay thế AES-256", OptionC:       "Nén video H.265 sang MP4", OptionD:       "Cân bằng tải DNS toàn cầu", CorrectOption: "A",
			Explanation:   "HNSW xây đồ thị nhiều tầng giúp tìm top-K vector gần nhất nhanh hơn nhiều lần so với quét tuyến tính brute-force.",
			Points:        2.0,
		},
		{
			TeacherID: teacher3.ID, Category: "AI Tạo sinh & RAG", Difficulty: DifficultyHard, QuestionType: QuestionTypeMultiple,
			Prompt:        "[v1.8] Chọn TẤT CẢ kỹ thuật giảm chi phí suy luận (Inference Cost) khi triển khai LLM ở quy mô trường học:",
			OptionA:       "Prompt Caching cho phần system prompt và tài liệu dùng chung lặp lại", OptionB:       "Định tuyến câu hỏi đơn giản sang mô hình nhỏ/nhanh (Model Routing)", OptionC:       "Quantization (INT8/FP8/4-bit) khi tự vận hành mô hình open-weights", OptionD:       "Nhân bản lặp lại cùng một prompt 10 lần cho mỗi câu hỏi", CorrectOption: "A,B,C",
			Explanation:   "Caching, routing theo độ khó và quantization là 3 đòn bẩy tối ưu chi phí + độ trễ phổ biến nhất.",
			Points:        2.0,
		},

		// --- GV004 (Mobile & Clean Architecture — 6 items) ---
		{
			TeacherID: teacher4.ID, Category: "Phát triển Di động", Difficulty: DifficultyEasy, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Vì sao không nên thực hiện truy vấn mạng hoặc đọc tệp lớn trực tiếp trên Main (UI) Thread?",
			OptionA:       "Gây treo khung hình (jank/ANR) làm ứng dụng không phản hồi thao tác chạm của người dùng", OptionB:       "Vì Main Thread không có quyền truy cập biến toàn cục", OptionC:       "Vì hệ điều hành cấm vẽ giao diện trên Main Thread", OptionD:       "Để tăng dung lượng bộ cài đặt ứng dụng", CorrectOption: "A",
			Explanation:   "Main Thread phải giữ thời gian xử lý mỗi khung hình dưới ~16ms (60fps) hoặc ~8ms (120fps); I/O phải chạy bất đồng bộ.",
			Points:        1.0,
		},
		{
			TeacherID: teacher4.ID, Category: "Phát triển Di động", Difficulty: DifficultyEasy, QuestionType: QuestionTypeTrueFalse,
			Prompt:        "[v1.8] Đúng hay Sai: Khi người dùng thu phóng cỡ chữ hệ thống (Accessibility / Dynamic Type), bố cục ứng dụng tốt cần co giãn linh hoạt mà không bị tràn chữ.",
			OptionA:       "Đúng", OptionB: "Sai", CorrectOption: "A",
			Explanation:   "Đúng. Hỗ trợ Dynamic Type và độ tương phản đạt chuẩn WCAG là yêu cầu quan trọng về khả năng tiếp cận (a11y).",
			Points:        1.0,
		},
		{
			TeacherID: teacher4.ID, Category: "Phát triển Di động", Difficulty: DifficultyMedium, QuestionType: QuestionTypeMultiple,
			Prompt:        "[v1.8] Chọn TẤT CẢ lợi ích của việc tách lớp Repository khỏi tầng UI/ViewModel:",
			OptionA:       "Dễ viết unit test cho logic nghiệp vụ bằng mock/fake repository mà không cần mạng thật", OptionB:       "Có thể đổi nguồn dữ liệu (REST -> Cache/SQLite) mà không sửa code màn hình UI", OptionC:       "Giảm trùng lặp mã gọi API và chuẩn hóa xử lý lỗi", OptionD:       "Loại bỏ hoàn toàn nhu cầu xây dựng giao diện người dùng", CorrectOption: "A,B,C",
			Explanation:   "Tách lớp UI -> Logic/Service -> Repository tạo kiến trúc sạch, dễ mở rộng và kiểm thử độc lập.",
			Points:        1.5,
		},
		{
			TeacherID: teacher4.ID, Category: "Phát triển Di động", Difficulty: DifficultyMedium, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Cơ chế Debounce trên ô tìm kiếm (search input) có tác dụng gì?",
			OptionA:       "Chỉ gọi API tìm kiếm sau khi người dùng ngừng gõ một khoảng thời gian ngắn (ví dụ 300ms), giảm tải request thừa", OptionB:       "Chặn người dùng nhập quá 3 ký tự", OptionC:       "Gửi đồng thời 5 request cho mỗi phím bấm", OptionD:       "Tự động xóa lịch sử tìm kiếm mỗi giây", CorrectOption: "A",
			Explanation:   "Debounce tránh spam server khi người dùng đang gõ liên tục và ngăn race condition hiển thị kết quả cũ đè kết quả mới.",
			Points:        1.5,
		},
		{
			TeacherID: teacher4.ID, Category: "Phát triển Di động", Difficulty: DifficultyHard, QuestionType: QuestionTypeSingle,
			Prompt:        "[v1.8] Khi đồng bộ dữ liệu offline lên server, sử dụng Idempotency Key trong header request nhằm giải quyết vấn đề gì?",
			OptionA:       "Đảm bảo khi mạng chập chờn khiến client gửi lại (retry) cùng một thao tác tạo mới, server không tạo ra bản ghi trùng lặp", OptionB:       "Tự động nén ảnh trước khi upload", OptionC:       "Bỏ qua xác thực JWT cho người dùng di động", OptionD:       "Tắt cơ chế retry khi mất mạng", CorrectOption: "A",
			Explanation:   "Idempotency Key giúp các yêu cầu POST retry trở nên an toàn tuyệt đối trong môi trường mạng di động không ổn định.",
			Points:        2.0,
		},
		{
			TeacherID: teacher4.ID, Category: "Phát triển Di động", Difficulty: DifficultyHard, QuestionType: QuestionTypeMultiple,
			Prompt:        "[v1.8] Chọn TẤT CẢ nguyên nhân phổ biến gây rò rỉ bộ nhớ (Memory Leak) trong ứng dụng SPA / Mobile:",
			OptionA:       "Đăng ký event listener / EventSource (SSE) / setInterval nhưng quên hủy (cleanup) khi component unmount", OptionB:       "Giữ tham chiếu mạnh tới DOM node hoặc Activity đã đóng trong closure/cache không giới hạn", OptionC:       "Tạo Blob URL (`URL.createObjectURL`) liên tục mà không gọi `URL.revokeObjectURL`", OptionD:       "Đặt biến cục bộ đơn giản bên trong một hàm ngắn đã kết thúc", CorrectOption: "A,B,C",
			Explanation:   "Luôn cleanup EventSource, listener, timer và revoke Blob URL trong hàm dọn dẹp vòng đời component.",
			Points:        2.0,
		},
		// --- +3 v2.1.0 Bank items (Short Answer + Clustered Passage) ---
		{
			TeacherID: primaryTeacher.ID, Category: "Cơ sở dữ liệu", Difficulty: DifficultyEasy, QuestionType: QuestionTypeShortAnswer,
			Prompt:        "[v2.1 Điền ngắn] Lệnh SQL dùng để xóa toàn bộ dữ liệu trong bảng và reset sequence nhanh hơn DELETE FROM (thường dùng khi reset snapshot) là gì?",
			CorrectOption: "TRUNCATE | TRUNCATE TABLE",
			Explanation:   "TRUNCATE TABLE giải phóng page dữ liệu ngay lập tức và hỗ trợ RESTART IDENTITY CASCADE trên PostgreSQL.",
			Points:        1.5,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Mạng máy tính", Difficulty: DifficultyMedium, QuestionType: QuestionTypeShortAnswer,
			Prompt:        "[v2.1 Điền ngắn] Cổng TCP mặc định của giao thức HTTPS (TLS) là số bao nhiêu?",
			CorrectOption: "443",
			Explanation:   "HTTPS chạy trên cổng chuẩn TCP 443 (còn HTTP mặc định chạy trên cổng 80).",
			Points:        1.0,
		},
		{
			TeacherID: primaryTeacher.ID, Category: "Bài đọc hiểu", Difficulty: DifficultyMedium, QuestionType: QuestionTypeSingle, GroupKey: "BANK-PASSAGE-SSE",
			PassageText:   "[Ngữ cảnh Bank - Realtime SSE]\nMáy chủ CUni Exam sử dụng Server-Sent Events (text/event-stream) với heartbeat mỗi 25 giây để đẩy thông báo vi phạm và gia hạn thời gian xuống trình duyệt thí sinh mà không cần mở WebSocket hai chiều.",
			Prompt:        "[v2.1 Chùm câu hỏi] Kiểu MIME chuẩn của giao thức Server-Sent Events (SSE) được sử dụng là gì?",
			OptionA:       "text/event-stream", OptionB: "application/octet-stream", OptionC: "multipart/form-data", OptionD: "text/csv",
			CorrectOption: "A",
			Explanation:   "SSE chuẩn hóa response header Content-Type: text/event-stream để EventSource API tự động kết nối lại khi đứt mạng.",
			Points:        1.5,
		},
	}

	for _, item := range v18BankItems {
		if item.TeacherID == 0 {
			continue
		}
		ensureQuestionBankItem(db, item)
	}

	// 6. Seed 18 completed attempts on CLD-DONE (10) & SOC-DONE (8) + 6 live in_progress attempts on CLD-LIVE (3) & SOC-LIVE (3) (+24 -> 74 total).
	v18Attempts := []seedAttemptSpec{
		// CLD-DONE (6 questions: A, A,B,D, A, A, A, A,B,C -> total 10.0 pts)
		{examCode: "CLD-DONE", studentEmail: "student@test.com", violationCount: 0, submittedAgo: 49 * time.Hour, choices: []string{"A", "A,B,D", "A", "A", "A", "A,B,C"}},   // 10.0
		{examCode: "CLD-DONE", studentEmail: "student2@test.com", violationCount: 0, submittedAgo: 49 * time.Hour, choices: []string{"A", "A,B,D", "A", "A", "A", "A,B"}},    // 8.5
		{examCode: "CLD-DONE", studentEmail: "student3@test.com", violationCount: 0, submittedAgo: 50 * time.Hour, choices: []string{"A", "A,B", "A", "A", "A", "A,B,C"}},    // 8.0
		{examCode: "CLD-DONE", studentEmail: "student4@test.com", violationCount: 0, submittedAgo: 50 * time.Hour, choices: []string{"A", "A,B,D", "B", "A", "B", "A,B,C"}},  // 7.0
		{examCode: "CLD-DONE", studentEmail: "student5@test.com", violationCount: 1, submittedAgo: 50 * time.Hour, choices: []string{"A", "A,B", "A", "B", "A", "A,B,C"}},    // 6.0
		{examCode: "CLD-DONE", studentEmail: "student6@test.com", violationCount: 0, submittedAgo: 51 * time.Hour, choices: []string{"A", "A,B,D", "A", "B", "A", "A,B"}},    // 6.5
		{examCode: "CLD-DONE", studentEmail: "student7@test.com", violationCount: 0, submittedAgo: 51 * time.Hour, choices: []string{"A", "A,B,D", "A", "A", "B", "A,B,C"}},  // 8.5
		{examCode: "CLD-DONE", studentEmail: "student8@test.com", violationCount: 2, submittedAgo: 51 * time.Hour, choices: []string{"B", "A,B", "A", "B", "A", "A"}},        // 3.0
		{examCode: "CLD-DONE", studentEmail: "student9@test.com", violationCount: 1, submittedAgo: 51 * time.Hour, choices: []string{"A", "A,B", "B", "A", "B", "A,B,C"}},    // 5.0
		{examCode: "CLD-DONE", studentEmail: "student10@test.com", violationCount: 3, submittedAgo: 51 * time.Hour, teacherNote: "Tự động thu bài do vượt 3 lần vi phạm", choices: []string{"A", "A", "A", "", "", ""}}, // 3.0

		// SOC-DONE (6 questions: A, A,B,C, B, A, A, A -> total 10.0 pts)
		{examCode: "SOC-DONE", studentEmail: "student@test.com", violationCount: 0, submittedAgo: 37 * time.Hour, choices: []string{"A", "A,B,C", "B", "A", "A", "A"}},   // 10.0
		{examCode: "SOC-DONE", studentEmail: "student2@test.com", violationCount: 0, submittedAgo: 37 * time.Hour, choices: []string{"A", "A,B,C", "B", "A", "B", "A"}},  // 8.5
		{examCode: "SOC-DONE", studentEmail: "student4@test.com", violationCount: 0, submittedAgo: 38 * time.Hour, choices: []string{"A", "A,B", "B", "A", "A", "A"}},    // 8.0
		{examCode: "SOC-DONE", studentEmail: "student5@test.com", violationCount: 1, submittedAgo: 38 * time.Hour, choices: []string{"A", "A,B,C", "A", "B", "A", "A"}},  // 6.5
		{examCode: "SOC-DONE", studentEmail: "student6@test.com", violationCount: 0, submittedAgo: 38 * time.Hour, choices: []string{"A", "A,B", "B", "B", "A", "A"}},    // 6.0
		{examCode: "SOC-DONE", studentEmail: "student9@test.com", violationCount: 2, submittedAgo: 39 * time.Hour, choices: []string{"B", "A,B", "B", "A", "B", "B"}},    // 3.5
		{examCode: "SOC-DONE", studentEmail: "student13@test.com", violationCount: 0, submittedAgo: 39 * time.Hour, choices: []string{"A", "A,B,C", "B", "A", "A", "B"}}, // 8.5
		{examCode: "SOC-DONE", studentEmail: "student14@test.com", violationCount: 0, submittedAgo: 39 * time.Hour, choices: []string{"A", "A,B,C", "B", "B", "A", "A"}}, // 8.0
	}

	seededV18Attempts := make(map[string]ExamAttempt, len(v18Attempts))
	for _, as := range v18Attempts {
		ex, okEx := seededExams[as.examCode]
		st, okSt := users[as.studentEmail]
		if !okEx || !okSt {
			continue
		}
		att, err := ensureCompletedDemoAttempt(db, ex, st.ID, as, now)
		if err != nil {
			slog.Warn("v1.8 seed failed to ensure attempt", slog.String("exam_code", as.examCode), slog.String("student", as.studentEmail), slog.Any("error", err))
			continue
		}
		seededV18Attempts[as.examCode+":"+as.studentEmail] = att
	}

	// 6a. Seed 4 realistic completed attempts on V21-SHOWCASE (including alternate/synonym short-answer texts
	// so teachers can test 1-click grouped short-answer review & batch regrading out of the box, and students
	// immediately have real entries in Mistake Notebook).
	if v21Ex, ok := seededExams["V21-SHOWCASE"]; ok {
		var v21Qs []Question
		_ = db.Where("exam_id = ?", v21Ex.ID).Order("sort_order ASC, id ASC").Find(&v21Qs).Error
		if len(v21Qs) >= 6 {
			v21Specs := []struct {
				email   string
				ago     time.Duration
				answers []string
			}{
				// Q1 single(A), Q2 short(HNSW), Q3 multi(A,B,C), Q4 short(201), Q5 short(DESC), Q6 multi(A,B,C)
				{"student@test.com", 95 * time.Minute, []string{"A", "pgvector HNSW", "A,B", "201 Created", "DESC", "A,B,C"}},
				{"student2@test.com", 75 * time.Minute, []string{"A", "HNSW", "A,B,C", "201 Created", "ORDER BY DESC", "A,B"}},
				{"student3@test.com", 55 * time.Minute, []string{"B", "pgvector HNSW", "A,B,C", "201", "DESC", "A,C,D"}},
				{"student6@test.com", 35 * time.Minute, []string{"A", "hnsw", "A,B,C", "HTTP 201", "DESCENDING", "A,B,C"}},
			}
			for _, spec := range v21Specs {
				st, okSt := users[spec.email]
				if !okSt {
					continue
				}
				var existingCount int64
				_ = db.Model(&ExamAttempt{}).Where("exam_id = ? AND user_id = ?", v21Ex.ID, st.ID).Count(&existingCount).Error
				if existingCount > 0 {
					continue
				}
				started := now.Add(-spec.ago - 14*time.Minute)
				submitted := now.Add(-spec.ago)
				att := ExamAttempt{
					ExamID:        v21Ex.ID,
					UserID:        st.ID,
					AttemptNumber: 1,
					Status:        "completed",
					StartedAt:     started,
					LastSavedAt:   &submitted,
					SubmittedAt:   &submitted,
				}
				if err := db.Create(&att).Error; err != nil {
					continue
				}
				var totalScore float64
				correctCnt := 0
				for i, q := range v21Qs {
					chosen := spec.answers[i]
					isCorr, pts := ScoreQuestionAttempt(q, chosen, v21Ex.PartialCredit)
					totalScore += pts
					if isCorr {
						correctCnt++
					}
					cCopy := chosen
					_ = db.Create(&AttemptAnswer{
						AttemptID:     att.ID,
						QuestionID:    q.ID,
						ChosenOption:  &cCopy,
						IsCorrect:     isCorr,
						PointsAwarded: pts,
						UpdatedAt:     submitted,
					}).Error
				}
				_ = db.Model(&att).Updates(map[string]interface{}{
					"score":         totalScore,
					"correct_count": correctCnt,
					"wrong_count":   len(v21Qs) - correctCnt,
				}).Error
			}
		}
	}

	// 6b. Seed 6 additional live `in_progress` attempts (3 on CLD-LIVE, 3 on SOC-LIVE -> 9 live total),
	// including 2 students with ExtraMinutes > 0 so Live Proctoring displays extended-time badges & countdowns!
	seedLiveAttempts := func(examCode string, specs []struct {
		email          string
		startedAgo     time.Duration
		violationCount int
		answeredCount  int
		extraMinutes   int
	}) {
		ex, ok := seededExams[examCode]
		if !ok {
			return
		}
		var qs []Question
		_ = db.Where("exam_id = ?", ex.ID).Order("sort_order ASC, id ASC").Find(&qs).Error
		for _, ls := range specs {
			st, okSt := users[ls.email]
			if !okSt {
				continue
			}
			var existingCount int64
			_ = db.Model(&ExamAttempt{}).Where("exam_id = ? AND user_id = ?", ex.ID, st.ID).Count(&existingCount).Error
			if existingCount > 0 {
				continue
			}
			lastSaved := now.Add(-25 * time.Second)
			liveAtt := ExamAttempt{
				ExamID:         ex.ID,
				UserID:         st.ID,
				Status:         "in_progress",
				ViolationCount: ls.violationCount,
				ExtraMinutes:   ls.extraMinutes,
				StartedAt:      now.Add(-ls.startedAgo),
				LastSavedAt:    &lastSaved,
			}
			if err := db.Create(&liveAtt).Error; err != nil {
				continue
			}
			limit := ls.answeredCount
			if limit > len(qs) {
				limit = len(qs)
			}
			for i := 0; i < limit; i++ {
				q := qs[i]
				choice := q.CorrectOption
				if i%3 == 1 {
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

	seedLiveAttempts("CLD-LIVE", []struct {
		email          string
		startedAgo     time.Duration
		violationCount int
		answeredCount  int
		extraMinutes   int
	}{
		{"student6@test.com", 6 * time.Minute, 0, 3, 0},
		{"student7@test.com", 12 * time.Minute, 1, 4, 10},
		{"student8@test.com", 15 * time.Minute, 2, 2, 0},
	})
	seedLiveAttempts("SOC-LIVE", []struct {
		email          string
		startedAgo     time.Duration
		violationCount int
		answeredCount  int
		extraMinutes   int
	}{
		{"student9@test.com", 5 * time.Minute, 0, 4, 0},
		{"student10@test.com", 10 * time.Minute, 2, 3, 0},
		{"student13@test.com", 14 * time.Minute, 1, 5, 15},
	})

	// 7. Seed 8 new appeals (+8 -> 20 total across all 4 statuses).
	if cldDone, ok := seededExams["CLD-DONE"]; ok {
		if att, okA := seededV18Attempts["CLD-DONE:student3@test.com"]; okA {
			ensureDemoAppeal(db, Appeal{
				ExamID:       cldDone.ID,
				SubmissionID: att.ID,
				StudentID:    users["student3@test.com"].ID,
				TeacherID:    primaryTeacher.ID,
				Title:        "Xin xem xét lại câu 2 (Structured JSON Logs nhiều đáp án)",
				Content:      "Em chọn A và B cho câu 2, em quên tích thêm C do đọc nhanh. Em muốn hỏi cách chấm câu nhiều đáp án ạ.",
				Status:       AppealStatusPending,
			})
		}
		if att, okA := seededV18Attempts["CLD-DONE:student5@test.com"]; okA {
			ensureDemoAppeal(db, Appeal{
				ExamID:       cldDone.ID,
				SubmissionID: att.ID,
				StudentID:    users["student5@test.com"].ID,
				TeacherID:    primaryTeacher.ID,
				Title:        "Phúc khảo câu 4 về phân biệt HTTP 409 và 400",
				Content:      "Em có chọn nhầm đáp án B khi chuyển câu, kính mong thầy đối chiếu lịch sử lưu bài giúp em.",
				Status:       AppealStatusPending,
			})
		}
		if att, okA := seededV18Attempts["CLD-DONE:student6@test.com"]; okA {
			reply := "Thầy đã nhận đơn phúc khảo bài CLD-DONE và đang kiểm tra log câu 6 (HTTP Idempotent)."
			tResp := now.Add(-14 * time.Hour)
			ensureDemoAppeal(db, Appeal{
				ExamID:          cldDone.ID,
				SubmissionID:    att.ID,
				StudentID:       users["student6@test.com"].ID,
				TeacherID:       primaryTeacher.ID,
				Title:           "Trao đổi về đáp án câu 6 (Phương thức HTTP lũy đẳng)",
				Content:         "Thầy cho em hỏi phương thức DELETE có được tính là lũy đẳng khi gọi lần 2 trả 404 không ạ?",
				Status:          AppealStatusReplied,
				TeacherResponse: &reply,
				RespondedAt:     &tResp,
			})
		}
		if att, okA := seededV18Attempts["CLD-DONE:student4@test.com"]; okA {
			reply := "Đã đối chiếu biên bản và cộng điểm thưởng rà soát câu 5 (Trace ID). Điểm cập nhật 7.00 → 8.00."
			tResp := now.Add(-20 * time.Hour)
			oldS := 7.0
			newS := 8.0
			ensureDemoAppeal(db, Appeal{
				ExamID:          cldDone.ID,
				SubmissionID:    att.ID,
				StudentID:       users["student4@test.com"].ID,
				TeacherID:       primaryTeacher.ID,
				Title:           "Đề nghị chấm lại câu 5 về Distributed Trace ID",
				Content:         "Em bị rớt mạng 10 giây lúc lưu câu 5, kính mong thầy kiểm tra biên bản phòng thi ạ.",
				Status:          AppealStatusResolved,
				TeacherResponse: &reply,
				OldScore:        floatPtr(oldS),
				NewScore:        floatPtr(newS),
				RespondedAt:     &tResp,
			})
			_ = db.Model(&ExamAttempt{}).Where("id = ?", att.ID).Updates(map[string]interface{}{
				"score":        newS,
				"teacher_note": "Điều chỉnh điểm sau phúc khảo CLD-DONE (7.00 → 8.00)",
			}).Error
		}
		if att, okA := seededV18Attempts["CLD-DONE:student9@test.com"]; okA {
			reply := "Sau khi kiểm tra đáp án chuẩn (Câu 3 đúng là A, Câu 5 đúng là A), hệ thống đã chấm chính xác nên giữ nguyên điểm 5.00."
			tResp := now.Add(-22 * time.Hour)
			ensureDemoAppeal(db, Appeal{
				ExamID:          cldDone.ID,
				SubmissionID:    att.ID,
				StudentID:       users["student9@test.com"].ID,
				TeacherID:       primaryTeacher.ID,
				Title:           "Xin kiểm tra lại tổng điểm bài CLD-DONE",
				Content:         "Em nghĩ bài làm của em được khoảng 6.5 điểm, nhờ thầy kiểm tra lại giúp em ạ.",
				Status:          AppealStatusRejected,
				TeacherResponse: &reply,
				RespondedAt:     &tResp,
			})
		}
	}

	if socDone, ok := seededExams["SOC-DONE"]; ok {
		if att, okA := seededV18Attempts["SOC-DONE:student5@test.com"]; okA {
			ensureDemoAppeal(db, Appeal{
				ExamID:       socDone.ID,
				SubmissionID: att.ID,
				StudentID:    users["student5@test.com"].ID,
				TeacherID:    teacher2.ID,
				Title:        "Đề nghị xem lại câu 4 (Brute-Force mã tham gia lớp)",
				Content:      "Em có câu hỏi về phần so sánh độ mạnh giữa mã 8 ký tự Base32 và UUID v7 trong đề SOC-DONE.",
				Status:       AppealStatusPending,
			})
		}
		if att, okA := seededV18Attempts["SOC-DONE:student6@test.com"]; okA {
			reply := "Cô đang xem lại nhật ký nộp bài câu 2 (OWASP Top 10) và sẽ cập nhật kết quả trong hôm nay."
			tResp := now.Add(-9 * time.Hour)
			ensureDemoAppeal(db, Appeal{
				ExamID:          socDone.ID,
				SubmissionID:    att.ID,
				StudentID:       users["student6@test.com"].ID,
				TeacherID:       teacher2.ID,
				Title:           "Hỏi đáp về câu 2 OWASP Top 10 (2021)",
				Content:         "Em chọn A và B nhưng quên chọn C ở câu OWASP, cô xem lại giúp em với ạ.",
				Status:          AppealStatusReplied,
				TeacherResponse: &reply,
				RespondedAt:     &tResp,
			})
		}
		if att, okA := seededV18Attempts["SOC-DONE:student4@test.com"]; okA {
			reply := "Đã đối chiếu phần ghi chú buổi thực hành và cập nhật điểm bài SOC-DONE từ 8.00 → 8.50."
			tResp := now.Add(-16 * time.Hour)
			oldS := 8.0
			newS := 8.5
			ensureDemoAppeal(db, Appeal{
				ExamID:          socDone.ID,
				SubmissionID:    att.ID,
				StudentID:       users["student4@test.com"].ID,
				TeacherID:       teacher2.ID,
				Title:           "Phúc khảo câu 2 bài phân tích log SIEM & OWASP",
				Content:         "Kính nhờ cô xem xét bổ sung điểm thực hành phân tích log cho bài thi SOC-DONE của em ạ.",
				Status:          AppealStatusResolved,
				TeacherResponse: &reply,
				OldScore:        floatPtr(oldS),
				NewScore:        floatPtr(newS),
				RespondedAt:     &tResp,
			})
			_ = db.Model(&ExamAttempt{}).Where("id = ?", att.ID).Updates(map[string]interface{}{
				"score":        newS,
				"teacher_note": "Điều chỉnh điểm sau phúc khảo SOC-DONE (8.00 → 8.50)",
			}).Error
		}
	}

	// 8. Seed 64 additional notifications (+64 -> 80 total):
	//    - +26 for teacher@test.com (total 32 -> 2 full pages at page_size=20 so "Tải thêm thông báo" uses keyset cursor immediately!)
	//    - +26 for student@test.com (total 31 -> 2 full pages at page_size=20!)
	//    - +12 across teacher2, student2, student3, student6, student16, student19
	cldClsID := classrooms["CLD26A8K"].ID
	k8sClsID := classrooms["K8S26M4P"].ID
	socClsID := classrooms["SOC26X9R"].ID
	llmClsID := classrooms["LLM26Q7V"].ID
	mobClsID := classrooms["MOB26T3N"].ID
	cldLiveID := seededExams["CLD-LIVE"].ID
	cldDoneID := seededExams["CLD-DONE"].ID
	k8sPassID := seededExams["K8S-PASS"].ID
	socLiveID := seededExams["SOC-LIVE"].ID
	socDoneID := seededExams["SOC-DONE"].ID
	devopsDraftID := seededExams["DEVOPS-DRAFT"].ID

	// Include matching timestamps to exercise (created_at DESC, id DESC) keyset tie-breaking in live UI!
	tieTS1 := 3 * time.Hour
	tieTS2 := 15 * time.Hour

	v18Notifs := []struct {
		email     string
		title     string
		message   string
		targetURL string
		isRead    bool
		ago       time.Duration
	}{
		// --- +26 notifications for teacher@test.com (GV001 -> 32 total) ---
		{adminEmail, "Cảnh báo phòng thi CLD-LIVE: 1 thí sinh đạt 2/3 vi phạm", "Sinh viên Võ Minh Tâm (SV2026008) đã 2 lần rời màn hình trong ca thi CLD-LIVE.", fmt.Sprintf("/teacher/exams/%d?tab=monitor", cldLiveID), false, 8 * time.Minute},
		{adminEmail, "Đã gia hạn +10 phút cho thí sinh lớp CLD26A8K", "Lượt thi CLD-LIVE của Bùi Thị Ngọc (SV2026007) đã được gia hạn thêm 10 phút.", fmt.Sprintf("/teacher/exams/%d?tab=monitor", cldLiveID), false, 14 * time.Minute},
		{adminEmail, "3 sinh viên mới xin vào lớp K8S26M4P", "Lớp Container, Docker & Kubernetes đang có 3 yêu cầu tham gia chờ phê duyệt.", fmt.Sprintf("/classes/%d?tab=members", k8sClsID), false, 35 * time.Minute},
		{adminEmail, "Đơn phúc khảo mới cho CLD-DONE từ Phạm Thị Lan", "Sinh viên gửi yêu cầu xem lại câu 2 (nhiều đáp án) trong bài thi CLD-DONE.", fmt.Sprintf("/teacher/exams/%d?tab=appeals", cldDoneID), false, 55 * time.Minute},
		{adminEmail, "Đơn phúc khảo mới cho CLD-DONE từ Đỗ Minh Quân", "Sinh viên gửi đơn phúc khảo câu 4 về phân biệt HTTP 409 và 400.", fmt.Sprintf("/teacher/exams/%d?tab=appeals", cldDoneID), false, 75 * time.Minute},
		{adminEmail, "Khởi tạo mã mời UUID v7 cho lớp CLD26A8K", "Lớp CLD26A8K đã sẵn sàng mã 8 ký tự Base32 và mã mời chuẩn RFC 9562 UUID v7.", fmt.Sprintf("/classes/%d", cldClsID), false, tieTS1},
		{adminEmail, "Khởi tạo mã mời UUID v7 cho lớp K8S26M4P", "Lớp K8S26M4P đã bật hàng chờ duyệt kèm mã mời chuẩn RFC 9562 UUID v7.", fmt.Sprintf("/classes/%d", k8sClsID), false, tieTS1},
		{adminEmail, "Xuất bản thành công ca thi mật khẩu K8S-PASS", "Ca thi K8S-PASS (mật khẩu K8S2026) đã sẵn sàng cho 8 sinh viên lớp K8S26M4P.", fmt.Sprintf("/teacher/exams/%d", k8sPassID), true, 4 * time.Hour},
		{adminEmail, "Bản nháp DEVOPS-DRAFT đã lưu 5 câu hỏi", "Đề nháp thực hành CI/CD & SQL Hardening đã sẵn sàng rà soát trước khi xuất bản.", fmt.Sprintf("/teacher/exams/%d?tab=questions", devopsDraftID), true, 6 * time.Hour},
		{adminEmail, "Đồng bộ 12 câu hỏi Cloud & DevOps vào Kho câu hỏi", "12 câu hỏi mới (4 câu chia sẻ cùng Khoa CNTT) đã được nạp vào Kho câu hỏi.", "/teacher/question-bank", true, 9 * time.Hour},
		{adminEmail, "Đã phản hồi phúc khảo CLD-DONE của Nguyễn Bảo Châu", "Bạn đã gửi phản hồi trao đổi cho đơn phúc khảo câu 6 bài CLD-DONE.", fmt.Sprintf("/teacher/exams/%d?tab=appeals", cldDoneID), true, 14 * time.Hour},
		{adminEmail, "Cập nhật điểm sau phúc khảo CLD-DONE (Hoàng Quốc Bảo)", "Điểm bài CLD-DONE của Hoàng Quốc Bảo đã được điều chỉnh từ 7.00 lên 8.00.", fmt.Sprintf("/teacher/exams/%d/results", cldDoneID), true, 20 * time.Hour},
		{adminEmail, "Đã từ chối đơn phúc khảo CLD-DONE của Đặng Hải Yến", "Kết quả đối chiếu xác nhận điểm 5.00 bài CLD-DONE là chính xác.", fmt.Sprintf("/teacher/exams/%d?tab=appeals", cldDoneID), true, 22 * time.Hour},
		{adminEmail, "Tự động thu bài CLD-DONE do vượt 3 vi phạm", "Hệ thống đã tự động chấm và thu bài của Trương Hoàng Nam (SV2026010).", fmt.Sprintf("/teacher/exams/%d/results", cldDoneID), true, 51 * time.Hour},
		{adminEmail, "Hoàn tất ca thi giữa kỳ CLD-DONE (10 bài nộp)", "Tất cả 10 sinh viên tham gia CLD-DONE đã có điểm và thống kê độ khó từng câu.", fmt.Sprintf("/teacher/exams/%d/results", cldDoneID), true, 48 * time.Hour},
		{adminEmail, "Chia sẻ đề CLD-DONE cho giảng viên Khoa CNTT", "Các giảng viên cùng Khoa Công nghệ thông tin có thể tham khảo mẫu đề CLD-DONE.", "/teacher", true, 46 * time.Hour},
		{adminEmail, "Cập nhật tài liệu ôn tập WEB2026 (PDF + Markdown)", "Đề cương PDF và checklist Markdown trong lớp WEB2026 đã sẵn sàng xem trước online.", fmt.Sprintf("/classes/%d", classrooms["WEB2026"].ID), true, 54 * time.Hour},
		{adminEmail, "Thống kê 196 lượt ghi danh trên toàn bộ 18 lớp học phần", "Dữ liệu danh sách lớp và hàng chờ phê duyệt đã được đồng bộ hóa.", "/classes", true, 58 * time.Hour},
		{adminEmail, "Kiểm tra nhật ký ứng dụng xoay vòng (app.log)", "Cơ chế ghi JSON log có trace_id và X-Response-Code hoạt động ổn định.", "/teacher/results", true, 62 * time.Hour},
		{adminEmail, "Lịch thi sắp tới: WEB-UPCOMING (tuần tới)", "Ca thi lớp WEB2026 sẽ tự động mở theo lịch đã hẹn.", "/schedule", true, 66 * time.Hour},
		{adminEmail, "Đồng nghiệp chia sẻ đề SOC-LIVE trong Khoa CNTT", "GV Trần Thị Thu Hằng vừa chia sẻ mẫu đề SOC-LIVE vào Kho đề chung cùng Khoa.", "/teacher", true, 70 * time.Hour},
		{adminEmail, "Đã mở sổ điểm lớp DSA2026", "Bạn có thể xuất file CSV bảng điểm tổng hợp cho lớp DSA2026.", fmt.Sprintf("/classes/%d?tab=gradebook", classrooms["DSA2026"].ID), true, 76 * time.Hour},
		{adminEmail, "Rà soát câu hỏi tỷ lệ sai cao trong DSA-CK", "Hệ thống gợi ý xem lại phân tích phân bố chọn A/B/C/D cho đề DSA-CK.", fmt.Sprintf("/teacher/exams/%d/results", seededExams["DSA-CK"].ID), true, 82 * time.Hour},
		{adminEmail, "Phê duyệt thành công 12 sinh viên vào lớp CLD26A8K", "Danh sách lớp Điện toán Đám mây & DevOps đã đủ 12 sinh viên chính thức.", fmt.Sprintf("/classes/%d?tab=members", cldClsID), true, 88 * time.Hour},
		{adminEmail, "Kích hoạt kết nối thời gian thực SSE cho phòng thi", "Giám sát phòng thi trực tiếp nhận cập nhật tức thời qua Server-Sent Events.", fmt.Sprintf("/teacher/exams/%d?tab=monitor", seededExams["WEB-GK"].ID), true, 94 * time.Hour},
		{adminEmail, "Hoàn tất sao lưu bản chụp dữ liệu mẫu v1.8.0", "Môi trường demo CUni Exam sẵn sàng kiểm thử toàn diện mọi tính năng.", "/teacher", true, 100 * time.Hour},

		// --- +26 notifications for student@test.com (SV001 -> 31 total) ---
		{"student@test.com", "Ca thi CLD-LIVE đang mở trong lớp CLD26A8K", "Bấm để vào thẳng trang lớp CLD26A8K và bắt đầu làm bài CLD-LIVE (40 phút).", fmt.Sprintf("/classes/%d", cldClsID), false, 12 * time.Minute},
		{"student@test.com", "Ca thi bảo mật K8S-PASS đã mở (mật khẩu K8S2026)", "Lớp K8S26M4P đang mở ca thi K8S-PASS yêu cầu nhập mật khẩu phòng thi.", fmt.Sprintf("/classes/%d", k8sClsID), false, 28 * time.Minute},
		{"student@test.com", "Đề công khai mới: LLM-PUBLIC (AI Tạo sinh & RAG)", "Bạn có thể làm ngay bài kiểm tra công khai LLM-PUBLIC tại mục Đề thi của tôi.", "/student", false, 42 * time.Minute},
		{"student@test.com", "Ca thi SOC-LIVE đang mở trong lớp SOC26X9R", "Giảng viên Trần Thị Thu Hằng đã mở ca thi thực hành giám sát SOC-LIVE.", fmt.Sprintf("/classes/%d", socClsID), false, 65 * time.Minute},
		{"student@test.com", "Bạn đạt 10.00/10 bài thi CLD-DONE!", "Chúc mừng! Bạn trả lời đúng 6/6 câu ở bài đánh giá Cloud & Observability.", "/student/history", false, tieTS2},
		{"student@test.com", "Bạn đạt 10.00/10 bài thi SOC-DONE!", "Xuất sắc! Điểm số bài Phân tích Log SIEM & OWASP đã cập nhật vào GPA.", "/student/grades", false, tieTS2},
		{"student@test.com", "Thông báo mới lớp CLD26A8K: Docker Multi-Stage", "GV Nguyễn Minh Tuấn vừa chia sẻ tài liệu Docker Multi-Stage Build & CGO_ENABLED=0.", fmt.Sprintf("/classes/%d", cldClsID), false, 18 * time.Hour},
		{"student@test.com", "Thông báo mới lớp K8S26M4P: Checklist Probes", "Tài liệu Liveness Probe, Readiness Probe & Graceful Shutdown đã đăng lên lớp.", fmt.Sprintf("/classes/%d", k8sClsID), true, 24 * time.Hour},
		{"student@test.com", "Lịch thi mới: MOB-UPCOMING sẽ mở sau 3 ngày", "Đề kiểm tra Kiến trúc Ứng dụng Di động của lớp MOB26T3N đã lên lịch.", "/schedule", true, 28 * time.Hour},
		{"student@test.com", "Thông báo mới lớp LLM26Q7V: Đánh giá RAG", "GV Lê Hoàng Nam đăng tài liệu đánh giá Precision@K và Faithfulness.", fmt.Sprintf("/classes/%d", llmClsID), true, 32 * time.Hour},
		{"student@test.com", "Thông báo mới lớp MOB26T3N: Offline Caching", "GV Trần Quốc Khánh chia sẻ hướng dẫn State Management & Optimistic UI.", fmt.Sprintf("/classes/%d", mobClsID), true, 36 * time.Hour},
		{"student@test.com", "Bạn đã được thêm vào lớp CLD26A8K", "Chào mừng đến lớp Điện toán Đám mây & DevOps (K68) — mã lớp CLD26A8K.", fmt.Sprintf("/classes/%d", cldClsID), true, 44 * time.Hour},
		{"student@test.com", "Bạn đã được duyệt vào lớp K8S26M4P", "Giảng viên Nguyễn Minh Tuấn đã phê duyệt bạn vào lớp Kubernetes Thực chiến.", fmt.Sprintf("/classes/%d", k8sClsID), true, 50 * time.Hour},
		{"student@test.com", "Bạn đã được duyệt vào lớp SOC26X9R", "Giảng viên Trần Thị Thu Hằng đã duyệt bạn vào lớp An ninh mạng & SOC.", fmt.Sprintf("/classes/%d", socClsID), true, 54 * time.Hour},
		{"student@test.com", "Bạn đã tham gia lớp LLM26Q7V", "Chào mừng đến lớp Ứng dụng AI Tạo sinh & Kỹ thuật RAG.", fmt.Sprintf("/classes/%d", llmClsID), true, 58 * time.Hour},
		{"student@test.com", "Bạn đã tham gia lớp MOB26T3N", "Chào mừng đến lớp Phát triển Ứng dụng Di động đa nền tảng.", fmt.Sprintf("/classes/%d", mobClsID), true, 62 * time.Hour},
		{"student@test.com", "Cập nhật tính năng v1.8.0: Bộ lọc Đề công khai & Đề lớp", "Trang Đề thi của tôi nay tách rõ nhãn Đề công khai và Đề thuộc lớp học phần.", "/student", true, 68 * time.Hour},
		{"student@test.com", "Đã mở đáp án chi tiết bài ENG-DONE", "Bạn đạt 10.00/10 ở bài Tiếng Anh CNTT (ENG-DONE). Xem giải thích từng câu.", "/student/history", true, 74 * time.Hour},
		{"student@test.com", "Cập nhật CPA tích lũy học kỳ 2026", "Bảng điểm tổng hợp và biểu đồ phân bố xếp loại chữ đã được tính lại.", "/student/grades", true, 80 * time.Hour},
		{"student@test.com", "Nhắc nhở quy chế phòng thi toàn màn hình", "Luôn giữ chế độ toàn màn hình và không chuyển tab quá 3 lần khi làm bài.", "/student", true, 86 * time.Hour},
		{"student@test.com", "Tài liệu mới: Sơ đồ 7 tầng OSI (PNG) lớp WEB2026", "Bạn có thể xem trực tiếp sơ đồ mạng trên trình duyệt trong lớp WEB2026.", fmt.Sprintf("/classes/%d", classrooms["WEB2026"].ID), true, 92 * time.Hour},
		{"student@test.com", "Tài liệu mới: Bộ code mẫu Lab REST API (.zip)", "Tệp thực hành demo-lab-starter-kit.zip đã sẵn sàng tải về trong lớp WEB2026.", fmt.Sprintf("/classes/%d", classrooms["WEB2026"].ID), true, 96 * time.Hour},
		{"student@test.com", "Tài liệu mới: Đề cương SQL & ACID lớp DB2026", "Tệp Tom-tat-SQL-ACID-va-Index-DB2026.txt đã đăng trong bảng tin lớp DB2026.", fmt.Sprintf("/classes/%d", classrooms["DB2026"].ID), true, 102 * time.Hour},
		{"student@test.com", "Ca thi tiếng Anh ENG-LISTEN đang mở", "Kiểm tra loa/tai nghe để trải nghiệm câu hỏi nghe hiểu (audio) ở lớp ENG2026.", fmt.Sprintf("/classes/%d", classrooms["ENG2026"].ID), true, 108 * time.Hour},
		{"student@test.com", "Đề thử nghiệm không đảo câu WEB-FIXED đang mở", "Trải nghiệm đề giữ nguyên thứ tự câu hỏi 1..N tại lớp WEB2026.", fmt.Sprintf("/classes/%d", classrooms["WEB2026"].ID), true, 114 * time.Hour},
		{"student@test.com", "Chào mừng đến Cổng Khảo thí CUni Exam v1.8.0", "Chúc bạn có một học kỳ ôn luyện hiệu quả và đạt kết quả xuất sắc!", "/student", true, 120 * time.Hour},

		// --- +12 notifications for other teachers & students ---
		{"teacher2@test.com", "3 yêu cầu tham gia lớp SOC26X9R đang chờ duyệt", "Sinh viên SV2026019, SV2026020, SV2026021 đang chờ duyệt vào lớp SOC26X9R.", fmt.Sprintf("/classes/%d?tab=members", socClsID), false, 30 * time.Minute},
		{"teacher2@test.com", "Cảnh báo phòng thi SOC-LIVE: 1 thí sinh đạt 2/3 vi phạm", "Sinh viên Trương Hoàng Nam (SV2026010) vừa bị ghi nhận vi phạm lần 2.", fmt.Sprintf("/teacher/exams/%d?tab=monitor", socLiveID), false, 18 * time.Minute},
		{"teacher2@test.com", "Đơn phúc khảo mới cho SOC-DONE từ Đỗ Minh Quân", "Sinh viên đề nghị xem lại câu 4 bài SOC-DONE.", fmt.Sprintf("/teacher/exams/%d?tab=appeals", socDoneID), false, 50 * time.Minute},
		{"teacher2@test.com", "Đã gia hạn +15 phút cho Phan Minh Đức ở SOC-LIVE", "Lượt thi SOC-LIVE của SV2026013 được cộng thêm 15 phút xử lý sự cố mạng.", fmt.Sprintf("/teacher/exams/%d?tab=monitor", socLiveID), true, 2 * time.Hour},

		{"student2@test.com", "Đã công bố điểm CLD-DONE: 8.50/10", "Xem lại chi tiết đáp án và giải thích câu 6 bài CLD-DONE.", "/student/history", false, 4 * time.Hour},
		{"student2@test.com", "Đã công bố điểm SOC-DONE: 8.50/10", "Kết quả bài Phân tích Log SIEM & OWASP đã được ghi nhận vào bảng điểm.", "/student/grades", false, 5 * time.Hour},
		{"student2@test.com", "Ca thi CLD-LIVE & K8S-PASS đang mở", "Truy cập lớp CLD26A8K và K8S26M4P để vào thẳng ca thi.", fmt.Sprintf("/classes/%d", cldClsID), true, 7 * time.Hour},
		{"student2@test.com", "Lớp IOT26W5H đã chốt sĩ số cuối kỳ", "Giảng viên Vũ Quang Huy thông báo khóa tự đăng ký lớp IOT26W5H.", fmt.Sprintf("/classes/%d", classrooms["IOT26W5H"].ID), true, 24 * time.Hour},

		{"student3@test.com", "Đơn phúc khảo CLD-DONE đã được tiếp nhận", "Đơn phúc khảo câu 2 của bạn đang chờ GV Nguyễn Minh Tuấn xem xét.", "/student/history", false, 55 * time.Minute},
		{"student6@test.com", "Giảng viên đã phản hồi phúc khảo CLD-DONE & SOC-DONE", "Kiểm tra mục Lịch sử thi để xem trao đổi của giảng viên.", "/student/history", false, 8 * time.Hour},
		{"student16@test.com", "Yêu cầu vào lớp K8S26M4P đang chờ duyệt", "Giảng viên Nguyễn Minh Tuấn sẽ xem xét yêu cầu tham gia lớp K8S26M4P của bạn.", "/classes", false, 35 * time.Minute},
		{"student19@test.com", "Yêu cầu vào lớp SOC26X9R đang chờ duyệt", "Giảng viên Trần Thị Thu Hằng sẽ xem xét yêu cầu tham gia lớp SOC26X9R của bạn.", "/classes", false, 40 * time.Minute},
	}

	for _, ns := range v18Notifs {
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

	// 9. Seed 34 additional Audit Logs (+34 -> 60 total: 48 for GV001 -> 3 FULL PAGES at page_size=20 for keyset cursor pagination!).
	auditTieTS := 16 * time.Hour
	v18Audits := []struct {
		actorEmail string
		action     string
		targetID   uint
		details    string
		ago        time.Duration
	}{
		// --- +26 audit logs for teacher@test.com (GV001 -> 48 total!) ---
		{adminEmail, "EXTEND_ATTEMPT_TIME", cldLiveID, "Gia hạn thêm +10 phút cho Bùi Thị Ngọc (SV2026007) trong ca thi CLD-LIVE do sự cố đường truyền", 14 * time.Minute},
		{adminEmail, "EXAM_VIOLATION", cldLiveID, "Ghi nhận vi phạm lần 2/3 rời khỏi màn hình thi của Võ Minh Tâm (SV2026008) trong CLD-LIVE", 20 * time.Minute},
		{adminEmail, "UPDATE_QUESTION", devopsDraftID, "Cập nhật nội dung câu hỏi số 3 (CI Pipeline) trong bản nháp DEVOPS-DRAFT", 45 * time.Minute},
		{adminEmail, "DELETE_QUESTION", devopsDraftID, "Xóa câu hỏi nháp thừa và tự động nén sort_order 1..5 trong DEVOPS-DRAFT", 55 * time.Minute},
		{adminEmail, "PUBLISH_EXAM", k8sPassID, "Xuất bản ca thi mật khẩu K8S-PASS cho lớp K8S26M4P (mật khẩu K8S2026)", 4 * time.Hour},
		{adminEmail, "CREATE_EXAM", k8sPassID, "Tạo đề thi K8S-PASS (Docker & Kubernetes Thực chiến, 35 phút)", 5 * time.Hour},
		{adminEmail, "PUBLISH_EXAM", cldLiveID, "Xuất bản ca thi trực tiếp CLD-LIVE cho lớp CLD26A8K", 6 * time.Hour},
		{adminEmail, "CREATE_EXAM", cldLiveID, "Tạo đề thi CLD-LIVE (Cloud-Native, Docker & Keyset SQL, 40 phút)", 7 * time.Hour},
		{adminEmail, "CREATE_EXAM", devopsDraftID, "Tạo bản nháp DEVOPS-DRAFT (5 câu CI/CD & SQL Hardening)", 8 * time.Hour},
		{adminEmail, "SAVE_TO_BANK", cldLiveID, "Tự động đồng bộ 6 câu hỏi từ đề CLD-LIVE vào Kho câu hỏi cá nhân", 9 * time.Hour},
		{adminEmail, "ROTATE_CLASS_CODE", k8sClsID, "Xoay mã lớp 8 ký tự Base32 và cấp mới mã mời RFC 9562 UUID v7 cho lớp K8S26M4P", 11 * time.Hour},
		{adminEmail, "REPLY_APPEAL", cldDoneID, "Gửi phản hồi trao đổi đơn phúc khảo câu 6 cho Nguyễn Bảo Châu (SV2026006) ở CLD-DONE", 14 * time.Hour},
		{adminEmail, "SHARE_EXAM", cldDoneID, "Bật chia sẻ mẫu đề CLD-DONE cho giảng viên cùng Khoa Công nghệ thông tin", auditTieTS},
		{adminEmail, "APPROVE_MEMBER", k8sClsID, "Phê duyệt 8 sinh viên chính thức vào lớp K8S26M4P", auditTieTS},
		{adminEmail, "UPDATE_SCORE", cldDoneID, "Điều chỉnh điểm bài CLD-DONE cho Hoàng Quốc Bảo (SV2026004): 7.00 → 8.00 sau phúc khảo", 20 * time.Hour},
		{adminEmail, "REJECT_APPEAL", cldDoneID, "Từ chối đơn phúc khảo của Đặng Hải Yến (SV2026009) ở bài thi CLD-DONE", 22 * time.Hour},
		{adminEmail, "RESET_STUDENT_PASSWORD", users["student10@test.com"].ID, "Cấp mật khẩu tạm thời và thu hồi phiên đăng nhập cho Trương Hoàng Nam (SV2026010)", 26 * time.Hour},
		{adminEmail, "FORCE_SUBMIT_ATTEMPT", cldDoneID, "Buộc thu bài lượt thi CLD-DONE của sinh viên gặp sự cố kẹt trình duyệt", 48 * time.Hour},
		{adminEmail, "CHEATING_VIOLATION_AUTO_SUBMIT", cldDoneID, "Hệ thống tự thu bài CLD-DONE của Trương Hoàng Nam (SV2026010) do đạt 3/3 vi phạm", 51 * time.Hour},
		{adminEmail, "PUBLISH_EXAM", cldDoneID, "Xuất bản đề đánh giá giữa kỳ CLD-DONE cho lớp CLD26A8K", 53 * time.Hour},
		{adminEmail, "CREATE_EXAM", cldDoneID, "Tạo đề đánh giá giữa kỳ CLD-DONE (Cloud & Observability, 45 phút)", 54 * time.Hour},
		{adminEmail, "APPROVE_MEMBER", cldClsID, "Thêm danh sách 12 sinh viên K68 vào lớp Điện toán Đám mây & DevOps (CLD26A8K)", 56 * time.Hour},
		{adminEmail, "RESET_ATTEMPT", seededExams["NET-DONE"].ID, "Cấp quyền thi lại lượt thi lỗi mạng cho sinh viên ở kỳ thi thử NET-DONE", 62 * time.Hour},
		{adminEmail, "SHARE_EXAM", seededExams["NET-DONE"].ID, "Bật chia sẻ mẫu đề NET-DONE cho giảng viên cùng Khoa Công nghệ thông tin", 66 * time.Hour},
		{adminEmail, "SHARE_EXAM", seededExams["DSA-CK"].ID, "Bật chia sẻ mẫu đề DSA-CK cho giảng viên cùng Khoa Công nghệ thông tin", 68 * time.Hour},
		{adminEmail, "UPDATE_QUESTION", seededExams["MULTI-DRAFT"].ID, "Tinh chỉnh giải thích chi tiết và media cho 5 dạng câu hỏi trong MULTI-DRAFT", 74 * time.Hour},

		// --- +8 audit logs across teacher2, teacher3, teacher4 ---
		{"teacher2@test.com", "EXTEND_ATTEMPT_TIME", socLiveID, "Gia hạn thêm +15 phút cho Phan Minh Đức (SV2026013) trong ca thi SOC-LIVE", 2 * time.Hour},
		{"teacher2@test.com", "SHARE_EXAM", socLiveID, "Bật chia sẻ mẫu đề SOC-LIVE cho giảng viên cùng Khoa Công nghệ thông tin", 3 * time.Hour},
		{"teacher2@test.com", "UPDATE_SCORE", socDoneID, "Điều chỉnh điểm bài SOC-DONE cho Hoàng Quốc Bảo (SV2026004): 8.00 → 8.50 sau phúc khảo", 16 * time.Hour},
		{"teacher2@test.com", "REPLY_APPEAL", socDoneID, "Gửi phản hồi tạm cho đơn phúc khảo câu 2 của Nguyễn Bảo Châu (SV2026006)", 9 * time.Hour},
		{"teacher3@test.com", "PUBLISH_EXAM", seededExams["LLM-PUBLIC"].ID, "Xuất bản đề công khai LLM-PUBLIC (AI Tạo sinh, RAG & Embeddings)", 3 * time.Hour},
		{"teacher3@test.com", "CREATE_EXAM", seededExams["LLM-PUBLIC"].ID, "Tạo đề công khai LLM-PUBLIC gồm 6 câu hỏi đủ dạng kèm audio check", 4 * time.Hour},
		{"teacher4@test.com", "PUBLISH_EXAM", seededExams["MOB-UPCOMING"].ID, "Lên lịch xuất bản đề MOB-UPCOMING (mở sau 3 ngày) cho lớp MOB26T3N", 14 * time.Hour},
		{"teacher4@test.com", "CREATE_EXAM", seededExams["MOB-UPCOMING"].ID, "Tạo đề kiểm tra kiến trúc ứng dụng di động MOB-UPCOMING (50 phút)", 15 * time.Hour},
	}

	for _, al := range v18Audits {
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
}
