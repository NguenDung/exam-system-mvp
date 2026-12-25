import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { API_BASE_URL, AUTH_NOTICE_KEY } from '../api/axios';
import { authAPI } from '../api/endpoints';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import { useFestive, getSeasonMeta } from '../contexts/useFestive';
import { usePwa } from '../contexts/usePwa';
import Spinner from '../components/Spinner';
import ThemeToggle from '../components/ThemeToggle';
import LanguageToggle from '../components/LanguageToggle';
import { FestiveLightGarland, FestiveSantaHat, FestiveToggle } from '../components/FestiveDecorations';
import { CmcFullLogo, CmcBannerCarousel, CmcAmbientEffects } from '../components/CmcBrand';
import { CmcCampusMapModal, CmcTestimonialSlider, CmcUniversityFooter } from '../components/CmcUniversityFooter';
import { getCmcUniversityData, getCmcNewsSlides } from '../data/cmcUniversityInfo';

function StepGraphic({ num }) {
  if (num === '1') {
    return (
      <div className="w-12 h-10 rounded-xl bg-gradient-to-br from-[#EBF5FF] to-[#CBE6FF] dark:from-[#0F2A52] dark:to-[#183C70] border border-[#9CD1FF]/70 dark:border-[#25518E] flex items-center justify-center text-[#0055B8] dark:text-[#56C8FF] shadow-sm">
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 9h3.75M15 12h3.75M15 15h3.75M4.5 19.5h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5zm6-10.125a1.875 1.875 0 11-3.75 0 1.875 1.875 0 013.75 0zm1.294 6.336a6.721 6.721 0 01-3.17.789 6.721 6.721 0 01-3.168-.789 3.376 3.376 0 016.338 0z" />
        </svg>
      </div>
    );
  }
  if (num === '2') {
    return (
      <div className="w-12 h-10 rounded-xl bg-gradient-to-br from-[#FFF4E5] to-[#FFE0B2] dark:from-[#3D2508] dark:to-[#5C370C] border border-amber-300/70 dark:border-amber-700/60 flex items-center justify-center text-[#EA580C] dark:text-amber-300 shadow-sm">
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25m18 0A2.25 2.25 0 0018.75 3H5.25A2.25 2.25 0 003 5.25m18 0V12a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 12V5.25" />
        </svg>
      </div>
    );
  }
  return (
    <div className="w-12 h-10 rounded-xl bg-gradient-to-br from-[#ECFDF5] to-[#A7F3D0] dark:from-[#063A29] dark:to-[#0A523B] border border-emerald-300/70 dark:border-emerald-700/60 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shadow-sm">
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 01-1.043 3.296 3.745 3.745 0 01-3.296 1.043A3.745 3.745 0 0112 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 01-3.296-1.043 3.745 3.745 0 01-1.043-3.296A3.745 3.745 0 013 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 011.043-3.296 3.746 3.746 0 013.296-1.043A3.746 3.746 0 0112 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 013.296 1.043 3.746 3.746 0 011.043 3.296A3.745 3.745 0 0121 12z" />
      </svg>
    </div>
  );
}

