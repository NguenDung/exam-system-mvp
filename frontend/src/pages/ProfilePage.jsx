import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { AUTH_NOTICE_KEY } from '../api/axios';
import { profileAPI } from '../api/endpoints';
import { CmcLogoMark, CmcAmbientEffects, CmcBannerPattern } from '../components/CmcBrand';
import { CMC_PROFILE_COVERS } from '../utils/classTheme';

const PROFILE_COVER_STORAGE_KEY = 'cuni_profile_cover_id';

function readSavedCoverId() {
  try {
    const saved = localStorage.getItem(PROFILE_COVER_STORAGE_KEY);
    if (saved && CMC_PROFILE_COVERS.some((c) => c.id === saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return CMC_PROFILE_COVERS[0].id;
}

export default function ProfilePage() {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    role: '',
    department: '',
    student_code: '',
    bio: '',
    avatar_url: '',
    new_password: '',
    confirm_password: '',
  });

  const [avatarPreview, setAvatarPreview] = useState('');
  const [coverId, setCoverId] = useState(readSavedCoverId);
  const coverRef = useRef(null);

  const activeCover = CMC_PROFILE_COVERS.find((c) => c.id === coverId) || CMC_PROFILE_COVERS[0];

  const handleSelectCover = (id) => {
    setCoverId(id);
    try {
      localStorage.setItem(PROFILE_COVER_STORAGE_KEY, id);
    } catch {
      // Ignore storage errors
    }
  };

  const handleCoverMouseMove = (e) => {
    const el = coverRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  useEffect(() => {
    async function loadProfile() {
      try {
        setLoading(true);
        const { data } = await profileAPI.getProfile();
        const u = data.user;
        setFormData({
          full_name: u.full_name || '',
          email: u.email || '',
          role: u.role || '',
          department: u.department || '',
          student_code: u.student_code || '',
          bio: u.bio || '',
          avatar_url: u.avatar_url || '',
          new_password: '',
          confirm_password: '',
        });
        setAvatarPreview(u.avatar_url || '');
        updateUser(u);
      } catch (err) {
        setError(err.response?.data?.error || 'Không thể tải thông tin hồ sơ');
      } finally {
        setLoading(false);
      }
    }
    loadProfile();
  }, [updateUser]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WebP)');
      return;
    }

    if (file.size > 380 * 1024) {
      setError('Dung lượng ảnh tối đa là 380KB (giới hạn của máy chủ sau khi mã hóa Base64)');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result;
      setFormData((prev) => ({ ...prev, avatar_url: base64 }));
      setAvatarPreview(base64);
      setError('');
    };
    reader.readAsDataURL(file);
  };

  const handleAvatarUrlChange = (e) => {
    const url = e.target.value;
    setFormData((prev) => ({ ...prev, avatar_url: url }));
    setAvatarPreview(url);
  };

  const handleRemoveAvatar = () => {
    setFormData((prev) => ({ ...prev, avatar_url: '' }));
    setAvatarPreview('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!formData.full_name.trim()) {
      setError('Họ và tên không được để trống');
      return;
    }

    if (formData.new_password) {
      if (formData.new_password.length < 6) {
        setError('Mật khẩu mới phải có tối thiểu 6 ký tự');
        return;
      }
      if (new TextEncoder().encode(formData.new_password).length > 72) {
        setError('Mật khẩu mới không được vượt quá 72 byte');
        return;
      }
      if (formData.new_password !== formData.confirm_password) {
        setError('Xác nhận mật khẩu mới không khớp');
        return;
      }
    }

    try {
      setSaving(true);
      const payload = {
        full_name: formData.full_name.trim(),
        department: formData.department.trim(),
        student_code: formData.student_code.trim(),
        bio: formData.bio.trim(),
        avatar_url: formData.avatar_url,
      };

      const changedPassword = Boolean(formData.new_password);
      if (changedPassword) {
        payload.password = formData.new_password;
      }

      const { data } = await profileAPI.updateProfile(payload);
      if (changedPassword) {
        try {
          sessionStorage.setItem(
            AUTH_NOTICE_KEY,
            'Đổi mật khẩu thành công. Toàn bộ phiên đăng nhập cũ đã bị thu hồi — vui lòng đăng nhập lại bằng mật khẩu mới.'
          );
        } catch {
          // Ignore storage errors
        }
        logout();
        navigate('/login', { replace: true });
        return;
      }
      if (data.user) {
        updateUser({
          ...user,
          ...data.user,
        });
      }
      setFormData((prev) => ({ ...prev, new_password: '', confirm_password: '' }));
      setSuccess('Cập nhật hồ sơ thành công');
    } catch (err) {
      setError(err.response?.data?.error || 'Cập nhật hồ sơ thất bại');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-slate-500 text-sm">
        Đang tải thông tin hồ sơ...
      </div>
    );
  }

  const initial = (formData.full_name || 'U').charAt(0).toUpperCase();

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Living Animated CMC University Profile Cover Banner */}
      <div className="rounded-2xl overflow-hidden bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] shadow-md shadow-[#0055B8]/[0.06] animate-fade-in">
        <div
          ref={coverRef}
          onMouseMove={handleCoverMouseMove}
          className={`group relative h-44 sm:h-48 overflow-hidden ${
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
                className={`w-full h-full object-cover ${activeCover.position} animate-cmc-kenburns transition-opacity duration-500`}
              />
              <div className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${activeCover.gradient}`} />
              <CmcAmbientEffects showShimmer showScan dense />
            </>
          ) : (
            <CmcBannerPattern showWatermark animated />
          )}

          {/* Cursor-reactive cyan spotlight */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 cmc-spotlight-layer opacity-0 group-hover:opacity-100 transition-opacity duration-500"
          />

          {/* Top-left Interactive Animated Cover Theme Switcher */}
          <div className="absolute top-3.5 left-4 z-10 flex items-center gap-1 p-1 rounded-full bg-[#001333]/60 backdrop-blur-md border border-white/20 shadow-lg flex-wrap max-w-[68%] sm:max-w-none">
            {CMC_PROFILE_COVERS.map((preset) => {
              const selected = preset.id === activeCover.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectCover(preset.id)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide transition-all ${
                    selected
                      ? 'bg-[#009FE3] text-white shadow-sm shadow-[#009FE3]/50'
                      : 'text-sky-100/80 hover:text-white hover:bg-white/15'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Top-right Animated Live CMC ID Badge */}
          <div className="hidden sm:flex absolute top-3.5 right-4 z-10 items-center gap-2 px-3 py-1 rounded-full bg-[#001333]/60 backdrop-blur-md border border-white/25 text-[10px] font-bold uppercase tracking-wider text-white animate-cmc-float">
            <img
              src="/brand/cmc-icon.png"
              alt=""
              aria-hidden="true"
              className="w-3.5 h-3.5 object-contain brightness-0 invert"
            />
            <span>{activeCover.badge}</span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] animate-pulse" />
          </div>
        </div>

        <div className="px-6 pt-3.5 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10 bg-white dark:bg-[#0B1628]">
          <div className="flex items-start sm:items-center gap-4">
            <div className="-mt-12 sm:-mt-14 flex-shrink-0">
              {avatarPreview ? (
                <img
                  src={avatarPreview}
                  alt={formData.full_name}
                  className="w-20 h-20 rounded-2xl object-cover border-4 border-white dark:border-[#0B1628] shadow-lg bg-white animate-cmc-ring"
                />
              ) : (
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#0055B8] to-[#009FE3] text-white flex items-center justify-center font-extrabold text-2xl border-4 border-white dark:border-[#0B1628] shadow-lg animate-cmc-ring">
                  {initial}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-50 leading-tight truncate">
                {formData.full_name || 'Hồ sơ cá nhân'}
              </h1>
              <div className="flex items-center gap-2 flex-wrap mt-1">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50">
                  {formData.role === 'teacher' ? 'Giảng viên CMC' : 'Sinh viên CMC'}
                </span>
                {formData.student_code && (
                  <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {formData.student_code}
                  </span>
                )}
                {formData.department && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    · {formData.department}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="hidden sm:block flex-shrink-0">
            <CmcLogoMark size="sm" />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-sm rounded-md">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-sm rounded-md">
          {success}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6 bg-white dark:bg-slate-900 p-6 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm">
        {/* Avatar Section */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 pb-6 border-b border-slate-100 dark:border-[#182A46]">
          <div className="relative flex-shrink-0">
            {avatarPreview ? (
              <img
                src={avatarPreview}
                alt="Avatar preview"
                className="w-20 h-20 rounded-2xl object-cover border-2 border-[#CBE6FF] dark:border-[#1E3F73] shadow-sm"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#0055B8] to-[#009FE3] text-white flex items-center justify-center font-extrabold text-2xl border-2 border-[#CBE6FF] dark:border-[#1E3F73] shadow-sm">
                {initial}
              </div>
            )}
          </div>

          <div className="flex-1 space-y-2">
            <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">Ảnh đại diện</label>
            <div className="flex flex-wrap items-center gap-3">
              <label className="btn-secondary text-xs cursor-pointer px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800">
                Tải ảnh từ máy tính
                <input
                  type="file"
                  accept="image/png, image/jpeg, image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {avatarPreview && (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  className="text-xs text-rose-600 dark:text-rose-400 hover:text-rose-800 font-medium"
                >
                  Gỡ ảnh
                </button>
              )}
            </div>
            <div className="mt-2">
              <input
                type="text"
                placeholder="Hoặc dán URL ảnh trực tiếp (https://...)"
                value={formData.avatar_url.startsWith('data:') ? '' : formData.avatar_url}
                onChange={handleAvatarUrlChange}
                className="w-full text-xs px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Info Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase">
                Email tài khoản
              </label>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Chỉ đọc
              </span>
            </div>
            <input
              type="email"
              value={formData.email}
              disabled
              className="w-full text-sm px-3.5 py-2 bg-slate-100/90 dark:bg-[#07101F] border border-dashed border-slate-300 dark:border-[#1B2F4E] rounded-xl text-slate-500 dark:text-slate-400 cursor-not-allowed font-mono"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase">
                Vai trò hệ thống
              </label>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Chỉ đọc
              </span>
            </div>
            <div className="px-3.5 py-2 bg-slate-100/90 dark:bg-[#07101F] border border-dashed border-slate-300 dark:border-[#1B2F4E] rounded-xl text-sm text-slate-600 dark:text-slate-400 font-medium">
              {formData.role === 'teacher' ? 'Giảng viên' : 'Sinh viên'}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
              Họ và tên *
            </label>
            <input
              type="text"
              required
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
              className="input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
              {formData.role === 'teacher' ? 'Mã giảng viên' : 'Mã sinh viên'}
            </label>
            <input
              type="text"
              placeholder={formData.role === 'teacher' ? 'GV2026...' : 'SV2026...'}
              value={formData.student_code}
              onChange={(e) => setFormData({ ...formData, student_code: e.target.value })}
              className="input"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
              Khoa / Bộ môn
            </label>
            <input
              type="text"
              placeholder="Khoa Công nghệ thông tin, Viện An toàn thông tin..."
              value={formData.department}
              onChange={(e) => setFormData({ ...formData, department: e.target.value })}
              className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
              Giới thiệu bản thân (Bio)
            </label>
            <textarea
              rows={3}
              placeholder="Thông tin ngắn về hướng nghiên cứu, lớp sinh hoạt hoặc chuyên ngành..."
              value={formData.bio}
              onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
              className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Password Change */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">Đổi mật khẩu (tùy chọn)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mật khẩu mới
              </label>
              <input
                type="password"
                placeholder="Để trống nếu không muốn đổi"
                value={formData.new_password}
                onChange={(e) => setFormData({ ...formData, new_password: e.target.value })}
                className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Xác nhận mật khẩu mới
              </label>
              <input
                type="password"
                placeholder="Nhập lại mật khẩu mới"
                value={formData.confirm_password}
                onChange={(e) => setFormData({ ...formData, confirm_password: e.target.value })}
                className="w-full text-sm px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-end pt-4 border-t border-slate-100 dark:border-slate-800">
          <button
            type="submit"
            disabled={saving}
            className="btn-primary px-5 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-md hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
          </button>
        </div>
      </form>
    </div>
  );
}
