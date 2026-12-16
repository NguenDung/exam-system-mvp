/**
 * Role-aware, bilingual (VI/EN), abbreviation- & accent-insensitive local Helpdesk engine
 * for CUni Exam — CMC University Online Examination Portal.
 */

const VI_DIACRITIC_REGEX =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

// Common Vietnamese chat abbreviations / shorthand expanded before intent matching
const ABBREVIATION_MAP = {
  ttin: 'thong tin',
  tt: 'thong tin',
  hs: 'hoc sinh',
  hsinh: 'hoc sinh',
  hocsinh: 'hoc sinh',
  sv: 'sinh vien',
  svien: 'sinh vien',
  sinhvien: 'sinh vien',
  gv: 'giang vien',
  gvien: 'giang vien',
  giaovien: 'giang vien',
  giangvien: 'giang vien',
  ko: 'khong',
  k: 'khong',
  khg: 'khong',
  hok: 'khong',
  dc: 'duoc',
  dk: 'duoc',
  mk: 'mat khau',
  mkhau: 'mat khau',
  pw: 'password',
  sdt: 'so dien thoai',
  dthoai: 'dien thoai',
  dchi: 'dia chi',
  diachi: 'dia chi',
  ktra: 'kiem tra',
  ava: 'avatar',
  avt: 'avatar',
  pkhao: 'phuc khao',
  lsu: 'lich su',
  tkhoan: 'tai khoan',
  tk: 'tai khoan',
  ctsv: 'cong tac sinh vien',
  tbao: 'thong bao',
  ngdung: 'nguoi dung',
  sdung: 'su dung',
};

