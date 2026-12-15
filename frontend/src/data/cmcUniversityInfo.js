/**
 * Official CMC University institutional contact, campus maps, verified ecosystem URLs & student voices
 * Sourced from cmcu.edu.vn, cmcu.edu.vn/lien-he/, and iu.cmcu.edu.vn
 */

export const CMC_CAMPUSES = [
  {
    id: 'duy-tan',
    shortName: 'Duy Tân (Trụ sở chính)',
    region: 'Hà Nội',
    name: 'Trụ sở chính - Duy Tân',
    address: 'CMC Tower, Số 11 Phố Duy Tân, Cầu Giấy, HN',
    mapQuery: 'CMC Tower, 11 Duy Tan, Cau Giay, Hanoi, Vietnam',
    hotline: '024 7101 9999',
  },
  {
    id: 'van-phuc-1',
    shortName: 'Vạn Phúc 1',
    region: 'Hà Nội',
    name: 'Cơ sở Hà Nội - Vạn Phúc 1',
    address: 'Số 84C, Đường Nguyễn Thanh Bình, Hà Đông, HN',
    mapQuery: 'Truong Dai hoc CMC - Co so 1, 84C Nguyen Thanh Binh, Ha Dong, Hanoi, Vietnam',
    hotline: '0976 373 596',
  },
  {
    id: 'van-phuc-2',
    shortName: 'Vạn Phúc 2',
    region: 'Hà Nội',
    name: 'Cơ sở Hà Nội - Vạn Phúc 2',
    address: 'Vạn Phúc Building, Đường Tố Hữu, Hà Đông, HN',
    mapQuery: 'Van Phuc Building, To Huu, Ha Dong, Hanoi, Vietnam',
    hotline: '0976 497 490',
  },
  {
    id: 'xuan-phuong',
    shortName: 'Xuân Phương',
    region: 'Hà Nội',
    name: 'Cơ sở Hà Nội - Xuân Phương',
    address: 'Tây Mỗ, Xuân Phương, HN',
    mapQuery: 'Truong Dai hoc CMC, Tay Mo, Nam Tu Liem, Hanoi, Vietnam',
    hotline: '024 7102 9999',
  },
  {
    id: 'tan-thuan',
    shortName: 'Tân Thuận (TP. HCM)',
    region: 'TP. HCM',
    name: 'Cơ sở TP Hồ Chí Minh - Tân Thuận',
    address: 'Tòa nhà CMC Creative Space, Đường số 19, Khu chế xuất Tân Thuận, Phường Tân Thuận, TP. HCM',
    mapQuery: 'Truong Dai hoc CMC - co so Tan Thuan CCS, Tan Thuan, Ho Chi Minh City, Vietnam',
    hotline: '028 7103 9999',
  },
];

export const CMC_DEPARTMENTS = [
  {
    id: 'office',
    title: 'Văn phòng Trường',
    phones: [{ label: 'Hotline', number: '024 7101 9999' }],
    email: 'oga@cmcu.edu.vn',
    note: 'Tiếp nhận thông tin chung & hành chính',
  },
  {
    id: 'student-affairs',
    title: 'Phòng Công tác Sinh viên (CTSV)',
    phones: [
      { label: 'HN 1', number: '0976 373 596' },
      { label: 'HN 2 / Zalo', number: '0976 497 490' },
    ],
    email: 'osa@cmcu.edu.vn',
    note: 'Hỗ trợ sinh viên, lịch thi, phúc khảo & học vụ',
  },
  {
    id: 'admissions',
    title: 'Phòng Tuyển sinh',
    phones: [
      { label: 'Hà Nội', number: '024 7102 9999' },
      { label: 'TP. HCM', number: '028 7103 9999' },
    ],
    email: 'tuyensinh@cmcu.edu.vn',
    note: 'Tư vấn tuyển sinh & chương trình đào tạo',
  },
];

