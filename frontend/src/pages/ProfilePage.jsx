import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import { AUTH_NOTICE_KEY } from '../api/axios';
import {
  profileAPI,
  classroomAPI,
  teacherAPI,
  studentAPI,
  fetchAllPages,
} from '../api/endpoints';
import { CmcLogoMark, CmcAmbientEffects, CmcBannerPattern } from '../components/CmcBrand';
import { getCmcProfileCovers } from '../utils/classTheme';

const PROFILE_COVER_STORAGE_KEY = 'cuni_profile_cover_id';
const PROFILE_COVER_V2_PREFIX = 'cuni_profile_cover_v2_';

function getCoverStorageKey(userId) {
  return `${PROFILE_COVER_V2_PREFIX}${userId || 'default'}`;
}

function readSavedCoverConfig(userId) {
  const defaultCovers = getCmcProfileCovers();
  try {
    const raw = localStorage.getItem(getCoverStorageKey(userId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.mode === 'custom' && typeof parsed.customUrl === 'string' && parsed.customUrl.trim()) {
        return {
          mode: 'custom',
          presetId: defaultCovers[0].id,
          customUrl: parsed.customUrl.trim(),
        };
      }
      if (parsed?.presetId && defaultCovers.some((c) => c.id === parsed.presetId)) {
        return {
          mode: 'preset',
          presetId: parsed.presetId,
          customUrl: typeof parsed.customUrl === 'string' ? parsed.customUrl : '',
        };
      }
    }
    const legacy = localStorage.getItem(PROFILE_COVER_STORAGE_KEY);
    if (legacy && defaultCovers.some((c) => c.id === legacy)) {
      return { mode: 'preset', presetId: legacy, customUrl: '' };
    }
  } catch {
    // Ignore storage errors
  }
  return { mode: 'preset', presetId: defaultCovers[0].id, customUrl: '' };
}

function saveCoverConfig(userId, config) {
  localStorage.setItem(getCoverStorageKey(userId), JSON.stringify(config));
  if (config.mode === 'preset') {
    localStorage.setItem(PROFILE_COVER_STORAGE_KEY, config.presetId);
  }
}

function compressCoverImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('READ_ERROR'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('DECODE_ERROR'));
      img.onload = () => {
        const maxW = 1280;
        const maxH = 480;
        const scale = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Center-crops and compresses any uploaded avatar image (up to 8MB) into a crisp 320x320 JPEG (~25-65KB).
function compressAvatarImageToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('READ_ERROR'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('DECODE_ERROR'));
      img.onload = () => {
        const size = 320;
        const minSide = Math.min(img.width, img.height);
        const sx = Math.max(0, Math.round((img.width - minSide) / 2));
        const sy = Math.max(0, Math.round((img.height - minSide) / 2));
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function getDeviceSummary() {
  if (typeof navigator === 'undefined') return 'Web Browser';
  const ua = navigator.userAgent || '';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  let os = 'Desktop';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS/i.test(ua)) os = 'macOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad/i.test(ua)) os = 'iOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return `${browser} · ${os}`;
}

function evaluatePasswordStrength(password) {
  if (!password) return 0;
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  return score; // 0..4
}

export default function ProfilePage() {
  const { user, updateUser, logout } = useAuth();
  const { lang, locale, tr } = useLanguage();
  const trRef = useRef(tr);
  useEffect(() => {
    trRef.current = tr;
  }, [tr]);

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const paramTab = searchParams.get('tab');
  const activeTab = paramTab === 'security' ? 'security' : 'info';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    role: '',
    department: '',
    major: '',
    cohort: '',
    student_code: '',
    bio: '',
    avatar_url: '',
    created_at: '',
  });

  const [passwordForm, setPasswordForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });

  const [avatarPreview, setAvatarPreview] = useState('');
  const [coverConfig, setCoverConfig] = useState(() => readSavedCoverConfig(user?.id));
  const [showCoverPicker, setShowCoverPicker] = useState(false);
  const [showAvatarMenu, setShowAvatarMenu] = useState(false);
  const [coverMessage, setCoverMessage] = useState('');

  const [quickStats, setQuickStats] = useState(null);

  const coverRef = useRef(null);
  const avatarMenuRef = useRef(null);
  const avatarFileInputRef = useRef(null);
  const coverFileInputRef = useRef(null);

  const profileCovers = getCmcProfileCovers(lang);
  const selectedPreset = profileCovers.find((c) => c.id === coverConfig.presetId) || profileCovers[0];
  const isCustomCover = coverConfig.mode === 'custom' && Boolean(coverConfig.customUrl);
  const activeCover = isCustomCover
    ? {
        id: 'custom',
        label: tr('Ảnh bìa tùy chỉnh', 'Custom Cover'),
        image: coverConfig.customUrl,
        position: 'object-center',
        badge: tr('Ảnh bìa cá nhân', 'Personal Cover'),
        gradient: 'from-[#00163A]/75 via-[#003F8C]/25 to-transparent',
      }
    : selectedPreset;

  const handleTabChange = (nextTab) => {
    setError('');
    setSuccess('');
    setConfirmRevoke(false);
    setSearchParams(nextTab === 'info' ? {} : { tab: nextTab }, { replace: true });
  };

  // Close avatar quick popover on outside click / Escape
  useEffect(() => {
    if (!showAvatarMenu) return undefined;
    const handleOutside = (e) => {
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(e.target)) {
        setShowAvatarMenu(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setShowAvatarMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showAvatarMenu]);

  useEffect(() => {
    let active = true;

    async function loadProfileAndStats() {
      try {
        setLoading(true);
        const { data } = await profileAPI.getProfile();
        if (!active) return;
        const u = data.user;
        setFormData({
          full_name: u.full_name || '',
          email: u.email || '',
          role: u.role || '',
          department: u.department || '',
          major: u.major || '',
          cohort: u.cohort || '',
          student_code: u.student_code || '',
          bio: u.bio || '',
          avatar_url: u.avatar_url || '',
          created_at: u.created_at || '',
        });
        setAvatarPreview(u.avatar_url || '');
        setCoverConfig(readSavedCoverConfig(u.id));
        updateUser(u);

        // Fetch compact personal overview stats in parallel (best-effort)
        try {
          if (u.role === 'teacher') {
            const [clsRes, examRes, bankRes] = await Promise.all([
              classroomAPI.list({ page: 1, page_size: 1 }),
              teacherAPI.listExams({ page: 1, page_size: 1 }),
              teacherAPI.listQuestionBank({ page: 1, page_size: 1 }),
            ]);
            if (!active) return;
            setQuickStats({
              role: 'teacher',
              classCount: clsRes.data?.pagination?.total ?? (clsRes.data?.classes?.length || 0),
              examCount: examRes.data?.pagination?.total ?? (examRes.data?.exams?.length || 0),
              bankCount: bankRes.data?.pagination?.total ?? (bankRes.data?.items?.length || 0),
            });
          } else {
            const [clsRes, attempts] = await Promise.all([
              classroomAPI.list({ page: 1, page_size: 1 }),
              fetchAllPages(studentAPI.listAttempts, 'attempts', {}, 100),
            ]);
            if (!active) return;
            const completed = attempts.filter((a) => a.status === 'completed');
            let sumRatio = 0;
            let scoredCount = 0;
            completed.forEach((a) => {
              const maxPts = a.total_points || a.max_score || 10;
              if (maxPts > 0 && typeof a.score === 'number') {
                sumRatio += (a.score / maxPts) * 10;
                scoredCount += 1;
              }
            });
            const avg10 = scoredCount > 0 ? sumRatio / scoredCount : null;
            setQuickStats({
              role: 'student',
              classCount: clsRes.data?.pagination?.total ?? (clsRes.data?.classes?.length || 0),
              completedCount: completed.length,
              avg10,
            });
          }
        } catch {
          // Non-critical stats
        }
      } catch (err) {
        if (!active) return;
        setError(
          err.response?.data?.error ||
            trRef.current('Không thể tải thông tin hồ sơ', 'Failed to load profile information')
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    loadProfileAndStats();
    return () => {
      active = false;
    };
  }, [updateUser]);

  const persistCover = (nextConfig, feedbackText = '') => {
    setCoverConfig(nextConfig);
    setError('');
    try {
      saveCoverConfig(user?.id, nextConfig);
      if (feedbackText) setCoverMessage(feedbackText);
    } catch {
      setError(
        tr(
          'Bộ nhớ trình duyệt đã đầy, không thể lưu ảnh bìa tùy chỉnh. Vui lòng chọn ảnh nhẹ hơn.',
          'Browser storage quota exceeded. Please choose a smaller cover image.'
        )
      );
    }
  };

  const handleSelectCover = (id) => {
    setCoverMessage('');
    persistCover({ ...coverConfig, mode: 'preset', presetId: id });
  };

  const handleCoverFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError(
        tr(
          'Vui lòng chọn tệp ảnh bìa hợp lệ (PNG, JPG, WebP)',
          'Please select a valid cover image file (PNG, JPG, WebP)'
        )
      );
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setError(tr('Dung lượng ảnh bìa tải lên tối đa là 8MB', 'Maximum uploaded cover image size is 8MB'));
      return;
    }

    try {
      const compressedDataUrl = await compressCoverImageToDataUrl(file);
      persistCover(
        { mode: 'custom', presetId: coverConfig.presetId, customUrl: compressedDataUrl },
        tr('Đã áp dụng ảnh bìa từ máy tính của bạn', 'Custom cover image uploaded and applied')
      );
    } catch {
      setError(tr('Không thể xử lý tệp ảnh bìa đã chọn', 'Could not process the selected cover image'));
    }
  };

  const handleResetCover = () => {
    const defaultId = profileCovers[0].id;
    persistCover(
      { mode: 'preset', presetId: defaultId, customUrl: '' },
      tr('Đã đặt lại ảnh bìa mặc định của hệ thống', 'Reset to default system cover')
    );
  };

  const saveAvatarValue = async (nextAvatarUrl, successMsg) => {
    setError('');
    setSuccess('');
    try {
      setSavingAvatar(true);
      const { data } = await profileAPI.updateProfile({
        full_name: formData.full_name.trim() || user?.full_name || 'User',
        department: formData.department.trim(),
        major: formData.major.trim(),
        cohort: formData.cohort.trim(),
        student_code: formData.student_code.trim(),
        bio: formData.bio.trim(),
        avatar_url: nextAvatarUrl,
      });
      setFormData((prev) => ({ ...prev, avatar_url: nextAvatarUrl }));
      setAvatarPreview(nextAvatarUrl);
      if (data.user) {
        updateUser({ ...user, ...data.user });
      }
      setSuccess(successMsg);
    } catch (err) {
      setError(err.response?.data?.error || tr('Cập nhật ảnh đại diện thất bại', 'Failed to update avatar'));
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleAvatarFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowAvatarMenu(false);
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError(
        tr(
          'Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WebP)',
          'Please select a valid image file (PNG, JPG, WebP)'
        )
      );
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setError(tr('Dung lượng ảnh tối đa là 8MB', 'Maximum image file size is 8MB'));
      return;
    }

    try {
      const compressedAvatar = await compressAvatarImageToDataUrl(file);
      await saveAvatarValue(
        compressedAvatar,
        tr('Đã cập nhật ảnh đại diện từ máy tính', 'Profile photo updated from device')
      );
    } catch {
      setError(tr('Không thể xử lý tệp ảnh đã chọn', 'Could not process the selected image'));
    }
  };

  const handleRemoveAvatar = async () => {
    setShowAvatarMenu(false);
    await saveAvatarValue('', tr('Đã gỡ ảnh đại diện', 'Profile photo removed'));
  };

  const handleCoverMouseMove = (e) => {
    const el = coverRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!formData.full_name.trim()) {
      setError(tr('Họ và tên không được để trống', 'Full name cannot be empty'));
      return;
    }

    try {
      setSaving(true);
      const { data } = await profileAPI.updateProfile({
        full_name: formData.full_name.trim(),
        department: formData.department.trim(),
        major: formData.major.trim(),
        cohort: formData.cohort.trim(),
        student_code: formData.student_code.trim(),
        bio: formData.bio.trim(),
        avatar_url: formData.avatar_url,
      });
      if (data.user) {
        updateUser({ ...user, ...data.user });
      }
      setSuccess(tr('Đã lưu thông tin hồ sơ thành công', 'Profile information saved successfully'));
    } catch (err) {
      setError(err.response?.data?.error || tr('Cập nhật hồ sơ thất bại', 'Failed to update profile'));
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!passwordForm.current_password) {
      setError(tr('Vui lòng nhập mật khẩu hiện tại để xác thực', 'Please enter your current password to verify'));
      return;
    }
    if (passwordForm.new_password.length < 6) {
      setError(tr('Mật khẩu mới phải có tối thiểu 6 ký tự', 'New password must be at least 6 characters'));
      return;
    }
    if (new TextEncoder().encode(passwordForm.new_password).length > 72) {
      setError(tr('Mật khẩu mới không được vượt quá 72 byte', 'New password cannot exceed 72 bytes'));
      return;
    }
    if (passwordForm.new_password !== passwordForm.confirm_password) {
      setError(tr('Xác nhận mật khẩu mới không khớp', 'Password confirmation does not match'));
      return;
    }
    if (passwordForm.current_password === passwordForm.new_password) {
      setError(tr('Mật khẩu mới phải khác mật khẩu hiện tại', 'New password must be different from your current password'));
      return;
    }

    try {
      setSavingPassword(true);
      await profileAPI.updateProfile({
        current_password: passwordForm.current_password,
        password: passwordForm.new_password,
      });
      try {
        sessionStorage.setItem(
          AUTH_NOTICE_KEY,
          tr(
            'Đổi mật khẩu thành công. Toàn bộ phiên đăng nhập cũ đã bị thu hồi — vui lòng đăng nhập lại bằng mật khẩu mới.',
            'Password changed successfully. All previous sessions have been revoked — please sign in again with your new password.'
          )
        );
      } catch {
        // Ignore storage errors
      }
      logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || tr('Đổi mật khẩu thất bại', 'Failed to change password'));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeAllSessions = async () => {
    setError('');
    setSuccess('');
    try {
      setRevokingSessions(true);
      await profileAPI.revokeSessions();
      try {
        sessionStorage.setItem(
          AUTH_NOTICE_KEY,
          tr(
            'Đã đăng xuất tài khoản khỏi toàn bộ thiết bị. Vui lòng đăng nhập lại để bắt đầu phiên làm việc an toàn mới.',
            'Your account has been signed out from all devices. Please sign in again to start a fresh secure session.'
          )
        );
      } catch {
        // Ignore storage errors
      }
      logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể thu hồi phiên đăng nhập', 'Failed to sign out all devices'));
    } finally {
      setRevokingSessions(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-slate-500 text-sm">
        {tr('Đang tải thông tin hồ sơ...', 'Loading profile...')}
      </div>
    );
  }

  const initial = (formData.full_name || 'U').charAt(0).toUpperCase();
  const pwdStrength = evaluatePasswordStrength(passwordForm.new_password);
  const strengthLabels = [
    '',
    tr('Yếu', 'Weak'),
    tr('Trung bình', 'Fair'),
    tr('Khá mạnh', 'Good'),
    tr('Rất mạnh', 'Strong'),
  ];
  const strengthColors = ['', 'bg-rose-500', 'bg-amber-500', 'bg-sky-500', 'bg-emerald-500'];
  const joinedLabel = formData.created_at
    ? new Date(formData.created_at).toLocaleDateString(locale, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '--';

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Hidden native File Explorer pickers (Facebook-style 1-click upload) */}
      <input
        ref={avatarFileInputRef}
        type="file"
        accept="image/png, image/jpeg, image/webp"
        onChange={handleAvatarFileChange}
        className="hidden"
      />
      <input
        ref={coverFileInputRef}
        type="file"
        accept="image/png, image/jpeg, image/webp"
        onChange={handleCoverFileChange}
        className="hidden"
      />

      {/* Profile Header Card: Living Cover Banner + Identity Row */}
      <div className="rounded-2xl bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] shadow-md shadow-[#0055B8]/[0.06] animate-fade-in">
        <div
          ref={coverRef}
          onMouseMove={handleCoverMouseMove}
          className={`group relative h-44 sm:h-52 overflow-hidden rounded-t-2xl ${
            activeCover.image
              ? 'bg-[#001A4D]'
              : `bg-gradient-to-br ${activeCover.gradient} animate-cmc-gradient`
          }`}
        >
          {activeCover.image ? (
            <>
              <img
                key={activeCover.id}
                src={activeCover.image}
                alt={activeCover.label}
                className={`w-full h-full object-cover ${activeCover.position} transition-opacity duration-500`}
              />
              <div className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${activeCover.gradient}`} />
              <CmcAmbientEffects showShimmer dense />
            </>
          ) : (
            <CmcBannerPattern showWatermark animated />
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 cmc-spotlight-layer opacity-0 group-hover:opacity-100 transition-opacity duration-500"
          />

          <div className="absolute bottom-3 right-4 z-10 flex items-center gap-2">
            {isCustomCover && (
              <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/90 text-white shadow">
                {tr('Ảnh bìa cá nhân', 'Custom Cover')}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setShowCoverPicker((prev) => !prev);
                setShowAvatarMenu(false);
                setCoverMessage('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 hover:bg-white text-[#002B5C] dark:bg-[#0B1628]/90 dark:hover:bg-[#0B1628] dark:text-sky-100 border border-white/40 dark:border-sky-300/30 text-[11px] font-bold shadow-md transition-all"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z" />
              </svg>
              <span>{showCoverPicker ? tr('Đóng chọn bìa', 'Close Cover') : tr('Đổi ảnh bìa', 'Change Cover')}</span>
            </button>
          </div>
        </div>

        {/* Identity Row with Facebook-style Direct Avatar Picker Popover */}
        <div className="px-6 pt-3.5 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-20 bg-white dark:bg-[#0B1628] rounded-b-2xl">
          <div className="flex items-start sm:items-center gap-4">
            <div ref={avatarMenuRef} className="-mt-12 sm:-mt-14 flex-shrink-0 relative">
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt={formData.full_name}
                  className={`w-20 h-20 rounded-2xl object-cover border-4 border-white dark:border-[#0B1628] shadow-lg bg-white transition-opacity ${
                    savingAvatar ? 'opacity-60' : ''
                  }`}
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#0055B8] to-[#009FE3] text-white flex items-center justify-center font-extrabold text-2xl border-4 border-white dark:border-[#0B1628] shadow-lg">
                  {initial}
                </div>
              )}

              <button
                type="button"
                disabled={savingAvatar}
                onClick={() => {
                  if (!avatarPreview) {
                    avatarFileInputRef.current?.click();
                  } else {
                    setShowAvatarMenu((prev) => !prev);
                  }
                }}
                title={tr('Đổi ảnh đại diện', 'Change profile photo')}
                aria-label={tr('Đổi ảnh đại diện', 'Change profile photo')}
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full flex items-center justify-center border-2 border-white dark:border-[#0B1628] shadow-md bg-[#0082C8] hover:bg-[#0055B8] text-white transition-all disabled:opacity-50"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z" />
                </svg>
              </button>

              {showAvatarMenu && (
                <div className="absolute left-0 top-full mt-2 w-52 rounded-xl bg-white dark:bg-[#0D1C36] border border-slate-200 dark:border-[#233E68] shadow-xl py-1.5 z-40">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAvatarMenu(false);
                      avatarFileInputRef.current?.click();
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-[#EBF5FF] dark:hover:bg-[#163059] flex items-center gap-2 transition-colors"
                  >
                    <svg className="w-4 h-4 text-[#0055B8] dark:text-[#56C8FF]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                    </svg>
                    <span>{tr('Tải ảnh từ máy tính', 'Upload from computer')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    className="w-full px-3.5 py-2 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                    </svg>
                    <span>{tr('Gỡ ảnh đại diện', 'Remove photo')}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-50 leading-tight truncate">
                  {formData.full_name || tr('Hồ sơ cá nhân', 'Personal Profile')}
                </h1>
                {savingAvatar && (
                  <span className="text-[11px] font-semibold text-[#0055B8] dark:text-[#56C8FF]">
                    {tr('Đang lưu ảnh...', 'Saving photo...')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap mt-1">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50">
                  {formData.role === 'teacher' ? tr('Giảng viên CMC', 'CMC Lecturer') : tr('Sinh viên CMC', 'CMC Student')}
                </span>
                {formData.student_code && (
                  <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {formData.student_code}
                  </span>
                )}
                {formData.cohort && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                    {formData.cohort}
                  </span>
                )}
                {formData.department && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    · {formData.department}
                  </span>
                )}
                {formData.major && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    · {formData.major}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="hidden sm:block flex-shrink-0">
            <CmcLogoMark size="sm" />
          </div>
        </div>

        {/* Cover Gallery Drawer (No URL input — only CMC presets + direct computer upload) */}
        {showCoverPicker && (
          <div className="px-6 py-4 bg-slate-50/95 dark:bg-[#081224] border-t border-slate-200 dark:border-[#182A46] rounded-b-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF]">
                  {tr('Chọn ảnh bìa hồ sơ', 'Choose Profile Cover')}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    'Chọn mẫu ảnh bìa Trường Đại học CMC hoặc tải ảnh từ máy tính của bạn.',
                    'Pick a CMC University preset cover or upload a banner from your computer.'
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => coverFileInputRef.current?.click()}
                  className="btn-primary btn-sm inline-flex items-center gap-1.5"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                  </svg>
                  <span>{tr('Tải ảnh từ máy tính', 'Upload from computer')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetCover}
                  className="btn-secondary btn-sm"
                >
                  {tr('Mặc định', 'Reset')}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {profileCovers.map((cover) => {
                const isActive = !isCustomCover && cover.id === selectedPreset.id;
                return (
                  <button
                    key={cover.id}
                    type="button"
                    onClick={() => handleSelectCover(cover.id)}
                    className={`group/item relative h-20 rounded-xl overflow-hidden text-left border-2 transition-all ${
                      isActive
                        ? 'border-[#009FE3] ring-2 ring-[#009FE3]/35 shadow-md'
                        : 'border-slate-200 dark:border-slate-700 hover:border-[#009FE3]/60'
                    }`}
                  >
                    {cover.image ? (
                      <img
                        src={cover.image}
                        alt={cover.label}
                        className={`w-full h-full object-cover ${cover.position} group-hover/item:scale-105 transition-transform duration-300`}
                      />
                    ) : (
                      <div className={`w-full h-full bg-gradient-to-br ${cover.gradient}`} />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#00163A]/85 via-[#00163A]/20 to-transparent" />
                    <span className="absolute bottom-1.5 left-2 right-2 text-[11px] font-bold text-white truncate">
                      {cover.label}
                    </span>
                    {isActive && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#009FE3] text-white flex items-center justify-center shadow">
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                        </svg>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {coverMessage && (
              <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                {coverMessage}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Quick Personal Overview Strip */}
      {quickStats && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {quickStats.role === 'teacher' ? (
            <>
              <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] px-4 py-3 shadow-sm">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tr('Lớp phụ trách', 'Classes Managed')}
                </p>
                <p className="text-xl font-extrabold text-[#0055B8] dark:text-[#56C8FF] mt-0.5 tabular-nums">
                  {quickStats.classCount}
                </p>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] px-4 py-3 shadow-sm">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tr('Đề thi đã tạo', 'Exams Created')}
                </p>
                <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {quickStats.examCount}
                </p>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] px-4 py-3 shadow-sm">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tr('Kho câu hỏi', 'Question Bank')}
                </p>
                <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                  {quickStats.bankCount}
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] px-4 py-3 shadow-sm">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tr('Lớp học phần', 'Enrolled Classes')}
                </p>
                <p className="text-xl font-extrabold text-[#0055B8] dark:text-[#56C8FF] mt-0.5 tabular-nums">
                  {quickStats.classCount}
                </p>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] px-4 py-3 shadow-sm">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tr('Bài thi đã nộp', 'Completed Exams')}
                </p>
                <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {quickStats.completedCount}
                </p>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] px-4 py-3 shadow-sm">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tr('Điểm TB (Hệ 10)', 'Avg Score (/10)')}
                </p>
                <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                  {quickStats.avg10 !== null ? quickStats.avg10.toFixed(2) : '--'}
                </p>
              </div>
            </>
          )}
        </div>
      )}

      {/* 2-Tab Clean Settings Navigation */}
      <div
        role="tablist"
        aria-label={tr('Cài đặt hồ sơ', 'Profile settings')}
        className="flex items-center gap-1.5 p-1.5 rounded-xl bg-slate-100 dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] overflow-x-auto"
      >
        {[
          { id: 'info', label: tr('Thông tin cá nhân', 'Personal Info') },
          { id: 'security', label: tr('Bảo mật tài khoản', 'Account Security') },
        ].map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => handleTabChange(tab.id)}
              className={`flex-1 min-w-fit px-4 py-2 rounded-lg text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                isSelected
                  ? 'bg-white dark:bg-[#13294B] text-[#0055B8] dark:text-[#7CC9FF] shadow-sm border border-slate-200/80 dark:border-[#244577]'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Global feedback banners */}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-700 dark:text-rose-200 text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200 text-sm">
          {success}
        </div>
      )}

      {/* TAB 1: PERSONAL INFORMATION */}
      {activeTab === 'info' && (
        <form onSubmit={handleProfileSubmit} className="card space-y-6">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3.5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {tr('Thông tin hồ sơ cá nhân', 'Personal Profile Information')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                'Thông tin này được hiển thị trong Danh bạ trường, Lớp học phần và bảng điểm khảo thí.',
                'This information appears in the University Directory, Course Classes, and exam scoreboards.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="label flex items-center justify-between">
                <span>{tr('Email tài khoản', 'Account Email')}</span>
                <span className="text-[10px] font-semibold normal-case tracking-normal text-slate-400">
                  {tr('Chỉ đọc', 'Read-only')}
                </span>
              </label>
              <input
                type="email"
                value={formData.email}
                disabled
                className="input bg-slate-100 text-slate-500 cursor-not-allowed dark:bg-slate-900/50 dark:text-slate-400"
              />
            </div>

            <div>
              <label className="label flex items-center justify-between">
                <span>{tr('Vai trò hệ thống', 'System Role')}</span>
                <span className="text-[10px] font-semibold normal-case tracking-normal text-slate-400">
                  {tr('Chỉ đọc', 'Read-only')}
                </span>
              </label>
              <input
                type="text"
                value={formData.role === 'teacher' ? tr('Giảng viên', 'Lecturer') : tr('Sinh viên', 'Student')}
                disabled
                className="input bg-slate-100 text-slate-500 cursor-not-allowed font-medium dark:bg-slate-900/50 dark:text-slate-400"
              />
            </div>

            <div>
              <label className="label">
                {tr('Họ và tên', 'Full Name')} <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={formData.full_name}
                onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
                className="input"
                required
              />
            </div>

            <div>
              <label className="label flex items-center justify-between gap-2">
                <span>{formData.role === 'teacher' ? tr('Mã Giảng viên', 'Lecturer ID') : tr('Mã Sinh viên', 'Student ID')}</span>
                {!user?.is_admin && Boolean((user?.student_code || '').trim()) && (
                  <span className="text-[10px] font-semibold text-slate-400">
                    {tr('Đã cố định', 'Locked')}
                  </span>
                )}
              </label>
              <input
                type="text"
                value={formData.student_code}
                disabled={!user?.is_admin && Boolean((user?.student_code || '').trim())}
                onChange={(e) => setFormData({ ...formData, student_code: e.target.value })}
                placeholder={formData.role === 'teacher' ? tr('VD: GV001', 'e.g. GV001') : tr('VD: SV2026001', 'e.g. SV2026001')}
                className="input font-mono disabled:opacity-70 disabled:cursor-not-allowed"
              />
            </div>

            <div>
              <label className="label flex items-center justify-between gap-2">
                <span>{tr('Khoa / Đơn vị', 'Faculty / School')}</span>
                {formData.role === 'teacher' && !user?.is_admin && Boolean((user?.department || '').trim()) && (
                  <span className="text-[10px] font-semibold text-slate-400">
                    {tr('Cố định theo Khoa', 'Faculty-locked')}
                  </span>
                )}
              </label>
              <input
                type="text"
                value={formData.department}
                disabled={formData.role === 'teacher' && !user?.is_admin && Boolean((user?.department || '').trim())}
                onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                placeholder={tr('VD: Khoa Công nghệ thông tin', 'e.g. Faculty of Information Technology')}
                className="input disabled:opacity-70 disabled:cursor-not-allowed"
              />
            </div>

            <div>
              <label className="label">
                {formData.role === 'teacher' ? tr('Bộ môn chuyên môn', 'Academic Division') : tr('Chuyên ngành', 'Major')}
              </label>
              <input
                type="text"
                value={formData.major}
                onChange={(e) => setFormData({ ...formData, major: e.target.value })}
                placeholder={
                  formData.role === 'teacher'
                    ? tr('VD: Bộ môn An toàn thông tin (CyberSec)', 'e.g. Cybersecurity Division')
                    : tr('VD: An toàn thông tin (CyberSec), DS, ICT...', 'e.g. Cybersecurity, Data Science, ICT...')
                }
                className="input"
              />
            </div>

            {formData.role !== 'teacher' && (
              <div>
                <label className="label">{tr('Niên khóa', 'Cohort / Intake')}</label>
                <input
                  type="text"
                  maxLength={50}
                  value={formData.cohort}
                  onChange={(e) => setFormData({ ...formData, cohort: e.target.value.toUpperCase() })}
                  placeholder={tr('VD: K68, K69, K70...', 'e.g. K68, K69, K70...')}
                  className="input font-mono"
                />
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="label">{tr('Giới thiệu bản thân (Bio)', 'About / Bio')}</label>
              <textarea
                rows={3}
                value={formData.bio}
                onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                placeholder={tr('Chia sẻ đôi nét về chuyên ngành, sở thích học tập của bạn...', 'Share a short bio about your major or research interests...')}
                className="input resize-none leading-relaxed"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                'Mẹo: Bấm biểu tượng máy ảnh trên ảnh đại diện hoặc nút "Đổi ảnh bìa" để chọn ảnh từ máy tính.',
                'Tip: Click the camera badge on your avatar or "Change Cover" to pick a photo from your computer.'
              )}
            </p>
            <button type="submit" disabled={saving} className="btn-primary px-6 py-2.5 text-sm">
              {saving ? tr('Đang lưu thay đổi...', 'Saving changes...') : tr('Lưu hồ sơ', 'Save Profile')}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: ACCOUNT SECURITY */}
      {activeTab === 'security' && (
        <div className="space-y-5">
          {/* Current Session & Security Status */}
          <div className="card space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {tr('Trạng thái bảo mật & Phiên đăng nhập hiện tại', 'Security Status & Active Session')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    'Hệ thống bảo vệ mỗi tài khoản chỉ duy trì 1 phiên đăng nhập hoạt động tại một thời điểm.',
                    'Each account is protected by single-active-session enforcement across devices.'
                  )}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {tr('Đang được bảo vệ', 'Protected')}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 p-3">
                <p className="text-slate-500 dark:text-slate-400">{tr('Thiết bị hiện tại', 'Current Device')}</p>
                <p className="font-bold text-slate-900 dark:text-slate-100 mt-1">{getDeviceSummary()}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 p-3">
                <p className="text-slate-500 dark:text-slate-400">{tr('Ngày tạo tài khoản', 'Member Since')}</p>
                <p className="font-bold text-slate-900 dark:text-slate-100 mt-1">{joinedLabel}</p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 p-3">
                <p className="text-slate-500 dark:text-slate-400">{tr('Chính sách phiên', 'Session Policy')}</p>
                <p className="font-bold text-[#0055B8] dark:text-[#56C8FF] mt-1">
                  {tr('1 thiết bị / tài khoản', 'Single device / account')}
                </p>
              </div>
            </div>
          </div>

          {/* Change Password with Current Password Verification */}
          <form onSubmit={handlePasswordSubmit} className="card space-y-5">
            <div className="border-b border-slate-100 dark:border-slate-800 pb-3.5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {tr('Đổi mật khẩu đăng nhập', 'Change Password')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  'Cần xác thực mật khẩu hiện tại. Sau khi đổi thành công, mọi thiết bị đang đăng nhập sẽ tự động đăng xuất.',
                  'Requires your current password. After changing, all signed-in devices will be logged out automatically.'
                )}
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label className="label">
                  {tr('Mật khẩu hiện tại', 'Current Password')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="password"
                  value={passwordForm.current_password}
                  onChange={(e) => setPasswordForm({ ...passwordForm, current_password: e.target.value })}
                  placeholder={tr('Nhập mật khẩu hiện tại của bạn', 'Enter your current password')}
                  autoComplete="current-password"
                  className="input"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">
                    {tr('Mật khẩu mới', 'New Password')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={passwordForm.new_password}
                    onChange={(e) => setPasswordForm({ ...passwordForm, new_password: e.target.value })}
                    placeholder={tr('Tối thiểu 6 ký tự', 'At least 6 characters')}
                    autoComplete="new-password"
                    className="input"
                    required
                  />
                  {passwordForm.new_password && (
                    <div className="mt-2 space-y-1">
                      <div className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((level) => (
                          <div
                            key={level}
                            className={`h-1 rounded-full transition-colors ${
                              pwdStrength >= level ? strengthColors[pwdStrength] : 'bg-slate-200 dark:bg-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {tr('Độ mạnh:', 'Strength:')}{' '}
                        <span className="text-slate-800 dark:text-slate-200">{strengthLabels[pwdStrength]}</span>
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="label">
                    {tr('Xác nhận mật khẩu mới', 'Confirm New Password')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    value={passwordForm.confirm_password}
                    onChange={(e) => setPasswordForm({ ...passwordForm, confirm_password: e.target.value })}
                    placeholder={tr('Nhập lại mật khẩu mới', 'Re-enter new password')}
                    autoComplete="new-password"
                    className="input"
                    required
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button type="submit" disabled={savingPassword} className="btn-primary px-5 py-2.5 text-sm">
                {savingPassword ? tr('Đang cập nhật...', 'Updating...') : tr('Cập nhật mật khẩu', 'Update Password')}
              </button>
            </div>
          </form>

          {/* Sign Out All Devices */}
          <div className="card border-rose-200/80 dark:border-rose-900/60 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-rose-700 dark:text-rose-300">
                  {tr('Đăng xuất khỏi tất cả thiết bị', 'Sign Out From All Devices')}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {tr(
                    'Hữu ích khi bạn vừa thi xong trên máy tính phòng thực hành hoặc nghi ngờ quên đăng xuất trên thiết bị khác.',
                    'Useful after finishing an exam on a campus lab computer or if you forgot to sign out elsewhere.'
                  )}
                </p>
              </div>
              {!confirmRevoke && (
                <button
                  type="button"
                  onClick={() => setConfirmRevoke(true)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800 whitespace-nowrap transition-colors"
                >
                  {tr('Thu hồi toàn bộ phiên', 'Revoke All Sessions')}
                </button>
              )}
            </div>

            {confirmRevoke && (
              <div className="rounded-xl bg-rose-50/90 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs font-medium text-rose-800 dark:text-rose-200">
                  {tr(
                    'Xác nhận thu hồi toàn bộ phiên đăng nhập (bao gồm trình duyệt hiện tại)? Bạn sẽ được chuyển về trang Đăng nhập.',
                    'Confirm revoking all active sessions (including this browser)? You will be redirected to Sign In.'
                  )}
                </p>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmRevoke(false)}
                    disabled={revokingSessions}
                    className="btn-secondary btn-sm"
                  >
                    {tr('Hủy', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={handleRevokeAllSessions}
                    disabled={revokingSessions}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 transition-colors"
                  >
                    {revokingSessions ? tr('Đang xử lý...', 'Revoking...') : tr('Đăng xuất tất cả', 'Sign Out All')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
