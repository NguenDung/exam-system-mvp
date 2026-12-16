import { createContext, useContext } from 'react';

export const SEASONAL_THEMES = [
  {
    id: 'christmas',
    icon: '🎄',
    shortVi: 'Noel',
    shortEn: 'Xmas',
    nameVi: 'Giáng Sinh (Noel)',
    nameEn: 'Christmas',
    descVi: 'Cây thông 3D, hộp quà, tuyết rơi & dây đèn lễ hội',
    descEn: '3D frosted tree, gifts, snowfall & fairy lights',
    campaignVi: 'Giáng Sinh An Lành · Mùa Thi Bứt Phá',
    campaignEn: 'Merry Christmas · Winter Gala Edition',
    banner: '/brand/seasons/season-christmas.jpg',
    accent: '#E11D48',
    accent2: '#FBBF24',
    pillClass: 'bg-gradient-to-r from-rose-600/90 via-red-600/90 to-amber-500/85 border-amber-200/60 text-white shadow-rose-900/40',
    heroScrim: 'bg-gradient-to-r from-[#04181A]/90 via-[#07262A]/62 via-50% to-transparent',
    ribbonClass: 'bg-[#072126]/88 border-amber-300/25',
    loginBg: 'from-[#04191D] via-[#0B2E33] to-[#2B0C1A]',
  },
  {
    id: 'tet',
    icon: '🧧',
    shortVi: 'Tết',
    shortEn: 'Tet',
    nameVi: 'Tết Nguyên Đán',
    nameEn: 'Lunar New Year',
    descVi: 'Hoa đào, hoa mai, lồng đèn đỏ, lì xì & pháo hoa',
    descEn: 'Peach & apricot blossoms, lanterns & fireworks',
    campaignVi: 'Chúc Mừng Năm Mới · Xuân Đại Thắng',
    campaignEn: 'Happy Lunar New Year · Spring Edition',
    banner: '/brand/seasons/season-tet.jpg',
    accent: '#DC2626',
    accent2: '#F59E0B',
    pillClass: 'bg-gradient-to-r from-red-600/95 via-red-500/90 to-amber-500/90 border-amber-200/75 text-amber-50 shadow-red-950/50',
    heroScrim: 'bg-gradient-to-r from-[#3A060B]/90 via-[#5C0A12]/58 via-48% to-transparent',
    ribbonClass: 'bg-[#4B080E]/90 border-amber-300/30',
    loginBg: 'from-[#3D050A] via-[#6B0F18] to-[#9A1B1F]',
  },
  {
    id: 'valentine',
    icon: '💖',
    shortVi: 'Valentine',
    shortEn: 'Valentine',
    nameVi: 'Lễ Tình Nhân (14/2)',
    nameEn: 'Valentine’s Day',
    descVi: 'Trái tim pha lê 3D, cánh hoa hồng & ánh vàng hồng',
    descEn: '3D crystal & rose-gold hearts, petals & bokeh',
    campaignVi: 'Happy Valentine 14/2 · Rose Gold Edition',
    campaignEn: 'Happy Valentine · Rose Gold Edition',
    banner: '/brand/seasons/season-valentine.jpg',
    accent: '#EC4899',
    accent2: '#F43F5E',
    pillClass: 'bg-gradient-to-r from-pink-600/90 via-rose-500/90 to-fuchsia-500/85 border-pink-200/65 text-white shadow-pink-900/40',
    heroScrim: 'bg-gradient-to-r from-[#2D081B]/90 via-[#4A0F2D]/58 via-48% to-transparent',
    ribbonClass: 'bg-[#3C0B23]/88 border-pink-300/25',
    loginBg: 'from-[#2A071A] via-[#591136] to-[#831843]',
  },
  {
    id: 'midautumn',
    icon: '🏮',
    shortVi: 'Trung Thu',
    shortEn: 'Mid-Autumn',
    nameVi: 'Tết Trung Thu',
    nameEn: 'Mid-Autumn Festival',
    descVi: 'Trăng rằm vàng rực, đèn trời & đèn ông sao truyền thống',
    descEn: 'Golden full moon, sky lanterns & star lantern',
    campaignVi: 'Đêm Hội Trăng Rằm · Soi Sáng Mùa Thi',
    campaignEn: 'Mid-Autumn Moonlight · Lantern Edition',
    banner: '/brand/seasons/season-midautumn.jpg',
    accent: '#F59E0B',
    accent2: '#FBBF24',
    pillClass: 'bg-gradient-to-r from-amber-600/95 via-orange-500/90 to-yellow-500/90 border-yellow-200/70 text-white shadow-amber-950/45',
    heroScrim: 'bg-gradient-to-r from-[#091233]/92 via-[#111E4F]/60 via-48% to-transparent',
    ribbonClass: 'bg-[#0C163D]/90 border-amber-300/30',
    loginBg: 'from-[#070E29] via-[#132259] to-[#2B1F54]',
  },
  {
    id: 'halloween',
    icon: '🎃',
    shortVi: 'Halloween',
    shortEn: 'Halloween',
    nameVi: 'Lễ Hội Halloween',
    nameEn: 'Halloween',
    descVi: 'Bí ngô phát sáng 3D, mũ phù thủy, dơi đêm & phép thuật',
    descEn: 'Glowing 3D pumpkins, witch hat, bats & sparks',
    campaignVi: 'Đêm Hội Halloween · Đề Khó Không Sợ Ma',
    campaignEn: 'Halloween Night · Mystic Edition',
    banner: '/brand/seasons/season-halloween.jpg',
    accent: '#F97316',
    accent2: '#A855F7',
    pillClass: 'bg-gradient-to-r from-purple-700/95 via-fuchsia-700/85 to-orange-500/90 border-orange-300/65 text-white shadow-purple-950/50',
    heroScrim: 'bg-gradient-to-r from-[#130B24]/92 via-[#22123F]/62 via-48% to-transparent',
    ribbonClass: 'bg-[#1A0E30]/90 border-orange-400/30',
    loginBg: 'from-[#110921] via-[#271147] to-[#3B1540]',
  },
  {
    id: 'graduation',
    icon: '🎓',
    shortVi: 'Tốt nghiệp',
    shortEn: 'Grad',
    nameVi: 'Khai giảng / Tốt nghiệp',
    nameEn: 'Graduation & Gala',
    descVi: 'Mũ cử nhân nhung đen, nguyệt quế vàng & pháo giấy Gala',
    descEn: 'Velvet grad cap, golden laurel & gala confetti',
    campaignVi: 'Mùa Tốt Nghiệp · Vững Bước Tương Lai',
    campaignEn: 'Graduation & Campus Gala Edition',
    banner: '/brand/seasons/season-graduation.jpg',
    accent: '#EAB308',
    accent2: '#38BDF8',
    pillClass: 'bg-gradient-to-r from-blue-700/95 via-indigo-700/90 to-amber-500/90 border-amber-200/70 text-white shadow-blue-950/45',
    heroScrim: 'bg-gradient-to-r from-[#071B3D]/92 via-[#0B2A5E]/60 via-48% to-transparent',
    ribbonClass: 'bg-[#082047]/90 border-amber-300/30',
    loginBg: 'from-[#051636] via-[#0B2D69] to-[#123D82]',
  },
];

export function getSeasonMeta(themeId) {
  return SEASONAL_THEMES.find((t) => t.id === themeId) || null;
}

export function detectAutoSeason(date = new Date()) {
  const month = date.getMonth() + 1; // 1..12
  const day = date.getDate();
  if (month === 12) return 'christmas';
  if (month === 1 || (month === 2 && day <= 10)) return 'tet';
  if (month === 2 && day >= 11 && day <= 20) return 'valentine';
  if (month === 6 || month === 7 || month === 8) return 'graduation';
  if (month === 9) return 'midautumn';
  if (month === 10 || month === 11) return 'halloween';
  return 'christmas';
}

export const FestiveContext = createContext({
  mode: 'auto',
  activeTheme: 'christmas',
  festive: true,
  setThemeMode: () => {},
  cycleTheme: () => {},
});

export function useFestive() {
  return useContext(FestiveContext);
}