// Verified official links matching the cmcu.edu.vn footer columns
export const CMC_ADMISSIONS_LINKS = [
  { label: 'Thông tin tuyển sinh', href: 'https://cmcu.edu.vn/' },
  { label: 'Kỳ thi CMC-TEST', href: 'https://cmcu.edu.vn/thong-tin-ky-thi-danh-gia-nang-luc-truong-dai-hoc-cmc-cmc-test' },
  { label: 'Học phí', href: 'https://cmcu.edu.vn/hoc-phi/' },
  { label: 'Học bổng và ưu đãi', href: 'https://cmcu.edu.vn/chinh-sach-hoc-bong/' },
  { label: 'Cổng Đào tạo IU', href: 'https://iu.cmcu.edu.vn/sinhvien/login/sinhvien' },
  { label: 'Thông tin liên hệ', href: 'https://cmcu.edu.vn/lien-he/' },
];

export const CMC_ACADEMIC_LINKS = [
  { label: 'Các ngành đào tạo', href: 'https://cmcu.edu.vn/chuong-trinh-dao-tao/' },
  { label: 'Chương trình tiếng Anh', href: 'https://cmcu.edu.vn/chuong-trinh-tieng-anh/' },
  { label: 'Đội ngũ giảng viên', href: 'https://cmcu.edu.vn/giang-vien/' },
  { label: 'Human of CMCU', href: 'https://cmcu.edu.vn/tin-tuc-su-kien/humans-of-cmc-university/' },
  { label: 'Hợp tác đối ngoại', href: 'https://cmcu.edu.vn/hop-tac-doi-ngoai/' },
  { label: 'Campus', href: 'https://cmcu.edu.vn/campus/' },
  { label: 'Thư viện số I-Library', href: 'https://ilib.cmcu.edu.vn/' },
];

export const CMC_SOCIAL_LINKS = [
  { id: 'facebook', label: 'Facebook Trường Đại học CMC', href: 'https://www.facebook.com/TruongDaiHocCMC' },
  { id: 'instagram', label: 'Instagram CMC University', href: 'https://www.instagram.com/cmcuniversity/' },
  { id: 'youtube', label: 'YouTube CMC University', href: 'https://www.youtube.com/@cmcuniversity' },
];

export const CMC_ECOSYSTEM_LINKS = [
  { label: 'Trang chủ CMCU', href: 'https://cmcu.edu.vn/', short: 'cmcu.edu.vn' },
  { label: 'Cổng Đào tạo IU', href: 'https://iu.cmcu.edu.vn/sinhvien/login/sinhvien', short: 'iu.cmcu.edu.vn' },
  { label: 'Thư viện số I-Library', href: 'https://ilib.cmcu.edu.vn/', short: 'ilib.cmcu.edu.vn' },
  { label: 'Sự kiện CMCU', href: 'https://cmcu.edu.vn/events/', short: 'Events' },
  { label: 'Liên hệ CMCU', href: 'https://cmcu.edu.vn/lien-he/', short: 'Liên hệ' },
];

export const CMC_STUDENT_QUOTES = [
  {
    id: 'tran-duc-huy',
    stars: 5,
    quote:
      '“Nhận được học bổng CMC Khai phóng trị giá 100% học phí của trường là niềm vinh dự và tự hào đối với em. Ngành học của em có chương trình đào tạo được thiết kế hiện đại, gắn liền với thực tế và xu hướng công nghệ, giúp sinh viên phát triển tư duy sáng tạo và kỹ năng chuyên môn. Các hoạt động sinh viên rất sôi nổi, bao gồm các câu lạc bộ học thuật, văn hóa, thể thao và giao lưu quốc tế, mang lại môi trường học tập năng động và cơ hội phát triển toàn diện.”',
    name: 'TRẦN ĐỨC HUY',
    role: 'Cựu học sinh THPT Hoàng Văn Thụ - Nam Định · Học bổng CMC Khai phóng 100%',
    initials: 'TH',
    avatar: '/brand/cmc-student-it.jpg',
  },
  {
    id: 'cntt-ojt',
    stars: 5,
    quote:
      '“Học tập tại Khoa Công nghệ Thông tin & Truyền thông Trường Đại học CMC giúp em tiếp cận sớm với hạ tầng AI University, các bài đánh giá thực hành trực tuyến minh bạch và học kỳ thực tập doanh nghiệp OJT ngay tại Tập đoàn Công nghệ CMC.”',
    name: 'NGUYỄN MINH KHÔI',
    role: 'Sinh viên Khoa CNTT & Truyền thông · Trường Đại học CMC',
    initials: 'MK',
    avatar: null,
  },
  {
    id: 'cuni-exam',
    stars: 5,
    quote:
      '“Hệ thống khảo thí số giúp việc kiểm tra giữa kỳ, cuối kỳ và tra cứu lịch sử bài làm, điểm GPA trở nên rõ ràng, nhanh chóng. Sinh viên có thể theo dõi tiến độ từng học phần ngay trên một cổng thông tin thống nhất.”',
    name: 'LÊ THẢO LINH',
    role: 'Sinh viên Khóa K68 · Trường Đại học CMC',
    initials: 'TL',
    avatar: null,
  },
];

