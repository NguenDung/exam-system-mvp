package models

import (
	"errors"
	"fmt"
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
	avatarURL   string
	studentCode string
	department  string
	major       string
	cohort      string
	bio         string
	creatorKey  string
}

type seedQuestionSpec struct {
	questionType  string
	difficulty    string
	groupKey      string
	passageText   string
	prompt        string
	optionA       string
	optionB       string
	optionC       string
	optionD       string
	correctOption string
	explanation   string
	mediaURL      string
	mediaType     string
	points        float64
}

type seedExamSpec struct {
	examCode         string
	teacherKey       string
	classCode        string
	title            string
	description      string
	duration         int
	startOffset      time.Duration
	endOffset        time.Duration
	status           string
	accessPassword   string
	shuffleQuestions   *bool
	partialCredit      bool
	examMode           string
	maxAttempts        *int
	shuffleOptions     bool
	dynamicEasyCount   int
	dynamicMediumCount int
	dynamicHardCount   int
	questions          []seedQuestionSpec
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
		{email: adminEmail, fullName: "Nguyễn Minh Tuấn", role: RoleTeacher, isAdmin: true, avatarURL: "/brand/avatar-teacher-1.jpg"},
		{email: "student@test.com", fullName: "Trần Thu Hà", role: RoleStudent, isAdmin: false, avatarURL: "/brand/avatar-student-1.jpg", creatorKey: adminEmail},
		{email: "student2@test.com", fullName: "Lê Văn Minh", role: RoleStudent, isAdmin: false, avatarURL: "/brand/student-avatar-huy.jpg", creatorKey: adminEmail},
		{email: "student3@test.com", fullName: "Phạm Thị Lan", role: RoleStudent, isAdmin: false, avatarURL: "/brand/avatar-student-3.jpg", creatorKey: adminEmail},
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

// SeedDemoShowcaseData tops up an idempotent, rich QA & load-testing dataset on top of SeedData
// (delegating extended v1.6.0 catalog records to seedExtendedShowcaseData):
// 31 total accounts (8 teachers + 23 students), 12 classrooms (open join, approval queue, enrollment lock,
// and a 21-student stress-test room), 24 announcements (with PDF/TXT files & YouTube embeds), 24 exams
// (140 questions across single/multiple/true-false/image/audio), 115 question bank items across 13 subjects,
// 47 graded attempts, 12 appeals, 16 notifications, 26 audit logs, and same-faculty shared showcase items.
func SeedDemoShowcaseData(db *gorm.DB, primaryTeacherEmail ...string) {
	adminEmail := resolvePrimaryTeacherEmail(primaryTeacherEmail...)

	userSpecs := []seedUserSpec{
		{
			email:       adminEmail,
			fullName:    "Nguyễn Minh Tuấn",
			role:        RoleTeacher,
			isAdmin:     true,
			avatarURL:   "/brand/avatar-teacher-1.jpg",
			studentCode: "GV001",
			department:  "Khoa Công nghệ thông tin",
			major:       "Bộ môn Hệ thống & Mạng máy tính",
			bio:         "Giảng viên phụ trách môn Lập trình Web, Mạng máy tính, Cơ sở dữ liệu và Cấu trúc dữ liệu.",
		},
		{
			email:       "teacher2@test.com",
			fullName:    "Đặng Thu Hương",
			role:        RoleTeacher,
			isAdmin:     false,
			avatarURL:   "/brand/avatar-teacher-2.jpg",
			studentCode: "GV002",
			department:  "Khoa Công nghệ thông tin",
			major:       "Bộ môn An toàn thông tin (CyberSec)",
			bio:         "Giảng viên phụ trách học phần An toàn thông tin và Mật mã học.",
		},
		{
			email:       "teacher3@test.com",
			fullName:    "Phạm Quang Dũng",
			role:        RoleTeacher,
			isAdmin:     false,
			avatarURL:   "/brand/avatar-teacher-3.jpg",
			studentCode: "GV003",
			department:  "Khoa Trí tuệ nhân tạo & KHDL",
			major:       "Bộ môn Học máy & Khoa học dữ liệu",
			bio:         "Giảng viên phụ trách môn Nhập môn Trí tuệ nhân tạo, Học máy và Khoa học dữ liệu.",
		},
		{
			email:       "teacher4@test.com",
			fullName:    "Trần Quốc Khánh",
			role:        RoleTeacher,
			isAdmin:     false,
			avatarURL:   "/brand/avatar-teacher-4.jpg",
			studentCode: "GV004",
			department:  "Khoa Công nghệ thông tin",
			major:       "Bộ môn Kỹ thuật phần mềm & Cloud",
			bio:         "Giảng viên phụ trách học phần Kỹ thuật phần mềm, Kiến trúc Microservices và DevOps.",
		},
		{
			email:       "teacher5@test.com",
			fullName:    "Lê Thị Hồng Nhung",
			role:        RoleTeacher,
			isAdmin:     false,
			avatarURL:   "/brand/avatar-teacher-5.jpg",
			studentCode: "GV005",
			department:  "Khoa Vi điện tử & KTMT",
			major:       "Bộ môn Hệ điều hành & Hạ tầng mạng",
			bio:         "Giảng viên phụ trách học phần Hệ điều hành Linux, Kiến trúc máy tính và Mạng nâng cao.",
		},
		{
			email:       "student@test.com",
			fullName:    "Trần Thu Hà",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-1.jpg",
			studentCode: "SV2026001",
			department:  "Khoa Công nghệ thông tin",
			major:       "Công nghệ thông tin (ICT)",
			cohort:      "K68",
			bio:         "Sinh viên K68 Công nghệ thông tin, quan tâm phát triển Web Full-stack và AI ứng dụng.",
			creatorKey:  adminEmail,
		},
		{
			email:       "student2@test.com",
			fullName:    "Lê Văn Minh",
			role:        RoleStudent,
			avatarURL:   "/brand/student-avatar-huy.jpg",
			studentCode: "SV2026002",
			department:  "Khoa Công nghệ thông tin",
			major:       "Công nghệ thông tin (ICT)",
			cohort:      "K68",
			bio:         "Thành viên CLB Lập trình & Giải thuật CMC, định hướng Backend & Hạ tầng mạng.",
			creatorKey:  adminEmail,
		},
		{
			email:       "student3@test.com",
			fullName:    "Phạm Thị Lan",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-3.jpg",
			studentCode: "SV2026003",
			department:  "Khoa Công nghệ thông tin",
			major:       "Hệ thống thông tin",
			cohort:      "K68",
			bio:         "Sinh viên K68 Hệ thống thông tin, tập trung phân tích dữ liệu và thiết kế CSDL.",
			creatorKey:  adminEmail,
		},
		{
			email:       "student4@test.com",
			fullName:    "Hoàng Quốc Bảo",
			role:        RoleStudent,
			avatarURL:   "/brand/student-avatar-khoi.jpg",
			studentCode: "SV2026004",
			department:  "Khoa Công nghệ thông tin",
			major:       "Khoa học máy tính (CS)",
			cohort:      "K68",
			bio:         "Sinh viên Khoa học máy tính K68, yêu thích An toàn thông tin và Hệ thống phân tán.",
			creatorKey:  "teacher2@test.com",
		},
		{
			email:       "student5@test.com",
			fullName:    "Vũ Ngọc Mai",
			role:        RoleStudent,
			avatarURL:   "/brand/student-avatar-linh.jpg",
			studentCode: "SV2026005",
			department:  "Khoa Công nghệ thông tin",
			major:       "An toàn thông tin (CyberSec)",
			cohort:      "K69",
			bio:         "Sinh viên K69 An toàn thông tin (tài khoản sạch chưa tham gia lớp để test luồng vào lớp/link mời).",
			creatorKey:  adminEmail,
		},
		{
			email:       "student6@test.com",
			fullName:    "Nguyễn Đức Anh",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-6.jpg",
			studentCode: "SV2026006",
			department:  "Khoa Công nghệ thông tin",
			major:       "Công nghệ thông tin (ICT)",
			cohort:      "K68",
			bio:         "Đội tuyển Olympic Tin học CMC, đam mê Cấu trúc dữ liệu & tối ưu thuật toán.",
			creatorKey:  adminEmail,
		},
		{
			email:       "student7@test.com",
			fullName:    "Đỗ Khánh Linh",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-7.jpg",
			studentCode: "SV2026007",
			department:  "Khoa Trí tuệ nhân tạo & KHDL",
			major:       "Trí tuệ nhân tạo (AI)",
			cohort:      "K69",
			bio:         "Sinh viên chuyên ngành Trí tuệ nhân tạo, yêu thích Học máy và Xử lý ngôn ngữ tự nhiên.",
			creatorKey:  "teacher3@test.com",
		},
		{
			email:       "student8@test.com",
			fullName:    "Bùi Gia Huy",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-8.jpg",
			studentCode: "SV2026008",
			department:  "Khoa Công nghệ thông tin",
			major:       "Kỹ thuật phần mềm (SE)",
			cohort:      "K68",
			bio:         "Sinh viên K68 Kỹ thuật phần mềm, định hướng Backend Go & Cloud Native.",
			creatorKey:  adminEmail,
		},
		{
			email:       "student9@test.com",
			fullName:    "Ngô Phương Thảo",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-9.jpg",
			studentCode: "SV2026009",
			department:  "Khoa Trí tuệ nhân tạo & KHDL",
			major:       "Khoa học dữ liệu (DS)",
			cohort:      "K69",
			bio:         "Thành viên CLB Nghiên cứu Khoa học & Phân tích Dữ liệu CMC.",
			creatorKey:  "teacher3@test.com",
		},
		{
			email:       "student10@test.com",
			fullName:    "Trương Hoàng Nam",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-10.jpg",
			studentCode: "SV2026010",
			department:  "Khoa Công nghệ thông tin",
			major:       "An toàn thông tin (CyberSec)",
			cohort:      "K70",
			bio:         "Sinh viên K70 đam mê bảo mật ứng dụng web và CTF.",
			creatorKey:  "teacher2@test.com",
		},
		{
			email:       "student11@test.com",
			fullName:    "Đinh Tuấn Kiệt",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-11.jpg",
			studentCode: "SV2026011",
			department:  "Khoa Công nghệ thông tin",
			major:       "Kỹ thuật phần mềm (SE)",
			cohort:      "K69",
			bio:         "Sinh viên K69 Kỹ thuật phần mềm, phụ trách nhóm dự án DevOps & Kubernetes.",
			creatorKey:  "teacher4@test.com",
		},
		{
			email:       "student12@test.com",
			fullName:    "Nguyễn Thanh Trúc",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-12.jpg",
			studentCode: "SV2026012",
			department:  "Khoa Trí tuệ nhân tạo & KHDL",
			major:       "Trí tuệ nhân tạo (AI)",
			cohort:      "K70",
			bio:         "Sinh viên K70 AI, tham gia CLB Nghiên cứu Thị giác máy tính và LLM.",
			creatorKey:  "teacher3@test.com",
		},
		{
			email:       "student13@test.com",
			fullName:    "Phan Minh Đức",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-13.jpg",
			studentCode: "SV2026013",
			department:  "Khoa Vi điện tử & KTMT",
			major:       "Kỹ thuật máy tính (CE)",
			cohort:      "K68",
			bio:         "Sinh viên K68 Kỹ thuật máy tính, quan tâm Linux Kernel và hệ thống nhúng.",
			creatorKey:  "teacher5@test.com",
		},
		{
			email:       "student14@test.com",
			fullName:    "Võ Thị Quỳnh Anh",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-14.jpg",
			studentCode: "SV2026014",
			department:  "Khoa Công nghệ thông tin",
			major:       "Hệ thống thông tin (IS)",
			cohort:      "K70",
			bio:         "Sinh viên K70 Hệ thống thông tin, yêu thích thiết kế CSDL và phân tích nghiệp vụ.",
			creatorKey:  "teacher4@test.com",
		},
		{
			email:       "student15@test.com",
			fullName:    "Lý Quang Vinh",
			role:        RoleStudent,
			avatarURL:   "/brand/avatar-student-15.jpg",
			studentCode: "SV2026015",
			department:  "Khoa Vi điện tử & KTMT",
			major:       "Mạng & Hệ thống nhúng",
			cohort:      "K70",
			bio:         "Sinh viên K70 đang chờ duyệt vào lớp Tài năng & SE2026, thích kiểm thử hệ thống.",
			creatorKey:  "teacher5@test.com",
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
	teacher3 := users["teacher3@test.com"]
	teacher4 := users["teacher4@test.com"]
	teacher5 := users["teacher5@test.com"]

	// 1. Seed 9 Classrooms & Memberships (Open, Approval Queue, Enrollment Lock, Stress-Test Room)
	classSpecs := []struct {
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
			code:        "WEB2026",
			name:        "Lập trình Web & Mạng máy tính (K68)",
			description: "Lớp học phần thực hành HTTP, HTML5/CSS3, REST API và mô hình mạng TCP/IP.",
			teacherID:   primaryTeacher.ID,
			members:     []string{"student@test.com", "student2@test.com", "student3@test.com", "student6@test.com", "student8@test.com", "student11@test.com", "student12@test.com", "student13@test.com", "student14@test.com", "student15@test.com"},
		},
		{
			code:        "DB2026",
			name:        "Cơ sở dữ liệu & SQL Nâng cao",
			description: "Thiết kế lược đồ quan hệ, chuẩn hóa BCNF, chỉ mục và kiểm soát giao dịch ACID.",
			teacherID:   primaryTeacher.ID,
			members:     []string{"student@test.com", "student2@test.com", "student6@test.com", "student9@test.com", "student11@test.com", "student13@test.com", "student14@test.com"},
		},
		{
			code:        "SEC2026",
			name:        "An toàn thông tin cơ bản",
			description: "Nhập môn bảo mật ứng dụng web, OWASP Top 10, mã hóa và quản trị xác thực.",
			teacherID:   teacher2.ID,
			members:     []string{"student4@test.com", "student2@test.com", "student10@test.com", "student11@test.com", "student13@test.com", "student14@test.com"},
		},
		{
			code:        "AI2026",
			name:        "Nhập môn Trí tuệ nhân tạo & Học máy",
			description: "Học có giám sát, mạng nơ-ron, đánh giá mô hình và ứng dụng AI tạo sinh tại CMC AI University.",
			teacherID:   teacher3.ID,
			members:     []string{"student@test.com", "student4@test.com", "student6@test.com", "student7@test.com", "student9@test.com", "student11@test.com", "student12@test.com", "student14@test.com"},
		},
		{
			code:        "DSA2026",
			name:        "Cấu trúc dữ liệu & Giải thuật",
			description: "Phân tích độ phức tạp thuật toán, cây nhị phân, đồ thị, quy hoạch động và bảng băm.",
			teacherID:   primaryTeacher.ID,
			members:     []string{"student@test.com", "student2@test.com", "student3@test.com", "student6@test.com", "student8@test.com", "student10@test.com", "student11@test.com", "student13@test.com"},
		},
		{
			code:            "SE2026",
			name:            "Kỹ thuật phần mềm & Kiến trúc Cloud",
			description:     "Thiết kế hệ thống phân tán, Docker/Kubernetes, CI/CD và quản trị quy trình Agile. Bật chế độ duyệt thành viên.",
			teacherID:       teacher4.ID,
			requireApproval: true,
			members:         []string{"student@test.com", "student6@test.com", "student8@test.com", "student11@test.com", "student12@test.com", "student13@test.com"},
			pendingMembers:  []string{"student7@test.com", "student14@test.com", "student15@test.com"},
		},
		{
			code:               "OS2026",
			name:               "Hệ điều hành & Mạng nâng cao (Đã khóa sổ)",
			description:        "Quản trị tiến trình, lập lịch CPU, bộ nhớ ảo, Linux Kernel và định tuyến. Đã khóa ghi danh để chốt danh sách dự thi.",
			teacherID:          teacher5.ID,
			isEnrollmentLocked: true,
			members:            []string{"student2@test.com", "student3@test.com", "student4@test.com", "student8@test.com", "student10@test.com", "student13@test.com", "student15@test.com"},
		},
		{
			code:        "LOAD2026",
			name:        "Phòng thi Tổng hợp K68–K70 (Stress Test)",
			description: "Lớp quy mô lớn (14 sinh viên) chuyên dùng để kiểm thử tải nhiều thí sinh cùng vào thi, lưu bài và nộp bài đồng thời.",
			teacherID:   primaryTeacher.ID,
			members:     []string{"student@test.com", "student2@test.com", "student3@test.com", "student4@test.com", "student6@test.com", "student7@test.com", "student8@test.com", "student9@test.com", "student10@test.com", "student11@test.com", "student12@test.com", "student13@test.com", "student14@test.com", "student15@test.com"},
		},
		{
			code:            "HONOR2026",
			name:            "Lớp Tài năng CNTT K68–K70 (Xét duyệt)",
			description:     "Lớp bồi dưỡng đội tuyển Olympic Tin học & nghiên cứu khoa học. Yêu cầu giảng viên phê duyệt khi sinh viên gửi yêu cầu tham gia.",
			teacherID:       primaryTeacher.ID,
			requireApproval: true,
			members:         []string{"student@test.com", "student2@test.com", "student6@test.com", "student8@test.com", "student11@test.com"},
			pendingMembers:  []string{"student12@test.com", "student15@test.com"},
		},
	}

	classrooms := make(map[string]Classroom, len(classSpecs))
	for _, cs := range classSpecs {
		cls, err := ensureDemoClassroom(db, cs.code, cs.name, cs.description, cs.teacherID, cs.isEnrollmentLocked, cs.requireApproval)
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
		for _, pendingEmail := range cs.pendingMembers {
			if st, ok := users[pendingEmail]; ok {
				ensureClassroomMemberWithStatus(db, cls.ID, st.ID, MemberStatusPending)
			}
		}
	}

	// 1b. Seed 14 Sample Class Announcements across all 9 classes (idempotent)
	nowAnn := time.Now()
	announcementSpecs := []struct {
		classCode     string
		teacherID     uint
		title         string
		content       string
		attachmentURL string
		isPinned      bool
		createdAgo    time.Duration
	}{
		{
			classCode:     "WEB2026",
			teacherID:     primaryTeacher.ID,
			title:         "Quy chế thi Giữa kỳ Lập trình Web (Chế độ Toàn màn hình)",
			content:       "Các em lưu ý bài kiểm tra Giữa kỳ (WEB-GK) đã mở trên hệ thống. Khi làm bài vui lòng dùng trình duyệt Chrome/Edge trên máy tính ở chế độ Toàn màn hình, không chuyển tab để tránh hệ thống tự động thu bài sau 3 lần vi phạm.",
			attachmentURL: "https://cmcu.edu.vn",
			isPinned:      true,
			createdAgo:    12 * time.Hour,
		},
		{
			classCode:     "WEB2026",
			teacherID:     primaryTeacher.ID,
			title:         "Mật khẩu phòng thi ca thực hành WEB-PASS",
			content:       "Ca thi có mật khẩu bảo vệ phòng thi (mã đề WEB-PASS) đã mở. Giảng viên phát mật khẩu phòng thi trực tiếp tại lớp là CMC2026 — các em nhập đúng mã để vào làm bài.",
			isPinned:      false,
			createdAgo:    6 * time.Hour,
		},
		{
			classCode:     "WEB2026",
			teacherID:     primaryTeacher.ID,
			title:         "Tài liệu ôn tập HTTP, REST API và mô hình OSI",
			content:       "Thầy nhắc lớp ôn kỹ các phương thức HTTP lũy đẳng (GET/PUT/DELETE), mã trạng thái 2xx/4xx/5xx và chức năng 7 tầng OSI trước khi vào thi. Các em xem thêm video bài giảng tóm tắt OSI 7 tầng đính kèm bên dưới.",
			attachmentURL: "https://www.youtube.com/watch?v=vv4y_uOneC0",
			isPinned:      false,
			createdAgo:    36 * time.Hour,
		},
		{
			classCode:     "DB2026",
			teacherID:     primaryTeacher.ID,
			title:         "Thông báo lịch kiểm tra Cơ sở dữ liệu & SQL Nâng cao",
			content:       "Bài thi trắc nghiệm tổng hợp chuẩn hóa BCNF, chỉ mục B-Tree và giao dịch ACID sẽ mở vào đầu tuần tới. Sinh viên kiểm tra kỹ danh sách lớp trước ngày thi.",
			isPinned:      true,
			createdAgo:    24 * time.Hour,
		},
		{
			classCode:     "SEC2026",
			teacherID:     teacher2.ID,
			title:         "Hướng dẫn ôn tập OWASP Top 10 & Phòng chống SQL Injection",
			content:       "Các em xem lại bài giảng về Prepared Statements, CSRF Token, CSP Header và cơ chế băm mật khẩu bcrypt trước kỳ đánh giá cuối môn.",
			attachmentURL: "https://owasp.org/www-project-top-ten/",
			isPinned:      true,
			createdAgo:    18 * time.Hour,
		},
		{
			classCode:     "AI2026",
			teacherID:     teacher3.ID,
			title:         "Mở ca thi Giữa kỳ Trí tuệ nhân tạo (AI-GK)",
			content:       "Đề thi AI-GK (8 câu, 45 phút) đã mở cho toàn bộ sinh viên lớp AI2026. Lưu ý ôn kỹ phần Overfitting, Regularization, Transformer Self-Attention và K-Means.",
			attachmentURL: "https://cmcu.edu.vn",
			isPinned:      true,
			createdAgo:    10 * time.Hour,
		},
		{
			classCode:     "AI2026",
			teacherID:     teacher3.ID,
			title:         "Slide tổng hợp RAG & Đánh giá mô hình phân loại",
			content:       "Thầy đã cập nhật nội dung trọng tâm về Confusion Matrix, F1-Score, Precision-Recall AUC và chuẩn hóa đặc trưng. Các em xem thêm ở đề luyện tập công khai AI-TEST.",
			isPinned:      false,
			createdAgo:    48 * time.Hour,
		},
		{
			classCode:     "DSA2026",
			teacherID:     primaryTeacher.ID,
			title:         "Công bố điểm Cuối kỳ DSA-CK & Tiếp nhận đơn phúc khảo",
			content:       "Điểm bài thi cuối kỳ DSA-CK đã được công bố trên Sổ điểm lớp. Sinh viên có thắc mắc về kết quả chấm tự động vui lòng gửi đơn phúc khảo trực tiếp trên trang chi tiết bài làm trong vòng 5 ngày.",
			isPinned:      true,
			createdAgo:    30 * time.Hour,
		},
		{
			classCode:     "SE2026",
			teacherID:     teacher4.ID,
			title:         "Ca thi Giữa kỳ SE-GK & Mật khẩu phòng thi SE2026",
			content:       "Đề SE-GK (45 phút, 6 câu) yêu cầu mật khẩu phòng thi SE2026. Chỉ các sinh viên đã được giảng viên phê duyệt vào lớp mới được phép tham dự ca thi này.",
			attachmentURL: "https://docs.docker.com/",
			isPinned:      true,
			createdAgo:    8 * time.Hour,
		},
		{
			classCode:     "SE2026",
			teacherID:     teacher4.ID,
			title:         "Lưu ý duyệt danh sách sinh viên đăng ký bổ sung",
			content:       "Lớp bật chế độ phê duyệt thành viên để tránh sinh viên khác lớp nhập nhầm mã. Các bạn đang ở trạng thái Chờ duyệt vui lòng đợi thầy xác nhận mã sinh viên trong mục Thành viên.",
			isPinned:      false,
			createdAgo:    20 * time.Hour,
		},
		{
			classCode:     "OS2026",
			teacherID:     teacher5.ID,
			title:         "Chốt danh sách lớp & Đã khóa ghi danh tự do",
			content:       "Lớp OS2026 đã chốt sổ dự thi cuối kỳ và bật Khóa ghi danh. Điểm bài thi OS-CK đã có trên hệ thống; sinh viên cần phúc khảo gửi yêu cầu ngay trong phần Lịch sử thi.",
			isPinned:      true,
			createdAgo:    15 * time.Hour,
		},
		{
			classCode:     "LOAD2026",
			teacherID:     primaryTeacher.ID,
			title:         "Hướng dẫn kiểm thử tải đồng thời ca thi STRESS-2026",
			content:       "Ca thi STRESS-2026 (60 phút, 10 câu) mở sẵn cho 14 sinh viên trong lớp LOAD2026. Anh/chị QA có thể đăng nhập nhiều tài khoản sinh viên đồng thời trên các cửa sổ ẩn danh để kiểm thử tự động lưu đáp án, nộp bài đồng thời và chống chuyển tab.",
			isPinned:      true,
			createdAgo:    4 * time.Hour,
		},
		{
			classCode:     "LOAD2026",
			teacherID:     primaryTeacher.ID,
			title:         "Checklist giám sát phòng thi Toàn màn hình (Fullscreen Proctoring)",
			content:       "Khi bấm Bắt đầu làm bài, hệ thống sẽ chuyển sang chế độ Toàn màn hình, chặn chuột phải/copy và ghi nhận mọi sự kiện rời tab hoặc thoát toàn màn hình vào nhật ký vi phạm.",
			isPinned:      false,
			createdAgo:    28 * time.Hour,
		},
		{
			classCode:     "HONOR2026",
			teacherID:     primaryTeacher.ID,
			title:         "Lịch xét duyệt sinh viên đăng ký vào Lớp Tài năng CNTT",
			content:       "Giảng viên sẽ duyệt danh sách các bạn gửi yêu cầu tham gia vào 17:00 hàng ngày. Sinh viên mới gửi mã HONOR2026 hoặc bấm link mời sẽ tạm hiển thị ở danh sách chờ duyệt.",
			isPinned:      true,
			createdAgo:    5 * time.Hour,
		},
	}
	for _, as := range announcementSpecs {
		if cls, ok := classrooms[as.classCode]; ok && as.teacherID > 0 {
			ensureDemoAnnouncement(db, ClassAnnouncement{
				ClassroomID:   cls.ID,
				TeacherID:     as.teacherID,
				Title:         as.title,
				Content:       as.content,
				AttachmentURL: as.attachmentURL,
				IsPinned:      as.isPinned,
				CreatedAt:     nowAnn.Add(-as.createdAgo),
				UpdatedAt:     nowAnn.Add(-as.createdAgo),
			})
		}
	}

	// 2. Seed 14 Additional Exams covering every lifecycle state (total 15 base showcase exams)
	now := time.Now()
	extraExamSpecs := []seedExamSpec{
		{
			examCode:    "WEB-GK",
			teacherKey:  adminEmail,
			classCode:   "WEB2026",
			title:       "Kiểm tra giữa kỳ Lập trình Web (Lớp WEB2026)",
			description: "Đề kiểm tra đang mở chỉ dành riêng cho sinh viên thuộc lớp WEB2026 — có đủ câu 1 đáp án, nhiều đáp án, Đúng/Sai, sơ đồ hình ảnh và âm thanh nghe mẫu.",
			duration:    30,
			startOffset: -2 * time.Hour,
			endOffset:   5 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Phương thức HTTP nào có tính lũy đẳng (idempotent) và dùng để cập nhật toàn bộ tài nguyên?",
					optionA:       "POST",
					optionB:       "PUT",
					optionC:       "CONNECT",
					optionD:       "TRACE",
					correctOption: "B",
					explanation:   "PUT gửi lại nhiều lần vẫn đưa tài nguyên về cùng một trạng thái đích (lũy đẳng), trong khi POST thường tạo bản ghi mới sau mỗi lần gọi.",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Mã trạng thái HTTP 201 Created thường được trả về khi nào?",
					optionA:       "Yêu cầu bị từ chối quyền truy cập",
					optionB:       "Tài nguyên mới đã được tạo thành công trên máy chủ",
					optionC:       "Dữ liệu không thay đổi kể từ lần truy cập trước",
					optionD:       "Máy chủ đang quá tải",
					correctOption: "B",
					explanation:   "Theo RFC 9110, 201 Created biểu thị yêu cầu đã thành công và sinh ra ít nhất một tài nguyên mới (thường dùng với POST).",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Header HTTP nào dùng để trình duyệt gửi JWT Bearer Token lên API?",
					optionA:       "X-Client-Token",
					optionB:       "Cookie-Auth",
					optionC:       "Authorization",
					optionD:       "Content-Security-Policy",
					correctOption: "C",
					explanation:   "Chuẩn OAuth 2.0 / Bearer Token sử dụng header `Authorization: Bearer <token>`.",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Trong React, hook nào dùng để ghi nhớ kết quả tính toán tốn chi phí giữa các lần render?",
					optionA:       "useEffect",
					optionB:       "useMemo",
					optionC:       "useRef",
					optionD:       "useId",
					correctOption: "B",
					explanation:   "useMemo lưu đệm giá trị trả về của một hàm tính toán và chỉ tính lại khi mảng dependencies thay đổi.",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Quan sát sơ đồ mô hình OSI 7 tầng đính kèm: giao thức TCP và UDP thuộc tầng nào và có đơn vị dữ liệu (PDU) là gì?",
					optionA:       "Tầng 4 (Transport) — Segment",
					optionB:       "Tầng 3 (Network) — Packet",
					optionC:       "Tầng 2 (Data Link) — Frame",
					optionD:       "Tầng 7 (Application) — Data",
					correctOption: "A",
					explanation:   "Trên sơ đồ OSI, Layer 4 (Transport) chứa hai giao thức TCP và UDP với đơn vị dữ liệu (PDU) là Segment.",
					mediaURL:      "/brand/q-osi-diagram.png",
					mediaType:     MediaTypeImage,
					points:        1.5,
				},
				{
					questionType:  QuestionTypeTrueFalse,
					prompt:        "Nhận định sau Đúng hay Sai: Cơ chế CORS (Cross-Origin Resource Sharing) được thực thi trực tiếp bởi trình duyệt web để kiểm soát lời gọi API khác nguồn gốc.",
					optionA:       "Đúng",
					optionB:       "Sai",
					correctOption: "A",
					explanation:   "Đúng. CORS là cơ chế bảo mật phía trình duyệt (Browser) dựa trên các header Access-Control-Allow-* do máy chủ phản hồi.",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeMultiple,
					prompt:        "Chọn TẤT CẢ các mã trạng thái HTTP thuộc nhóm lỗi từ phía Client (4xx) dưới đây:",
					optionA:       "401 Unauthorized (Chưa xác thực)",
					optionB:       "204 No Content (Thành công không có nội dung)",
					optionC:       "429 Too Many Requests (Vượt giới hạn tần suất)",
					optionD:       "502 Bad Gateway (Lỗi cổng trung gian máy chủ)",
					correctOption: "A,C",
					explanation:   "Nhóm 4xx biểu thị lỗi từ phía Client: 401 (chưa xác thực) và 429 (vượt rate-limit). 204 là nhóm 2xx (thành công), 502 là nhóm 5xx (lỗi server).",
					points:        1.5,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "[Audio mẫu kiểm tra âm thanh] Nghe đoạn tín hiệu 4 nốt nhạc tăng dần đính kèm và cho biết: trong HTML5, thẻ ngữ nghĩa nào đại diện cho thanh điều hướng chính của trang web?",
					optionA:       "<section>",
					optionB:       "<aside>",
					optionC:       "<nav>",
					optionD:       "<article>",
					correctOption: "C",
					explanation:   "Thẻ `<nav>` trong HTML5 đánh dấu khu vực chứa các liên kết điều hướng chính, hỗ trợ tốt cho trình đọc màn hình và SEO.",
					mediaURL:      "/brand/q-listening-sample.wav",
					mediaType:     MediaTypeAudio,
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
					questionType:  QuestionTypeSingle,
					prompt:        "Thiết bị mạng nào hoạt động chủ yếu ở tầng 3 (Network Layer) của mô hình OSI?",
					optionA:       "Hub",
					optionB:       "Repeater",
					optionC:       "Router",
					optionD:       "Cable",
					correctOption: "C",
					explanation:   "Router định tuyến gói tin (Packet) dựa trên địa chỉ IP ở tầng 3 (Network Layer). Hub và Repeater hoạt động ở tầng 1 (Physical).",
					mediaURL:      "/brand/q-osi-diagram.png",
					mediaType:     MediaTypeImage,
					points:        1.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Địa chỉ IPv4 có độ dài bao nhiêu bit?",
					optionA:       "16 bit",
					optionB:       "32 bit",
					optionC:       "64 bit",
					optionD:       "128 bit",
					correctOption: "B",
					explanation:   "IPv4 gồm 4 octet (mỗi octet 8 bit) = 32 bit, biểu diễn dưới dạng thập phân chấm như 192.168.1.1 (IPv6 là 128 bit).",
					points:        1.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Quá trình bắt tay 3 bước (3-way handshake) của TCP gồm các cờ nào theo đúng thứ tự?",
					optionA:       "SYN → SYN-ACK → ACK",
					optionB:       "ACK → SYN → FIN",
					optionC:       "SYN → FIN → ACK",
					optionD:       "RST → SYN → ACK",
					correctOption: "A",
					explanation:   "Client gửi SYN yêu cầu kết nối → Server trả lời SYN-ACK → Client xác nhận ACK để thiết lập phiên TCP tin cậy.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Giao thức nào dùng để cấp phát địa chỉ IP động tự động cho các máy trong mạng LAN?",
					optionA:       "DNS",
					optionB:       "DHCP",
					optionC:       "FTP",
					optionD:       "SNMP",
					correctOption: "B",
					explanation:   "DHCP (Dynamic Host Configuration Protocol) tự động cấp IP, Subnet Mask, Default Gateway và DNS cho thiết bị mới tham gia mạng.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Địa chỉ loopback chuẩn của IPv4 để kiểm tra ngăn xếp mạng nội bộ là gì?",
					optionA:       "192.168.1.1",
					optionB:       "10.0.0.1",
					optionC:       "127.0.0.1",
					optionD:       "255.255.255.0",
					correctOption: "C",
					explanation:   "Dải 127.0.0.0/8 (phổ biến nhất là 127.0.0.1 / localhost) luôn quay vòng về chính card mạng ảo của máy cục bộ.",
					points:        2.0,
				},
				{
					questionType:  QuestionTypeSingle,
					prompt:        "Lệnh ping sử dụng giao thức nào ở tầng mạng để kiểm tra kết nối?",
					optionA:       "ARP",
					optionB:       "ICMP",
					optionC:       "BGP",
					optionD:       "SMTP",
					correctOption: "B",
					explanation:   "Ping gửi gói tin ICMP Echo Request và đo thời gian nhận lại ICMP Echo Reply (RTT).",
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
		{
			examCode:    "AI-GK",
			teacherKey:  "teacher3@test.com",
			classCode:   "AI2026",
			title:       "Kiểm tra giữa kỳ Trí tuệ nhân tạo & Học máy (Lớp AI2026)",
			description: "Đề kiểm tra đang mở thuộc học phần AI2026 do GV Phạm Quang Dũng phụ trách (8 câu, 45 phút).",
			duration:    45,
			startOffset: -4 * time.Hour,
			endOffset:   8 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					prompt:        "Bài toán dự đoán giá nhà dựa trên diện tích và vị trí thuộc loại học máy nào?",
					optionA:       "Phân cụm không giám sát (Clustering)",
					optionB:       "Hồi quy có giám sát (Supervised Regression)",
					optionC:       "Giảm chiều dữ liệu (Dimensionality Reduction)",
					optionD:       "Tìm kiếm theo chiều rộng (BFS)",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Hiện tượng Overfitting trong huấn luyện mô hình học máy xảy ra khi nào?",
					optionA:       "Mô hình đạt độ chính xác cao trên tập huấn luyện nhưng kém trên dữ liệu kiểm thử mới",
					optionB:       "Mô hình có độ chính xác thấp trên cả tập huấn luyện và tập kiểm thử",
					optionC:       "Tập dữ liệu không thể lưu vào định dạng CSV",
					optionD:       "GPU chạy ở nhiệt độ quá thấp",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Hàm kích hoạt (Activation Function) nào phổ biến nhất ở các tầng ẩn của mạng nơ-ron sâu nhờ giảm suy biến đạo hàm?",
					optionA:       "ReLU",
					optionB:       "Step Function",
					optionC:       "Linear Identity",
					optionD:       "CRC32",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Trong bài toán phân loại dữ liệu mất cân bằng (ví dụ phát hiện gian lận 1%), chỉ số nào phản ánh hiệu quả tốt hơn Accuracy?",
					optionA:       "F1-Score và Precision-Recall AUC",
					optionB:       "Số lượng cột của bảng dữ liệu",
					optionC:       "Kích thước tệp mô hình tính bằng MB",
					optionD:       "Thời gian tải trang web",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Kỹ thuật Dropout trong mạng nơ-ron có tác dụng chính là gì?",
					optionA:       "Ngẫu nhiên tắt một tỷ lệ nơ-ron khi huấn luyện để giảm Overfitting",
					optionB:       "Xóa vĩnh viễn dữ liệu khỏi cơ sở dữ liệu",
					optionC:       "Nén hình ảnh đầu vào thành trắng đen",
					optionD:       "Tăng số lượng lớp đầu ra của mô hình",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Kiến trúc Transformer (nền tảng của các mô hình LLM hiện đại) dựa trên cơ chế cốt lõi nào?",
					optionA:       "Self-Attention (Tự chú ý)",
					optionB:       "Bubble Sort",
					optionC:       "K-Means Clustering",
					optionD:       "Token Ring",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Thuật toán K-Means thuộc nhóm học máy nào sau đây?",
					optionA:       "Học có giám sát (Supervised Learning)",
					optionB:       "Học không giám sát (Unsupervised Learning)",
					optionC:       "Học tăng cường (Reinforcement Learning)",
					optionD:       "Lập trình tuyến tính nguyên",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Trong Gradient Descent, tham số Learning Rate (tốc độ học) quá lớn thường gây ra hậu quả gì?",
					optionA:       "Quá trình tối ưu dao động mạnh hoặc phân kỳ, không hội tụ về cực tiểu",
					optionB:       "Mô hình tự động đạt 100% độ chính xác sau 1 bước",
					optionC:       "Tự động tạo thêm dữ liệu huấn luyện mới",
					optionD:       "Làm giảm kích thước tập kiểm thử xuống 0",
					correctOption: "A",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "DSA-CK",
			teacherKey:  adminEmail,
			classCode:   "DSA2026",
			title:       "Thi cuối kỳ Cấu trúc dữ liệu & Giải thuật (Lớp DSA2026)",
			description: "Đề đã kết thúc kèm sẵn 6 bài nộp đủ phổ điểm (Xuất sắc → Cảnh báo học vụ) và 2 đơn phúc khảo để kiểm thử Bảng điểm, GPA và Sổ điểm lớp.",
			duration:    60,
			startOffset: -14 * 24 * time.Hour,
			endOffset:   -4 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					prompt:        "Độ phức tạp thời gian truy cập phần tử theo chỉ số `arr[i]` trên mảng tĩnh (Array) là bao nhiêu?",
					optionA:       "O(1)",
					optionB:       "O(log n)",
					optionC:       "O(n)",
					optionD:       "O(n^2)",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Cấu trúc dữ liệu Hàng đợi (Queue) hoạt động theo nguyên tắc nào?",
					optionA:       "LIFO (Vào sau ra trước)",
					optionB:       "FIFO (Vào trước ra trước)",
					optionC:       "Ngẫu nhiên hoàn toàn",
					optionD:       "Ưu tiên phần tử nhỏ nhất ở giữa",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Thuật toán duyệt đồ thị theo chiều rộng (BFS) sử dụng cấu trúc dữ liệu phụ trợ nào?",
					optionA:       "Stack",
					optionB:       "Queue",
					optionC:       "Trie",
					optionD:       "AVL Tree",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Độ phức tạp thời gian trường hợp xấu nhất của thuật toán Merge Sort là gì?",
					optionA:       "O(n)",
					optionB:       "O(n log n)",
					optionC:       "O(n^2)",
					optionD:       "O(2^n)",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Trong cây nhị phân tìm kiếm (BST), phép duyệt nào cho ra dãy giá trị tăng dần?",
					optionA:       "Pre-order (NLR)",
					optionB:       "In-order (LNR)",
					optionC:       "Post-order (LRN)",
					optionD:       "Level-order",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Độ phức tạp thời gian trung bình của thao tác tra cứu khóa trên Bảng băm (Hash Table) tốt là gì?",
					optionA:       "O(1)",
					optionB:       "O(log n)",
					optionC:       "O(n)",
					optionD:       "O(n log n)",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Trong bài toán Quy hoạch động (Dynamic Programming), hai đặc trưng quan trọng nhất là gì?",
					optionA:       "Bài toán con gối nhau và cấu trúc con tối ưu",
					optionB:       "Chỉ dùng đệ quy không nhớ và sắp xếp nổi bọt",
					optionC:       "Bắt buộc dùng đồ thị vô hướng không trọng số",
					optionD:       "Không thể cài đặt bằng vòng lặp",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Thuật toán Kruskal dùng để giải bài toán kinh điển nào trên đồ thị có trọng số?",
					optionA:       "Tìm cây khung nhỏ nhất (Minimum Spanning Tree)",
					optionB:       "Tìm cặp điểm gần nhất trong mặt phẳng",
					optionC:       "Sắp xếp chuỗi từ điển",
					optionD:       "Kiểm tra số nguyên tố",
					correctOption: "A",
					explanation:   "Kruskal sắp xếp các cạnh theo trọng số tăng dần và dùng cấu trúc Disjoint Set Union (DSU) để xây dựng cây khung nhỏ nhất (MST).",
					points:        1.0,
				},
				{
					prompt:        "Trong Heap nhị phân cực tiểu (Min-Heap), phần tử nhỏ nhất luôn nằm ở vị trí nào?",
					optionA:       "Nút lá ngoài cùng bên phải",
					optionB:       "Nút gốc (Root)",
					optionC:       "Nút ở giữa mảng",
					optionD:       "Vị trí bất kỳ",
					correctOption: "B",
					points:        1.0,
				},
				{
					prompt:        "Kỹ thuật Hai con trỏ (Two Pointers) thường giúp giảm độ phức tạp từ O(n^2) xuống mức nào trên mảng đã sắp xếp?",
					optionA:       "O(n)",
					optionB:       "O(2^n)",
					optionC:       "O(n!)",
					optionD:       "O(n^3)",
					correctOption: "A",
					points:        1.0,
				},
			},
		},
		{
			examCode:    "AI-TEST",
			teacherKey:  "teacher3@test.com",
			title:       "Thi thử Tư duy AI & Khoa học dữ liệu (Công khai)",
			description: "Đề luyện tập công khai dành cho mọi sinh viên Trường Đại học CMC vào trải nghiệm phòng thi trực tuyến (6 câu, 20 phút).",
			duration:    20,
			startOffset: -2 * time.Hour,
			endOffset:   14 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					prompt:        "RAG (Retrieval-Augmented Generation) giúp mô hình ngôn ngữ lớn (LLM) cải thiện điểm gì rõ rệt nhất?",
					optionA:       "Truy xuất tài liệu cập nhật/nội bộ để trả lời có căn cứ và giảm ảo giác (hallucination)",
					optionB:       "Tăng độ phân giải màn hình của người dùng",
					optionC:       "Thay thế hoàn toàn giao thức TCP/IP",
					optionD:       "Giảm dung lượng RAM xuống 0",
					correctOption: "A",
					points:        2.0,
				},
				{
					prompt:        "Bước chia dữ liệu thành tập Train / Validation / Test nhằm mục đích chính là gì?",
					optionA:       "Đánh giá khách quan khả năng tổng quát hóa của mô hình trên dữ liệu chưa từng thấy",
					optionB:       "Làm giảm kích thước tệp CSV xuống một nửa",
					optionC:       "Mã hóa dữ liệu bằng thuật toán RSA",
					optionD:       "Tạo thêm các cột trống cho bảng dữ liệu",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Trong xử lý ngôn ngữ tự nhiên (NLP), 'Tokenization' là quá trình gì?",
					optionA:       "Tách văn bản thành các đơn vị nhỏ (từ, cụm từ con hoặc ký tự) để mô hình xử lý",
					optionB:       "Chuyển văn bản sang tệp âm thanh MP3",
					optionC:       "Xóa toàn bộ dấu chấm câu khỏi sách",
					optionD:       "Nén ảnh đại diện thành định dạng WebP",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Ma trận nhầm lẫn (Confusion Matrix) trong phân loại nhị phân KHÔNG chứa thành phần nào sau đây?",
					optionA:       "True Positive (TP)",
					optionB:       "False Negative (FN)",
					optionC:       "True Negative (TN)",
					optionD:       "Primary Key (PK)",
					correctOption: "D",
					points:        1.5,
				},
				{
					prompt:        "Thư viện Python nào phổ biến nhất để xử lý dữ liệu dạng bảng (DataFrame)?",
					optionA:       "pandas",
					optionB:       "pygame",
					optionC:       "tkinter",
					optionD:       "urllib",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Chuẩn hóa đặc trưng (Feature Scaling / Normalization) đặc biệt quan trọng với nhóm thuật toán nào?",
					optionA:       "Các thuật toán dựa trên khoảng cách như KNN, K-Means, SVM và mạng nơ-ron",
					optionB:       "Chỉ các thuật toán sắp xếp chuỗi văn bản",
					optionC:       "Chỉ hệ thống phân giải tên miền DNS",
					optionD:       "Không ảnh hưởng tới bất kỳ thuật toán nào",
					correctOption: "A",
					points:        2.0,
				},
			},
		},
		{
			examCode:    "STRESS-2026",
			teacherKey:  adminEmail,
			classCode:   "LOAD2026",
			title:       "Thi tổng hợp CNTT K68–K70 (Ca kiểm thử tải 14 SV)",
			description: "Đề mở sẵn cho 14 sinh viên trong lớp LOAD2026 để kiểm thử tải đồng thời: vào phòng thi, tự động lưu đáp án, nộp bài đồng thời và giám sát Toàn màn hình (10 câu, 60 phút).",
			duration:    60,
			startOffset: -3 * time.Hour,
			endOffset:   14 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					prompt:        "Trong kiến trúc HTTP/2 so với HTTP/1.1, kỹ thuật nào cho phép gửi nhiều yêu cầu song song trên cùng một kết nối TCP mà không bị chặn đầu hàng (Head-of-Line Blocking ở tầng HTTP)?",
					optionA:       "Multiplexing (Ghép kênh)",
					optionB:       "Long Polling",
					optionC:       "Chunked FTP",
					optionD:       "ARP Flooding",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Trong Go (Golang), công cụ nào dùng để đồng bộ truy cập tài nguyên dùng chung giữa nhiều goroutine tránh Data Race?",
					optionA:       "sync.Mutex hoặc Channel",
					optionB:       "fmt.Println",
					optionC:       "math.Sqrt",
					optionD:       "strings.ToUpper",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Trong PostgreSQL, lệnh nào giúp tạo chỉ mục mà KHÔNG khóa thao tác ghi (INSERT/UPDATE/DELETE) trên bảng lớn đang chạy production?",
					optionA:       "CREATE INDEX CONCURRENTLY",
					optionB:       "DROP TABLE CASCADE",
					optionC:       "TRUNCATE RESTART IDENTITY",
					optionD:       "ALTER TABLE LOCK ALL",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Cơ chế Rate Limiting dạng Token Bucket bảo vệ API khỏi kịch bản nào sau đây?",
					optionA:       "Quá tải truy vấn dồn dập hoặc tấn công vét cạn (Brute-Force / DoS ứng dụng)",
					optionB:       "Lỗi sai chính tả trong tệp CSS",
					optionC:       "Thiếu bộ nhớ ổ cứng trên máy người dùng",
					optionD:       "Đứt cáp quang vật lý ngoài biển",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Khi thiết kế API nộp bài thi trực tuyến, tính chất 'Idempotent' đảm bảo điều gì khi sinh viên bấm nút Nộp bài 2 lần liên tiếp?",
					optionA:       "Bài thi chỉ được chấm và chốt điểm đúng 1 lần, không tạo bản ghi nộp trùng lặp",
					optionB:       "Điểm số của sinh viên được nhân đôi",
					optionC:       "Hệ thống tự động xóa tài khoản thí sinh",
					optionD:       "Mạng Internet tự động tăng tốc gấp 2 lần",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Vì sao hệ thống khảo thí trực tuyến cần tính thời gian đếm ngược dựa trên đồng hồ máy chủ (Server Time) thay vì hoàn toàn tin vào máy khách?",
					optionA:       "Tránh gian lận bằng cách chỉnh lùi giờ hệ thống trên máy tính cá nhân",
					optionB:       "Vì trình duyệt web không có đối tượng Date trong JavaScript",
					optionC:       "Để tắt chức năng lưu bài tự động",
					optionD:       "Để giảm độ phân giải màn hình",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Trong Docker, chỉ thị nào trong Dockerfile giúp tối ưu kích thước image cuối cùng bằng cách tách bước biên dịch và bước chạy thực thi?",
					optionA:       "Multi-stage Build (nhiều mệnh đề FROM ... AS)",
					optionB:       "EXPOSE 80",
					optionC:       "MAINTAINER",
					optionD:       "VOLUME /tmp",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Thuật toán nào thường dùng để tìm đường đi ngắn nhất trên đồ thị không có trọng số (unweighted graph)?",
					optionA:       "BFS (Tìm kiếm theo chiều rộng)",
					optionB:       "Quick Sort",
					optionC:       "Kruskal",
					optionD:       "Huffman Coding",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Trong JWT (JSON Web Token), phần Payload mặc định được mã hóa bằng kỹ thuật nào?",
					optionA:       "Base64URL Encoding (có thể giải mã đọc được nếu không mã hóa thêm JWE)",
					optionB:       "AES-256-GCM bắt buộc",
					optionC:       "Băm một chiều SHA-512 không thể đọc lại",
					optionD:       "Nén GZIP kèm mật khẩu",
					correctOption: "A",
					points:        1.0,
				},
				{
					prompt:        "Khi nhiều sinh viên cùng gửi đáp án vào một cơ sở dữ liệu quan hệ, loại khóa nào giúp ngăn ghi đè sai lệch trên cùng một bản ghi bài làm?",
					optionA:       "Row-level Lock (SELECT ... FOR UPDATE) hoặc Optimistic Locking",
					optionB:       "Tắt hoàn toàn Transaction",
					optionC:       "Lưu toàn bộ dữ liệu vào localStorage của trình duyệt",
					optionD:       "Xóa toàn bộ chỉ mục khóa chính",
					correctOption: "A",
					points:        1.0,
				},
			},
		},
		{
			examCode:       "WEB-PASS",
			teacherKey:     adminEmail,
			classCode:      "WEB2026",
			title:          "Kiểm tra nhanh Web Security (Có mật khẩu phòng thi)",
			description:    "Đề kiểm tra đang mở có bật mật khẩu phòng thi (Mật khẩu mẫu: CMC2026) để test màn hình xác thực mã phòng trước khi vào thi.",
			duration:       30,
			startOffset:    -2 * time.Hour,
			endOffset:      10 * 24 * time.Hour,
			status:         "published",
			accessPassword: "CMC2026",
			questions: []seedQuestionSpec{
				{
					prompt:        "HTTP Header nào giúp trình duyệt chỉ tải script từ các nguồn đáng tin cậy nhằm giảm thiểu XSS?",
					optionA:       "Content-Security-Policy (CSP)",
					optionB:       "Accept-Language",
					optionC:       "User-Agent",
					optionD:       "Content-Length",
					correctOption: "A",
					points:        2.0,
				},
				{
					prompt:        "Thuộc tính SameSite=Lax hoặc Strict trên Cookie hỗ trợ chống lại loại tấn công nào?",
					optionA:       "CSRF (Cross-Site Request Forgery)",
					optionB:       "DDoS tầng mạng",
					optionC:       "ARP Spoofing",
					optionD:       "Phishing qua điện thoại",
					correctOption: "A",
					points:        2.0,
				},
				{
					prompt:        "Cờ Secure trên Cookie yêu cầu trình duyệt chỉ gửi Cookie khi kết nối sử dụng giao thức nào?",
					optionA:       "HTTPS",
					optionB:       "HTTP thường",
					optionC:       "FTP",
					optionD:       "Telnet",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "HSTS (HTTP Strict Transport Security) có tác dụng gì?",
					optionA:       "Ép trình duyệt luôn kết nối tới tên miền qua HTTPS trong một khoảng thời gian xác định",
					optionB:       "Tự động nén ảnh PNG thành JPEG",
					optionC:       "Tắt toàn bộ JavaScript trên trang web",
					optionD:       "Lưu mật khẩu người dùng vào URL",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Khi đăng xuất hoặc đổi mật khẩu, cơ chế tăng `token_version` trong DB giúp giải quyết vấn đề gì với JWT?",
					optionA:       "Thu hồi hiệu lực ngay lập tức mọi JWT cũ đang lưu trên các thiết bị khác",
					optionB:       "Tăng thời hạn JWT lên vô hạn",
					optionC:       "Bỏ qua bước kiểm tra chữ ký JWT",
					optionD:       "Xóa toàn bộ lịch sử bài thi",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Phương pháp nào an toàn nhất khi chèn dữ liệu người dùng vào câu truy vấn SQL?",
					optionA:       "Dùng Parameterized Query / Placeholder (? hoặc $1)",
					optionB:       "Nối chuỗi trực tiếp bằng dấu +",
					optionC:       "Chỉ đổi chữ thường thành chữ hoa",
					optionD:       "Giới hạn độ dài mật khẩu dưới 4 ký tự",
					correctOption: "A",
					points:        1.5,
				},
			},
		},
		{
			examCode:       "SE-GK",
			teacherKey:     "teacher4@test.com",
			classCode:      "SE2026",
			title:          "Kiểm tra giữa kỳ Kỹ thuật phần mềm & Cloud (Lớp SE2026)",
			description:    "Đề đang mở có mật khẩu phòng thi (SE2026) do GV Trần Quốc Khánh phụ trách — dùng để test chặn SV đang chờ duyệt vào lớp không thể vào thi.",
			duration:       45,
			startOffset:    -3 * time.Hour,
			endOffset:      9 * 24 * time.Hour,
			status:         "published",
			accessPassword: "SE2026",
			questions: []seedQuestionSpec{
				{
					prompt:        "Trong mô hình Scrum, buổi họp ngắn hằng ngày (Daily Standup) thường kéo dài tối đa bao lâu?",
					optionA:       "15 phút",
					optionB:       "2 giờ",
					optionC:       "Nửa ngày",
					optionD:       "1 tuần",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Kiến trúc Microservices khác với Monolith ở đặc điểm nổi bật nào?",
					optionA:       "Chia hệ thống thành các dịch vụ nhỏ độc lập theo nghiệp vụ, có thể triển khai và mở rộng riêng",
					optionB:       "Bắt buộc viết toàn bộ hệ thống trên đúng 1 tệp mã nguồn",
					optionC:       "Không thể sử dụng API HTTP hoặc gRPC",
					optionD:       "Không cần kiểm thử tích hợp",
					correctOption: "A",
					points:        2.0,
				},
				{
					prompt:        "Trong Kubernetes, đơn vị triển khai nhỏ nhất có thể tạo và quản lý là gì?",
					optionA:       "Pod",
					optionB:       "Dockerfile",
					optionC:       "Git Commit",
					optionD:       "CSS Grid",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Mẫu thiết kế (Design Pattern) nào đảm bảo một lớp chỉ có duy nhất một thực thể (instance) trong suốt vòng đời ứng dụng?",
					optionA:       "Singleton",
					optionB:       "Observer",
					optionC:       "Strategy",
					optionD:       "Decorator",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Kiểm thử đơn vị (Unit Test) tập trung kiểm tra thành phần nào?",
					optionA:       "Từng hàm, phương thức hoặc module độc lập nhỏ nhất với phụ thuộc được giả lập (mock)",
					optionB:       "Chỉ kiểm tra tốc độ mạng Internet của người dùng",
					optionC:       "Chỉ kiểm tra thiết kế màu sắc nút bấm",
					optionD:       "Chỉ chạy sau khi đã xóa toàn bộ cơ sở dữ liệu",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Trong 12-Factor App, thông tin cấu hình nhạy cảm (mật khẩu DB, khóa bí mật JWT) nên được lưu trữ ở đâu?",
					optionA:       "Biến môi trường (Environment Variables / Secret Manager), không hardcode trong mã nguồn",
					optionB:       "Ghi thẳng vào file README.md trên GitHub công khai",
					optionC:       "Lưu trong mã nguồn JavaScript gửi xuống trình duyệt",
					optionD:       "Đặt làm tên thư mục gốc của dự án",
					correctOption: "A",
					points:        2.0,
				},
			},
		},
		{
			examCode:    "OS-CK",
			teacherKey:  "teacher5@test.com",
			classCode:   "OS2026",
			title:       "Thi cuối kỳ Hệ điều hành Linux & Mạng nâng cao (Đã kết thúc)",
			description: "Đề đã đóng của GV Lê Thị Hồng Nhung (lớp OS2026 đã khóa ghi danh) kèm sẵn 5 bài nộp và 2 đơn phúc khảo mẫu.",
			duration:    45,
			startOffset: -12 * 24 * time.Hour,
			endOffset:   -3 * 24 * time.Hour,
			status:      "published",
			questions: []seedQuestionSpec{
				{
					prompt:        "Trong hệ điều hành, thuật toán lập lịch CPU nào cấp cho mỗi tiến trình một lát thời gian (time quantum) xoay vòng?",
					optionA:       "Round Robin",
					optionB:       "FIFO không ưu tiên",
					optionC:       "Shortest Job First không trưng dụng",
					optionD:       "Bubble Scheduling",
					correctOption: "A",
					points:        2.0,
				},
				{
					prompt:        "Hiện tượng 'Page Fault' xảy ra khi nào trong quản lý bộ nhớ ảo?",
					optionA:       "Trang bộ nhớ mà tiến trình truy cập hiện chưa được nạp vào RAM vật lý",
					optionB:       "Ổ cứng SSD đạt 100% tốc độ đọc",
					optionC:       "Màn hình bị tắt chế độ toàn màn hình",
					optionD:       "Cáp Ethernet bị rút khỏi router",
					correctOption: "A",
					points:        2.0,
				},
				{
					prompt:        "Trên Linux, lệnh nào dùng để thay đổi quyền đọc/ghi/thực thi (permission) của một tệp tin?",
					optionA:       "chmod",
					optionB:       "ping",
					optionC:       "mkdir",
					optionD:       "echo",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Cơ chế chuyển đổi ngữ cảnh (Context Switch) của hệ điều hành thực hiện việc gì?",
					optionA:       "Lưu trạng thái thanh ghi/PCB của tiến trình hiện tại và nạp trạng thái tiến trình tiếp theo lên CPU",
					optionB:       "Định dạng lại toàn bộ phân vùng ổ đĩa",
					optionC:       "Đổi địa chỉ IP công cộng của máy chủ",
					optionD:       "Nén toàn bộ thư mục /var/log",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Trong Linux, tín hiệu (signal) nào buộc kết thúc ngay lập tức một tiến trình mà tiến trình không thể bắt hoặc bỏ qua?",
					optionA:       "SIGKILL (9)",
					optionB:       "SIGINT (2)",
					optionC:       "SIGTERM (15)",
					optionD:       "SIGHUP (1)",
					correctOption: "A",
					points:        1.5,
				},
				{
					prompt:        "Giao thức định tuyến nào thường được sử dụng giữa các hệ tự trị (Autonomous Systems) trên Internet toàn cầu?",
					optionA:       "BGP (Border Gateway Protocol)",
					optionB:       "ARP",
					optionC:       "DHCP",
					optionD:       "POP3",
					correctOption: "A",
					points:        1.5,
				},
			},
		},
		{
			examCode:    "CLOUD-DRAFT",
			teacherKey:  "teacher4@test.com",
			classCode:   "SE2026",
			title:       "[Nháp] Kiểm tra thực hành Docker, Kubernetes & CI/CD",
			description: "Đề bản nháp 4 câu của GV4 (Trần Quốc Khánh) để test soạn đề, nhập từ Kho câu hỏi GV4 và xuất bản riêng.",
			duration:    30,
			startOffset: 3 * 24 * time.Hour,
			endOffset:   12 * 24 * time.Hour,
			status:      "draft",
			questions: []seedQuestionSpec{
				{
					prompt:        "Lệnh Docker Compose nào vừa build lại image từ mã nguồn mới vừa khởi chạy container ở chế độ nền?",
					optionA:       "docker compose up -d --build",
					optionB:       "docker compose down -v",
					optionC:       "docker rmi -f",
					optionD:       "docker login",
					correctOption: "A",
					points:        2.5,
				},
				{
					prompt:        "Docker Volume được sử dụng chủ yếu nhằm mục đích gì cho container PostgreSQL?",
					optionA:       "Lưu trữ bền vững dữ liệu cơ sở dữ liệu ngay cả khi container bị dừng hoặc tạo lại",
					optionB:       "Tăng số lượng nhân CPU vật lý của máy chủ",
					optionC:       "Xóa toàn bộ bảng dữ liệu mỗi 5 phút",
					optionD:       "Thay thế hoàn toàn file cấu hình nginx.conf",
					correctOption: "A",
					points:        2.5,
				},
				{
					prompt:        "Healthcheck trong Docker Compose (`condition: service_healthy`) giúp giải quyết vấn đề gì?",
					optionA:       "Đảm bảo dịch vụ phụ thuộc như Backend chỉ khởi chạy sau khi PostgreSQL thực sự sẵn sàng nhận kết nối",
					optionB:       "Tự động tạo chứng chỉ SSL miễn phí",
					optionC:       "Tắt toàn bộ log của container",
					optionD:       "Giảm băng thông mạng về 0",
					correctOption: "A",
					points:        2.5,
				},
				{
					prompt:        "Trong Nginx Reverse Proxy, chỉ thị `proxy_pass` dùng để làm gì?",
					optionA:       "Chuyển tiếp yêu cầu HTTP từ client (như `/api/`) tới dịch vụ Backend nội bộ",
					optionB:       "Đổi mật khẩu quản trị viên hệ điều hành",
					optionC:       "Biên dịch mã nguồn Go sang WebAssembly",
					optionD:       "Tạo tài khoản sinh viên hàng loạt",
					correctOption: "A",
					points:        2.5,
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
			examCode:       "NET-DONE",
			studentEmail:   "student8@test.com",
			violationCount: 1,
			teacherNote:    "Rời tab 1 lần dưới 5 giây",
			submittedAgo:   66 * time.Hour,
			choices:        []string{"C", "B", "A", "A", "C", "B"}, // 5/6 correct (8.0/10.0)
		},
		{
			examCode:       "NET-DONE",
			studentEmail:   "student11@test.com",
			violationCount: 0,
			submittedAgo:   64 * time.Hour,
			choices:        []string{"C", "B", "A", "B", "A", "B"}, // 5/6 correct (8.0/10.0)
		},
		{
			examCode:       "NET-DONE",
			studentEmail:   "student13@test.com",
			violationCount: 0,
			submittedAgo:   62 * time.Hour,
			choices:        []string{"A", "B", "A", "B", "C", "A"}, // 4/6 correct (7.0/10.0)
		},
		{
			examCode:       "SEC-LIVE",
			studentEmail:   "student4@test.com",
			violationCount: 3,
			teacherNote:    "Hệ thống tự nộp do vượt quá 3 lần chuyển cửa sổ",
			submittedAgo:   45 * time.Minute,
			choices:        []string{"A", "B", "A", "A", "A"}, // 4/5 correct (8.0/10.0)
		},
		{
			examCode:       "SEC-LIVE",
			studentEmail:   "student10@test.com",
			violationCount: 0,
			submittedAgo:   30 * time.Minute,
			choices:        []string{"A", "B", "A", "B", "A"}, // 5/5 correct (10.0/10.0)
		},
		// DSA-CK (ended 4 days ago): full grade distribution A+ → F for GPA/Gradebook charts
		{
			examCode:       "DSA-CK",
			studentEmail:   "student6@test.com",
			violationCount: 0,
			submittedAgo:   100 * time.Hour,
			choices:        []string{"A", "B", "B", "B", "B", "A", "A", "A", "B", "A"}, // 10/10 (10.0 - A+)
		},
		{
			examCode:       "DSA-CK",
			studentEmail:   "student@test.com",
			violationCount: 0,
			submittedAgo:   102 * time.Hour,
			choices:        []string{"A", "B", "B", "B", "B", "A", "A", "B", "B", "A"}, // 9/10 (9.0 - A+)
		},
		{
			examCode:       "DSA-CK",
			studentEmail:   "student2@test.com",
			violationCount: 0,
			submittedAgo:   104 * time.Hour,
			choices:        []string{"A", "B", "B", "C", "B", "A", "A", "B", "B", "A"}, // 8/10 (8.0 - B+)
		},
		{
			examCode:       "DSA-CK",
			studentEmail:   "student3@test.com",
			violationCount: 1,
			teacherNote:    "Ghi nhận 1 lần rời màn hình ngắn trong quá trình làm bài",
			submittedAgo:   105 * time.Hour,
			choices:        []string{"A", "B", "A", "C", "B", "A", "B", "B", "B", "A"}, // 6/10 (6.0 - C)
		},
		{
			examCode:       "DSA-CK",
			studentEmail:   "student8@test.com",
			violationCount: 2,
			teacherNote:    "Cần ôn lại phần Cây nhị phân, Quy hoạch động và Đồ thị",
			submittedAgo:   106 * time.Hour,
			choices:        []string{"A", "B", "A", "C", "A", "A", "B", "C", "A", "A"}, // 4/10 (4.0 - D)
		},
		{
			examCode:       "DSA-CK",
			studentEmail:   "student10@test.com",
			violationCount: 3,
			teacherNote:    "Hệ thống tự thu bài do đạt 3 lần vi phạm quy chế phòng thi",
			submittedAgo:   107 * time.Hour,
			choices:        []string{"A", "A", "A", "C", "A", "A", "B", "C", "B", ""}, // 3/10 (3.0 - F)
		},
		{
			examCode:       "DSA-CK",
			studentEmail:   "student11@test.com",
			violationCount: 0,
			submittedAgo:   101 * time.Hour,
			choices:        []string{"A", "B", "B", "B", "B", "A", "A", "B", "B", "A"}, // 9/10 (9.0 - A+)
		},
		{
			examCode:       "DSA-CK",
			studentEmail:   "student13@test.com",
			violationCount: 0,
			submittedAgo:   103 * time.Hour,
			choices:        []string{"A", "B", "B", "B", "A", "A", "B", "A", "B", "A"}, // 8/10 (8.0 - B+)
		},
		// OS-CK (ended 3 days ago, GV5): 5 completed attempts covering high → low grades
		{
			examCode:       "OS-CK",
			studentEmail:   "student13@test.com",
			violationCount: 0,
			submittedAgo:   80 * time.Hour,
			choices:        []string{"A", "A", "A", "A", "A", "A"}, // 6/6 (10.0)
		},
		{
			examCode:       "OS-CK",
			studentEmail:   "student2@test.com",
			violationCount: 0,
			submittedAgo:   82 * time.Hour,
			choices:        []string{"A", "A", "A", "A", "B", "A"}, // 5/6 (8.5)
		},
		{
			examCode:       "OS-CK",
			studentEmail:   "student3@test.com",
			violationCount: 0,
			submittedAgo:   84 * time.Hour,
			choices:        []string{"A", "B", "A", "A", "A", "A"}, // 5/6 (8.0)
		},
		{
			examCode:       "OS-CK",
			studentEmail:   "student4@test.com",
			violationCount: 1,
			teacherNote:    "Thoát toàn màn hình 1 lần khi xử lý thông báo hệ thống",
			submittedAgo:   85 * time.Hour,
			choices:        []string{"A", "B", "A", "B", "A", "A"}, // 4/6 (6.5)
		},
		{
			examCode:       "OS-CK",
			studentEmail:   "student8@test.com",
			violationCount: 2,
			teacherNote:    "Cần ôn thêm phần Page Fault và BGP",
			submittedAgo:   86 * time.Hour,
			choices:        []string{"A", "B", "B", "A", "C", "B"}, // 2/6 (3.5)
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

	if dsaExam, ok := seededExams["DSA-CK"]; ok {
		if att8, ok := seededAttempts["DSA-CK:student8@test.com"]; ok {
			ensureDemoAppeal(db, Appeal{
				ExamID:       dsaExam.ID,
				SubmissionID: att8.ID,
				StudentID:    users["student8@test.com"].ID,
				TeacherID:    primaryTeacher.ID,
				Title:        "Đề nghị phúc khảo câu 4 (Merge Sort) và câu 7 (Quy hoạch động)",
				Content:      "Em nhớ đã đổi đáp án câu 4 trước khi nộp bài nhưng kết quả hiển thị vẫn là C, nhờ thầy kiểm tra nhật ký bài làm giúp em ạ.",
				Status:       AppealStatusPending,
			})
		}
		if att3, ok := seededAttempts["DSA-CK:student3@test.com"]; ok {
			replyText := "Hệ thống ghi nhận chính xác các lựa chọn bạn đã nộp trước khi hết giờ. Đáp án câu 3 (BFS dùng Queue) và câu 7 (Quy hoạch động) đều chưa chính xác nên giữ nguyên 6.00/10."
			respondedAt := now.Add(-36 * time.Hour)
			ensureDemoAppeal(db, Appeal{
				ExamID:          dsaExam.ID,
				SubmissionID:    att3.ID,
				StudentID:       users["student3@test.com"].ID,
				TeacherID:       primaryTeacher.ID,
				Title:           "Xin rà soát lại bài thi cuối kỳ DSA2026",
				Content:         "Em xin thầy xem lại giúp em phần chấm tự động câu 3 và câu 7 của bài thi cuối kỳ DSA2026 ạ.",
				Status:          AppealStatusRejected,
				TeacherResponse: &replyText,
				RespondedAt:     &respondedAt,
			})
		}
	}

	if osExam, ok := seededExams["OS-CK"]; ok {
		if att4, ok := seededAttempts["OS-CK:student4@test.com"]; ok {
			ensureDemoAppeal(db, Appeal{
				ExamID:       osExam.ID,
				SubmissionID: att4.ID,
				StudentID:    users["student4@test.com"].ID,
				TeacherID:    teacher5.ID,
				Title:        "Xin phúc khảo câu 2 (Page Fault) và câu 4 (Context Switch)",
				Content:      "Em gặp popup cập nhật Windows làm thoát toàn màn hình 1 lần nên bị mất tập trung ở câu 4, nhờ cô xem lại giúp em nhật ký bài làm ạ.",
				Status:       AppealStatusPending,
			})
		}
		if att13, ok := seededAttempts["OS-CK:student13@test.com"]; ok {
			replyText := "Cô đã kiểm tra bài làm của em, hệ thống chấm đúng 6/6 câu (10.00/10) và không có vi phạm nào."
			respondedAt := now.Add(-18 * time.Hour)
			ensureDemoAppeal(db, Appeal{
				ExamID:          osExam.ID,
				SubmissionID:    att13.ID,
				StudentID:       users["student13@test.com"].ID,
				TeacherID:       teacher5.ID,
				Title:           "Xác nhận trạng thái nộp bài OS-CK",
				Content:         "Nhờ cô xác nhận giúp em xem bài nộp cuối kỳ OS-CK đã ghi nhận đủ cả 6 câu chưa ạ.",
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
		// Additional DSA, Software Engineering & AI bank items for Primary Teacher
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Cấu trúc dữ liệu",
			Difficulty:    DifficultyEasy,
			Prompt:        "Trong danh sách liên kết đơn (Singly Linked List), thao tác chèn một nút mới vào đầu danh sách có độ phức tạp là bao nhiêu?",
			OptionA:       "O(1)",
			OptionB:       "O(log n)",
			OptionC:       "O(n)",
			OptionD:       "O(n^2)",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Cấu trúc dữ liệu",
			Difficulty:    DifficultyMedium,
			Prompt:        "Cấu trúc dữ liệu Trie (Cây tiền tố) đặc biệt hiệu quả cho bài toán nào sau đây?",
			OptionA:       "Gợi ý tự động (Autocomplete) và tìm kiếm chuỗi theo tiền tố",
			OptionB:       "Tính tích vô hướng hai ma trận dày",
			OptionC:       "Sắp xếp số thực dấu phẩy động",
			OptionD:       "Nén tệp video MP4",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Cấu trúc dữ liệu",
			Difficulty:    DifficultyMedium,
			Prompt:        "Cấu trúc Disjoint Set Union (Union-Find) với nén đường đi thường dùng để hỗ trợ thuật toán đồ thị nào?",
			OptionA:       "Kruskal tìm cây khung nhỏ nhất và kiểm tra thành phần liên thông",
			OptionB:       "Tìm kiếm tuyến tính trên mảng chưa sắp xếp",
			OptionC:       "Phân giải tên miền DNS",
			OptionD:       "Mã hóa khối AES",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Cấu trúc dữ liệu",
			Difficulty:    DifficultyHard,
			Prompt:        "Cây đoạn (Segment Tree) cho phép thực hiện truy vấn tổng đoạn và cập nhật điểm trong thời gian bao nhiêu?",
			OptionA:       "O(log n) cho cả hai thao tác",
			OptionB:       "O(n^2) cho mỗi truy vấn",
			OptionC:       "O(1) cho cập nhật nhưng O(n!) cho truy vấn",
			OptionD:       "Chỉ chạy được trên mảng có đúng 8 phần tử",
			CorrectOption: "A",
			Points:        2.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Kỹ thuật phần mềm",
			Difficulty:    DifficultyEasy,
			Prompt:        "Trong nguyên lý SOLID, chữ 'S' (Single Responsibility Principle) khuyến nghị điều gì?",
			OptionA:       "Mỗi lớp/module chỉ nên có một lý do duy nhất để thay đổi",
			OptionB:       "Toàn bộ ứng dụng chỉ được viết trong đúng 1 tệp mã nguồn",
			OptionC:       "Chỉ cho phép 1 người dùng đăng nhập hệ thống cùng lúc",
			OptionD:       "Không được sử dụng kiểm thử tự động",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Kỹ thuật phần mềm",
			Difficulty:    DifficultyMedium,
			Prompt:        "Mục tiêu chính của quy trình CI/CD (Continuous Integration / Continuous Delivery) là gì?",
			OptionA:       "Tự động kiểm thử, xây dựng và phát hành phần mềm nhanh, ổn định và ít lỗi thủ công",
			OptionB:       "Thay thế hoàn toàn hệ quản trị cơ sở dữ liệu",
			OptionC:       "Tắt kiểm tra mã nguồn trước khi gộp nhánh",
			OptionD:       "Chỉ phục vụ thiết kế giao diện đồ họa",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Trí tuệ nhân tạo",
			Difficulty:    DifficultyEasy,
			Prompt:        "Trong học có giám sát (Supervised Learning), dữ liệu huấn luyện bắt buộc phải có thành phần nào?",
			OptionA:       "Nhãn đầu ra mục tiêu (Labels / Ground Truth)",
			OptionB:       "Ảnh độ phân giải 8K",
			OptionC:       "Kết nối Bluetooth trực tiếp",
			OptionD:       "Tệp âm thanh kèm theo mỗi bản ghi",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Trí tuệ nhân tạo",
			Difficulty:    DifficultyMedium,
			Prompt:        "Kỹ thuật K-Fold Cross-Validation mang lại lợi ích gì khi đánh giá mô hình với tập dữ liệu vừa và nhỏ?",
			OptionA:       "Giảm phương sai đánh giá bằng cách xoay vòng mọi phần dữ liệu làm tập kiểm định",
			OptionB:       "Loại bỏ hoàn toàn nhu cầu làm sạch dữ liệu",
			OptionC:       "Giảm số lượng tham số mô hình về 0",
			OptionD:       "Chuyển bài toán phân loại thành bài toán tìm đường đi ngắn nhất",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     primaryTeacher.ID,
			Category:      "Trí tuệ nhân tạo",
			Difficulty:    DifficultyHard,
			Prompt:        "Hàm mất mát Cross-Entropy thường được sử dụng cho loại bài toán học máy nào?",
			OptionA:       "Phân loại xác suất (Binary / Multi-class Classification)",
			OptionB:       "Sắp xếp mảng số nguyên",
			OptionC:       "Nén tệp ZIP không mất dữ liệu",
			OptionD:       "Phân bổ địa chỉ IPv6",
			CorrectOption: "A",
			Points:        2.0,
		},
		// Teacher 3 (Phạm Quang Dũng) AI & Data Science bank items
		{
			TeacherID:     teacher3.ID,
			Category:      "Trí tuệ nhân tạo",
			Difficulty:    DifficultyEasy,
			Prompt:        "Trong học máy, tập Validation (tập kiểm định) được dùng chủ yếu vào việc gì?",
			OptionA:       "Tinh chỉnh siêu tham số (Hyperparameters) và lựa chọn mô hình tốt nhất",
			OptionB:       "Lưu trữ mật khẩu người dùng",
			OptionC:       "Thay thế hoàn toàn tập huấn luyện",
			OptionD:       "Vẽ biểu tượng logo ứng dụng",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher3.ID,
			Category:      "Trí tuệ nhân tạo",
			Difficulty:    DifficultyEasy,
			Prompt:        "Hàm Softmax ở tầng đầu ra của mạng phân loại nhiều lớp có tính chất gì?",
			OptionA:       "Chuyển vector điểm số thành phân phối xác suất không âm có tổng bằng 1",
			OptionB:       "Trả về toàn bộ giá trị âm",
			OptionC:       "Chỉ nhận đầu vào là chuỗi HTML",
			OptionD:       "Tự động xóa các lớp đầu ra thừa",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher3.ID,
			Category:      "Trí tuệ nhân tạo",
			Difficulty:    DifficultyMedium,
			Prompt:        "Kỹ thuật Regularization L2 (Ridge / Weight Decay) giúp kiểm soát Overfitting bằng cách nào?",
			OptionA:       "Cộng thêm đại lượng phạt tỷ lệ với bình phương trọng số vào hàm mất mát",
			OptionB:       "Tăng tốc độ học lên gấp 100 lần",
			OptionC:       "Xóa ngẫu nhiên 90% dữ liệu huấn luyện",
			OptionD:       "Đổi thứ tự các cột trong bảng dữ liệu",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     teacher3.ID,
			Category:      "Khoa học dữ liệu",
			Difficulty:    DifficultyMedium,
			Prompt:        "Thuật toán PCA (Principal Component Analysis) thường được dùng để giải quyết vấn đề gì?",
			OptionA:       "Giảm chiều dữ liệu trong khi vẫn giữ lại tối đa phương sai thông tin",
			OptionB:       "Mã hóa dữ liệu truyền qua HTTPS",
			OptionC:       "Tăng số lượng giá trị bị thiếu (Missing Values)",
			OptionD:       "Tự động tạo khóa chính cho bảng SQL",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     teacher3.ID,
			Category:      "Khoa học dữ liệu",
			Difficulty:    DifficultyMedium,
			Prompt:        "Giá trị ngoại lai (Outlier) ảnh hưởng mạnh nhất đến đại lượng thống kê nào sau đây?",
			OptionA:       "Trung bình cộng (Mean)",
			OptionB:       "Trung vị (Median)",
			OptionC:       "Tứ phân vị thứ hai (Q2)",
			OptionD:       "Số lượng quan sát chẵn hay lẻ",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     teacher3.ID,
			Category:      "Trí tuệ nhân tạo",
			Difficulty:    DifficultyHard,
			Prompt:        "Trong cơ chế Scaled Dot-Product Attention của Transformer, vì sao tích vô hướng Q·K^T được chia cho √d_k?",
			OptionA:       "Tránh tích vô hướng quá lớn đẩy Softmax vào vùng bão hòa có đạo hàm gần bằng 0",
			OptionB:       "Để giảm số lượng từ vựng của ngôn ngữ xuống một nửa",
			OptionC:       "Để loại bỏ bước mã hóa vị trí (Positional Encoding)",
			OptionD:       "Để chạy được mà không cần phép nhân ma trận",
			CorrectOption: "A",
			Points:        2.0,
		},
		// Additional Teacher 2 (CyberSec) bank items (+2)
		{
			TeacherID:     teacher2.ID,
			Category:      "An toàn thông tin",
			Difficulty:    DifficultyEasy,
			Prompt:        "Xác thực đa yếu tố (MFA / 2FA) kết hợp tối thiểu bao nhiêu nhóm yếu tố độc lập (biết / sở hữu / sinh trắc)?",
			OptionA:       "Ít nhất 2 nhóm yếu tố khác nhau",
			OptionB:       "Chỉ cần 1 mật khẩu dài 4 ký tự",
			OptionC:       "Chỉ cần tên đăng nhập viết hoa",
			OptionD:       "Không cần mật khẩu hay thiết bị xác thực",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher2.ID,
			Category:      "Mật mã học",
			Difficulty:    DifficultyHard,
			Prompt:        "Giao thức TLS 1.3 đảm bảo tính chất 'Perfect Forward Secrecy' (PFS) bằng cơ chế trao đổi khóa nào?",
			OptionA:       "Ephemeral Diffie-Hellman (ECDHE / DHE)",
			OptionB:       "Khóa tĩnh RSA dùng lại cho mọi phiên",
			OptionC:       "Mã hóa Base64 hai lần",
			OptionD:       "Truyền khóa bí mật ở dạng văn bản thuần qua HTTP",
			CorrectOption: "A",
			Points:        2.0,
		},
		// Additional Teacher 3 (AI & Data Science) bank items (+2)
		{
			TeacherID:     teacher3.ID,
			Category:      "Khoa học dữ liệu",
			Difficulty:    DifficultyEasy,
			Prompt:        "Thư viện Python nào chuyên dùng cho tính toán mảng đa chiều hiệu năng cao và đại số tuyến tính?",
			OptionA:       "NumPy",
			OptionB:       "Flask",
			OptionC:       "Jinja2",
			OptionD:       "SQLite3",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher3.ID,
			Category:      "Trí tuệ nhân tạo",
			Difficulty:    DifficultyHard,
			Prompt:        "Trong huấn luyện LLM hiện đại, kỹ thuật LoRA (Low-Rank Adaptation) giúp tiết kiệm tài nguyên bằng cách nào?",
			OptionA:       "Đóng băng trọng số gốc và chỉ huấn luyện các ma trận hiệu chỉnh hạng thấp bổ sung",
			OptionB:       "Xóa toàn bộ các tầng Self-Attention",
			OptionC:       "Chỉ huấn luyện trên đúng 1 câu văn bản duy nhất",
			OptionD:       "Chuyển toàn bộ mô hình sang ảnh JPEG",
			CorrectOption: "A",
			Points:        2.0,
		},
		// Teacher 4 (Trần Quốc Khánh) Software Engineering & Cloud/DevOps bank items (8)
		{
			TeacherID:     teacher4.ID,
			Category:      "Kỹ thuật phần mềm",
			Difficulty:    DifficultyEasy,
			Prompt:        "Trong Git, lệnh nào dùng để tạo và chuyển ngay sang một nhánh (branch) làm việc mới?",
			OptionA:       "git checkout -b <ten-nhanh>",
			OptionB:       "git rm -rf",
			OptionC:       "git tag -d",
			OptionD:       "git gc --prune",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher4.ID,
			Category:      "Kỹ thuật phần mềm",
			Difficulty:    DifficultyEasy,
			Prompt:        "Trong nguyên lý SOLID, chữ 'O' (Open/Closed Principle) phát biểu rằng thực thể phần mềm nên như thế nào?",
			OptionA:       "Mở cho việc mở rộng nhưng đóng với việc sửa đổi mã nguồn cũ đã ổn định",
			OptionB:       "Luôn mở quyền ghi công khai cho mọi người dùng",
			OptionC:       "Đóng toàn bộ kết nối mạng ra ngoài Internet",
			OptionD:       "Không bao giờ được viết thêm tính năng mới",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher4.ID,
			Category:      "Kỹ thuật phần mềm",
			Difficulty:    DifficultyMedium,
			Prompt:        "Sự khác biệt chính giữa Kiểm thử Tích hợp (Integration Test) và Kiểm thử Đơn vị (Unit Test) là gì?",
			OptionA:       "Integration Test kiểm tra sự phối hợp giữa nhiều module/CSDL thực, còn Unit Test cô lập từng đơn vị nhỏ",
			OptionB:       "Integration Test không bao giờ được tự động hóa",
			OptionC:       "Unit Test chỉ chạy trên môi trường production có người dùng thật",
			OptionD:       "Hai loại kiểm thử hoàn toàn giống nhau",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     teacher4.ID,
			Category:      "DevOps & Cloud",
			Difficulty:    DifficultyEasy,
			Prompt:        "Trong Docker, tệp `.dockerignore` có tác dụng tương tự công cụ nào?",
			OptionA:       "Loại trừ các tệp/thư mục không cần thiết (như node_modules, .git) khỏi build context tương tự `.gitignore`",
			OptionB:       "Tự động mở cổng tường lửa Windows",
			OptionC:       "Cài đặt cơ sở dữ liệu PostgreSQL tự động",
			OptionD:       "Biên dịch mã nguồn TypeScript sang Java",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher4.ID,
			Category:      "DevOps & Cloud",
			Difficulty:    DifficultyMedium,
			Prompt:        "Chiến lược triển khai Blue-Green Deployment giúp giảm rủi ro khi nâng cấp phiên bản bằng cách nào?",
			OptionA:       "Duy trì song song hai môi trường y hệt nhau và chuyển lưu lượng sang bản mới sau khi kiểm thử ổn định, dễ rollback tức thì",
			OptionB:       "Tắt toàn bộ hệ thống trong 24 giờ trước khi cập nhật",
			OptionC:       "Chỉ cập nhật màu nền giao diện từ xanh lam sang xanh lá",
			OptionD:       "Xóa toàn bộ dữ liệu người dùng mỗi lần phát hành",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     teacher4.ID,
			Category:      "DevOps & Cloud",
			Difficulty:    DifficultyMedium,
			Prompt:        "Trong hệ thống phân tán, thành phần Reverse Proxy / Load Balancer (như Nginx) giúp ích điều gì?",
			OptionA:       "Phân tải yêu cầu giữa nhiều máy chủ backend, chấm dứt TLS và ẩn cấu trúc mạng nội bộ",
			OptionB:       "Thay thế hoàn toàn ngôn ngữ lập trình Go",
			OptionC:       "Tự động sửa lỗi logic trong câu truy vấn SQL",
			OptionD:       "Chỉ hoạt động với các tệp văn bản thuần",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     teacher4.ID,
			Category:      "DevOps & Cloud",
			Difficulty:    DifficultyHard,
			Prompt:        "Trong kiến trúc hệ thống chịu tải cao, mẫu thiết kế 'Circuit Breaker' được áp dụng để làm gì?",
			OptionA:       "Ngắt nhanh lời gọi tới dịch vụ phụ thuộc đang lỗi liên tục nhằm tránh hiệu ứng sụp đổ dây chuyền (cascading failure)",
			OptionB:       "Tăng số lần thử lại vô hạn khi dịch vụ bị sập",
			OptionC:       "Tắt cơ chế ghi log của máy chủ",
			OptionD:       "Mã hóa ổ cứng bằng khóa đối xứng",
			CorrectOption: "A",
			Points:        2.0,
		},
		{
			TeacherID:     teacher4.ID,
			Category:      "Kỹ thuật phần mềm",
			Difficulty:    DifficultyHard,
			Prompt:        "Định lý CAP trong hệ thống phân tán khẳng định rằng khi xảy ra phân vùng mạng (Partition Tolerance), hệ thống phải đánh đổi giữa hai yếu tố nào?",
			OptionA:       "Tính nhất quán (Consistency) và Tính sẵn sàng (Availability)",
			OptionB:       "Tốc độ CPU và Độ sáng màn hình",
			OptionC:       "Ngôn ngữ lập trình và Hệ điều hành",
			OptionD:       "Số lượng bảng SQL và Số lượng tệp CSS",
			CorrectOption: "A",
			Points:        2.0,
		},
		// Teacher 5 (Lê Thị Hồng Nhung) Operating Systems & Networking bank items (8)
		{
			TeacherID:     teacher5.ID,
			Category:      "Hệ điều hành",
			Difficulty:    DifficultyEasy,
			Prompt:        "Trong Linux, lệnh nào liệt kê các tiến trình đang chạy cùng mức tiêu thụ CPU và RAM theo thời gian thực?",
			OptionA:       "top hoặc htop",
			OptionB:       "cd",
			OptionC:       "touch",
			OptionD:       "pwd",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher5.ID,
			Category:      "Hệ điều hành",
			Difficulty:    DifficultyEasy,
			Prompt:        "Bộ nhớ đệm CPU (L1/L2/L3 Cache) có đặc điểm nào so với RAM chính?",
			OptionA:       "Dung lượng nhỏ hơn nhiều nhưng tốc độ truy xuất nhanh hơn rất nhiều",
			OptionB:       "Dung lượng lớn hơn ổ cứng SSD nhưng chậm hơn",
			OptionC:       "Lưu trữ dữ liệu vĩnh viễn ngay cả khi mất điện",
			OptionD:       "Chỉ dùng để lưu ảnh nền hệ điều hành",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher5.ID,
			Category:      "Hệ điều hành",
			Difficulty:    DifficultyMedium,
			Prompt:        "Trong đồng bộ hóa tiến trình, Semaphore khác Mutex ở điểm cơ bản nào?",
			OptionA:       "Counting Semaphore cho phép tối đa N luồng truy cập đồng thời và không gắn chặt quyền sở hữu mở khóa với 1 luồng duy nhất",
			OptionB:       "Semaphore chỉ chạy được trên Windows, không có trên Linux",
			OptionC:       "Mutex luôn cho phép vô số luồng ghi dữ liệu cùng lúc",
			OptionD:       "Cả hai đều không dùng để đồng bộ hóa",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     teacher5.ID,
			Category:      "Hệ điều hành",
			Difficulty:    DifficultyMedium,
			Prompt:        "Thuật toán thay thế trang (Page Replacement) LRU chọn loại bỏ trang nào khi khung trang RAM đã đầy?",
			OptionA:       "Trang ít được sử dụng gần đây nhất (Least Recently Used)",
			OptionB:       "Trang vừa mới được truy cập ngay trước đó",
			OptionC:       "Trang có số hiệu chẵn lớn nhất",
			OptionD:       "Xóa toàn bộ các trang cùng một lúc",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     teacher5.ID,
			Category:      "Hệ điều hành",
			Difficulty:    DifficultyHard,
			Prompt:        "Hiện tượng 'Thrashing' trong hệ điều hành xảy ra khi nào?",
			OptionA:       "Hệ thống tốn phần lớn thời gian để tráo đổi trang (paging/swapping) giữa RAM và đĩa thay vì thực thi tiến trình",
			OptionB:       "CPU ở trạng thái nhàn rỗi 100%",
			OptionC:       "Mạng nội bộ có tốc độ 10 Gbps",
			OptionD:       "Người dùng đổi hình nền máy tính liên tục",
			CorrectOption: "A",
			Points:        2.0,
		},
		{
			TeacherID:     teacher5.ID,
			Category:      "Mạng máy tính",
			Difficulty:    DifficultyEasy,
			Prompt:        "Giao thức ARP (Address Resolution Protocol) dùng để ánh xạ giữa hai loại địa chỉ nào trong mạng LAN?",
			OptionA:       "Từ địa chỉ IPv4 sang địa chỉ vật lý MAC",
			OptionB:       "Từ tên miền sang địa chỉ email",
			OptionC:       "Từ địa chỉ MAC sang số cổng TCP",
			OptionD:       "Từ mật khẩu sang mã băm SHA-256",
			CorrectOption: "A",
			Points:        1.0,
		},
		{
			TeacherID:     teacher5.ID,
			Category:      "Mạng máy tính",
			Difficulty:    DifficultyMedium,
			Prompt:        "Kỹ thuật NAT (Network Address Translation) trên bộ định tuyến có chức năng chính gì?",
			OptionA:       "Ánh xạ địa chỉ IP nội bộ (Private IP) sang địa chỉ IP công cộng (Public IP) khi đi ra Internet",
			OptionB:       "Mã hóa toàn bộ email bằng thuật toán RSA",
			OptionC:       "Thay thế giao thức DNS trong việc tìm tên miền",
			OptionD:       "Tăng kích thước gói tin Ethernet lên 1 GB",
			CorrectOption: "A",
			Points:        1.5,
		},
		{
			TeacherID:     teacher5.ID,
			Category:      "Mạng máy tính",
			Difficulty:    DifficultyHard,
			Prompt:        "Cơ chế kiểm soát tắc nghẽn (Congestion Control) của TCP điều chỉnh tốc độ gửi gói tin dựa trên cửa sổ nào?",
			OptionA:       "Congestion Window (cwnd) kết hợp Slow Start và Congestion Avoidance",
			OptionB:       "Window Title của trình duyệt web",
			OptionC:       "Kích thước bảng địa chỉ MAC của Switch",
			OptionD:       "Số lượng tên miền lưu trong tệp /etc/hosts",
			CorrectOption: "A",
			Points:        2.0,
		},
	}

	for _, item := range extraBankItems {
		ensureQuestionBankItem(db, item)
	}

	seedExtendedShowcaseData(db, adminEmail, users, classrooms, seededExams, now)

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
		// Normalize legacy combined "Major - K68" seed values into clean Department / Major / Cohort fields.
		if user.Major == "" && spec.major != "" {
			updates["major"] = spec.major
			user.Major = spec.major
			if spec.department != "" && strings.Contains(user.Department, " - K") {
				updates["department"] = spec.department
				user.Department = spec.department
			}
		}
		if user.Cohort == "" && spec.cohort != "" {
			updates["cohort"] = spec.cohort
			user.Cohort = spec.cohort
		}
		if user.Bio == "" && spec.bio != "" {
			updates["bio"] = spec.bio
			user.Bio = spec.bio
		}
		if spec.fullName != "" && (user.FullName == "" || user.FullName == "Nguyễn Văn Giáo" || user.FullName == "Trần Thị Học") {
			updates["full_name"] = spec.fullName
			user.FullName = spec.fullName
		}
		if user.AvatarURL == "" && spec.avatarURL != "" {
			updates["avatar_url"] = spec.avatarURL
			user.AvatarURL = spec.avatarURL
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
		AvatarURL:          spec.avatarURL,
		StudentCode:        spec.studentCode,
		Department:         spec.department,
		Major:              spec.major,
		Cohort:             spec.cohort,
		Bio:                spec.bio,
		TokenVersion:       1,
		CreatedByTeacherID: createdByTeacherID,
	}
	if err := db.Create(&user).Error; err != nil {
		return User{}, err
	}
	return user, nil
}

func ensureDemoClassroom(db *gorm.DB, code, name, description string, teacherID uint, isLocked, requireApproval bool) (Classroom, error) {
	var cls Classroom
	err := db.Unscoped().Where("code = ?", code).First(&cls).Error
	if err == nil {
		return cls, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return Classroom{}, err
	}
	cls = Classroom{
		Code:               code,
		Name:               name,
		Description:        description,
		TeacherID:          teacherID,
		IsEnrollmentLocked: isLocked,
		RequireApproval:    requireApproval,
	}
	if err := db.Create(&cls).Error; err != nil {
		return Classroom{}, err
	}
	return cls, nil
}

func ensureClassroomMember(db *gorm.DB, classroomID, studentID uint) {
	ensureClassroomMemberWithStatus(db, classroomID, studentID, MemberStatusApproved)
}

func ensureClassroomMemberWithStatus(db *gorm.DB, classroomID, studentID uint, status string) {
	var count int64
	if err := db.Model(&ClassroomMember{}).
		Where("classroom_id = ? AND student_id = ?", classroomID, studentID).
		Count(&count).Error; err != nil || count > 0 {
		return
	}
	if status != MemberStatusPending {
		status = MemberStatusApproved
	}
	_ = db.Create(&ClassroomMember{
		ClassroomID: classroomID,
		StudentID:   studentID,
		Status:      status,
		JoinedAt:    time.Now().Add(-7 * 24 * time.Hour),
	}).Error
}

func ensureDemoAnnouncement(db *gorm.DB, ann ClassAnnouncement) {
	var count int64
	if err := db.Model(&ClassAnnouncement{}).
		Where("classroom_id = ? AND title = ?", ann.ClassroomID, ann.Title).
		Count(&count).Error; err != nil || count > 0 {
		return
	}
	_ = db.Create(&ann).Error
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
		shuffleQ := true
		if spec.shuffleQuestions != nil {
			shuffleQ = *spec.shuffleQuestions
		}
		examMode := ExamModeOfficial
		if spec.examMode == ExamModePractice {
			examMode = ExamModePractice
		}
		maxAttempts := 1
		if spec.maxAttempts != nil {
			maxAttempts = *spec.maxAttempts
		}
		exam = Exam{
			TeacherID:          teacherID,
			ClassroomID:        classroomID,
			ExamCode:           spec.examCode,
			Title:              spec.title,
			Description:        spec.description,
			Duration:           spec.duration,
			StartTime:          now.Add(spec.startOffset),
			EndTime:            now.Add(spec.endOffset),
			PublishedAt:        pubAt,
			Status:             spec.status,
			AccessPassword:     spec.accessPassword,
			ExamMode:           examMode,
			MaxAttempts:        maxAttempts,
			ShuffleQuestions:   shuffleQ,
			ShuffleOptions:     spec.shuffleOptions,
			PartialCredit:      spec.partialCredit,
			DynamicEasyCount:   spec.dynamicEasyCount,
			DynamicMediumCount: spec.dynamicMediumCount,
			DynamicHardCount:   spec.dynamicHardCount,
		}
		if err := db.Create(&exam).Error; err != nil {
			return Exam{}, err
		}
		if !shuffleQ || maxAttempts == 0 {
			updates := map[string]interface{}{}
			if !shuffleQ {
				updates["shuffle_questions"] = false
				exam.ShuffleQuestions = false
			}
			if maxAttempts == 0 {
				updates["max_attempts"] = 0
				exam.MaxAttempts = 0
			}
			_ = db.Model(&exam).Updates(updates).Error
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
					QuestionType:  SafeQuestionType(qs.questionType),
					Difficulty:    NormalizeDifficultyLevel(qs.difficulty),
					GroupKey:      strings.TrimSpace(qs.groupKey),
					PassageText:   strings.TrimSpace(qs.passageText),
					Prompt:        qs.prompt,
					OptionA:       qs.optionA,
					OptionB:       qs.optionB,
					OptionC:       qs.optionC,
					OptionD:       qs.optionD,
					CorrectOption: qs.correctOption,
					Explanation:   qs.explanation,
					MediaURL:      qs.mediaURL,
					MediaType:     qs.mediaType,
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
			qType := SafeQuestionType(q.QuestionType)
			if qType == QuestionTypeShortAnswer {
				c := NormalizeShortAnswer(spec.choices[i])
				if c != "" {
					chosen = &c
				}
			} else if canon, ok := NormalizeOptionSelection(qType, spec.choices[i]); ok {
				chosen = &canon
			} else {
				c := strings.ToUpper(strings.TrimSpace(spec.choices[i]))
				chosen = &c
			}
		}
		isCorrect := false
		pts := 0.0
		if chosen != nil {
			isCorrect, pts = ScoreQuestionAttempt(q, *chosen, exam.PartialCredit)
		}
		totalScore += pts
		if isCorrect {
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

// ResetAllData wipes all application tables and resets primary-key sequences so
// subsequent SeedData + SeedDemoShowcaseData calls restore the exact pristine
// demo/QA snapshot even after arbitrary manual edits, deletions, or stress tests.
func ResetAllData(db *gorm.DB) error {
	if db == nil {
		return nil
	}

	return db.Transaction(func(tx *gorm.DB) error {
		if tx.Dialector.Name() == "postgres" {
			if err := tx.Exec(`
				TRUNCATE TABLE
					refresh_tokens,
					password_reset_tokens,
					uploaded_files,
					notifications,
					audit_logs,
					appeals,
					attempt_answers,
					exam_attempts,
					questions,
					exams,
					class_announcements,
					classroom_members,
					classrooms,
					semesters,
					departments,
					question_bank_items,
					users
				RESTART IDENTITY CASCADE
			`).Error; err != nil {
				return fmt.Errorf("truncate demo tables: %w", err)
			}
			return nil
		}

		// SQLite / generic SQL: delete in strict child-to-parent foreign-key order (including soft-deleted rows).
		orderedModels := []interface{}{
			&RefreshToken{},
			&PasswordResetToken{},
			&UploadedFile{},
			&Notification{},
			&AuditLog{},
			&Appeal{},
			&AttemptAnswer{},
			&ExamAttempt{},
			&Question{},
			&Exam{},
			&ClassAnnouncement{},
			&ClassroomMember{},
			&Classroom{},
			&Semester{},
			&Department{},
			&QuestionBankItem{},
			&User{},
		}
		for _, m := range orderedModels {
			if err := tx.Unscoped().Where("1 = 1").Delete(m).Error; err != nil {
				return fmt.Errorf("delete rows for %T: %w", m, err)
			}
		}
		// Reset SQLite autoincrement counters when sqlite_sequence exists (ignore error if table does not exist).
		_ = tx.Exec("DELETE FROM sqlite_sequence").Error
		return nil
	})
}