function stripDiacritics(raw = '') {
  return String(raw)
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeText(raw = '') {
  const base = stripDiacritics(raw);
  if (!base) return '';
  return base
    .split(' ')
    .map((word) => ABBREVIATION_MAP[word] || word)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const VI_UNACCENTED_HINTS = [
  'lam sao',
  'o dau',
  'la gi',
  'nhu nao',
  'the nao',
  'cua truong',
  'thong tin',
  'hoc sinh',
  'sinh vien',
  'giang vien',
  'tra cuu',
  'tim kiem',
  'danh ba',
  'so dien thoai',
  'dien thoai',
  'dia chi',
  'co so',
  'ban do',
  'phuc khao',
  'vao lop',
  'ma lop',
  'vao thi',
  'ma de',
  'lich thi',
  'tao de',
  'xuat ban',
  'xoa de',
  'tai su dung',
  'tan dung',
  'dung lai',
  'kho cau hoi',
  'khong sua duoc',
  'bi khoa',
  'mat mang',
  'rot mang',
  'mat khau',
  'bang diem',
  'anh bia',
  'chuyen tab',
  'vi pham',
  'thong bao',
  'lich su',
  'tai khoan',
  'xin chao',
  'giup minh',
  'huong dan',
  'ngon ngu',
  'tieng anh',
  'tieng viet',
];

const EN_HINTS = [
  'how',
  'what',
  'where',
  'why',
  'when',
  'can i',
  'campus',
  'address',
  'location',
  'phone',
  'contact',
  'appeal',
  'regrade',
  'reuse',
  'duplicate',
  'question bank',
  'join class',
  'enroll',
  'classroom',
  'schedule',
  'exam code',
  'create exam',
  'publish',
  'delete',
  'directory',
  'search',
  'find',
  'lookup',
  'student',
  'lecturer',
  'teacher',
  'password',
  'profile',
  'cover',
  'offline',
  'disconnect',
  'violation',
  'grades',
  'transcript',
  'export',
  'notification',
  'language',
  'english',
  'theme',
  'hello',
  'help',
  'library',
  'locked',
  'cannot edit',
];

function detectReplyLanguage(rawQuery = '', fallbackLang = 'vi') {
  if (VI_DIACRITIC_REGEX.test(rawQuery)) return 'vi';
  const normalized = normalizeText(rawQuery);
  if (!normalized) return fallbackLang;
  const padded = ` ${normalized} `;

  let viScore = 0;
  for (const token of VI_UNACCENTED_HINTS) {
    if (padded.includes(` ${token} `)) {
      viScore += token.includes(' ') ? 3 : 2;
    }
  }

  let enScore = 0;
  for (const token of EN_HINTS) {
    if (padded.includes(` ${token} `)) {
      enScore += token.includes(' ') ? 3 : 2;
    }
  }

  if (enScore > viScore) return 'en';
  if (viScore > enScore) return 'vi';
  return fallbackLang;
}

export function getSupportQuickSuggestions(role, lang = 'vi') {
  const isEn = lang === 'en';
  if (role === 'teacher') {
    return isEn
      ? [
          'How to reuse exams & questions?',
          'How to look up student info?',
          'CMC hotline & campus addresses?',
        ]
      : [
          'Cách tái sử dụng đề & câu hỏi?',
          'Tra cứu thông tin sinh viên ở đâu?',
          'SĐT & địa chỉ 5 cơ sở CMC?',
        ];
  }
  return isEn
    ? [
        'How to submit a score appeal?',
        'How to join a class & exam?',
        'CMC hotline & campus addresses?',
      ]
    : [
        'Làm sao gửi phúc khảo?',
        'Cách vào lớp & vào phòng thi?',
        'SĐT & địa chỉ 5 cơ sở CMC?',
      ];
}

const INTENTS = [
  {
    id: 'lookup_directory_student',
    phrases: [
      'tra cuu thong tin',
      'tra cuu sinh vien',
      'tra cuu hoc sinh',
      'tra cuu giang vien',
      'thong tin sinh vien',
      'thong tin hoc sinh',
      'thong tin giang vien',
      'tim sinh vien',
      'tim hoc sinh',
      'tim giang vien',
      'danh ba truong',
      'danh ba',
      'danh sach sinh vien',
      'danh sach hoc sinh',
      'ma sinh vien',
      'search student',
      'find student',
      'student info',
      'student directory',
      'lookup student',
      'campus directory',
      'find lecturer',
    ],
    tokenGroups: [
      ['tra cuu', 'tim', 'tim kiem', 'xem', 'danh sach', 'search', 'find', 'lookup', 'directory'],
      ['sinh vien', 'hoc sinh', 'giang vien', 'nguoi dung', 'thanh vien', 'student', 'teacher', 'lecturer', 'user', 'thong tin'],
    ],
    reply: ({ role, isEn }) => {
      if (role === 'teacher') {
        return {
          text: isEn
            ? 'As a Lecturer, you can look up student and faculty information in 3 places:'
            : 'Ở vai trò Giảng viên, bạn có thể tra cứu thông tin học sinh / sinh viên ở 3 nơi:',
          bullets: isEn
            ? [
                'Student Accounts (/teacher/students): Search students under your scope by name, email, or student ID; view attempt counts, edit details, or reset passwords.',
                'Campus Directory (/directory): Search all students & lecturers across CMC University by name, email, ID, or department (Admin lecturers can also switch roles here).',
                'Course Classes (/classes): Open any class to see enrolled members and the full class gradebook.',
              ]
            : [
                'Tài khoản sinh viên (/teacher/students): Tra cứu danh sách sinh viên bạn phụ trách theo tên, email hoặc mã SV; xem số lượt thi, sửa thông tin hoặc đặt lại mật khẩu.',
                'Danh bạ trường (/directory): Tra cứu toàn bộ giảng viên & sinh viên toàn trường theo tên, email, mã số hoặc khoa (GV Admin có thể phân quyền tại đây).',
                'Lớp học phần (/classes): Mở từng lớp để xem danh sách thành viên trong lớp và sổ điểm tổng hợp.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'Student Accounts →' : 'Tài khoản sinh viên →', target: '/teacher/students' },
            { type: 'route', label: isEn ? 'Campus Directory →' : 'Danh bạ trường →', target: '/directory' },
            { type: 'route', label: isEn ? 'Course Classes →' : 'Lớp học phần →', target: '/classes' },
          ],
        };
      }
      return {
        text: isEn
          ? 'You can look up students and lecturers in Campus Directory:'
          : 'Bạn có thể tra cứu thông tin sinh viên & giảng viên tại mục Danh bạ trường:',
        bullets: isEn
          ? [
              'Open "Campus Directory" on the left sidebar.',
              'Search by full name, email, student/lecturer code, or department, and filter by Lecturer / Student role.',
            ]
          : [
              'Vào mục "Danh bạ trường" trên thanh menu bên trái.',
              'Gõ tên, email, mã số sinh viên/giảng viên hoặc khoa/bộ môn và lọc theo vai trò để tra cứu tức thì.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Open Campus Directory →' : 'Mở Danh bạ trường →', target: '/directory' },
        ],
      };
    },
  },
  {
    id: 'create_publish_exam',
    phrases: [
      'tao de thi',
      'tao de moi',
      'tao de kiem tra',
      'tao bai kiem tra',
      'tao bai thi',
      'soan de',
      'them cau hoi',
      'xuat ban de',
      'mo ca thi',
      'cai dat gio thi',
      'create exam',
      'new exam',
      'publish exam',
      'add question',
    ],
    tokenGroups: [
      ['tao', 'soan', 'them', 'xuat ban', 'mo', 'create', 'publish', 'add', 'build'],
      ['de thi', 'bai thi', 'kiem tra', 'bai kiem tra', 'ca thi', 'cau hoi', 'exam', 'test', 'quiz', 'question'],
    ],
    reply: ({ role, isEn }) => {
      if (role === 'student') {
        return {
          text: isEn
            ? 'Creating and publishing exams is available to Lecturer accounts.'
            : 'Chức năng tạo và xuất bản đề thi dành cho tài khoản Giảng viên.',
          bullets: isEn
            ? ['As a student, check "My Exams" or "Exam Schedule" to join open exams.']
            : ['Ở vai trò sinh viên, bạn hãy vào "Đề thi của tôi" hoặc "Lịch thi" để tham gia các ca thi đang mở.'],
          actions: [
            { type: 'route', label: isEn ? 'My Exams →' : 'Đề thi của tôi →', target: '/student' },
          ],
        };
      }
      return {
        text: isEn
          ? 'How to create, author, and publish a new exam in 3 steps:'
          : 'Quy trình tạo, soạn câu hỏi và xuất bản đề thi trong 3 bước:',
        bullets: isEn
          ? [
              'Step 1: Go to "Exams & Results" → click "Create New Exam", set title, duration (e.g., 30/60 min), start/end time, and target class (or public).',
              'Step 2: Inside the Draft exam, add questions manually, use "Bulk Import", or click "Pick from Bank / Past Exams".',
              'Step 3: Click "Publish Exam" (requires at least 1 question and a future end time) — students can join immediately once start time begins.',
            ]
          : [
              'Bước 1: Tại "Đề thi & Kết quả", bấm "Tạo đề thi mới", đặt tên đề, thời lượng (30p/60p...), khung giờ bắt đầu–kết thúc và chọn lớp học phần (hoặc công khai).',
              'Bước 2: Trong trang chi tiết đề nháp, thêm câu hỏi thủ công, dùng "Nhập nhanh hàng loạt" hoặc bấm "Chọn từ Kho / Đề cũ".',
              'Bước 3: Bấm "Xuất bản đề thi" (cần tối thiểu 1 câu hỏi và giờ kết thúc ở tương lai) để mở ca thi cho sinh viên.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Exams & Results →' : 'Mở Đề thi & Kết quả →', target: '/teacher' },
        ],
      };
    },
  },
  {
    id: 'phone_contact',
    phrases: [
      'so dien thoai',
      'dien thoai',
      'hotline',
      'tong dai',
      'lien he',
      'email truong',
      'phong cong tac sinh vien',
      'cong tac sinh vien',
      'tuyen sinh',
      'phone number',
      'phone',
      'contact',
      'support email',
      'call',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Official CMC University contact channels:'
        : 'Các đầu mối liên hệ chính thức của Trường Đại học CMC:',
      bullets: isEn
        ? [
            'Main Hotline: 024 7101 9999 · Email: oga@cmcu.edu.vn',
            'Student Affairs (OSA): 0976 373 596 / 0976 497 490 · osa@cmcu.edu.vn',
            'Admissions: 024 7102 9999 (Hanoi) · 028 7103 9999 (HCMC) · tuyensinh@cmcu.edu.vn',
          ]
        : [
            'Tổng đài Trường: 024 7101 9999 · Email: oga@cmcu.edu.vn',
            'Phòng Công tác SV (CTSV): 0976 373 596 / 0976 497 490 · osa@cmcu.edu.vn',
            'Tuyển sinh: 024 7102 9999 (HN) · 028 7103 9999 (TP.HCM) · tuyensinh@cmcu.edu.vn',
          ],
      actions: [
        { type: 'tel', label: isEn ? 'Call 024 7101 9999' : 'Gọi 024 7101 9999', target: '02471019999' },
        { type: 'route', label: isEn ? 'Open Directory →' : 'Mở Danh bạ trường →', target: '/directory' },
      ],
    }),
  },
  {
    id: 'campus_address',
    phrases: [
      'dia chi',
      'co so',
      'ban do',
      'truong o dau',
      'co so o dau',
      'duy tan',
      'van phuc',
      'xuan phuong',
      'tan thuan',
      'campus',
      'address',
      'location',
      'map',
      'where is',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'CMC University operates 5 campuses across Hanoi & Ho Chi Minh City:'
        : 'Trường Đại học CMC hiện có 5 cơ sở tại Hà Nội và TP. Hồ Chí Minh:',
      bullets: isEn
        ? [
            'HQ – Duy Tan: CMC Tower, 11 Duy Tan St., Cau Giay, Hanoi',
            'Van Phuc 1: 84C Nguyen Thanh Binh St., Ha Dong, Hanoi',
            'Van Phuc 2: Van Phuc Building, To Huu St., Ha Dong, Hanoi',
            'Xuan Phuong: Tay Mo, Xuan Phuong, Nam Tu Liem, Hanoi',
            'HCMC – Tan Thuan: CMC Creative Space, Street 19, Tan Thuan EPZ, HCMC',
          ]
        : [
            'Trụ sở chính – Duy Tân: CMC Tower, số 11 Duy Tân, Cầu Giấy, HN',
            'Cơ sở Vạn Phúc 1: Số 84C Nguyễn Thanh Bình, Hà Đông, HN',
            'Cơ sở Vạn Phúc 2: Vạn Phúc Building, Đường Tố Hữu, Hà Đông, HN',
            'Cơ sở Xuân Phương: Tây Mỗ, Xuân Phương, Nam Từ Liêm, HN',
            'Cơ sở TP.HCM – Tân Thuận: CMC Creative Space, Đường 19, KCX Tân Thuận, TP.HCM',
          ],
      actions: [
        { type: 'map', label: isEn ? 'Open Interactive 5-Campus Map' : 'Mở Bản đồ 5 cơ sở tương tác', target: 'map' },
      ],
    }),
  },
  {
    id: 'reuse_exam_questions',
    phrases: [
      'tai su dung',
      'tan dung',
      'dung lai',
      'nhan ban',
      'clone',
      'copy cau hoi',
      'sao chep de',
      'kho cau hoi',
      'ngan hang cau hoi',
      'ghep de',
      'de mau',
      'reuse',
      'duplicate',
      'question bank',
      'template',
    ],
    reply: ({ role, isEn }) => {
      if (role === 'student') {
        return {
          text: isEn
            ? 'Exam reuse & Question Bank features are reserved for Lecturers.'
            : 'Tính năng tái sử dụng đề thi & Kho câu hỏi dành riêng cho tài khoản Giảng viên.',
          bullets: isEn
            ? ['As a student, you can view your assigned exams under "My Exams" or check "Exam Schedule".']
            : ['Ở vai trò sinh viên, bạn có thể vào mục "Đề thi của tôi" hoặc "Lịch thi" để tham gia các ca thi đang mở.'],
          actions: [
            { type: 'route', label: isEn ? 'My Exams →' : 'Về Đề thi của tôi →', target: '/student' },
          ],
        };
      }
      return {
        text: isEn
          ? 'You can reuse both full exams and individual questions in 2 fast ways:'
          : 'Giảng viên có thể tái sử dụng cả đề thi lẫn từng câu hỏi theo 2 cách cực nhanh:',
        bullets: isEn
          ? [
              'Reuse a full exam (Clone): Open "Exams & Results" → click "Reuse this exam / Clone" on any exam (even ended ones) to create a new Draft with a fresh exam code & schedule, or pick "Copy from existing exam" inside "Create Exam".',
              'Reuse individual questions: Save good questions into "Question Bank" (tagged by topic & difficulty). Inside any Draft exam, click "Pick from Bank / Past Exams" to add selected questions in 1 click.',
            ]
          : [
              'Tái sử dụng nguyên đề (Clone): Ở mục "Đề thi & Kết quả", bấm "Dùng lại đề này / Tạo bản sao" trên bất kỳ đề nào (kể cả đề đã kết thúc) để tạo bản nháp mới giữ nguyên câu hỏi, mã đề mới; hoặc chọn tab "Lấy từ đề cũ" ngay khi bấm "Tạo đề thi mới".',
              'Tái sử dụng từng câu hỏi: Lưu câu hỏi vào "Kho câu hỏi" (phân theo chủ đề & độ khó). Khi soạn đề nháp, bấm "Chọn từ Kho / Đề cũ" để tích chọn và ghép vào đề trong 1 chạm.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Exams & Results →' : 'Mở Đề thi & Kết quả →', target: '/teacher' },
          { type: 'route', label: isEn ? 'Question Bank →' : 'Mở Kho câu hỏi →', target: '/teacher/question-bank' },
        ],
      };
    },
  },
  {
    id: 'exam_locked_edit',
    phrases: [
      'khong sua duoc',
      'khong cho sua',
      'bi khoa',
      'khoa de',
      'sua de dang thi',
      'sua cau hoi',
      'chinh sua de',
      'locked',
      'cannot edit',
      'edit exam',
      '409',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Why is an exam locked from editing (Rule 1A)?'
        : 'Vì sao đề thi bị khóa không cho sửa nội dung / câu hỏi?',
      bullets: isEn
        ? [
            'To guarantee fairness and preserve grading integrity, the system automatically locks all edits once an exam is Live, already has Student Attempts, or has Ended.',
            'Need a corrected or new session? Click "Reuse this exam (Clone)" to spawn an editable Draft copy with a new schedule — original student attempts stay intact.',
          ]
        : [
            'Để đảm bảo công bằng và bảo toàn lịch sử bài làm, hệ thống tự động khóa toàn bộ chỉnh sửa khi đề: đang diễn ra, đã có sinh viên vào thi, hoặc đã kết thúc.',
            'Nếu cần sửa hoặc mở ca thi mới: hãy bấm "Dùng lại đề này / Tạo bản sao" để tạo ngay một bản nháp chỉnh sửa tự do mà không ảnh hưởng dữ liệu cũ.',
          ],
      actions: [
        { type: 'route', label: isEn ? 'Go to Exams →' : 'Về Đề thi & Kết quả →', target: '/teacher' },
      ],
    }),
  },
  {
    id: 'delete_exam_class',
    phrases: [
      'xoa de',
      'xoa lop',
      'xoa bai thi',
      'xoa sinh vien',
      'khong xoa duoc',
      'delete exam',
      'delete class',
      'remove student',
    ],
    tokenGroups: [
      ['xoa', 'go', 'huy', 'delete', 'remove'],
      ['de thi', 'bai thi', 'kiem tra', 'lop', 'cau hoi', 'sinh vien', 'hoc sinh', 'tai khoan', 'exam', 'class', 'student'],
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Rules for deleting exams, classes, or students safely:'
        : 'Quy định xóa đề thi, lớp học phần và tài khoản sinh viên an toàn:',
      bullets: isEn
        ? [
            'Exams: Draft or un-attempted upcoming exams can be deleted. Live exams or exams with existing attempts are protected from deletion (409).',
            'Classes: Cannot be deleted while still linked to published or attempted exams (Rule 6A).',
            'Students: Soft-deleted accounts have sessions revoked immediately while historical grades and appeals remain intact.',
          ]
        : [
            'Đề thi: Xóa được khi còn là bản nháp hoặc chưa có lượt thi; đề đang diễn ra hoặc đã có sinh viên làm bài sẽ bị khóa xóa để bảo toàn dữ liệu.',
            'Lớp học phần: Không thể xóa nếu lớp vẫn đang gắn với đề đã xuất bản hoặc đã có bài nộp.',
            'Tài khoản sinh viên: Thực hiện xóa mềm — thu hồi đăng nhập ngay nhưng vẫn giữ nguyên lịch sử điểm số & phúc khảo.',
          ],
      actions: [
        { type: 'route', label: isEn ? 'Exams & Results →' : 'Đề thi & Kết quả →', target: '/teacher' },
        { type: 'route', label: isEn ? 'Course Classes →' : 'Lớp học phần →', target: '/classes' },
      ],
    }),
  },
  {
    id: 'appeal_guide',
    phrases: [
      'phuc khao',
      'khieu nai',
      'xem lai diem',
      'sua diem',
      'gui don',
      'appeal',
      'regrade',
      'grade review',
      'dispute',
    ],
    reply: ({ role, isEn }) => {
      if (role === 'teacher') {
        return {
          text: isEn
            ? 'How to review & resolve student appeals as a Lecturer:'
            : 'Hướng dẫn Giảng viên xử lý đơn phúc khảo của sinh viên:',
          bullets: isEn
            ? [
                'Open "Exams & Results" → select the exam → switch to the "Appeals" tab.',
                'Click any PENDING appeal to inspect the student’s detailed answers, reply, adjust the score if needed (with a teacher note), and mark RESOLVED or REJECTED.',
                'The student automatically receives a deep-link notification.',
              ]
            : [
                'Vào "Đề thi & Kết quả" → mở chi tiết đề thi → chuyển sang tab "Phúc khảo".',
                'Bấm xem đơn trạng thái Chờ xử lý để đối chiếu chi tiết bài làm, nhập phản hồi, điều chỉnh điểm (nếu cần) và chốt Chấp nhận / Từ chối.',
                'Sinh viên sẽ nhận ngay thông báo có đường dẫn tới kết quả phúc khảo.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'Exams & Results →' : 'Mở Đề thi & Kết quả →', target: '/teacher' },
          ],
        };
      }
      return {
        text: isEn
          ? 'How to submit a score appeal as a Student:'
          : 'Hướng dẫn Sinh viên gửi đơn phúc khảo bài thi:',
        bullets: isEn
          ? [
              'Go to "History & Appeals" in the left menu and find your submitted exam.',
              'Click "Submit Appeal" (available only after the exam session end time, within 14 days, max 1 appeal per exam).',
              'Enter a clear reason and submit — you will receive a notification once your lecturer replies.',
            ]
          : [
              'Vào mục "Lịch sử & Phúc khảo" trên thanh menu trái và chọn bài thi đã nộp.',
              'Bấm nút "Gửi phúc khảo" (chỉ mở sau khi ca thi đã kết thúc, trong vòng 14 ngày, tối đa 1 đơn/bài thi).',
              'Nhập rõ lý do cần xem lại điểm và gửi — hệ thống sẽ báo qua chuông thông báo ngay khi giảng viên phản hồi.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Open History & Appeals →' : 'Mở Lịch sử & Phúc khảo →', target: '/student/history' },
        ],
      };
    },
  },
  {
    id: 'join_class',
    phrases: [
      'vao lop',
      'tham gia lop',
      'ma lop',
      'ghi danh',
      'lop hoc phan',
      'tao lop',
      'them sinh vien vao lop',
      'them hoc sinh vao lop',
      'join class',
      'class code',
      'enroll',
      'classroom',
    ],
    reply: ({ role, isEn }) => {
      if (role === 'teacher') {
        return {
          text: isEn
            ? 'How to create a Course Class and enroll students:'
            : 'Hướng dẫn Giảng viên tạo Lớp học phần và thêm sinh viên:',
          bullets: isEn
            ? [
                'Open "Course Classes" → click "Create Class" to receive an automatic 6-character class code.',
                'Share that code with students to self-enroll, OR open the class → "Members" tab → click "Add Student" from the directory or by email/student ID.',
              ]
            : [
                'Vào "Lớp học phần" → bấm "Tạo lớp học mới", hệ thống tự cấp mã lớp 6 ký tự (VD: WEB2026).',
                'Gửi mã lớp cho sinh viên tự nhập, hoặc mở chi tiết lớp → tab "Thành viên" → bấm "Thêm sinh viên" trực tiếp từ danh bạ/email.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'Open Course Classes →' : 'Mở Lớp học phần →', target: '/classes' },
          ],
        };
      }
      return {
        text: isEn
          ? 'How to join a Course Class using a class code:'
          : 'Hướng dẫn Sinh viên tham gia Lớp học phần bằng mã lớp:',
        bullets: isEn
          ? [
              'Open "Course Classes" (or use the "Join Class" tab right on "My Exams").',
              'Enter the 6-character class code given by your lecturer (e.g., WEB2026, DB2026) and confirm.',
              'All exams assigned to that class will immediately appear on your dashboard and schedule.',
            ]
          : [
              'Vào mục "Lớp học phần" (hoặc chọn tab "Tham gia lớp" ngay trên trang "Đề thi của tôi").',
              'Nhập mã lớp 6 ký tự do giảng viên cung cấp (VD: WEB2026, DB2026) rồi bấm Tham gia.',
              'Ngay sau khi ghi danh, mọi bài thi giao cho lớp đó sẽ tự hiện trong danh sách bài thi và lịch thi của bạn.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Open Course Classes →' : 'Mở Lớp học phần →', target: '/classes' },
        ],
      };
    },
  },
  {
    id: 'take_exam_code',
    phrases: [
      'vao thi',
      'phong thi',
      'ma de',
      'lich thi',
      'bat dau thi',
      'lam bai',
      'take exam',
      'exam code',
      'schedule',
      'start exam',
    ],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'How to check your Exam Schedule & enter an exam room:'
        : 'Hướng dẫn xem Lịch thi và vào phòng thi trực tuyến:',
      bullets:
        role === 'teacher'
          ? isEn
            ? [
                'Open "Exam Schedule" to track ongoing, upcoming, and finished sessions with live countdowns.',
                'Share the exam code (e.g., IT2026) from "Exams & Results" with enrolled students.',
              ]
            : [
                'Vào mục "Lịch thi" để theo dõi trực tiếp các ca thi đang mở, sắp diễn ra và đã kết thúc.',
                'Sao chép mã đề (VD: IT2026) tại "Đề thi & Kết quả" gửi cho sinh viên vào phòng thi.',
              ]
          : isEn
            ? [
                'Go to "My Exams" or "Exam Schedule" to see open exams with live countdown timers.',
                'Or enter the exam code (e.g., IT2026) in the quick lookup bar on "My Exams" and confirm to start.',
                'Note: Class-restricted exams require joining that class first.',
              ]
            : [
                'Vào "Đề thi của tôi" hoặc "Lịch thi" để xem các ca thi đang mở kèm đồng hồ đếm ngược.',
                'Hoặc nhập trực tiếp mã đề (VD: IT2026) vào ô tra cứu nhanh trên "Đề thi của tôi" rồi bấm xác nhận bắt đầu.',
                'Lưu ý: Đề gắn theo lớp học phần yêu cầu bạn đã ghi danh vào lớp đó trước.',
              ],
      actions: [
        { type: 'route', label: isEn ? 'Open Exam Schedule →' : 'Mở Lịch thi →', target: '/schedule' },
        {
          type: 'route',
          label: role === 'teacher' ? (isEn ? 'Exams & Results →' : 'Đề thi & Kết quả →') : (isEn ? 'My Exams →' : 'Đề thi của tôi →'),
          target: role === 'teacher' ? '/teacher' : '/student',
        },
      ],
    }),
  },
  {
    id: 'notifications_history',
    phrases: [
      'lich su thi',
      'lich su lam bai',
      'xem dap an',
      'dap an dung',
      'thong bao',
      'chuong thong bao',
      'exam history',
      'correct answer',
      'answer key',
      'notification',
    ],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'Viewing exam history, answer keys & notifications:'
        : 'Xem lịch sử bài làm, đáp án đúng & thông báo hệ thống:',
      bullets: isEn
        ? [
            'Notifications: Click the bell icon in the top bar (refreshes every 5s) — clicking any notice jumps directly to the relevant exam, appeal, or class.',
            role === 'teacher'
              ? 'Lecturer history: Open any exam → "Scoreboard" tab → click "Inspect" to view a student’s question-by-question choices.'
              : 'Student history & answer key: Open "History & Appeals" → click a submitted attempt. Correct answers automatically unlock once the exam end time passes.',
          ]
        : [
            'Thông báo: Bấm vào biểu tượng chuông trên thanh tiêu đề (tự cập nhật mỗi 5 giây) — bấm vào từng thông báo để nhảy thẳng tới đề thi, phúc khảo hoặc lớp tương ứng.',
            role === 'teacher'
              ? 'Lịch sử chấm bài (GV): Mở đề thi → tab "Bảng điểm" → bấm xem chi tiết từng bài làm của sinh viên.'
              : 'Lịch sử & đáp án (SV): Vào "Lịch sử & Phúc khảo" → chọn bài đã nộp. Đáp án đúng sẽ tự mở hiển thị sau khi hết giờ đóng ca thi.',
          ],
      actions:
        role === 'teacher'
          ? [{ type: 'route', label: isEn ? 'Exams & Results →' : 'Đề thi & Kết quả →', target: '/teacher' }]
          : [{ type: 'route', label: isEn ? 'History & Appeals →' : 'Lịch sử & Phúc khảo →', target: '/student/history' }],
    }),
  },
  {
    id: 'anti_cheat_shuffle',
    phrases: [
      'vi pham',
      'chuyen tab',
      'gian lan',
      'tron de',
      'dao cau',
      'dao dap an',
      'dinh chi',
      'thu bai',
      'violation',
      'tab switch',
      'cheat',
      'shuffle',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Exam Room anti-cheat & randomization rules:'
        : 'Quy chế phòng thi trực tuyến & chống gian lận:',
      bullets: isEn
        ? [
            'Both question order and A/B/C/D option order are deterministically shuffled per attempt (reloading the page keeps your exact order).',
            'Leaving the exam tab or minimizing the browser records a violation. Reaching 3 violations automatically locks and submits the exam.',
            'Correct answers are never exposed until the official exam session end time passes.',
          ]
        : [
            'Hệ thống tự động đảo cả thứ tự câu hỏi lẫn thứ tự đáp án A/B/C/D theo từng lượt thi (F5 không làm xáo trộn lại bài đang làm).',
            'Chuyển tab hoặc thu nhỏ trình duyệt sẽ bị ghi nhận vi phạm; chạm mốc 3 lần hệ thống tự động khóa và thu bài ngay.',
            'Đáp án đúng chỉ hiển thị sau khi toàn bộ ca thi đã kết thúc giờ đóng đề.',
          ],
      actions: [],
    }),
  },
  {
    id: 'offline_network',
    phrases: [
      'mat mang',
      'rot mang',
      'offline',
      'f5',
      'tai lai trang',
      'luu bai',
      'dong bo',
      'network',
      'disconnect',
      'autosave',
      'sync',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'What happens if your internet drops or you refresh (F5) during an exam?'
        : 'Xử lý thế nào nếu bị rớt mạng hoặc lỡ F5 trong lúc đang làm bài?',
      bullets: isEn
        ? [
            'Every selected option is auto-saved to the server and immediately backed up locally in your browser (localStorage).',
            'If connection drops, an amber banner displays how many answers are cached locally; once reconnected, answers sync automatically (or click "Sync Now").',
            'If a technical issue locks you out, contact your lecturer to request an Attempt Reset.',
          ]
        : [
            'Mỗi lần chọn đáp án đều được tự động lưu lên máy chủ đồng thời sao lưu tức thì trong trình duyệt (localStorage).',
            'Khi mất mạng, banner cảnh báo sẽ hiện rõ số đáp án đang lưu tạm; ngay khi có mạng lại hệ thống tự đồng bộ (hoặc bấm "Đồng bộ ngay").',
            'Nếu gặp sự cố nghiêm trọng không thể nộp bài, hãy liên hệ giảng viên để được hỗ trợ "Cho thi lại (Reset)".',
          ],
      actions: [],
    }),
  },
  {
    id: 'bulk_import',
    phrases: [
      'nhap hang loat',
      'nhap nhanh',
      'import',
      'file txt',
      'json',
      'dan cau hoi',
      'bulk',
      'paste questions',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'How to bulk-import multiple questions at once:'
        : 'Hướng dẫn nhập hàng loạt nhiều câu hỏi cùng lúc (Bulk Import):',
      bullets: isEn
        ? [
            'Inside any Draft exam or the Question Bank, click "Bulk Import".',
            'Paste questions separated by "---" (supports Vietnamese & English headers like Câu:/Question:, A./B./C./D., Đáp án:/Answer:, Điểm:/Points:), upload a .txt file, or paste a JSON array.',
            'A live preview validates every question before saving.',
          ]
        : [
            'Trong bất kỳ đề nháp nào hoặc tại "Kho câu hỏi", bấm nút "Nhập nhanh hàng loạt".',
            'Dán danh sách câu hỏi phân cách bằng dấu "---" (hoặc tải file .txt mẫu / dán mảng JSON).',
            'Hệ thống sẽ hiển thị bản xem trước và báo lỗi từng dòng trước khi lưu hàng loạt.',
          ],
      actions: [
        { type: 'route', label: isEn ? 'Open Question Bank →' : 'Mở Kho câu hỏi →', target: '/teacher/question-bank' },
      ],
    }),
  },
  {
    id: 'grades_export_reset',
    phrases: [
      'bang diem',
      'xem diem',
      'diem thi',
      'ket qua thi',
      'tinh gpa',
      'gpa',
      'cpa',
      'hoc luc',
      'canh bao hoc vu',
      'xuat excel',
      'xuat csv',
      'csv',
      'excel',
      'so diem',
      'cho thi lai',
      'reset',
      'grades',
      'my score',
      'view score',
      'transcript',
      'export',
    ],
    reply: ({ role, isEn }) => {
      if (role === 'teacher') {
        return {
          text: isEn
            ? 'Viewing scores, resetting attempts & exporting Excel/CSV:'
            : 'Xem bảng điểm, cho thi lại và xuất file Excel (CSV) cho Giảng viên:',
          bullets: isEn
            ? [
                'Per-exam scoreboard: Open "Exams & Results" → click an exam → "Scoreboard" tab to inspect answers, adjust scores, reset an attempt, or export CSV.',
                'Full class gradebook: Open "Course Classes" → select a class → "Gradebook" tab to see averages, risk warnings, and export the class CSV.',
              ]
            : [
                'Bảng điểm từng đề: Vào "Đề thi & Kết quả" → mở đề → tab "Bảng điểm" để xem chi tiết bài làm, sửa điểm, cho thi lại (Reset) hoặc xuất CSV.',
                'Sổ điểm tổng hợp lớp: Vào "Lớp học phần" → chọn lớp → tab "Sổ điểm lớp" để thống kê điểm TB lớp và xuất file CSV mở trực tiếp bằng Excel.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'Exams & Results →' : 'Đề thi & Kết quả →', target: '/teacher' },
            { type: 'route', label: isEn ? 'Course Classes →' : 'Lớp học phần →', target: '/classes' },
          ],
        };
      }
      return {
        text: isEn
          ? 'Track your Transcript, CPA & GPA Simulator:'
          : 'Xem Bảng điểm, CPA thang 4 và Cảnh báo học vụ:',
        bullets: isEn
          ? [
              'Open "Grades & GPA" to see your 10-point average, 4.0 CPA, letter grade distribution, and academic standing.',
              'Use the built-in GPA Simulator to estimate target grades for upcoming courses.',
            ]
          : [
              'Vào mục "Bảng điểm & GPA" để xem điểm thang 10, CPA thang 4, biểu đồ phân bổ điểm chữ và cảnh báo học vụ.',
              'Có sẵn công cụ Giả lập mục tiêu GPA giúp bạn tính số điểm cần đạt ở các học phần tiếp theo.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Open Grades & GPA →' : 'Mở Bảng điểm & GPA →', target: '/student/grades' },
        ],
      };
    },
  },
  {
    id: 'profile_cover_password',
    phrases: [
      'mat khau',
      'doi mat khau',
      'anh bia',
      'avatar',
      'anh dai dien',
      'ho so',
      'ca nhan',
      'co chu',
      'co chu phong thi',
      'chinh co chu',
      'dang xuat thiet bi',
      'thu hoi phien',
      'cai dat',
      'password',
      'cover',
      'profile',
      'font size',
      'sign out all',
      'settings',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Updating your Profile, Exam Text Size & Account Security:'
        : 'Hướng dẫn cập nhật Hồ sơ, Cỡ chữ phòng thi & Bảo mật tài khoản:',
      bullets: isEn
        ? [
            'Photos: Click the camera badge on your avatar or "Change Cover" to upload directly from your computer (auto-compressed) or pick a CMC cover preset.',
            'Account Security tab: Change password (verifies current password) or click "Revoke All Sessions" to sign out from campus lab PCs immediately.',
            'In Exam Room: Use the quick A / A+ / A++ toggle at the top of the question card to resize exam text comfortably.',
          ]
        : [
            'Đổi ảnh: Bấm nút camera ngay trên avatar hoặc "Đổi ảnh bìa" để chọn ảnh trực tiếp từ máy tính (tự động nén & lưu ngay) hoặc chọn 4 mẫu bìa CMC.',
            'Tab Bảo mật tài khoản: Đổi mật khẩu (xác thực mật khẩu hiện tại) hoặc bấm "Thu hồi toàn bộ phiên" để đăng xuất sạch khỏi máy phòng lab.',
            'Chỉnh cỡ chữ khi thi: Bấm ngay nút A / A+ / A++ ở góc trên thẻ câu hỏi ngay trong phòng thi.',
          ],
      actions: [
        { type: 'route', label: isEn ? 'Open My Profile →' : 'Mở Hồ sơ cá nhân →', target: '/profile' },
        { type: 'route', label: isEn ? 'Account Security →' : 'Tab Bảo mật →', target: '/profile?tab=security' },
      ],
    }),
  },
  {
    id: 'language_theme',
    phrases: [
      'ngon ngu',
      'tieng anh',
      'tieng viet',
      'en vi',
      'sang toi',
      'dark mode',
      'light mode',
      'che do toi',
      'language',
      'english',
      'theme',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Switching Language (VI / EN) & Light/Dark Theme:'
        : 'Cách chuyển ngôn ngữ VI / EN và chế độ Sáng / Tối:',
      bullets: isEn
        ? [
            'Language: Click the "VI | EN" toggle at the top-right of the blue CMC utility bar (also available on Login and inside the Exam Room). Both UI and backend error messages switch instantly.',
            'Theme: Click the Sun/Moon icon in the top navigation bar to toggle Light / Dark mode.',
          ]
        : [
            'Đổi ngôn ngữ: Bấm nút "VI | EN" ở góc trên cùng bên phải thanh tiện ích màu xanh (có cả ở trang Đăng nhập và trong Phòng thi) — đổi đồng bộ cả giao diện lẫn thông báo từ máy chủ.',
            'Đổi Sáng / Tối: Bấm biểu tượng Mặt trời / Mặt trăng trên thanh tiêu đề phía trên.',
          ],
      actions: [],
    }),
  },
  {
    id: 'student_accounts_admin',
    phrases: [
      'tai khoan sinh vien',
      'tai khoan hoc sinh',
      'tao sinh vien',
      'tao hoc sinh',
      'dat lai mat khau',
      'phan quyen',
      'doi vai tro',
      'admin',
      'student account',
      'role',
    ],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'Managing Student Accounts & Admin Role Permissions:'
        : 'Quản lý Tài khoản sinh viên & Phân quyền quản trị:',
      bullets:
        role === 'teacher'
          ? isEn
            ? [
                'Open "Student Accounts" to create new student accounts, edit info, reset passwords, or soft-delete accounts under your scope.',
                'Admin lecturers can also promote/change roles (Lecturer ↔ Student) inside "Campus Directory".',
              ]
            : [
                'Vào mục "Tài khoản sinh viên" để tạo mới, sửa thông tin, đặt lại mật khẩu hoặc xóa mềm tài khoản SV do bạn phụ trách.',
                'Giảng viên quản trị (Admin) có thể chuyển đổi vai trò Giảng viên ↔ Sinh viên ngay trong mục "Danh bạ trường".',
              ]
          : isEn
            ? ['If you forgot your password or need account adjustments, contact your lecturer or Student Affairs at osa@cmcu.edu.vn.']
            : ['Nếu quên mật khẩu hoặc cần cấp lại tài khoản, hãy liên hệ giảng viên phụ trách hoặc Phòng CTSV qua osa@cmcu.edu.vn.'],
      actions:
        role === 'teacher'
          ? [
              { type: 'route', label: isEn ? 'Student Accounts →' : 'Mở Tài khoản sinh viên →', target: '/teacher/students' },
              { type: 'route', label: isEn ? 'Directory →' : 'Mở Danh bạ trường →', target: '/directory' },
            ]
          : [{ type: 'mailto', label: 'Email osa@cmcu.edu.vn', target: 'osa@cmcu.edu.vn' }],
    }),
  },
  {
    id: 'ecosystem_iu_library',
    phrases: [
      'cong iu',
      'dao tao iu',
      'thu vien',
      'i library',
      'ilib',
      'website truong',
      'cmcu edu',
      'student intranet',
      'library',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Official CMC University digital portals:'
        : 'Các cổng thông tin chính thức trong hệ sinh thái Trường Đại học CMC:',
      bullets: isEn
        ? [
            'Main Website: cmcu.edu.vn',
            'IU Academic Portal: iu.cmcu.edu.vn',
            'Digital Library (I-Library): ilib.cmcu.edu.vn',
          ]
        : [
            'Website Trường ĐH CMC: cmcu.edu.vn',
            'Cổng Đào tạo IU: iu.cmcu.edu.vn',
            'Thư viện số I-Library: ilib.cmcu.edu.vn',
          ],
      actions: [
        { type: 'external', label: isEn ? 'IU Portal ↗' : 'Mở Cổng IU ↗', target: 'https://iu.cmcu.edu.vn/sinhvien/login/sinhvien' },
        { type: 'external', label: 'I-Library ↗', target: 'https://ilib.cmcu.edu.vn/' },
      ],
    }),
  },
  {
    id: 'greeting',
    phrases: ['xin chao', 'chao ban', 'chao bot', 'hello', 'hi', 'hey', 'alo', 'help', 'giup minh', 'huong dan'],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'Hello! I am the CUni Exam Support Assistant. Ask me anything about CMC University or how to use the portal:'
        : 'Xin chào! Mình là Trợ lý Hỗ trợ CUni Exam — Trường Đại học CMC. Bạn có thể hỏi mình về:',
      bullets:
        role === 'teacher'
          ? isEn
            ? [
                'Looking up student info, managing Course Classes & Student Accounts',
                'Creating/publishing exams, reusing exams (Clone), Question Bank & Bulk Import',
                'Grading, appeals, exporting CSV, CMC hotline & 5-campus addresses',
              ]
            : [
                'Tra cứu thông tin sinh viên, Danh bạ trường, Lớp học phần & Tài khoản SV',
                'Tạo & xuất bản đề, tái sử dụng đề (Clone), Kho câu hỏi & Nhập hàng loạt',
                'Bảng điểm, phúc khảo, xuất Excel CSV, SĐT tổng đài & địa chỉ 5 cơ sở CMC',
              ]
          : isEn
            ? [
                'Joining a class by code, entering an exam room, or checking Exam Schedule',
                'Submitting a score appeal, viewing GPA, or handling network drops during an exam',
                'Looking up people in Directory, CMC hotline & 5-campus addresses',
              ]
            : [
                'Cách nhập mã lớp, vào phòng thi, xem Lịch thi & đổi ảnh bìa/avatar',
                'Cách gửi đơn phúc khảo, xem Bảng điểm & GPA, xử lý khi rớt mạng lúc thi',
                'Tra cứu Danh bạ trường, SĐT tổng đài & địa chỉ 5 cơ sở CMC',
              ],
      actions: [],
    }),
  },
];

