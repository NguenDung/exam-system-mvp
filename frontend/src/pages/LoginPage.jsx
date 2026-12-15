import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AUTH_NOTICE_KEY } from '../api/axios';
import { authAPI } from '../api/endpoints';
import { useAuth } from '../contexts/AuthContext';
import Spinner from '../components/Spinner';
import ThemeToggle from '../components/ThemeToggle';

const PRIMARY_DEMO_ACCOUNTS = [
  { label: 'Giảng viên 1', badge: 'Admin / GV', hint: 'Lớp WEB, DB · 6 đề · 18 câu kho', email: 'teacher@test.com', password: '123456', isTeacher: true },
  { label: 'Giảng viên 2', badge: 'GV thường', hint: 'Lớp SEC · Test cô lập dữ liệu', email: 'teacher2@test.com', password: '123456', isTeacher: true },
  { label: 'Sinh viên 1', badge: 'SV2026001', hint: 'Lớp WEB, DB · Có phúc khảo', email: 'student@test.com', password: '123456', isTeacher: false },
  { label: 'Sinh viên 2', badge: 'SV2026002', hint: '3 lớp · Có bài cảnh báo vi phạm', email: 'student2@test.com', password: '123456', isTeacher: false },
];

const EXTRA_DEMO_ACCOUNTS = [
  { label: 'Sinh viên 3', badge: 'SV2026003', hint: 'Lớp WEB · Test vào lớp DB2026', email: 'student3@test.com', password: '123456', isTeacher: false },
  { label: 'Sinh viên 4', badge: 'SV2026004', hint: 'Lớp SEC · Bài bị đình chỉ (3 VP)', email: 'student4@test.com', password: '123456', isTeacher: false },
  { label: 'Sinh viên 5', badge: 'SV2026005', hint: 'Sạch · Chưa tham gia lớp nào', email: 'student5@test.com', password: '123456', isTeacher: false },
  { label: 'Sinh viên 6', badge: 'SV2026006', hint: 'Lớp DB · Dùng cho sổ điểm lớp', email: 'student6@test.com', password: '123456', isTeacher: false },
];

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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sessionNotice] = useState(consumeInitialSessionNotice);
  const { login } = useAuth();
  const navigate = useNavigate();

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
      navigate(data.user.role === 'teacher' ? '/teacher' : '/student', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'Đăng nhập không thành công. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8 relative overflow-hidden transition-colors">
      {/* Subtle Ambient Background Glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[720px] h-[360px] rounded-full bg-gradient-to-r from-indigo-500/10 via-blue-500/10 to-sky-400/10 blur-3xl dark:from-indigo-500/15 dark:via-blue-500/10 dark:to-sky-400/10" />
      </div>

      {/* Top right theme toggle */}
      <div className="absolute top-4 right-4 z-10">
        <ThemeToggle />
      </div>

      <div className="relative z-10 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center mb-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center text-white font-extrabold text-base tracking-wider shadow-lg shadow-indigo-600/25">
            EX
          </div>
        </div>
        <h1 className="text-center text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
          Cổng Khảo Thí Trực Tuyến
        </h1>
        <p className="mt-1.5 text-center text-xs text-slate-500 dark:text-slate-400">
          Tổ chức thi trắc nghiệm, quản lý lớp học và chấm điểm tự động
        </p>
      </div>

      <div className="relative z-10 mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur py-7 px-6 sm:px-8 shadow-xl shadow-slate-900/[0.04] ring-1 ring-slate-900/[0.05] dark:ring-white/[0.06] border border-slate-200/80 dark:border-slate-800 rounded-2xl">
          {sessionNotice && (
            <div role="alert" className="mb-5 p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-amber-800 dark:text-amber-200 text-xs leading-relaxed">
              {sessionNotice}
            </div>
          )}

          {/* Demo quick fill */}
          <div className="mb-6 p-3.5 bg-slate-50/90 dark:bg-slate-800/50 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Tài khoản trải nghiệm nhanh
              </span>
              <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                Bấm để điền sẵn
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(showMoreAccounts ? [...PRIMARY_DEMO_ACCOUNTS, ...EXTRA_DEMO_ACCOUNTS] : PRIMARY_DEMO_ACCOUNTS).map((acc) => {
                const isSelected = form.email === acc.email;
                return (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => fillDemo(acc)}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/50 ring-1 ring-indigo-500/30'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:border-indigo-300 dark:hover:border-indigo-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-tight">
                        {acc.label}
                      </span>
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                          acc.isTeacher
                            ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                            : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                        }`}
                      >
                        {acc.badge}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono mt-0.5 truncate">
                      {acc.email}
                    </div>
                    {acc.hint && (
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {acc.hint}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setShowMoreAccounts((prev) => !prev)}
              className="w-full mt-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline text-center"
            >
              {showMoreAccounts ? 'Thu gọn danh sách tài khoản ▲' : 'Xem thêm 4 tài khoản test (SV3 – SV6) ▾'}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="label">Địa chỉ Email</label>
              <input
                name="email"
                type="email"
                value={form.email}
                onChange={handleChange}
                className="input"
                placeholder="name@institution.edu.vn"
                required
                autoComplete="email"
              />
            </div>
            <div>
              <label className="label">Mật khẩu</label>
              <div className="relative">
                <input
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={handleChange}
                  className="input pr-10"
                  placeholder="••••••"
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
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

            <button type="submit" disabled={loading} className="btn-primary w-full py-2.5 mt-2">
              {loading ? <Spinner size="sm" /> : null}
              {loading ? 'Đang xác thực...' : 'Đăng nhập hệ thống'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-center">
            <span className="text-xs text-slate-500 dark:text-slate-400">Chưa có tài khoản khảo thí? </span>
            <Link to="/register" className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
              Đăng ký sinh viên mới
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