export const IU_LOGIN_STEPS = [
  { num: '1', title: 'Đăng nhập', desc: 'Tài khoản Giảng viên hoặc Sinh viên' },
  { num: '2', title: 'Vào ca thi', desc: 'Chọn lớp học phần hoặc nhập mã đề' },
  { num: '3', title: 'Chấm điểm ngay', desc: 'Lưu bài tự động & xem kết quả tức thì' },
];

export const IU_TRUST_BADGES = [
  { label: 'Bảo mật phiên thi', icon: 'shield' },
  { label: 'Tự động lưu đáp án', icon: 'cloud' },
  { label: 'Hỗ trợ 024 7101 9999', icon: 'phone' },
  { label: 'Chuẩn AI University', icon: 'spark' },
];

const CMC_CAMPUSES_EN = [
  {
    ...CMC_CAMPUSES[0],
    shortName: 'Duy Tan (Headquarters)',
    region: 'Hanoi',
    name: 'Headquarters - Duy Tan',
    address: 'CMC Tower, 11 Duy Tan Street, Cau Giay District, Hanoi',
  },
  {
    ...CMC_CAMPUSES[1],
    shortName: 'Van Phuc 1',
    region: 'Hanoi',
    name: 'Hanoi Campus - Van Phuc 1',
    address: '84C Nguyen Thanh Binh Street, Ha Dong District, Hanoi',
  },
  {
    ...CMC_CAMPUSES[2],
    shortName: 'Van Phuc 2',
    region: 'Hanoi',
    name: 'Hanoi Campus - Van Phuc 2',
    address: 'Van Phuc Building, To Huu Street, Ha Dong District, Hanoi',
  },
  {
    ...CMC_CAMPUSES[3],
    shortName: 'Xuan Phuong',
    region: 'Hanoi',
    name: 'Hanoi Campus - Xuan Phuong',
    address: 'Tay Mo, Xuan Phuong, Nam Tu Liem District, Hanoi',
  },
  {
    ...CMC_CAMPUSES[4],
    shortName: 'Tan Thuan (HCMC)',
    region: 'HCMC',
    name: 'Ho Chi Minh City Campus - Tan Thuan',
    address: 'CMC Creative Space Building, Street 19, Tan Thuan EPZ, Ho Chi Minh City',
  },
];

const CMC_DEPARTMENTS_EN = [
  {
    ...CMC_DEPARTMENTS[0],
    title: 'University Administration Office',
    note: 'General inquiries & administrative support',
  },
  {
    ...CMC_DEPARTMENTS[1],
    title: 'Office of Student Affairs (OSA)',
    note: 'Student support, exam schedules, appeals & academic advising',
  },
  {
    ...CMC_DEPARTMENTS[2],
    title: 'Admissions Office',
    phones: [
      { label: 'Hanoi', number: '024 7102 9999' },
      { label: 'HCMC', number: '028 7103 9999' },
    ],
    note: 'Admissions counseling & degree programs',
  },
];

const CMC_ADMISSIONS_LINKS_EN = [
  { label: 'Admissions Information', href: CMC_ADMISSIONS_LINKS[0].href },
  { label: 'CMC-TEST Assessment', href: CMC_ADMISSIONS_LINKS[1].href },
  { label: 'Tuition Fees', href: CMC_ADMISSIONS_LINKS[2].href },
  { label: 'Scholarships & Financial Aid', href: CMC_ADMISSIONS_LINKS[3].href },
  { label: 'IU Student Portal', href: CMC_ADMISSIONS_LINKS[4].href },
  { label: 'Contact Information', href: CMC_ADMISSIONS_LINKS[5].href },
];