function TrustIcon({ type }) {
  if (type === 'shield') {
    return (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
      </svg>
    );
  }
  if (type === 'cloud') {
    return (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z" />
      </svg>
    );
  }
  if (type === 'phone') {
    return (
      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z" />
      </svg>
    );
  }
  return (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function consumeInitialSessionNotice() {
  try {
    const notice = sessionStorage.getItem(AUTH_NOTICE_KEY);
    if (notice) {
      sessionStorage.removeItem(AUTH_NOTICE_KEY);
      return notice;
    }
  } catch {
    // Ignore storage access errors
  }
  return '';
}

export default function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [showMoreAccounts, setShowMoreAccounts] = useState(false);
  const [demoRoleFilter, setDemoRoleFilter] = useState('all'); // 'all' | 'teacher' | 'student'
  const [demoSearch, setDemoSearch] = useState('');
  const [mapOpen, setMapOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sessionNotice, setSessionNotice] = useState(consumeInitialSessionNotice);
  const [ssoProviders, setSsoProviders] = useState([]);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState(1);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPwd, setForgotNewPwd] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState('');
  const { login } = useAuth();
  const { lang, tr } = useLanguage();
  const { activeTheme } = useFestive();
  const { isStandalone, triggerInstall } = usePwa();
  const seasonMeta = getSeasonMeta(activeTheme);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    let active = true;
    Promise.resolve().then(async () => {
      try {
        const res = await authAPI.getSSOProviders();
        if (active && Array.isArray(res.data?.providers)) {
          setSsoProviders(res.data.providers.filter((p) => p.enabled));
        }
      } catch {
        // Optional SSO discovery failure should not block standard login
      }

      const params = new URLSearchParams(window.location.search);
      const ssoCode = params.get('sso_code');
      const ssoErr = params.get('sso_error');
      if (ssoErr && active) {
        setError(decodeURIComponent(ssoErr));
        window.history.replaceState({}, '', '/login');
        return;
      }
      if (ssoCode && active) {
        setLoading(true);
        try {
          const { data } = await authAPI.exchangeSSOCode(ssoCode);
          if (!active) return;
          window.history.replaceState({}, '', '/login');
          login(data.token, data.user);
          navigate(data.user.role === 'teacher' ? '/teacher' : '/student', { replace: true });
        } catch (err) {
          if (active) {
            setError(err?.response?.data?.error || 'SSO authentication failed.');
            window.history.replaceState({}, '', '/login');
          }
        } finally {
          if (active) setLoading(false);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [login, navigate]);

  const handleRequestOTP = async (e) => {
    e.preventDefault();
    setForgotLoading(true);
    setForgotError('');
    setForgotSuccess('');
    try {
      const res = await authAPI.forgotPassword({ email: forgotEmail.trim() });
      setForgotSuccess(
        res.data?.message ||
          tr('Đã gửi mã OTP 6 chữ số tới email của bạn.', 'A 6-digit OTP has been sent to your email.')
      );
      setForgotStep(2);
    } catch (err) {
      setForgotError(
        err?.response?.data?.error || tr('Không thể gửi mã OTP.', 'Failed to send OTP code.')
      );
    } finally {
      setForgotLoading(false);
    }
  };

  const handleConfirmReset = async (e) => {
    e.preventDefault();
    setForgotLoading(true);
    setForgotError('');
    try {
      const res = await authAPI.resetPassword({
        email: forgotEmail.trim(),
        code: forgotCode.trim(),
        new_password: forgotNewPwd,
      });
      setSessionNotice(
        res.data?.message ||
          tr('Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.', 'Password reset succeeded. Please sign in.')
      );
      setForm((f) => ({ ...f, email: forgotEmail.trim(), password: '' }));
      setForgotOpen(false);
      setForgotStep(1);
      setForgotCode('');
      setForgotNewPwd('');
    } catch (err) {
      setForgotError(
        err?.response?.data?.error || tr('Mã OTP không hợp lệ hoặc đã hết hạn.', 'Invalid or expired OTP code.')
      );
    } finally {
      setForgotLoading(false);
    }
  };

  const { loginSteps, trustBadges } = getCmcUniversityData(lang);
  const newsSlides = getCmcNewsSlides(lang);

  const allDemoAccounts = [
    // 8 Giảng viên (GV001 - GV008)
    {
      label: 'Nguyễn Minh Tuấn',
      badge: tr('Admin · GV001', 'Admin · GV001'),
      hint: tr('15 đề · 65 câu Kho · LOAD (21 SV) · 2 trang SV/Log', '15 exams · 65 bank · LOAD (21) · 2-pg'),
      email: 'teacher@test.com',
      password: '123456',
      avatar: '/brand/avatar-teacher-1.jpg',
      isTeacher: true,
      featured: true,
    },
    {
      label: 'Đặng Thu Hương',
      badge: 'GV002',
      hint: tr('Lớp SEC2026 · Cô lập dữ liệu · Đề SEC-LIVE', 'SEC2026 · Isolation · SEC-LIVE'),
      email: 'teacher2@test.com',
      password: '123456',
      avatar: '/brand/avatar-teacher-2.jpg',
      isTeacher: true,
      featured: false,
    },
    {
      label: 'Phạm Quang Dũng',
      badge: 'GV003',
      hint: tr('Khoa AI · AI2026 (YouTube) · AI-GK, AI-TEST', 'AI Faculty · AI2026 · AI-GK'),
      email: 'teacher3@test.com',
      password: '123456',
      avatar: '/brand/avatar-teacher-3.jpg',
      isTeacher: true,
      featured: false,
    },
    {
      label: 'Trần Quốc Khánh',
      badge: 'GV004',
      hint: tr('SE2026 duyệt (3 chờ) + file tải · Pass SE2026', 'SE2026 approval (3) + file'),
      email: 'teacher4@test.com',
      password: '123456',
      avatar: '/brand/avatar-teacher-4.jpg',
      isTeacher: true,
      featured: true,
    },
    {
      label: 'Lê Thị Hồng Nhung',
      badge: 'GV005',
      hint: tr('OS2026 khóa ghi danh · OS-CK + phúc khảo', 'OS2026 locked · OS-CK + appeals'),
      email: 'teacher5@test.com',
      password: '123456',
      avatar: '/brand/avatar-teacher-5.jpg',
      isTeacher: true,
      featured: false,
    },
    {
      label: 'Vũ Thị Minh Châu',
      badge: 'GV006',
      hint: tr('Kinh tế số · BIZ2026 · BIZ-GK (Pass BIZ2026)', 'Digital Biz · BIZ2026 · Pass BIZ2026'),
      email: 'teacher6@test.com',
      password: '123456',
      avatar: '/brand/avatar-teacher-6.jpg',
      isTeacher: true,
      featured: false,
    },
    {
      label: 'Hoàng Anh Tuấn',
      badge: 'GV007',
      hint: tr('Tiếng Anh CNTT · ENG-LISTEN (cố định) + ENG-DONE', 'IT English · ENG-LISTEN + ENG-DONE'),
      email: 'teacher7@test.com',
      password: '123456',
      avatar: '/brand/avatar-teacher-7.jpg',
      isTeacher: true,
      featured: false,
    },
    {
      label: 'Nguyễn Phương Linh',
      badge: 'GV008',
      hint: tr('GV sạch · Test hạ quyền GV→SV, Kho Khoa & tạo mới', 'Clean lecturer · Test demote & dept bank'),
      email: 'teacher8@test.com',
      password: '123456',
      avatar: '/brand/avatar-teacher-8.jpg',
      isTeacher: true,
      featured: false,
    },
    // 23 Sinh viên (SV2026001 - SV2026023)
    {
      label: 'Trần Thu Hà',
      badge: 'SV2026001',
      hint: tr('K68 ICT · 10 lớp · Đủ đề WEB-GK, MIX, ENG-LISTEN', 'K68 ICT · 10 classes · All live exams'),
      email: 'student@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-1.jpg',
      isTeacher: false,
      featured: true,
    },
    {
      label: 'Lê Văn Minh',
      badge: 'SV2026002',
      hint: tr('K68 ICT · 7 lớp · Cảnh báo 2 vi phạm', 'K68 ICT · 7 classes · 2 viols'),
      email: 'student2@test.com',
      password: '123456',
      avatar: '/brand/student-avatar-huy.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Phạm Thị Lan',
      badge: 'SV2026003',
      hint: tr('K68 HTTT · 4 lớp · Chưa vào DB2026', 'K68 IS · 4 classes · Test join'),
      email: 'student3@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-3.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Hoàng Quốc Bảo',
      badge: 'SV2026004',
      hint: tr('K68 CS · Bị đình chỉ SEC-LIVE · Phúc khảo OS', 'K68 CS · Suspended · OS appeal'),
      email: 'student4@test.com',
      password: '123456',
      avatar: '/brand/student-avatar-khoi.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Vũ Ngọc Mai',
      badge: 'SV2026005',
      hint: tr('K69 ATTT · Tài khoản sạch · Test link mời', 'K69 CyberSec · Clean · Test join'),
      email: 'student5@test.com',
      password: '123456',
      avatar: '/brand/student-avatar-linh.jpg',
      isTeacher: false,
      featured: true,
    },
    {
      label: 'Nguyễn Đức Anh',
      badge: 'SV2026006',
      hint: tr('K68 ICT · 7 lớp · Điểm 10.0 DSA-CK', 'K68 ICT · 7 classes · 10.0 DSA'),
      email: 'student6@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-6.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Đỗ Khánh Linh',
      badge: 'SV2026007',
      hint: tr('K69 AI · AI2026, LOAD · Chờ duyệt SE2026', 'K69 AI · Pending SE2026'),
      email: 'student7@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-7.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Bùi Gia Huy',
      badge: 'SV2026008',
      hint: tr('K68 SE · 6 lớp · Phúc khảo PENDING DSA-CK', 'K68 SE · Pending DSA appeal'),
      email: 'student8@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-8.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Ngô Phương Thảo',
      badge: 'SV2026009',
      hint: tr('K69 KHDL · DB2026, AI2026, LOAD2026', 'K69 DS · DB, AI, LOAD'),
      email: 'student9@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-9.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Trương Hoàng Nam',
      badge: 'SV2026010',
      hint: tr('K70 ATTT · 10.0 SEC-LIVE · 3.0 DSA-CK', 'K70 CyberSec · SEC & DSA'),
      email: 'student10@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-10.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Đinh Tuấn Kiệt',
      badge: 'SV2026011',
      hint: tr('K69 SE · 8 lớp · Test thi STRESS-2026', 'K69 SE · 8 classes · Load test'),
      email: 'student11@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-11.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Nguyễn Thanh Trúc',
      badge: 'SV2026012',
      hint: tr('K70 AI · 4 lớp · Chờ duyệt HONOR2026', 'K70 AI · Pending HONOR2026'),
      email: 'student12@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-12.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Phan Minh Đức',
      badge: 'SV2026013',
      hint: tr('K68 KTMT · 7 lớp · 10.0 OS-CK', 'K68 CE · 7 classes · 10.0 OS'),
      email: 'student13@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-13.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Võ Thị Quỳnh Anh',
      badge: 'SV2026014',
      hint: tr('K70 HTTT · 5 lớp · Chờ duyệt SE2026', 'K70 IS · Pending SE2026'),
      email: 'student14@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-14.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Lý Quang Vinh',
      badge: 'SV2026015',
      hint: tr('K70 Mạng · Chờ duyệt 2 lớp (SE & HONOR)', 'K70 Net · Pending 2 classes'),
      email: 'student15@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-15.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Trần Minh Quang',
      badge: 'SV2026016',
      hint: tr('K67 ICT · 6 lớp · Điểm cao MATH-GK & DSA-CK', 'K67 ICT · 6 classes · High scores'),
      email: 'student16@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-16.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Nguyễn Hải Yến',
      badge: 'SV2026017',
      hint: tr('K68 SE · Phúc khảo ENG-DONE (8.0→8.5) & MATH', 'K68 SE · Score adjusted + appeal'),
      email: 'student17@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-17.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Phạm Đức Thắng',
      badge: 'SV2026018',
      hint: tr('K68 DS · Chờ duyệt ENG2026 · Thi BIZ-GK', 'K68 DS · Pending ENG2026 · BIZ-GK'),
      email: 'student18@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-18.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Lê Thùy Dương',
      badge: 'SV2026019',
      hint: tr('K69 TMĐT · Lớp BIZ2026 & ENG2026 · Phúc khảo', 'K69 E-Com · BIZ & ENG · Appeal'),
      email: 'student19@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-19.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Đặng Tuấn Anh',
      badge: 'SV2026020',
      hint: tr('K67 ATTT · 6 lớp · Chờ duyệt HONOR2026', 'K67 CyberSec · Pending HONOR'),
      email: 'student20@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-20.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Vũ Hoàng Long',
      badge: 'SV2026021',
      hint: tr('K67 KTMT · Chờ duyệt HONOR & ENG2026', 'K67 CE · Pending HONOR & ENG'),
      email: 'student21@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-21.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Đỗ Minh Ngọc',
      badge: 'SV2026022',
      hint: tr('K70 TA CNTT · 10.0 ENG-DONE · Lớp BIZ & LOAD', 'K70 IT Eng · 10.0 ENG-DONE'),
      email: 'student22@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-22.jpg',
      isTeacher: false,
      featured: false,
    },
    {
      label: 'Ngô Gia Bảo',
      badge: 'SV2026023',
      hint: tr('K70 CS · Tài khoản sạch #2 · Thi MIX-PUBLIC', 'K70 CS · Clean #2 · MIX-PUBLIC'),
      email: 'student23@test.com',
      password: '123456',
      avatar: '/brand/avatar-student-23.jpg',
      isTeacher: false,
      featured: false,
    },
  ];

  const demoQuery = demoSearch.trim().toLowerCase();
  const featuredDemoAccounts = allDemoAccounts.filter((acc) => acc.featured);
  const visibleDemoAccounts = showMoreAccounts
    ? allDemoAccounts.filter((acc) => {
        if (demoRoleFilter === 'teacher' && !acc.isTeacher) return false;
        if (demoRoleFilter === 'student' && acc.isTeacher) return false;
        if (!demoQuery) return true;
        return (
          acc.label.toLowerCase().includes(demoQuery) ||
          acc.email.toLowerCase().includes(demoQuery) ||
          acc.badge.toLowerCase().includes(demoQuery) ||
          acc.hint.toLowerCase().includes(demoQuery)
        );
      })
    : featuredDemoAccounts;

  const trustDetails = [
    {
      title: trustBadges[0].label,
      desc: tr('Đồng bộ giờ máy chủ & chống chuyển tab gian lận', 'Server-synced clock & anti-tab-switch monitoring'),
      icon: 'shield',
    },
    {
      title: trustBadges[1].label,
      desc: tr('Tự động lưu đáp án liên tục, an toàn khi rớt mạng', 'Continuous answer auto-save, safe against drops'),
      icon: 'cloud',
    },
    {
      title: trustBadges[2].label,
      desc: tr('Phòng CTSV & hỗ trợ kỹ thuật thi trực tuyến', 'Student Affairs & online exam technical support'),
      icon: 'phone',
    },
    {
      title: trustBadges[3].label,
      desc: tr('Chấm điểm tức thì, minh bạch đáp án & phúc khảo', 'Instant grading, transparent keys & score appeals'),
      icon: 'check',
    },
  ];

  const handleChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    setError('');
  };

  const fillDemo = (acc) => {
    setForm({ email: acc.email, password: acc.password });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { data } = await authAPI.login(form);
      login(data.token, data.user);
      const fromPath = typeof location.state?.from === 'string' ? location.state.from : '';
      const roleMismatchPath =
        (data.user.role === 'teacher' && fromPath.startsWith('/student')) ||
        (data.user.role === 'student' && fromPath.startsWith('/teacher'));
      const isSafeRelative =
        fromPath.startsWith('/') &&
        !fromPath.startsWith('//') &&
        fromPath !== '/login' &&
        fromPath !== '/register' &&
        !roleMismatchPath;
      if (isSafeRelative) {
        navigate(fromPath, { replace: true });
      } else {
        navigate(data.user.role === 'teacher' ? '/teacher' : '/student', { replace: true });
      }
    } catch (err) {
      setError(
        err.response?.data?.error ||
          tr('Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.', 'Sign-in failed. Please verify your credentials.')
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`min-h-screen relative overflow-x-hidden bg-gradient-to-br ${
        seasonMeta
          ? seasonMeta.loginBg
          : 'from-[#071D5C] via-[#0B3595] to-[#0077C8] dark:from-[#040D24] dark:via-[#071B4A] dark:to-[#09326E]'
      } text-white flex flex-col transition-all duration-500`}
    >
      {/* Subtle Living Campus or Seasonal Studio 3D Backdrop */}
      <img
        key={seasonMeta ? seasonMeta.banner : 'default-campus'}
        src={seasonMeta ? seasonMeta.banner : '/brand/cmc-teacher-hero.jpg'}
        alt=""
        aria-hidden="true"
        className={`pointer-events-none select-none fixed inset-0 w-full h-full object-cover object-right animate-cmc-kenburns transition-opacity duration-500 ${
          seasonMeta ? 'opacity-[0.34]' : 'opacity-[0.18] mix-blend-luminosity'
        }`}
      />
      <CmcAmbientEffects showShimmer showScan={!seasonMeta} dense={!seasonMeta} />

      {/* Top cmcu.edu.vn Utility Strip */}
      <div className="season-topbar relative z-20 bg-[#051642]/75 backdrop-blur-md border-b border-white/10 transition-all duration-300 safe-pt">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-9 flex items-center justify-between gap-2 text-[11px] text-sky-100/90">
          <div className="flex items-center gap-2.5 sm:gap-4 overflow-x-auto no-scrollbar">
            <a href="https://cmcu.edu.vn/" target="_blank" rel="noreferrer" className="hover:text-[#FFE84D] transition-colors whitespace-nowrap font-medium">
              {tr('Trang chủ CMCU', 'CMCU Home')}
            </a>
            <span className="text-white/25 hidden sm:inline">|</span>
            <a href="https://iu.cmcu.edu.vn/sinhvien/login/sinhvien" target="_blank" rel="noreferrer" className="hidden sm:inline hover:text-[#FFE84D] transition-colors whitespace-nowrap font-medium">
              {tr('Cổng Đào tạo IU', 'Student Intranet (IU)')}
            </a>
            <span className="text-white/25 hidden md:inline">|</span>
            <a href="https://ilib.cmcu.edu.vn/" target="_blank" rel="noreferrer" className="hover:text-[#FFE84D] transition-colors whitespace-nowrap hidden md:inline font-medium">
              I-Library
            </a>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
            {!isStandalone && (
              <>
                <button
                  type="button"
                  onClick={triggerInstall}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-400/25 hover:bg-emerald-400/35 border border-emerald-200/35 text-white hover:text-[#FFE84D] transition-colors font-semibold whitespace-nowrap"
                >
                  <span>📲</span>
                  <span>{tr('Cài App', 'Install App')}</span>
                </button>
                <span className="text-white/25">|</span>
              </>
            )}
            <button
              type="button"
              onClick={() => setMapOpen(true)}
              className="inline-flex items-center gap-1 hover:text-[#FFE84D] transition-colors font-semibold whitespace-nowrap"
            >
              <span>{tr('5 Cơ sở', '5 Campuses')}</span>
            </button>
            <span className="text-white/25 hidden sm:inline">|</span>
            <a href="tel:02471019999" className="hidden sm:inline font-mono font-bold text-[#7CD4FF] hover:text-[#FFE84D]">
              024 7101 9999
            </a>
          </div>
        </div>
      </div>
      <FestiveLightGarland />

      {/* Main Content Container */}
      <div className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-6 pb-8 flex flex-col justify-between gap-6">
        {/* iu.cmcu.edu.vn Header Row: White Logo Left, Bold Centered Heading, LanguageToggle & ThemeToggle Right */}
        <header className="relative z-30 flex flex-col lg:grid lg:grid-cols-12 items-center gap-4">
          <div className="lg:col-span-3 flex items-center justify-between w-full lg:w-auto gap-2">
            <CmcFullLogo white className="h-12 sm:h-14" />
            <div className="lg:hidden flex items-center gap-2">
              <FestiveToggle variant="surface" />
              <LanguageToggle variant="surface" />
              <ThemeToggle />
            </div>
          </div>

          <div className="lg:col-span-6 text-center space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-widest text-[#FFE84D]">
              <span>{tr('MÃ TRƯỜNG: CMC', 'SCHOOL CODE: CMC')}</span>
              <span>·</span>
              <span>CUNI EXAM PORTAL</span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-[26px] font-extrabold uppercase tracking-tight text-white leading-tight drop-shadow-sm">
              {tr('Cổng Khảo Thí Trực Tuyến & Quản Lý Thi Số', 'Online Examination & Digital Assessment Portal')}
            </h1>
            <p className="text-xs sm:text-sm text-sky-100/85">
              {tr(
                'Giảng viên và sinh viên Trường Đại học CMC tổ chức thi, làm bài và tra cứu điểm nhanh chóng',
                'CMC University lecturers and students host exams, take tests, and view grades seamlessly'
              )}
            </p>
          </div>

          <div className="hidden lg:flex lg:col-span-3 justify-end items-center gap-2">
            <FestiveToggle variant="surface" />
            <LanguageToggle variant="surface" />
            <ThemeToggle />
          </div>
        </header>

        {/* iu.cmcu.edu.vn Twin Floating Elevated Cards (Login Form first on mobile!) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch my-auto pt-2 lg:pt-4">
          {/* LEFT CARD (7 cols): Onboarding 3 Steps + Animated Banner + Signature Orange CTA */}
          <section className="order-2 lg:order-1 lg:col-span-7 bg-white dark:bg-[#0B1628] text-slate-900 dark:text-slate-100 rounded-2xl p-5 sm:p-7 shadow-2xl shadow-[#031033]/45 border border-white/60 dark:border-[#1E3A63] flex flex-col justify-between gap-5">
            <div className="space-y-4">
              {/* Card Title Row matching iu.cmcu.edu.vn */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#1442B0] to-[#009FE3] text-white flex items-center justify-center shadow-md shadow-[#0055B8]/30 flex-shrink-0">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342" />
                    </svg>
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold uppercase tracking-tight text-[#123A97] dark:text-[#7CD4FF]">
                      {tr('Dành cho Sinh viên & Giảng viên CUni', 'For CUni Students & Lecturers')}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr(
                        'Thực hiện khảo thí trực tuyến theo 3 bước đơn giản, minh bạch & chuẩn đại học số',
                        'Complete online assessments in 3 simple, transparent, digital-university steps'
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {/* 3-Step Illustrated Box (Signature iu.cmcu.edu.vn Pattern) */}
              <div className="rounded-2xl bg-[#F4F8FF] dark:bg-[#0E1E38] border border-[#DCEBFF] dark:border-[#1B355B] p-4 sm:p-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 relative">
                  {loginSteps.map((step, idx) => (
                    <div key={step.num} className="flex flex-col items-center text-center relative">
                      <div className="flex items-center gap-2 mb-2.5">
                        <span className="w-6 h-6 rounded-full bg-[#1542B2] dark:bg-[#009FE3] text-white font-extrabold text-xs flex items-center justify-center shadow-sm">
                          {step.num}
                        </span>
                        <StepGraphic num={step.num} />
                      </div>
                      <div className="text-xs font-extrabold uppercase tracking-wide text-[#123A97] dark:text-[#7CD4FF]">
                        {step.title}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed max-w-[180px]">
                        {step.desc}
                      </p>
                      {idx < loginSteps.length - 1 && (
                        <span
                          aria-hidden="true"
                          className="hidden sm:block absolute top-4 -right-3 text-slate-300 dark:text-slate-600 font-mono text-sm select-none"
                        >
                          &rarr;
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* Signature iu.cmcu.edu.vn Vibrant Orange Action Button */}
                <div className="mt-4 pt-4 border-t border-[#DCEBFF] dark:border-[#1B355B] flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMapOpen(true)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#F97316] to-[#FB923C] hover:from-[#EA580C] hover:to-[#F97316] text-white font-extrabold text-xs sm:text-sm uppercase tracking-wide shadow-md shadow-orange-500/25 transition-all hover:-translate-y-0.5 active:scale-[0.98]"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                    </svg>
                    <span>{tr('Bản đồ 5 cơ sở & Hỗ trợ CMCU', '5-Campus Map & CMCU Support')} &rarr;</span>
                  </button>
                  <Link
                    to="/register"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-[#13284A] border border-[#CBE6FF] dark:border-[#244675] text-[#0055B8] dark:text-[#7CD4FF] hover:bg-[#EBF5FF] dark:hover:bg-[#1A3560] font-bold text-xs sm:text-sm transition-colors whitespace-nowrap"
                  >
                    {tr('Đăng ký SV mới', 'Student Sign Up')}
                  </Link>
                </div>
              </div>
            </div>

            {/* Live CMC University News & Events Bulletin (sourced from cmcu.edu.vn) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#7CD4FF]">
                  {tr('Bản tin Trường Đại học CMC', 'CMC University News Bulletin')}
                </span>
                <a
                  href="https://cmcu.edu.vn/tin-tuc-su-kien/"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] font-semibold text-[#0072CE] hover:text-[#004496] dark:text-[#7CD4FF] dark:hover:text-white transition-colors"
                >
                  {tr('Xem tất cả trên cmcu.edu.vn ↗', 'All news on cmcu.edu.vn ↗')}
                </a>
              </div>
              <CmcBannerCarousel slides={newsSlides} heightClass="h-52 sm:h-56" intervalMs={5800} />
            </div>
          </section>

          {/* RIGHT CARD (5 cols): iu.cmcu.edu.vn Floating Lock Circle Login Box */}
          <section className="order-1 lg:order-2 lg:col-span-5 relative bg-white dark:bg-[#0B1628] text-slate-900 dark:text-slate-100 rounded-2xl px-5 sm:px-7 pt-10 pb-6 shadow-2xl shadow-[#031033]/45 border border-white/60 dark:border-[#1E3A63] flex flex-col justify-between mt-4 lg:mt-0">
            {/* Floating Circular Lock Emblem straddling top edge (Signature iu.cmcu.edu.vn!) */}
            <div className="absolute -top-7 left-1/2 -translate-x-1/2 w-14 h-14 rounded-full bg-white dark:bg-[#0F2342] border-4 border-[#0B3595] dark:border-[#1B3E78] shadow-xl flex items-center justify-center text-[#123A97] dark:text-[#56C8FF]">
              <FestiveSantaHat className="-top-3.5 -left-2.5 w-7 h-7 -rotate-12" />
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
              </svg>
            </div>

            <div>
              <div className="text-center mb-5">
                <h2 className="text-xl font-extrabold uppercase tracking-tight text-[#123A97] dark:text-slate-50">
                  {tr('Đăng nhập', 'Sign In')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {tr(
                    'Sử dụng tài khoản Giảng viên hoặc Sinh viên do nhà trường cấp',
                    'Use your university-issued Lecturer or Student account'
                  )}
                </p>
              </div>

              {sessionNotice && (
                <div role="alert" className="mb-4 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-amber-800 dark:text-amber-200 text-xs leading-relaxed">
                  {sessionNotice}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label className="label">{tr('Tài khoản hoặc Email', 'Account or Email')}</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
                      </svg>
                    </span>
                    <input
                      name="email"
                      type="email"
                      value={form.email}
                      onChange={handleChange}
                      className="input pl-10 py-2.5"
                      placeholder={tr('Nhập tài khoản hoặc email (VD: teacher@test.com)', 'Enter account or email (e.g., teacher@test.com)')}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="label">{tr('Mật khẩu', 'Password')}</label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                      </svg>
                    </span>
                    <input
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      value={form.password}
                      onChange={handleChange}
                      className="input pl-10 pr-10 py-2.5"
                      placeholder={tr('Nhập mật khẩu', 'Enter your password')}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? tr('Ẩn mật khẩu', 'Hide password') : tr('Hiện mật khẩu', 'Show password')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showPassword ? (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-rose-700 dark:text-rose-300 text-xs">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#123A97] via-[#0055B8] to-[#0077C8] hover:from-[#0D2E7A] hover:to-[#005FA3] text-white font-extrabold text-sm uppercase tracking-wider shadow-lg shadow-[#0055B8]/30 transition-all active:scale-[0.98] disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {loading ? <Spinner size="sm" /> : null}
                  <span>{loading ? tr('Đang xác thực...', 'Signing in...') : tr('Đăng nhập', 'Sign In')}</span>
                </button>

                <div className="flex items-center justify-between pt-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(form.email || '');
                      setForgotStep(1);
                      setForgotError('');
                      setForgotSuccess('');
                      setForgotOpen(true);
                    }}
                    className="font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
                  >
                    {tr('Quên mật khẩu? (OTP Email)', 'Forgot password? (Email OTP)')}
                  </button>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    {tr('Phiên bảo mật HttpOnly', 'HttpOnly session')}
                  </span>
                </div>
              </form>

              {ssoProviders.length > 0 && (
                <div className="mt-3.5 space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="h-px flex-1 bg-slate-200 dark:bg-[#1B3154]" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {tr('Hoặc đăng nhập SSO Trường', 'Or University SSO')}
                    </span>
                    <div className="h-px flex-1 bg-slate-200 dark:bg-[#1B3154]" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ssoProviders.map((prov) => (
                      <a
                        key={prov.id}
                        href={`${API_BASE_URL}/auth/sso/${prov.id}/login`}
                        className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#24436F] bg-slate-50 dark:bg-[#0E1E38] hover:bg-[#EBF5FF] dark:hover:bg-[#132B52] text-xs font-bold text-slate-700 dark:text-slate-100 transition-colors"
                      >
                        <span>{prov.id === 'google' ? 'G' : '⊞'}</span>
                        <span>{prov.name}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Divider */}
              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-[#1B3154]" />
                <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  {tr('tài khoản demo trải nghiệm nhanh', 'quick-fill demo accounts')}
                </span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-[#1B3154]" />
              </div>

              {/* Demo Quick Fill Grid */}
              <div className="space-y-2">
                {showMoreAccounts && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1.5 bg-slate-100/90 dark:bg-[#0B172C] p-1 rounded-xl border border-slate-200/80 dark:border-[#1B3154]">
                      {[
                        { id: 'all', label: tr('Tất cả (31)', 'All (31)') },
                        { id: 'teacher', label: tr('Giảng viên (8)', 'Lecturers (8)') },
                        { id: 'student', label: tr('Sinh viên (23)', 'Students (23)') },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setDemoRoleFilter(tab.id)}
                          className={`flex-1 py-1 px-2 rounded-lg text-[11px] font-bold transition-all ${
                            demoRoleFilter === tab.id
                              ? 'bg-white dark:bg-[#132B52] text-[#0055B8] dark:text-[#7CD4FF] shadow-sm'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="search"
                      value={demoSearch}
                      onChange={(e) => setDemoSearch(e.target.value)}
                      placeholder={tr('Lọc nhanh theo tên, mã GV/SV hoặc kịch bản (VD: sạch, listening, phúc khảo)...', 'Quick-filter by name, ID, or scenario (e.g. clean, listening, appeal)...')}
                      className="w-full px-2.5 py-1.5 rounded-lg text-[11px] bg-slate-50 dark:bg-[#0B172C] border border-slate-200/90 dark:border-[#1B3154] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#009FE3]"
                    />
                  </div>
                )}

                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${
                    showMoreAccounts ? 'max-h-72 overflow-y-auto pr-1' : ''
                  }`}
                >
                  {visibleDemoAccounts.map((acc) => {
                    const isSelected = form.email === acc.email;
                    return (
                      <button
                        key={acc.email}
                        type="button"
                        onClick={() => fillDemo(acc)}
                        title={`${acc.label} (${acc.email}) — ${acc.hint}`}
                        className={`text-left px-2.5 py-2 rounded-xl border transition-all flex items-center gap-2 ${
                          isSelected
                            ? 'bg-[#EBF5FF] dark:bg-[#102B54] border-[#009FE3] ring-1 ring-[#009FE3]/40'
                            : 'bg-slate-50/90 dark:bg-[#0E1E38] border-slate-200/80 dark:border-[#1B3154] hover:border-[#7CC9FF] dark:hover:border-[#009FE3]'
                        }`}
                      >
                        <img
                          src={acc.avatar}
                          alt={acc.label}
                          className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-[#25426E] flex-shrink-0 bg-white"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate">
                              {acc.label}
                            </span>
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full whitespace-nowrap flex-shrink-0 ${
                                acc.isTeacher
                                  ? 'bg-[#0055B8]/12 text-[#0055B8] dark:bg-[#009FE3]/25 dark:text-[#7CD4FF]'
                                  : 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                              }`}
                            >
                              {acc.badge}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {acc.hint}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreAccounts((v) => !v);
                    if (showMoreAccounts) setDemoSearch('');
                  }}
                  className="w-full py-1.5 text-[11px] font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
                >
                  {showMoreAccounts
                    ? tr('Thu gọn danh sách demo ▲', 'Hide extra demo accounts ▲')
                    : tr('Xem đủ 31 tài khoản demo (8 GV · 23 SV) ▼', 'Show all 31 demo accounts (8 Lec · 23 Stu) ▼')}
                </button>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-[#182A46] text-center text-xs text-slate-500 dark:text-slate-400">
              {tr('Chưa có tài khoản sinh viên?', 'New student without an account?')}{' '}
              <Link to="/register" className="font-bold text-[#0055B8] dark:text-[#56C8FF] hover:underline">
                {tr('Đăng ký ngay', 'Register now')}
              </Link>
            </div>
          </section>
        </div>

        {/* iu.cmcu.edu.vn Bottom Glassmorphic 4-Column Trust Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-3.5 sm:p-4">
          {trustDetails.map((item) => (
            <div key={item.icon} className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-[#7CD4FF] flex-shrink-0">
                <TrustIcon type={item.icon} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-white leading-tight">{item.title}</div>
                <p className="text-[11px] text-sky-100/75 leading-snug mt-0.5">{item.desc}</p>
              </div>
            </div>
          ))}
        </section>
      </div>

      {/* cmcu.edu.vn Bright Blue 5-Star Student Quote Slider + Full 2-Tier Constellation Footer */}
      <div className="relative z-10">
        <CmcTestimonialSlider />
        <CmcUniversityFooter />
      </div>

      <CmcCampusMapModal open={mapOpen} onClose={() => setMapOpen(false)} />

      {forgotOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B1628] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-[#1E3A63] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#182A46]">
              <div>
                <h3 className="text-base font-extrabold text-[#123A97] dark:text-[#7CD4FF]">
                  {tr('Khôi phục mật khẩu bằng mã OTP', 'Reset Password via Email OTP')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {forgotStep === 1
                    ? tr('Bước 1/2: Nhập email tài khoản đã đăng ký', 'Step 1/2: Enter your registered email')
                    : tr('Bước 2/2: Nhập mã OTP 6 số và mật khẩu mới', 'Step 2/2: Enter 6-digit OTP and new password')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none"
              >
                &times;
              </button>
            </div>

            {forgotStep === 1 ? (
              <form onSubmit={handleRequestOTP} className="p-5 space-y-4">
                <div>
                  <label className="label">{tr('Email tài khoản *', 'Account Email *')}</label>
                  <input
                    type="email"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="student@test.com"
                    className="input"
                    required
                  />
                </div>
                {forgotError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 p-2.5 rounded-lg border border-rose-200 dark:border-rose-800">
                    {forgotError}
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setForgotOpen(false)} className="btn-secondary text-xs">
                    {tr('Hủy', 'Cancel')}
                  </button>
                  <button type="submit" disabled={forgotLoading} className="btn-primary text-xs">
                    {forgotLoading ? tr('Đang gửi...', 'Sending...') : tr('Gửi mã OTP →', 'Send OTP →')}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleConfirmReset} className="p-5 space-y-3.5">
                {forgotSuccess && (
                  <p className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
                    {forgotSuccess}
                  </p>
                )}
                <div>
                  <label className="label">{tr('Mã OTP 6 chữ số *', '6-Digit OTP Code *')}</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={forgotCode}
                    onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="input font-mono tracking-[0.35em] text-center text-base font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="label">{tr('Mật khẩu mới (tối thiểu 6 ký tự) *', 'New Password (min 6 chars) *')}</label>
                  <input
                    type="password"
                    minLength={6}
                    value={forgotNewPwd}
                    onChange={(e) => setForgotNewPwd(e.target.value)}
                    placeholder="••••••••"
                    className="input"
                    required
                  />
                </div>
                {forgotError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 p-2.5 rounded-lg border border-rose-200 dark:border-rose-800">
                    {forgotError}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setForgotStep(1)}
                    className="text-xs font-semibold text-slate-500 hover:underline"
                  >
                    &larr; {tr('Đổi email', 'Change email')}
                  </button>
                  <button type="submit" disabled={forgotLoading} className="btn-primary text-xs">
                    {forgotLoading ? tr('Đang xác nhận...', 'Verifying...') : tr('Xác nhận đổi mật khẩu', 'Confirm Reset')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
