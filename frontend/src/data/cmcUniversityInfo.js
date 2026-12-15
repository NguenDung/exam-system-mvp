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
