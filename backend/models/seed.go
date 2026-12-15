package models

import (
	"errors"
	"log/slog"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

type seedUserSpec struct {
	email       string
	fullName    string
	role        string
	isAdmin     bool
	studentCode string
	department  string
	bio         string
	creatorKey  string
}

type seedQuestionSpec struct {
	prompt        string
	optionA       string
	optionB       string
	optionC       string
	optionD       string
	correctOption string
	points        float64
}

type seedExamSpec struct {
	examCode    string
	teacherKey  string
	classCode   string
	title       string
	description string
	duration    int
	startOffset time.Duration
	endOffset   time.Duration
	status      string
	questions   []seedQuestionSpec
}

type seedAttemptSpec struct {
	examCode       string
	studentEmail   string
	violationCount int
	teacherNote    string
	submittedAgo   time.Duration
	choices        []string // matches question order; "" means skipped
}

func resolvePrimaryTeacherEmail(primaryTeacherEmail ...string) string {
	adminEmail := "teacher@test.com"
	if len(primaryTeacherEmail) > 0 {
		if trimmed := strings.ToLower(strings.TrimSpace(primaryTeacherEmail[0])); trimmed != "" {
			adminEmail = trimmed
		}
	}
	return adminEmail
}

// SeedData creates the minimal core demo users, IT2026 sample exam, and 5 initial
// question bank items when they are missing. Kept compact and stable for integration tests.
func SeedData(db *gorm.DB, primaryTeacherEmail ...string) {
	adminEmail := resolvePrimaryTeacherEmail(primaryTeacherEmail...)

	coreUsers := []seedUserSpec{
		{email: adminEmail, fullName: "Nguyễn Văn Giáo", role: RoleTeacher, isAdmin: true},
		{email: "student@test.com", fullName: "Trần Thị Học", role: RoleStudent, isAdmin: false, creatorKey: adminEmail},
		{email: "student2@test.com", fullName: "Lê Văn Minh", role: RoleStudent, isAdmin: false, creatorKey: adminEmail},
		{email: "student3@test.com", fullName: "Phạm Thị Lan", role: RoleStudent, isAdmin: false, creatorKey: adminEmail},
	}

	var teacher User
	for _, spec := range coreUsers {
		var creatorID *uint
		if spec.role == RoleStudent && teacher.ID > 0 {
			tid := teacher.ID
			creatorID = &tid
		}
		user, err := ensureDemoUser(db, spec, creatorID)
		if err != nil {
			slog.Error("Seed failed to ensure demo user", slog.String("email", spec.email), slog.Any("error", err))
			return
		}
		if spec.role == RoleTeacher {
			teacher = user
		}
	}

	now := time.Now()
	itExamSpec := seedExamSpec{
		examCode:    "IT2026",
		teacherKey:  adminEmail,
		title:       "Kiểm tra Lập trình Web & Mạng máy tính",
		description: "Đề kiểm tra công khai mở sẵn để sinh viên bất kỳ vào thi thử ngay (5 câu, 15 phút).",
		duration:    15,
		startOffset: -1 * time.Hour,
		endOffset:   7 * 24 * time.Hour,
		status:      "published",
		questions: []seedQuestionSpec{
			{
				prompt:        "Giao thức nào được sử dụng để truyền tải trang web an toàn (mã hóa) qua Internet?",
				optionA:       "HTTP",
				optionB:       "FTP",
				optionC:       "HTTPS",
				optionD:       "SMTP",
				correctOption: "C",
				points:        1.0,
			},
			{
				prompt:        "Trong HTML5, thẻ nào dùng để nhúng video vào trang web?",
				optionA:       "<media>",
				optionB:       "<video>",
				optionC:       "<embed>",
				optionD:       "<stream>",
				correctOption: "B",
				points:        1.0,
			},
			{
				prompt:        "Mô hình OSI có bao nhiêu tầng (layer)?",
				optionA:       "4",
				optionB:       "5",
				optionC:       "6",
				optionD:       "7",
				correctOption: "D",
				points:        1.0,
			},
			{
				prompt:        "Trong CSS, thuộc tính nào dùng để thay đổi màu nền của phần tử?",
				optionA:       "color",
				optionB:       "background-color",
				optionC:       "bg-color",
				optionD:       "fill",
				correctOption: "B",
				points:        1.0,
			},
			{
				prompt:        "DNS (Domain Name System) có chức năng chính là gì?",
				optionA:       "Mã hóa dữ liệu truyền tải trên mạng",
				optionB:       "Phân chia băng thông giữa các máy tính",
				optionC:       "Chuyển đổi tên miền thành địa chỉ IP",
				optionD:       "Quản lý kết nối VPN",
				correctOption: "C",
				points:        1.0,
			},
		},
	}

	exam, err := ensureDemoExam(db, itExamSpec, teacher.ID, nil, now)
	if err != nil {
		slog.Error("Seed failed to ensure sample exam", slog.Any("error", err))
		return
	}

	var bankCount int64
	if err := db.Model(&QuestionBankItem{}).Where("teacher_id = ?", teacher.ID).Count(&bankCount).Error; err == nil && bankCount == 0 {
		bankItems := []QuestionBankItem{
			{
				TeacherID:     teacher.ID,
				Category:      "Mạng máy tính",
				Difficulty:    DifficultyEasy,
				Prompt:        "Cổng (port) mặc định của giao thức HTTPS là bao nhiêu?",
				OptionA:       "21",
				OptionB:       "80",
				OptionC:       "443",
				OptionD:       "8080",
				CorrectOption: "C",
				Points:        1.0,
			},
			{
				TeacherID:     teacher.ID,
				Category:      "Mạng máy tính",
				Difficulty:    DifficultyMedium,
				Prompt:        "Giao thức tầng vận chuyển nào đảm bảo truyền dữ liệu tin cậy theo thứ tự (connection-oriented)?",
				OptionA:       "UDP",
				OptionB:       "TCP",
				OptionC:       "ICMP",
				OptionD:       "ARP",
				CorrectOption: "B",
				Points:        1.0,
			},
			{
				TeacherID:     teacher.ID,
				Category:      "Lập trình Web",
				Difficulty:    DifficultyEasy,
				Prompt:        "Mã trạng thái HTTP 409 Conflict thường biểu thị điều gì?",
				OptionA:       "Không tìm thấy tài nguyên",
				OptionB:       "Xung đột trạng thái dữ liệu hiện tại của tài nguyên",
				OptionC:       "Chưa đăng nhập xác thực",
				OptionD:       "Lỗi máy chủ nội bộ",
				CorrectOption: "B",
				Points:        1.0,
			},
			{
				TeacherID:     teacher.ID,
				Category:      "Cơ sở dữ liệu",
				Difficulty:    DifficultyMedium,
				Prompt:        "Trong PostgreSQL, mệnh đề SELECT ... FOR UPDATE dùng để làm gì trong giao dịch?",
				OptionA:       "Tăng tốc độ đọc bảng không cần khóa",
				OptionB:       "Khóa độc quyền các dòng được chọn cho đến khi kết thúc transaction",
				OptionC:       "Tự động tạo chỉ mục (index) cho bảng",
				OptionD:       "Xóa các dòng trùng lặp trước khi cập nhật",
				CorrectOption: "B",
				Points:        2.0,
			},
			{
				TeacherID:     teacher.ID,
				Category:      "An toàn thông tin",
				Difficulty:    DifficultyHard,
				Prompt:        "Biện pháp nào sau đây phòng chống trực tiếp tấn công SQL Injection ở tầng truy vấn?",
				OptionA:       "Mã hóa Base64 toàn bộ chuỗi đầu vào",
				OptionB:       "Sử dụng Prepared Statements / Parameterized Queries",
				OptionC:       "Ẩn thông báo lỗi HTTP 500 trên trình duyệt",
				OptionD:       "Đổi cổng kết nối cơ sở dữ liệu mặc định",
				CorrectOption: "B",
				Points:        2.0,
			},
		}
		if err := db.Create(&bankItems).Error; err != nil {
			slog.Warn("Seed failed to create sample question bank items", slog.Any("error", err))
		}
	}

	slog.Info("Seed data ready", slog.String("exam_code", exam.ExamCode), slog.Uint64("exam_id", uint64(exam.ID)))
}

// SeedDemoShowcaseData tops up an idempotent, rich QA & demo dataset on top of SeedData:
// +4 extra accounts (8 total), 3 classrooms, 6 additional exams covering every lifecycle state
// (live class, upcoming, draft, empty draft, ended with attempts/appeals, second teacher),
// and 22 categorized question bank items across 6 subjects.
func SeedDemoShowcaseData(db *gorm.DB, primaryTeacherEmail ...string) {
	adminEmail := resolvePrimaryTeacherEmail(primaryTeacherEmail...)

	userSpecs := []seedUserSpec{
		{
			email:       adminEmail,
			fullName:    "Nguyễn Văn Giáo",
			role:        RoleTeacher,
			isAdmin:     true,
			studentCode: "GV001",
			department:  "Khoa Công nghệ thông tin",
			bio:         "Giảng viên phụ trách môn Lập trình Web, Mạng máy tính và Cơ sở dữ liệu.",
		},
		{
			email:       "teacher2@test.com",
			fullName:    "Đặng Thu Hương",
			role:        RoleTeacher,
			isAdmin:     false,
			studentCode: "GV002",
			department:  "Bộ môn An toàn thông tin",
			bio:         "Giảng viên phụ trách học phần An toàn thông tin và Mật mã học.",
		},
		{
			email:       "student@test.com",
			fullName:    "Trần Thị Học",
			role:        RoleStudent,
			studentCode: "SV2026001",
			department:  "Công nghệ thông tin - K68",
			creatorKey:  adminEmail,
		},
		{
			email:       "student2@test.com",
			fullName:    "Lê Văn Minh",
			role:        RoleStudent,
			studentCode: "SV2026002",
			department:  "Công nghệ thông tin - K68",
			creatorKey:  adminEmail,
		},
		{
			email:       "student3@test.com",
			fullName:    "Phạm Thị Lan",
			role:        RoleStudent,
			studentCode: "SV2026003",
			department:  "Hệ thống thông tin - K68",
			creatorKey:  adminEmail,
		},
		{
			email:       "student4@test.com",
			fullName:    "Hoàng Quốc Bảo",
			role:        RoleStudent,
			studentCode: "SV2026004",
			department:  "Khoa học máy tính - K68",
			creatorKey:  "teacher2@test.com",
		},
		{
			email:       "student5@test.com",
			fullName:    "Vũ Ngọc Mai",
			role:        RoleStudent,
			studentCode: "SV2026005",
			department:  "An toàn thông tin - K69",
			creatorKey:  adminEmail,
		},
		{
			email:       "student6@test.com",
			fullName:    "Nguyễn Đức Anh",
			role:        RoleStudent,
			studentCode: "SV2026006",
			department:  "Công nghệ thông tin - K68",
			creatorKey:  adminEmail,
		},
	}

	users := make(map[string]User, len(userSpecs))
	for _, spec := range userSpecs {
		var creatorID *uint
		if spec.creatorKey != "" {
			if creator, ok := users[spec.creatorKey]; ok && creator.ID > 0 {
				cid := creator.ID
				creatorID = &cid
			}
		}
		u, err := ensureDemoUser(db, spec, creatorID)
		if err != nil {
			slog.Warn("Showcase seed failed to ensure user", slog.String("email", spec.email), slog.Any("error", err))
			return
		}
		users[spec.email] = u
	}

	primaryTeacher := users[adminEmail]
	teacher2 := users["teacher2@test.com"]

	// 1. Seed Classrooms & Memberships
	classSpecs := []struct {
		code        string
		name        string
		description string
		teacherID   uint
		members     []string
	}{
		{
			code:        "WEB2026",
			name:        "Lập trình Web & Mạng máy tính (K68)",
			description: "Lớp học phần thực hành HTTP, HTML5/CSS3, REST API và mô hình mạng TCP/IP.",
			teacherID:   primaryTeacher.ID,
			members:     []string{"student@test.com", "student2@test.com", "student3@test.com"},
		},
		{
			code:        "DB2026",
			name:        "Cơ sở dữ liệu & SQL Nâng cao",
			description: "Thiết kế lược đồ quan hệ, chuẩn hóa BCNF, chỉ mục và kiểm soát giao dịch ACID.",
			teacherID:   primaryTeacher.ID,
			members:     []string{"student@test.com", "student2@test.com", "student6@test.com"},
		},
		{
			code:        "SEC2026",
			name:        "An toàn thông tin cơ bản",
			description: "Nhập môn bảo mật ứng dụng web, OWASP Top 10, mã hóa và quản trị xác thực.",
			teacherID:   teacher2.ID,
			members:     []string{"student4@test.com", "student2@test.com"},
		},
	}

	classrooms := make(map[string]Classroom, len(classSpecs))
	for _, cs := range classSpecs {
		cls, err := ensureDemoClassroom(db, cs.code, cs.name, cs.description, cs.teacherID)
		if err != nil {
			slog.Warn("Showcase seed failed to ensure classroom", slog.String("code", cs.code), slog.Any("error", err))
			continue
		}
		classrooms[cs.code] = cls
		for _, memberEmail := range cs.members {
			if st, ok := users[memberEmail]; ok {
				ensureClassroomMember(db, cls.ID, st.ID)
			}
		}
	}

	// 2. Seed 6 Additional Exams covering every lifecycle state
	now := time.Now()
	extraExamSpecs := []seedExamSpec{
		{
			examCode:    "WEB-GK",
			teacherKey:  adminEmail,
			classCode:   "WEB2026",
			title:       "Kiểm tra giữa kỳ Lập trình Web (Lớp WEB2026)",
			description: "Đề kiểm tra đang mở chỉ dành riêng cho sinh viên thuộc lớp WEB2026 (dùng để test phân quyền lớp và khóa sửa khi đang thi).",
			duration:    30,
			startOffset: -2 * time.Hour,
			endOffset:   5 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					prompt:        "Phương thức HTTP nào có tính lũy đẳng (idempotent) và dùng để cập nhật toàn bộ tài nguyên?",
					optionA:       "POST",
					optionB:       "PUT",
					optionC:       "CONNECT",
					optionD:       "TRACE",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Mã trạng thái HTTP 201 Created thường được trả về khi nào?",
					optionA:       "Yêu cầu bị từ chối quyền truy cập",
					optionB:       "Tài nguyên mới đã được tạo thành công trên máy chủ",
					optionC:       "Dữ liệu không thay đổi kể từ lần truy cập trước",
					optionD:       "Máy chủ đang quá tải",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Header HTTP nào dùng để trình duyệt gửi JWT Bearer Token lên API?",
					optionA:       "X-Client-Token",
					optionB:       "Cookie-Auth",
					optionC:       "Authorization",
					optionD:       "Content-Security-Policy",
					correctOption: "C",
					points:        1.0,
				},
				{
					prompt:        "Trong React, hook nào dùng để ghi nhớ kết quả tính toán tốn chi phí giữa các lần render?",
					optionA:       "useEffect",
					optionB:       "useMemo",
					optionC:       "useRef",
					optionD:       "useId",
					correctOption: "B",
					points:        1.5,
				},
				{
					prompt:        "Cơ chế CORS (Cross-Origin Resource Sharing) được thực thi trực tiếp bởi thành phần nào?",
					optionA:       "Trình duyệt web (Browser)",
					optionB:       "Trình biên dịch Go",
					optionC:       "Hệ quản trị cơ sở dữ liệu PostgreSQL",
					optionD:       "Bộ định tuyến mạng (Router)",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Thuộc tính CSS nào giúp căn giữa cả chiều ngang và dọc trong Flexbox?",
					optionA:       "text-align: center; vertical-align: middle;",
					optionB:       "justify-content: center; align-items: center;",
					optionC:       "float: center; display: block;",
					optionD:       "position: center; margin: 0;",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Trong REST API, mã trạng thái HTTP 429 có ý nghĩa gì?",
					optionA:       "Too Many Requests — vượt quá giới hạn tần suất gọi API",
					optionB:       "Payload Too Large — dữ liệu gửi lên quá lớn",
					optionC:       "Gateway Timeout — quá thời gian chờ phản hồi",
					optionD:       "Not Acceptable — định dạng không được hỗ trợ",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Thẻ ngữ nghĩa (semantic tag) nào trong HTML5 đại diện cho thanh điều hướng chính?",
					optionA:       "<section>",
					optionB:       "<aside>",
					optionC:       "<nav>",
					optionD:       "<article>",
					correctOption: "C",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "DB-CK",
			teacherKey:  adminEmail,
			classCode:   "DB2026",
			title:       "Thi cuối kỳ Cơ sở dữ liệu & SQL (Sắp mở)",
			description: "Đề đã xuất bản nhưng chưa đến giờ mở đề — dùng để test lịch thi sắp tới, chặn vào thi sớm và quyền chỉnh sửa trước giờ G.",
			duration:    45,
			startOffset: 2 * 24 * time.Hour,
			endOffset:   9 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					prompt:        "Trong 4 tính chất ACID của giao dịch CSDL, chữ 'I' đại diện cho tính chất nào?",
					optionA:       "Integrity (Toàn vẹn)",
					optionB:       "Isolation (Cô lập)",
					optionC:       "Indexing (Đánh chỉ mục)",
					optionD:       "Immutability (Bất biến)",
					correctOption: "B",
					points:        1.5,
				},
				{
					prompt:        "Loại JOIN nào trả về toàn bộ dòng của bảng bên trái kể cả khi không có dòng khớp ở bảng bên phải?",
					optionA:       "INNER JOIN",
					optionB:       "LEFT JOIN",
					optionC:       "RIGHT JOIN",
					optionD:       "CROSS JOIN",
					correctOption: "B",
					points:        1.5,
				},
				{
					prompt:        "Mệnh đề nào trong SQL dùng để lọc kết quả sau khi đã nhóm bằng GROUP BY?",
					optionA:       "WHERE",
					optionB:       "HAVING",
					optionC:       "ORDER BY",
					optionD:       "DISTINCT",
					correctOption: "B",
					points:        1.5,
				},
				{
					prompt:        "Khóa ngoại (Foreign Key) chủ yếu đảm bảo loại ràng buộc nào?",
					optionA:       "Toàn vẹn tham chiếu (Referential Integrity)",
					optionB:       "Mã hóa dữ liệu trên ổ đĩa",
					optionC:       "Tự động sao lưu định kỳ",
					optionD:       "Phân mảnh ngang bảng dữ liệu",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Cấu trúc dữ liệu phổ biến nhất được dùng cho chỉ mục (Index) mặc định trong PostgreSQL là gì?",
					optionA:       "Stack",
					optionB:       "B-Tree",
					optionC:       "Linked List",
					optionD:       "Min-Heap",
					correctOption: "B",
					points:        2.0,
				},
				{
					prompt:        "Dạng chuẩn 3NF loại bỏ loại phụ thuộc hàm nào so với 2NF?",
					optionA:       "Phụ thuộc bộ phận",
					optionB:       "Phụ thuộc bắc cầu vào khóa chính",
					optionC:       "Phụ thuộc đa trị",
					optionD:       "Thuộc tính chứa giá trị NULL",
					correctOption: "B",
					points:        2.0,
				},
			},
		},
		{
			examCode:    "SQL-DRAFT",
			teacherKey:  adminEmail,
			classCode:   "DB2026",
			title:       "[Nháp] Kiểm tra thực hành truy vấn SQL & Index",
			description: "Đề bản nháp có sẵn 4 câu hỏi — dùng để test thêm/sửa/xóa câu hỏi, kéo câu từ Kho câu hỏi, dán nhanh Live Preview và Xuất bản.",
			duration:    30,
			startOffset: 24 * time.Hour,
			endOffset:   8 * 24 * time.Hour,
			status:      "draft",
			questions: []seedQuestionSpec{
				{
					prompt:        "Câu lệnh SQL nào dùng để thêm một bản ghi mới vào bảng?",
					optionA:       "ADD INTO",
					optionB:       "INSERT INTO",
					optionC:       "UPDATE NEW",
					optionD:       "CREATE ROW",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Lệnh EXPLAIN ANALYZE trong PostgreSQL dùng để làm gì?",
					optionA:       "Xóa toàn bộ dữ liệu trong bảng",
					optionB:       "Hiển thị kế hoạch thực thi và thời gian chạy thực tế của truy vấn",
					optionC:       "Tạo người dùng quản trị mới",
					optionD:       "Xuất cơ sở dữ liệu ra file CSV",
					correctOption: "B",
					points:        1.5,
				},
				{
					prompt:        "Ràng buộc UNIQUE trên một cột có tác dụng gì?",
					optionA:       "Bắt buộc cột phải là kiểu số nguyên",
					optionB:       "Đảm bảo các giá trị khác NULL trong cột không trùng lặp nhau",
					optionC:       "Tự động xóa bản ghi sau 30 ngày",
					optionD:       "Cho phép lưu trữ mảng JSON lồng nhau",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Khi xảy ra lỗi trong một Transaction SQL, lệnh nào hủy bỏ toàn bộ thay đổi chưa lưu?",
					optionA:       "COMMIT",
					optionB:       "ROLLBACK",
					optionC:       "TRUNCATE",
					optionD:       "VACUUM",
					correctOption: "B",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "EMPTY-DRAFT",
			teacherKey:  adminEmail,
			title:       "[Nháp trống] Đề thi mẫu chưa soạn câu hỏi",
			description: "Đề nháp 0 câu — dùng để test 3 thẻ bắt đầu soạn câu hỏi, chặn xuất bản đề trống và luồng đưa câu từ Kho câu hỏi sang đề nháp.",
			duration:    20,
			startOffset: 24 * time.Hour,
			endOffset:   7 * 24 * time.Hour,
			status:      "draft",
			questions:   nil,
		},
		{
			examCode:    "NET-DONE",
			teacherKey:  adminEmail,
			classCode:   "WEB2026",
			title:       "Kiểm tra Mạng máy tính Chương 1–3 (Đã kết thúc)",
			description: "Đề đã đóng kèm sẵn 3 bài nộp, thống kê điểm, cảnh báo vi phạm và đơn phúc khảo — dùng để test Bảng điểm, Xem bài làm, Sổ điểm lớp, Xuất CSV và Dùng lại đề.",
			duration:    20,
			startOffset: -10 * 24 * time.Hour,
			endOffset:   -2 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					prompt:        "Thiết bị mạng nào hoạt động chủ yếu ở tầng 3 (Network Layer) của mô hình OSI?",
					optionA:       "Hub",
					optionB:       "Repeater",
					optionC:       "Router",
					optionD:       "Cable",
					correctOption: "C",
					points:        1.0,
				},
				{
					prompt:        "Địa chỉ IPv4 có độ dài bao nhiêu bit?",
					optionA:       "16 bit",
					optionB:       "32 bit",
					optionC:       "64 bit",
					optionD:       "128 bit",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Quá trình bắt tay 3 bước (3-way handshake) của TCP gồm các cờ nào theo đúng thứ tự?",
					optionA:       "SYN → SYN-ACK → ACK",
					optionB:       "ACK → SYN → FIN",
					optionC:       "SYN → FIN → ACK",
					optionD:       "RST → SYN → ACK",
					correctOption: "A",
					points:        2.0,
				},
				{
					prompt:        "Giao thức nào dùng để cấp phát địa chỉ IP động tự động cho các máy trong mạng LAN?",
					optionA:       "DNS",
					optionB:       "DHCP",
					optionC:       "FTP",
					optionD:       "SNMP",
					correctOption: "B",
					points:        2.0,
				},
				{
					prompt:        "Địa chỉ loopback chuẩn của IPv4 để kiểm tra ngăn xếp mạng nội bộ là gì?",
					optionA:       "192.168.1.1",
					optionB:       "10.0.0.1",
					optionC:       "127.0.0.1",
					optionD:       "255.255.255.0",
					correctOption: "C",
					points:        2.0,
				},
				{
					prompt:        "Lệnh ping sử dụng giao thức nào ở tầng mạng để kiểm tra kết nối?",
					optionA:       "ARP",
					optionB:       "ICMP",
					optionC:       "BGP",
					optionD:       "SMTP",
					correctOption: "B",
					points:        2.0,
				},
			},
		},
		{
			examCode:    "SEC-LIVE",
			teacherKey:  "teacher2@test.com",
			classCode:   "SEC2026",
			title:       "Đánh giá kiến thức An toàn thông tin (Lớp SEC2026)",
			description: "Đề do giảng viên Đặng Thu Hương tạo — dùng để test cô lập dữ liệu giữa các giảng viên và bài làm có 3 lần vi phạm quy chế.",
			duration:    25,
			startOffset: -3 * time.Hour,
			endOffset:   6 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					prompt:        "Tấn công XSS (Cross-Site Scripting) xảy ra khi nào?",
					optionA:       "Kẻ tấn công chèn mã kịch bản độc hại chạy trên trình duyệt của người dùng khác",
					optionB:       "Máy chủ bị ngắt nguồn điện đột ngột",
					optionC:       "Đĩa cứng lưu trữ cơ sở dữ liệu bị đầy",
					optionD:       "Cáp mạng bị đứt tín hiệu vật lý",
					correctOption: "A",
					points:        2.0,
				},
				{
					prompt:        "Thuật toán nào sau đây phù hợp để băm mật khẩu người dùng kèm muối (salt)?",
					optionA:       "MD5 không muối",
					optionB:       "bcrypt hoặc Argon2",
					optionC:       "Base64",
					optionD:       "ROT13",
					correctOption: "B",
					points:        2.0,
				},
				{
					prompt:        "Cờ HttpOnly trên Cookie giúp giảm thiểu rủi ro nào?",
					optionA:       "Ngăn JavaScript phía trình duyệt đọc trực tiếp Cookie (giảm rủi ro đánh cắp qua XSS)",
					optionB:       "Tự động nén dung lượng trang web",
					optionC:       "Tăng tốc độ phân giải tên miền DNS",
					optionD:       "Chặn toàn bộ lưu lượng UDP",
					correctOption: "A",
					points:        2.0,
				},
				{
					prompt:        "Nguyên tắc 'Đặc quyền tối thiểu' (Principle of Least Privilege) yêu cầu điều gì?",
					optionA:       "Mọi người dùng đều nên có quyền quản trị viên để tiện thao tác",
					optionB:       "Chỉ cấp đúng các quyền tối thiểu cần thiết để thực hiện nhiệm vụ",
					optionC:       "Không cần xác thực đối với các API nội bộ",
					optionD:       "Lưu mật khẩu dạng văn bản thuần để dễ khôi phục",
					correctOption: "B",
					points:        2.0,
				},
				{
					prompt:        "Lỗi IDOR (Insecure Direct Object Reference) xảy ra khi hệ thống thiếu bước nào?",
					optionA:       "Kiểm tra quyền sở hữu / phân quyền đối với ID tài nguyên mà người dùng yêu cầu",
					optionB:       "Thiết lập màu nền cho trang web",
					optionC:       "Nén ảnh đại diện trước khi lưu",
					optionD:       "Bật chế độ tối (Dark Mode)",
					correctOption: "A",
					points:        2.0,
				},
			},
		},
	}

	seededExams := make(map[string]Exam, len(extraExamSpecs))
	for _, es := range extraExamSpecs {
		teacher := users[es.teacherKey]
		var classID *uint
		if es.classCode != "" {
			if cls, ok := classrooms[es.classCode]; ok && cls.ID > 0 {
				cid := cls.ID
				classID = &cid
			}
		}
		ex, err := ensureDemoExam(db, es, teacher.ID, classID, now)
		if err != nil {
			slog.Warn("Showcase seed failed to ensure exam", slog.String("exam_code", es.examCode), slog.Any("error", err))
			continue
		}
		seededExams[es.examCode] = ex
	}

	// 3. Seed Completed Attempts & Appeals for Ended Exam (NET-DONE) and Teacher2 Live Exam (SEC-LIVE)
	attemptSpecs := []seedAttemptSpec{
		{
			examCode:       "NET-DONE",
			studentEmail:   "student@test.com",
			violationCount: 0,
			submittedAgo:   72 * time.Hour,
			choices:        []string{"C", "B", "B", "B", "C", "B"}, // 5/6 correct (8.0/10.0)
		},
		{
			examCode:       "NET-DONE",
			studentEmail:   "student2@test.com",
			violationCount: 2,
			teacherNote:    "Đã nhắc nhở chuyển tab 2 lần trong ca thi",
			submittedAgo:   70 * time.Hour,
			choices:        []string{"C", "A", "A", "B", "A", "B"}, // 4/6 correct (7.0/10.0)
		},
		{
			examCode:       "NET-DONE",
			studentEmail:   "student3@test.com",
			violationCount: 0,
			submittedAgo:   68 * time.Hour,
			choices:        []string{"C", "B", "A", "B", "C", "B"}, // 6/6 correct (10.0/10.0)
		},
		{
			examCode:       "SEC-LIVE",
			studentEmail:   "student4@test.com",
			violationCount: 3,
			teacherNote:    "Hệ thống tự nộp do vượt quá 3 lần chuyển cửa sổ",
			submittedAgo:   45 * time.Minute,
			choices:        []string{"A", "B", "A", "A", "A"}, // 4/5 correct (8.0/10.0)
		},
	}

	seededAttempts := make(map[string]ExamAttempt)
	for _, as := range attemptSpecs {
		ex, okEx := seededExams[as.examCode]
		st, okSt := users[as.studentEmail]
		if !okEx || !okSt {
			continue
		}
		att, err := ensureCompletedDemoAttempt(db, ex, st.ID, as, now)
		if err != nil {
			slog.Warn("Showcase seed failed to ensure attempt", slog.String("exam_code", as.examCode), slog.String("student", as.studentEmail), slog.Any("error", err))
			continue
		}
		seededAttempts[as.examCode+":"+as.studentEmail] = att
	}

	if netExam, ok := seededExams["NET-DONE"]; ok {
		if att1, ok := seededAttempts["NET-DONE:student@test.com"]; ok {
			ensureDemoAppeal(db, Appeal{
				ExamID:       netExam.ID,
				SubmissionID: att1.ID,
				StudentID:    users["student@test.com"].ID,
				TeacherID:    primaryTeacher.ID,
				Title:        "Xin xem lại đáp án câu 3 về bắt tay 3 bước TCP",
				Content:      "Em ấn nhầm sang phương án B khi mạng lag nhẹ, mong thầy xem giúp biên bản làm bài ạ.",
				Status:       AppealStatusPending,
			})
		}
		if att2, ok := seededAttempts["NET-DONE:student2@test.com"]; ok {
			replyText := "Thầy đã đối chiếu bài làm: câu 2 và câu 5 chọn chưa đúng đáp án chuẩn. Giữ nguyên điểm 7.00/10."
			respondedAt := now.Add(-24 * time.Hour)
			ensureDemoAppeal(db, Appeal{
				ExamID:          netExam.ID,
				SubmissionID:    att2.ID,
				StudentID:       users["student2@test.com"].ID,
				TeacherID:       primaryTeacher.ID,
				Title:           "Kiểm tra lại điểm câu 2 địa chỉ IPv4",
				Content:         "Nhờ thầy kiểm tra giúp em xem hệ thống đã ghi nhận đủ câu trả lời của em chưa ạ.",
				Status:          AppealStatusResolved,
				TeacherResponse: &replyText,
				RespondedAt:     &respondedAt,
			})
		}
	}

	// 4. Top up rich Question Bank items per teacher (deduplicated by teacher_id + prompt)
	extraBankItems := []QuestionBankItem{
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Mạng máy tính",
			Difficulty:    DifficultyEasy,
			Prompt:        "Cổng (port) mặc định của giao thức SSH để truy cập máy chủ từ xa là gì?",
			OptionA:       "21",
			OptionB:       "22",
			OptionC:       "23",
			OptionD:       "25",
			CorrectOption: "B",
			Points:        1.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Mạng máy tính",
			Difficulty:    DifficultyHard,
			Prompt:        "Mặt nạ mạng (Subnet Mask) 255.255.255.192 tương ứng với tiền tố CIDR nào?",
			OptionA:       "/24",
			OptionB:       "/25",
			OptionC:       "/26",
			OptionD:       "/27",
			CorrectOption: "C",
			Points:        2.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Lập trình Web",
			Difficulty:    DifficultyEasy,
			Prompt:        "Trong HTTP, sự khác biệt chính giữa mã 401 và 403 là gì?",
			OptionA:       "401 là chưa xác thực danh tính, 403 là đã xác thực nhưng không đủ quyền",
			OptionB:       "401 là lỗi máy chủ, 403 là lỗi DNS",
			OptionC:       "401 dùng cho GET, 403 dùng cho POST",
			OptionD:       "Hai mã hoàn toàn giống nhau",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Lập trình Web",
			Difficulty:    DifficultyMedium,
			Prompt:        "Header Cache-Control: no-cache, no-store, must-revalidate cho tệp index.html nhằm mục đích gì?",
			OptionA:       "Giúp trình duyệt luôn kiểm tra bản build SPA mới nhất, tránh gọi nhầm file JS cũ",
			OptionB:       "Lưu trang web vĩnh viễn trong bộ nhớ đệm 1 năm",
			OptionC:       "Tắt toàn bộ mã hóa HTTPS",
			OptionD:       "Ngăn trình duyệt tải file CSS",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Lập trình Web",
			Difficulty:    DifficultyHard,
			Prompt:        "Trong WebSocket so với HTTP Polling truyền thống, ưu điểm nổi bật nhất là gì?",
			OptionA:       "Giao tiếp hai chiều toàn song công (full-duplex) trên một kết nối TCP duy nhất với độ trễ thấp",
			OptionB:       "Không cần kết nối Internet vẫn gửi dữ liệu được",
			OptionC:       "Thay thế hoàn toàn cơ sở dữ liệu quan hệ",
			OptionD:       "Chỉ hoạt động trên trình duyệt di động",
			CorrectOption: "A",
			Points:        2.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Cơ sở dữ liệu",
			Difficulty:    DifficultyEasy,
			Prompt:        "Khóa chính (Primary Key) trong bảng quan hệ có đặc điểm nào sau đây?",
			OptionA:       "Giá trị duy nhất cho mỗi bản ghi và không được chứa NULL",
			OptionB:       "Có thể trùng lặp giữa các dòng",
			OptionC:       "Chỉ được phép dùng kiểu chuỗi văn bản",
			OptionD:       "Không thể kết hợp nhiều cột",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Cơ sở dữ liệu",
			Difficulty:    DifficultyMedium,
			Prompt:        "Vấn đề N+1 Query thường xảy ra khi nào trong ứng dụng dùng ORM?",
			OptionA:       "Khi chỉ dùng 1 câu lệnh JOIN duy nhất",
			OptionB:       "Khi truy vấn N bản ghi cha rồi thực hiện thêm N truy vấn riêng lẻ trong vòng lặp để lấy dữ liệu con",
			OptionC:       "Khi bảng có quá nhiều cột kiểu số thực",
			OptionD:       "Khi kết nối SSL bị tắt",
			CorrectOption: "B",
			Points:        1.5,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Cơ sở dữ liệu",
			Difficulty:    DifficultyHard,
			Prompt:        "Hiện tượng Phantom Read trong giao dịch đồng thời mô tả điều gì?",
			OptionA:       "Hai lần đọc cùng điều kiện WHERE trong một giao dịch thấy xuất hiện thêm/bớt dòng do giao dịch khác vừa COMMIT",
			OptionB:       "Dữ liệu bị mất điện khi chưa ghi ra ổ cứng",
			OptionC:       "Chỉ mục bị xóa ngẫu nhiên sau khi khởi động lại",
			OptionD:       "Cột số nguyên bị tràn miền giá trị",
			CorrectOption: "A",
			Points:        2.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Cấu trúc dữ liệu",
			Difficulty:    DifficultyEasy,
			Prompt:        "Cấu trúc dữ liệu nào hoạt động theo nguyên tắc LIFO (vào sau ra trước)?",
			OptionA:       "Queue (Hàng đợi)",
			OptionB:       "Stack (Ngăn xếp)",
			OptionC:       "Graph (Đồ thị)",
			OptionD:       "Hash Table (Bảng băm)",
			CorrectOption: "B",
			Points:        1.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Cấu trúc dữ liệu",
			Difficulty:    DifficultyMedium,
			Prompt:        "Độ phức tạp thời gian trung bình của thuật toán tìm kiếm nhị phân (Binary Search) trên mảng đã sắp xếp là gì?",
			OptionA:       "O(1)",
			OptionB:       "O(log n)",
			OptionC:       "O(n)",
			OptionD:       "O(n log n)",
			CorrectOption: "B",
			Points:        1.5,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Cấu trúc dữ liệu",
			Difficulty:    DifficultyHard,
			Prompt:        "Thuật toán tìm đường đi ngắn nhất nào KHÔNG hoạt động đúng khi đồ thị có cạnh trọng số âm?",
			OptionA:       "Bellman-Ford",
			OptionB:       "Dijkstra",
			OptionC:       "Floyd-Warshall (không có chu trình âm)",
			OptionD:       "SPFA",
			CorrectOption: "B",
			Points:        2.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Hệ điều hành",
			Difficulty:    DifficultyEasy,
			Prompt:        "Sự khác biệt cơ bản giữa Tiến trình (Process) và Luồng (Thread) là gì?",
			OptionA:       "Các thread trong cùng một process chia sẻ chung không gian địa chỉ bộ nhớ",
			OptionB:       "Process nhẹ hơn và tạo nhanh hơn Thread",
			OptionC:       "Thread không thể chạy song song trên CPU đa nhân",
			OptionD:       "Process không có định danh PID",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Hệ điều hành",
			Difficulty:    DifficultyMedium,
			Prompt:        "Điều kiện nào KHÔNG nằm trong 4 điều kiện Coffman gây ra bế tắc (Deadlock)?",
			OptionA:       "Loại trừ tương hỗ (Mutual Exclusion)",
			OptionB:       "Giữ và chờ (Hold and Wait)",
			OptionC:       "Chờ vòng tròn (Circular Wait)",
			OptionD:       "Đa luồng không đồng bộ (Async Multiplexing)",
			CorrectOption: "D",
			Points:        1.5,
		},
		// Teacher 2 independent bank items
		{
			TeacherID:     teacher2.ID,
			Category:      "An toàn thông tin",
			Difficulty:    DifficultyEasy,
			Prompt:        "Tam giác bảo mật CIA gồm 3 trụ cột nào?",
			OptionA:       "Confidentiality, Integrity, Availability",
			OptionB:       "Control, Internet, Access",
			OptionC:       "Cipher, Identity, Audit",
			OptionD:       "Cloud, Interface, Auth",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher2.ID,
			Category:      "An toàn thông tin",
			Difficulty:    DifficultyMedium,
			Prompt:        "Tấn công CSRF (Cross-Site Request Forgery) lợi dụng điểm yếu nào của trình duyệt?",
			OptionA:       "Trình duyệt tự động đính kèm Cookie phiên đăng nhập khi gửi yêu cầu từ trang độc hại",
			OptionB:       "Trình duyệt không hỗ trợ hiển thị font Unicode",
			OptionC:       "CPU máy khách chạy quá chậm",
			OptionD:       "Cổng 443 bị tường lửa đóng",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     teacher2.ID,
			Category:      "Mật mã học",
			Difficulty:    DifficultyMedium,
			Prompt:        "Thuật toán nào thuộc nhóm mã hóa đối xứng (Symmetric Encryption)?",
			OptionA:       "RSA",
			OptionB:       "AES-256",
			OptionC:       "Diffie-Hellman",
			OptionD:       "ECDSA",
			CorrectOption: "B",
			Points:        1.5,
		},
		{
			TeacherID:     teacher2.ID,
			Category:      "Mật mã học",
			Difficulty:    DifficultyHard,
			Prompt:        "Chữ ký số (Digital Signature) thường sử dụng khóa nào của người gửi để ký lên giá trị băm của thông điệp?",
			OptionA:       "Khóa công khai (Public Key)",
			OptionB:       "Khóa bí mật (Private Key)",
			OptionC:       "Khóa phiên đối xứng ngẫu nhiên",
			OptionD:       "Địa chỉ MAC của card mạng",
			CorrectOption: "B",
			Points:        2.0,
		},
	}

	for _, item := range extraBankItems {
		ensureQuestionBankItem(db, item)
	}

	slog.Info(
		"Demo showcase dataset ready",
		slog.Int("users", len(users)),
		slog.Int("classrooms", len(classrooms)),
		slog.Int("extra_exams", len(seededExams)),
	)
}