function scoreIntent(intent, normalized, padded) {
  let score = 0;

  for (const phrase of intent.phrases) {
    const p = phrase.trim();
    if (!p) continue;
    if (padded.includes(` ${p} `)) {
      score += p.includes(' ') ? 6 : 3;
    } else if (normalized.includes(p) && p.length >= 4) {
      score += p.includes(' ') ? 4 : 2;
    }
  }

  if (Array.isArray(intent.tokenGroups) && intent.tokenGroups.length > 0) {
    let matchedGroups = 0;
    for (const group of intent.tokenGroups) {
      const hit = group.some((kw) => padded.includes(` ${kw} `) || (kw.length >= 4 && normalized.includes(kw)));
      if (hit) matchedGroups += 1;
    }
    if (matchedGroups === intent.tokenGroups.length) {
      score += 7;
    }
  }

  return score;
}

export function resolveSupportReply(query, { role = 'student', lang = 'vi' } = {}) {
  const effectiveLang = detectReplyLanguage(query, lang);
  const isEn = effectiveLang === 'en';
  const normalized = normalizeText(query);

  if (!normalized) {
    return INTENTS[INTENTS.length - 1].reply({ role, isEn });
  }

  const padded = ` ${normalized} `;
  let bestIntent = null;
  let bestScore = 0;

  for (const intent of INTENTS) {
    const score = scoreIntent(intent, normalized, padded);
    if (score > bestScore) {
      bestScore = score;
      bestIntent = intent;
    }
  }

  if (bestIntent && bestScore >= 2) {
    return bestIntent.reply({ role, isEn });
  }

  return {
    text: isEn
      ? 'I didn’t recognize that exact phrasing yet — pick a quick topic below or reach CMC support directly:'
      : 'Mình chưa nhận diện rõ câu hỏi này — bạn có thể bấm chọn 1 chủ đề nhanh bên dưới hoặc liên hệ trực tiếp:',
    bullets: isEn
      ? ['Direct support: Hotline 024 7101 9999 · Student Affairs osa@cmcu.edu.vn']
      : ['Hỗ trợ trực tiếp: Tổng đài 024 7101 9999 · Phòng CTSV osa@cmcu.edu.vn'],
    actions:
      role === 'teacher'
        ? [
            { type: 'ask', label: isEn ? 'Look up students' : 'Tra cứu sinh viên', target: isEn ? 'How to look up student info?' : 'Tra cứu thông tin sinh viên ở đâu?' },
            { type: 'ask', label: isEn ? 'Reuse exams' : 'Tái sử dụng đề', target: isEn ? 'How to reuse exams & questions?' : 'Cách tái sử dụng đề & câu hỏi?' },
            { type: 'map', label: isEn ? '5-Campus Map' : 'Bản đồ 5 cơ sở', target: 'map' },
          ]
        : [
            { type: 'ask', label: isEn ? 'Submit appeal' : 'Gửi phúc khảo', target: isEn ? 'How to submit a score appeal?' : 'Làm sao gửi phúc khảo?' },
            { type: 'ask', label: isEn ? 'Join class' : 'Vào lớp học', target: isEn ? 'How to join a class?' : 'Cách vào lớp học phần?' },
            { type: 'map', label: isEn ? '5-Campus Map' : 'Bản đồ 5 cơ sở', target: 'map' },
          ],
  };
}