const CMC_ACADEMIC_LINKS_EN = [
  { label: 'Academic Programs', href: CMC_ACADEMIC_LINKS[0].href },
  { label: 'English Programs', href: CMC_ACADEMIC_LINKS[1].href },
  { label: 'Faculty & Lecturers', href: CMC_ACADEMIC_LINKS[2].href },
  { label: 'Humans of CMCU', href: CMC_ACADEMIC_LINKS[3].href },
  { label: 'Global Partnerships', href: CMC_ACADEMIC_LINKS[4].href },
  { label: 'Campus', href: CMC_ACADEMIC_LINKS[5].href },
  { label: 'I-Library Digital Library', href: CMC_ACADEMIC_LINKS[6].href },
];

const CMC_ECOSYSTEM_LINKS_EN = [
  { label: 'CMCU Website', href: CMC_ECOSYSTEM_LINKS[0].href, short: 'cmcu.edu.vn' },
  { label: 'IU Academic Portal', href: CMC_ECOSYSTEM_LINKS[1].href, short: 'iu.cmcu.edu.vn' },
  { label: 'I-Library Digital', href: CMC_ECOSYSTEM_LINKS[2].href, short: 'ilib.cmcu.edu.vn' },
  { label: 'CMCU Events', href: CMC_ECOSYSTEM_LINKS[3].href, short: 'Events' },
  { label: 'Contact CMCU', href: CMC_ECOSYSTEM_LINKS[4].href, short: 'Contact' },
];

const CMC_STUDENT_QUOTES_EN = [
  {
    ...CMC_STUDENT_QUOTES[0],
    quote:
      '“Receiving the 100% CMC Liberal Scholarship is a tremendous honor and pride for me. My program is designed around modern industry trends, helping students nurture creativity and strong professional expertise. Campus life is vibrant with academic, cultural, sports, and international exchange clubs.”',
    role: 'Alumnus, Hoang Van Thu High School - Nam Dinh · 100% CMC Scholarship',
  },
  {
    ...CMC_STUDENT_QUOTES[1],
    quote:
      '“Studying at the Faculty of Information Technology & Communications at CMC University gives me early access to AI University infrastructure, transparent online assessments, and enterprise OJT semesters directly at CMC Technology Group.”',
    role: 'Student, Faculty of IT & Communications · CMC University',
  },
  {
    ...CMC_STUDENT_QUOTES[2],
    quote:
      '“The digital examination platform makes midterms, finals, attempt reviews, and GPA tracking clear and effortless. Students can follow every course milestone in one unified academic portal.”',
    role: 'Cohort K68 Student · CMC University',
  },
];

const IU_LOGIN_STEPS_EN = [
  { num: '1', title: 'Sign In', desc: 'Lecturer or Student account' },
  { num: '2', title: 'Join Exam', desc: 'Select your course or enter exam code' },
  { num: '3', title: 'Instant Grading', desc: 'Auto-saved answers & immediate scores' },
];

const IU_TRUST_BADGES_EN = [
  { label: 'Secure Exam Session', icon: 'shield' },
  { label: 'Auto-Save Answers', icon: 'cloud' },
  { label: 'Support 024 7101 9999', icon: 'phone' },
  { label: 'AI University Standard', icon: 'spark' },
];

export function getCmcUniversityData(lang = 'vi') {
  if (lang === 'en') {
    return {
      campuses: CMC_CAMPUSES_EN,
      departments: CMC_DEPARTMENTS_EN,
      admissionsLinks: CMC_ADMISSIONS_LINKS_EN,
      academicLinks: CMC_ACADEMIC_LINKS_EN,
      socialLinks: CMC_SOCIAL_LINKS,
      ecosystemLinks: CMC_ECOSYSTEM_LINKS_EN,
      studentQuotes: CMC_STUDENT_QUOTES_EN,
      loginSteps: IU_LOGIN_STEPS_EN,
      trustBadges: IU_TRUST_BADGES_EN,
    };
  }
  return {
    campuses: CMC_CAMPUSES,
    departments: CMC_DEPARTMENTS,
    admissionsLinks: CMC_ADMISSIONS_LINKS,
    academicLinks: CMC_ACADEMIC_LINKS,
    socialLinks: CMC_SOCIAL_LINKS,
    ecosystemLinks: CMC_ECOSYSTEM_LINKS,
    studentQuotes: CMC_STUDENT_QUOTES,
    loginSteps: IU_LOGIN_STEPS,
    trustBadges: IU_TRUST_BADGES,
  };
}