func ensureDemoUser(db *gorm.DB, spec seedUserSpec, createdByTeacherID *uint) (User, error) {
	var user User
	err := db.Where("email = ?", spec.email).First(&user).Error
	if err == nil {
		updates := map[string]interface{}{}
		if user.TokenVersion < 1 {
			updates["token_version"] = 1
			user.TokenVersion = 1
		}
		if spec.isAdmin && !user.IsAdmin {
			updates["is_admin"] = true
			user.IsAdmin = true
		}
		if user.Role == RoleStudent && user.CreatedByTeacherID == nil && createdByTeacherID != nil {
			updates["created_by_teacher_id"] = *createdByTeacherID
			user.CreatedByTeacherID = createdByTeacherID
		}
		if user.StudentCode == "" && spec.studentCode != "" {
			updates["student_code"] = spec.studentCode
			user.StudentCode = spec.studentCode
		}
		if user.Department == "" && spec.department != "" {
			updates["department"] = spec.department
			user.Department = spec.department
		}
		if user.Bio == "" && spec.bio != "" {
			updates["bio"] = spec.bio
			user.Bio = spec.bio
		}
		if len(updates) > 0 {
			_ = db.Model(&user).Updates(updates).Error
		}
		return user, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return User{}, err
	}

	passwordHash, err := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.DefaultCost)
	if err != nil {
		return User{}, err
	}
	user = User{
		Email:              spec.email,
		PasswordHash:       string(passwordHash),
		FullName:           spec.fullName,
		Role:               spec.role,
		IsAdmin:            spec.isAdmin,
		StudentCode:        spec.studentCode,
		Department:         spec.department,
		Bio:                spec.bio,
		TokenVersion:       1,
		CreatedByTeacherID: createdByTeacherID,
	}
	if err := db.Create(&user).Error; err != nil {
		return User{}, err
	}
	return user, nil
}

