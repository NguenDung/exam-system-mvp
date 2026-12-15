/**
 * Official CMC University institutional contact, campus map & portal ecosystem data
 * Sourced from cmcu.edu.vn/lien-he/ and iu.cmcu.edu.vn
 */

export const CMC_CAMPUSES = [
  {
    id: 'duy-tan',
    shortName: 'Duy Tân (Trụ sở chính)',
    region: 'Hà Nội',
    name: 'Trụ sở chính - Duy Tân',
    address: 'CMC Tower, Số 11 Phố Duy Tân, P. Dịch Vọng Hậu, Q. Cầu Giấy, Hà Nội',
    mapQuery: 'CMC Tower, 11 Duy Tan, Cau Giay, Hanoi, Vietnam',
    hotline: '024 7101 9999',
  },
  {
    id: 'van-phuc-1',
    shortName: 'Vạn Phúc 1',
    region: 'Hà Nội',
    name: 'Cơ sở Hà Nội - Vạn Phúc 1',
    address: 'Số 84C, Đường Nguyễn Thanh Bình, Q. Hà Đông, Hà Nội',
    mapQuery: '84C Nguyen Thanh Binh, Van Phuc, Ha Dong, Hanoi, Vietnam',
    hotline: '0976 373 596',
  },
  {
    id: 'van-phuc-2',
    shortName: 'Vạn Phúc 2',
    region: 'Hà Nội',
    name: 'Cơ sở Hà Nội - Vạn Phúc 2',
    address: 'Tòa nhà Vạn Phúc Building, Đường Tố Hữu, Q. Hà Đông, Hà Nội',
    mapQuery: 'Van Phuc Building, To Huu, Ha Dong, Hanoi, Vietnam',
    hotline: '0976 497 490',
  },
  {
    id: 'xuan-phuong',
    shortName: 'Xuân Phương',
    region: 'Hà Nội',
    name: 'Cơ sở Hà Nội - Xuân Phương',
    address: 'Khu đô thị mới Tây Mỗ - Đại Mỗ, P. Tây Mỗ, Q. Nam Từ Liêm, Hà Nội',
    mapQuery: 'Truong Dai hoc CMC, Tay Mo, Nam Tu Liem, Hanoi, Vietnam',
    hotline: '024 7102 9999',
  },
  {
    id: 'tan-thuan',
    shortName: 'Tân Thuận (TP. HCM)',
    region: 'TP. HCM',
    name: 'Cơ sở TP. Hồ Chí Minh - Tân Thuận',
    address: 'Tòa nhà CMC Creative Space, Đường số 19, KCX Tân Thuận, TP. Hồ Chí Minh',
    mapQuery: 'CMC Creative Space, Tan Thuan, District 7, Ho Chi Minh City, Vietnam',
    hotline: '028 7103 9999',
  },
];

export const CMC_DEPARTMENTS = [
  {
    id: 'office',
    title: 'Văn phòng Trường',
    phones: [{ label: 'Tổng đài', number: '024 7101 9999' }],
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

export const CMC_ECOSYSTEM_LINKS = [
  { label: 'Trang chủ CMCU', href: 'https://cmcu.edu.vn/', short: 'cmcu.edu.vn' },
  { label: 'Cổng Đào tạo IU', href: 'https://iu.cmcu.edu.vn/sinhvien/login/sinhvien', short: 'iu.cmcu.edu.vn' },
  { label: 'Thư viện số I-Library', href: 'https://ilib.cmcu.edu.vn/', short: 'ilib.cmcu.edu.vn' },
  { label: 'Fanpage CMCU', href: 'https://www.facebook.com/TruongDaiHocCMC', short: 'Facebook' },
  { label: 'YouTube CMCU', href: 'https://www.youtube.com/@cmcuniversity', short: 'YouTube' },
];

export const IU_LOGIN_STEPS = [
  { num: '1', title: 'Đăng nhập', desc: 'Tài khoản Giảng viên hoặc Sinh viên' },
  { num: '2', title: 'Vào ca thi', desc: 'Chọn lớp học phần hoặc nhập mã đề' },
  { num: '3', title: 'Chấm tức thì', desc: 'Lưu bài tự động & xem điểm ngay' },
];

export const IU_TRUST_BADGES = [
  { label: 'Bảo mật phiên thi', icon: 'shield' },
  { label: 'Tự động lưu đáp án', icon: 'cloud' },
  { label: 'Hỗ trợ 024 7101 9999', icon: 'phone' },
  { label: 'Chuẩn AI University', icon: 'spark' },
];
