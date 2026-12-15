const CLASS_BANNER_PALETTES = [
  'from-[#00204A] via-[#0055B8] to-[#009FE3]', // CMC Signature Navy -> Cyan
  'from-[#00356B] via-[#0277BD] to-[#00B8D4]', // Ocean Tech Blue
  'from-[#0F2C59] via-[#1D4ED8] to-[#38BDF8]', // Digital Cobalt
  'from-[#0A2540] via-[#0E7490] to-[#06B6D4]', // Cyber Teal
  'from-[#172554] via-[#3730A3] to-[#009FE3]', // Academic Indigo -> Cyan
  'from-[#0B2948] via-[#0369A1] to-[#22D3EE]', // Sky Horizon
];

export function getClassBannerGradient(key) {
  const str = String(key ?? '0');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return CLASS_BANNER_PALETTES[hash % CLASS_BANNER_PALETTES.length];
}

export function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Chào buổi sáng';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

export const CMC_SHOWCASE_SLIDES = [
  {
    id: 'student-exam',
    image: '/brand/cmc-student-hero.jpg',
    position: 'object-right-top',
    tag: 'KHẢO THÍ THÔNG MINH',
    title: 'Phòng thi số chuẩn hiện đại & minh bạch',
    subtitle: 'Tự động lưu bài làm, đồng bộ đồng hồ máy chủ và chấm điểm tức thì.',
  },
  {
    id: 'ai-university',
    image: '/brand/cmc-ai-banner.jpg',
    position: 'object-center',
    tag: 'AI UNIVERSITY',
    title: 'Hệ sinh thái Đại học Số tiên phong',
    subtitle: 'Chuẩn đào tạo công nghệ số của Tập đoàn Công nghệ CMC.',
    minimalCaption: true,
  },
  {
    id: 'digital-campus',
    image: '/brand/cmc-teacher-hero.jpg',
    position: 'object-right',
    tag: 'CUNI DIGITAL CAMPUS',
    title: 'Quản trị đề thi & lớp học phần toàn diện',
    subtitle: 'Kho câu hỏi tái sử dụng linh hoạt, giám sát trọn vẹn mọi ca thi.',
  },
];

export const CMC_PROFILE_COVERS = [
  {
    id: 'ai',
    label: 'AI University',
    image: '/brand/cmc-ai-banner.jpg',
    position: 'object-center',
    badge: 'CMC · AI University',
    gradient: 'from-[#00163A]/85 via-[#003F8C]/35 to-transparent',
  },
  {
    id: 'campus',
    label: 'CUni Campus',
    image: '/brand/cmc-teacher-hero.jpg',
    position: 'object-right',
    badge: 'CUni · Digital Campus',
    gradient: 'from-[#00163A]/85 via-[#00387E]/40 to-transparent',
  },
  {
    id: 'student',
    label: 'Sinh viên CMC',
    image: '/brand/cmc-student-hero.jpg',
    position: 'object-right-top',
    badge: 'CMC · Student Life',
    gradient: 'from-[#002259]/85 via-[#004CA6]/35 to-transparent',
  },
  {
    id: 'aurora',
    label: 'Sóng công nghệ',
    image: null,
    position: 'object-center',
    badge: 'CMC · Digital Wave',
    gradient: 'from-[#00183D] via-[#0055B8] to-[#009FE3]',
  },
];
