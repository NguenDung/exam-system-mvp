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

export function getTimeGreeting(lang = 'vi') {
  const hour = new Date().getHours();
  if (lang === 'en') {
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }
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
    tagEn: 'SMART ASSESSMENT',
    title: 'Phòng thi số chuẩn hiện đại & minh bạch',
    titleEn: 'Modern & Transparent Digital Exam Room',
    subtitle: 'Tự động lưu bài làm, đồng bộ đồng hồ máy chủ và chấm điểm tức thì.',
    subtitleEn: 'Automatic answer sync, server-verified countdown, and instant grading.',
  },
  {
    id: 'ai-university',
    image: '/brand/cmc-ai-banner.jpg',
    position: 'object-center',
    tag: 'AI UNIVERSITY',
    tagEn: 'AI UNIVERSITY',
    title: 'Hệ sinh thái Đại học Số tiên phong',
    titleEn: 'Pioneering Digital & AI University Ecosystem',
    subtitle: 'Chuẩn đào tạo công nghệ số của Tập đoàn Công nghệ CMC.',
    subtitleEn: 'Digital technology education standards by CMC Technology Group.',
    minimalCaption: true,
  },
  {
    id: 'digital-campus',
    image: '/brand/cmc-teacher-hero.jpg',
    position: 'object-right',
    tag: 'CUNI DIGITAL CAMPUS',
    tagEn: 'CUNI DIGITAL CAMPUS',
    title: 'Quản trị đề thi & lớp học phần toàn diện',
    titleEn: 'Comprehensive Exam & Course Management',
    subtitle: 'Kho câu hỏi tái sử dụng linh hoạt, giám sát trọn vẹn mọi ca thi.',
    subtitleEn: 'Reusable question bank and complete oversight of every exam session.',
  },
];

export function getCmcShowcaseSlides(lang = 'vi') {
  if (lang !== 'en') return CMC_SHOWCASE_SLIDES;
  return CMC_SHOWCASE_SLIDES.map((s) => ({
    ...s,
    tag: s.tagEn || s.tag,
    title: s.titleEn || s.title,
    subtitle: s.subtitleEn || s.subtitle,
  }));
}

export const CMC_PROFILE_COVERS = [
  {
    id: 'ai',
    label: 'AI University',
    labelEn: 'AI University',
    image: '/brand/cmc-ai-banner.jpg',
    position: 'object-[50%_28%]',
    badge: 'CMC · AI University',
    gradient: 'from-[#00163A]/85 via-[#003F8C]/35 to-transparent',
  },
  {
    id: 'campus',
    label: 'CUni Campus',
    labelEn: 'CUni Campus',
    image: '/brand/cmc-teacher-hero.jpg',
    position: 'object-right',
    badge: 'CUni · Digital Campus',
    gradient: 'from-[#00163A]/85 via-[#00387E]/40 to-transparent',
  },
  {
    id: 'student',
    label: 'Sinh viên CMC',
    labelEn: 'CMC Student Life',
    image: '/brand/cmc-student-hero.jpg',
    position: 'object-right-top',
    badge: 'CMC · Student Life',
    gradient: 'from-[#002259]/85 via-[#004CA6]/35 to-transparent',
  },
  {
    id: 'aurora',
    label: 'Sóng công nghệ',
    labelEn: 'Digital Wave',
    image: null,
    position: 'object-center',
    badge: 'CMC · Digital Wave',
    gradient: 'from-[#00183D] via-[#0055B8] to-[#009FE3]',
  },
];

export function getCmcProfileCovers(lang = 'vi') {
  if (lang !== 'en') return CMC_PROFILE_COVERS;
  return CMC_PROFILE_COVERS.map((c) => ({
    ...c,
    label: c.labelEn || c.label,
  }));
}