func ensureDemoClassroom(db *gorm.DB, code, name, description string, teacherID uint) (Classroom, error) {
	var cls Classroom
	err := db.Unscoped().Where("code = ?", code).First(&cls).Error
	if err == nil {
		return cls, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return Classroom{}, err
	}
	cls = Classroom{
		Code:        code,
		Name:        name,
		Description: description,
		TeacherID:   teacherID,
	}
	if err := db.Create(&cls).Error; err != nil {
		return Classroom{}, err
	}
	return cls, nil
}

func ensureClassroomMember(db *gorm.DB, classroomID, studentID uint) {
	var count int64
	if err := db.Model(&ClassroomMember{}).
		Where("classroom_id = ? AND student_id = ?", classroomID, studentID).
		Count(&count).Error; err != nil || count > 0 {
		return
	}
	_ = db.Create(&ClassroomMember{
		ClassroomID: classroomID,
		StudentID:   studentID,
		JoinedAt:    time.Now().Add(-7 * 24 * time.Hour),
	}).Error
}

func ensureDemoExam(db *gorm.DB, spec seedExamSpec, teacherID uint, classroomID *uint, now time.Time) (Exam, error) {
	var exam Exam
	err := db.Unscoped().Where("exam_code = ?", spec.examCode).First(&exam).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return Exam{}, err
	}

	if errors.Is(err, gorm.ErrRecordNotFound) {
		var pubAt *time.Time
		if spec.status == "published" {
			t := now.Add(spec.startOffset)
			if t.After(now) {
				t = now
			}
			pubAt = &t
		}
		exam = Exam{
			TeacherID:   teacherID,
			ClassroomID: classroomID,
			ExamCode:    spec.examCode,
			Title:       spec.title,
			Description: spec.description,
			Duration:    spec.duration,
			StartTime:   now.Add(spec.startOffset),
			EndTime:     now.Add(spec.endOffset),
			PublishedAt: pubAt,
			Status:      spec.status,
		}
		if err := db.Create(&exam).Error; err != nil {
			return Exam{}, err
		}
	} else if spec.examCode == "IT2026" && exam.DeletedAt.Valid {
		db.Unscoped().Model(&exam).Updates(map[string]interface{}{
			"deleted_at":   nil,
			"status":       "published",
			"start_time":   now.Add(spec.startOffset),
			"end_time":     now.Add(spec.endOffset),
			"published_at": &now,
		})
	}

	if len(spec.questions) > 0 && !exam.DeletedAt.Valid {
		var qCount int64
		if err := db.Model(&Question{}).Where("exam_id = ?", exam.ID).Count(&qCount).Error; err == nil && qCount == 0 {
			questions := make([]Question, 0, len(spec.questions))
			for idx, qs := range spec.questions {
				questions = append(questions, Question{
					ExamID:        exam.ID,
					SortOrder:     idx + 1,
					Prompt:        qs.prompt,
					OptionA:       qs.optionA,
					OptionB:       qs.optionB,
					OptionC:       qs.optionC,
					OptionD:       qs.optionD,
					CorrectOption: qs.correctOption,
					Points:        qs.points,
				})
			}
			if err := db.Create(&questions).Error; err != nil {
				return exam, err
			}
		}
	}

	return exam, nil
}

