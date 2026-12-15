import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authAPI } from '../api/endpoints';
import Spinner from '../components/Spinner';
import ThemeToggle from '../components/ThemeToggle';
import { CmcFullLogo, CmcAmbientEffects } from '../components/CmcBrand';
import { CmcCampusMapModal } from '../components/CmcUniversityFooter';

export default function RegisterPage() {
  const [form, setForm] = useState({ full_name: '', email: '', password: '', confirm: '' });
  const [mapOpen, setMapOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const navigate = useNavigate();

  const handleChange = (e) => {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.full_name.trim()) {
      setError('Họ và tên không được để trống');
      return;
    }
    if (form.password.length < 6) {
      setError('Mật khẩu phải có tối thiểu 6 ký tự');
      return;
    }
    if (new TextEncoder().encode(form.password).length > 72) {
      setError('Mật khẩu không được vượt quá 72 byte');
      return;
    }
    if (form.password !== form.confirm) {
      setError('Mật khẩu xác nhận không khớp');
      return;
    }
    setLoading(true);
    try {
      await authAPI.register({
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      setSuccess(true);
      setTimeout(() => navigate('/login'), 1500);
    } catch (err) {
      setError(err.response?.data?.error || 'Đăng ký tài khoản không thành công');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative overflow-x-hidden bg-gradient-to-br from-[#071D5C] via-[#0B3595] to-[#0077C8] dark:from-[#040D24] dark:via-[#071B4A] dark:to-[#09326E] text-white flex flex-col">
      <img
        src="/brand/cmc-student-hero.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 w-full h-full object-cover opacity-[0.16] mix-blend-luminosity animate-cmc-kenburns"
      />
      <CmcAmbientEffects showShimmer dense />

      <div className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-7 flex flex-col justify-between gap-6">
        {/* Top Row */}
        <header className="flex items-center justify-between gap-4">
          <CmcFullLogo white className="h-12 sm:h-14" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMapOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/20 text-xs font-semibold text-white backdrop-blur-md transition-all"
            >
              Bản đồ 5 cơ sở CMC
            </button>
            <ThemeToggle />
          </div>
        </header>

        {/* Twin Floating Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center my-auto">
          <section className="hidden lg:flex lg:col-span-6 bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-6 flex-col gap-5 shadow-2xl">
            <div className="relative rounded-2xl overflow-hidden border border-white/25 shadow-xl bg-[#00337C]">
              <img
                src="/brand/cmc-student-it.jpg"
                alt="Sinh viên Trường Đại học CMC"
                className="w-full h-72 object-cover object-top animate-cmc-kenburns"
              />
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FFE84D]">
                CMC University · Khoa CNTT &amp; Truyền thông
              </div>
              <h2 className="text-2xl font-extrabold leading-snug text-white">
                Bắt đầu hành trình khảo thí số tại CUni
              </h2>
              <p className="text-xs sm:text-sm text-sky-100/85 leading-relaxed">
                Tạo tài khoản sinh viên để tham gia lớp học phần bằng mã lớp, làm bài trắc nghiệm trực tuyến và theo dõi bảng điểm GPA tích lũy.
              </p>
            </div>
          </section>

          <section className="lg:col-span-6 bg-white dark:bg-[#0B1628] text-slate-900 dark:text-slate-100 rounded-2xl p-6 sm:p-8 shadow-2xl shadow-[#031033]/45 border border-white/60 dark:border-[#1E3A63]">
            <div className="text-center mb-5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#0072CE] dark:text-[#56C8FF]">
                CUni Exam Portal
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#123A97] dark:text-slate-50 mt-0.5">
                Đăng ký tài khoản sinh viên
              </h1>
            </div>

            {success ? (
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-emerald-800 dark:text-emerald-300 text-sm text-center font-medium">
                Đăng ký tài khoản thành công! Đang chuyển hướng về trang đăng nhập...
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="label">Họ và tên sinh viên *</label>
                  <input
                    name="full_name"
                    value={form.full_name}
                    onChange={handleChange}
                    className="input"
                    placeholder="Nguyễn Văn A"
                    required
                  />
                </div>
                <div>
                  <label className="label">Địa chỉ Email *</label>
                  <input
                    name="email"
                    type="email"
                    value={form.email}
                    onChange={handleChange}
                    className="input"
                    placeholder="student@cmcu.edu.vn"
                    required
                  />
                </div>
                <div>
                  <label className="label">Mật khẩu *</label>
                  <input
                    name="password"
                    type="password"
                    minLength={6}
                    value={form.password}
                    onChange={handleChange}
                    className="input"
                    placeholder="Tối thiểu 6 ký tự"
                    required
                  />
                </div>
                <div>
                  <label className="label">Xác nhận mật khẩu *</label>
                  <input
                    name="confirm"
                    type="password"
                    value={form.confirm}
                    onChange={handleChange}
                    className="input"
                    placeholder="Nhập lại mật khẩu"
                    required
                  />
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
                  <span>{loading ? 'Đang tạo tài khoản...' : 'Tạo tài khoản sinh viên'}</span>
                </button>
              </form>
            )}

            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-[#182A46] text-center text-xs text-slate-500 dark:text-slate-400">
              Đã có tài khoản hệ thống?{' '}
              <Link to="/login" className="font-bold text-[#0055B8] dark:text-[#56C8FF] hover:underline">
                Đăng nhập ngay
              </Link>
            </div>
          </section>
        </div>

        <div className="text-center text-[11px] text-sky-100/70">
          &copy; 2026 Trường Đại học CMC · Aspire to Inspire the Digital World
        </div>
      </div>

      <CmcCampusMapModal open={mapOpen} onClose={() => setMapOpen(false)} />
    </div>
  );
}