func ensureCompletedDemoAttempt(db *gorm.DB, exam Exam, studentID uint, spec seedAttemptSpec, now time.Time) (ExamAttempt, error) {
	var existing ExamAttempt
	err := db.Where("exam_id = ? AND user_id = ?", exam.ID, studentID).First(&existing).Error
	if err == nil {
		return existing, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return ExamAttempt{}, err
	}

	var questions []Question
	if err := db.Where("exam_id = ?", exam.ID).Order("sort_order ASC, id ASC").Find(&questions).Error; err != nil {
		return ExamAttempt{}, err
	}
	if len(questions) == 0 {
		return ExamAttempt{}, nil
	}

	submittedAt := now.Add(-spec.submittedAgo)
	startedAt := submittedAt.Add(-time.Duration(exam.Duration/2+3) * time.Minute)
	if startedAt.Before(exam.StartTime) {
		startedAt = exam.StartTime.Add(5 * time.Minute)
		submittedAt = startedAt.Add(12 * time.Minute)
	}

	var totalScore float64
	correctCount := 0
	wrongCount := 0
	answers := make([]AttemptAnswer, 0, len(questions))

	for i, q := range questions {
		var chosen *string
		if i < len(spec.choices) && spec.choices[i] != "" {
			c := strings.ToUpper(strings.TrimSpace(spec.choices[i]))
			chosen = &c
		}
		isCorrect := chosen != nil && *chosen == strings.ToUpper(q.CorrectOption)
		pts := 0.0
		if isCorrect {
			pts = q.Points
			totalScore += pts
			correctCount++
		} else {
			wrongCount++
		}
		answers = append(answers, AttemptAnswer{
			QuestionID:    q.ID,
			ChosenOption:  chosen,
			IsCorrect:     isCorrect,
			PointsAwarded: pts,
			UpdatedAt:     submittedAt,
		})
	}

	attempt := ExamAttempt{
		ExamID:         exam.ID,
		UserID:         studentID,
		Status:         "completed",
		Score:          totalScore,
		TeacherNote:    spec.teacherNote,
		ViolationCount: spec.violationCount,
		CorrectCount:   correctCount,
		WrongCount:     wrongCount,
		StartedAt:      startedAt,
		LastSavedAt:    &submittedAt,
		SubmittedAt:    &submittedAt,
	}
	if err := db.Create(&attempt).Error; err != nil {
		return ExamAttempt{}, err
	}
	for i := range answers {
		answers[i].AttemptID = attempt.ID
	}
	if err := db.Create(&answers).Error; err != nil {
		return attempt, err
	}
	return attempt, nil
}

func ensureDemoAppeal(db *gorm.DB, appeal Appeal) {
	var count int64
	if err := db.Model(&Appeal{}).
		Where("submission_id = ? AND student_id = ?", appeal.SubmissionID, appeal.StudentID).
		Count(&count).Error; err != nil || count > 0 {
		return
	}
	_ = db.Create(&appeal).Error
}

func ensureQuestionBankItem(db *gorm.DB, item QuestionBankItem) {
	var count int64
	if err := db.Model(&QuestionBankItem{}).
		Where("teacher_id = ? AND prompt = ?", item.TeacherID, item.Prompt).
		Count(&count).Error; err != nil || count > 0 {
		return
	}
	_ = db.Create(&item).Error
}
