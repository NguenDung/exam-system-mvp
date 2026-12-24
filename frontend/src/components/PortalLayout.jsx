import { useState, useEffect } from 'react';
import { useNavigate, useLocation, NavLink, Outlet, Link } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import NotificationDropdown from './NotificationDropdown';
import ThemeToggle from './ThemeToggle';
import { CmcLogoMark } from './CmcBrand';
import { CmcTopUtilityBar, CmcUniversityFooter, CmcFloatingSupportWidget } from './CmcUniversityFooter';
import DonateModal from './DonateModal';
import { FestiveLightGarland, FestiveSantaHat, FestiveToggle } from './FestiveDecorations';

export function IconExam({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
    </svg>
  );
}

export function IconQuestionBank({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.429 9.75L2.25 12l4.179 2.25m0-4.5l5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L21.75 12l-4.179 2.25m0 0l4.179 2.25L12 21.75 2.25 16.5l4.179-2.25m11.142 0l-5.571 3-5.571-3" />
    </svg>
  );
}

export function IconCalendar({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
    </svg>
  );
}

export function IconClassroom({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.26 10.147a60.436 60.436 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342" />
    </svg>
  );
}

export function IconStudents({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.999-3.199a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
    </svg>
  );
}

export function IconHistory({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

export function IconGrades({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
    </svg>
  );
}

export function IconDirectory({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
    </svg>
  );
}

export function IconProfile({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M17.982 18.725A7.488 7.488 0 0012 15.75a7.488 7.488 0 00-5.982 2.975m11.964 0a9 9 0 10-11.964 0m11.964 0A8.966 8.966 0 0112 21a8.966 8.966 0 01-5.982-2.275M15 9.75a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  );
}

export function IconSystemLogs({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 7.5l3 2.25-3 2.25m4.5 0h3m-9 8.25h13.5A2.25 2.25 0 0021 18V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v12a2.25 2.25 0 002.25 2.25z" />
    </svg>
  );
}

function IconLogout({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
    </svg>
  );
}

function IconBars({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
    </svg>
  );
}

function IconX({ className }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}

function SidebarLink({ to, end, title, children, icon: Icon, onClick }) {
  return (
    <NavLink
      to={to}
      end={end}
      title={title}
      onClick={onClick}
      className={({ isActive }) =>
        `relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FE3]/50 ${
          isActive
            ? 'season-nav-active bg-[#EBF5FF] text-[#0055B8] font-semibold shadow-sm dark:bg-[#0055B8]/25 dark:text-[#56C8FF]'
            : 'text-slate-600 hover:text-[#0055B8] hover:bg-[#F0F8FF]/80 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-[#102038]'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span
              aria-hidden="true"
              className="season-nav-pill absolute left-1 top-2 bottom-2 w-1 rounded-full bg-[#009FE3] dark:bg-[#36B3FF]"
            />
          )}
          {Icon && <Icon className="w-4 h-4 flex-shrink-0" />}
          <span>{children}</span>
        </>
      )}
    </NavLink>
  );
}

export default function PortalLayout({
  roleSubtitle,
  breadcrumbRoot,
  pageLabel,
  fallbackInitial = 'U',
  navSections,
}) {
  const { user, logout } = useAuth();
  const { locale, tr } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [donateOpen, setDonateOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => {
      setNow(new Date());
    }, 30000);
    return () => clearInterval(t);
  }, []);

  const clockText = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const initial = (user?.full_name || fallbackInitial).charAt(0).toUpperCase();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-colors">
      <div className="relative h-16 flex items-center gap-3 px-4 border-b border-slate-100 dark:border-[#182A46] flex-shrink-0">
        <div className="relative flex-shrink-0">
          <CmcLogoMark size="md" />
          <FestiveSantaHat />
        </div>
        <div className="flex flex-col min-w-0">
          <span className="font-extrabold text-sm text-[#002B5C] dark:text-slate-100 tracking-tight leading-none truncate">
            CMC UNIVERSITY
          </span>
          <span className="text-[11px] text-[#0072CE] dark:text-[#36B3FF] font-semibold mt-1 truncate">
            CUni Exam · {roleSubtitle}
          </span>
        </div>
        <span className="season-sidebar-line pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[#0055B8] via-[#009FE3] to-transparent opacity-70" />
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navSections.map((section) => (
          <div key={section.key}>
            <div className="px-3 mb-2 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
              {section.title}
            </div>
            <nav className="space-y-1">
              {section.links.map((link) => (
                <SidebarLink
                  key={link.to}
                  to={link.to}
                  end={link.end}
                  title={link.title}
                  icon={link.icon}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {link.label}
                </SidebarLink>
              ))}
            </nav>
          </div>
        ))}
      </div>

      <div className="p-4 border-t border-slate-100 dark:border-[#182A46] flex-shrink-0 bg-slate-50/50 dark:bg-[#081224]/70 space-y-2">
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setDonateOpen(true);
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-200 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-950/70 rounded-xl border border-amber-200 dark:border-amber-800/70 transition-colors"
        >
          <span>☕</span>
          <span>{tr('Ủng hộ tác giả', 'Buy Dev a Coffee')}</span>
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50/60 dark:hover:bg-rose-950/30 rounded-xl border border-slate-200 dark:border-[#243B5E] transition-colors"
        >
          <IconLogout className="w-4 h-4" />
          <span>{tr('Đăng xuất tài khoản', 'Sign Out')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="season-portal-bg min-h-screen bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex transition-colors duration-300">
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 z-40 shadow-sm">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <div
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-white dark:bg-slate-900 shadow-xl transform transition-transform duration-200 ease-in-out md:hidden ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="absolute top-4 right-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label={tr('Đóng menu', 'Close menu')}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <IconX className="w-5 h-5" />
          </button>
        </div>
        {sidebarContent}
      </div>

      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        <CmcTopUtilityBar />

        <header className="season-header h-14 bg-white/95 dark:bg-[#0B1628]/95 backdrop-blur-md border-b border-slate-200/90 dark:border-[#182A46] sticky top-0 z-30 px-4 sm:px-6 flex items-center justify-between transition-colors shadow-[0_1px_0_rgba(0,85,184,0.04)]">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 md:hidden"
              aria-label={tr('Mở menu', 'Open menu')}
            >
              <IconBars className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs">
              <span className="font-bold text-[#0055B8] dark:text-[#36B3FF]">{breadcrumbRoot}</span>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <span className="font-semibold text-slate-700 dark:text-slate-200">{pageLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden lg:inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73] text-[11px] font-semibold text-[#0055B8] dark:text-[#7CD4FF]">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="font-mono tabular-nums">{clockText}</span>
            </div>
            <FestiveToggle />
            <ThemeToggle />
            <NotificationDropdown />
            <Link
              to="/profile"
              className="flex items-center gap-2 p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title={tr('Hồ sơ cá nhân', 'My Profile')}
            >
              {user?.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={user.full_name}
                  className="w-7 h-7 rounded-full object-cover border border-slate-300 dark:border-slate-700"
                />
              ) : (
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#0055B8] to-[#009FE3] text-white flex items-center justify-center font-bold text-xs shadow-sm">
                  {initial}
                </div>
              )}
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 hidden sm:block max-w-[120px] truncate">
                {user?.full_name}
              </span>
            </Link>
          </div>
        </header>
        <FestiveLightGarland />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {user?.must_change_password && location.pathname !== '/profile' && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200 shadow-sm"
            >
              <div className="flex items-start gap-2.5">
                <span className="text-base leading-none mt-0.5">🔐</span>
                <div>
                  <p className="font-bold">
                    {tr('Tài khoản của bạn đang dùng mật khẩu tạm thời', 'Your account is using a temporary password')}
                  </p>
                  <p className="text-xs opacity-90 mt-0.5">
                    {tr(
                      'Vui lòng đổi mật khẩu cá nhân ngay để bảo vệ tài khoản và kết quả thi của bạn.',
                      'Please change your password now to protect your account and exam records.'
                    )}
                  </p>
                </div>
              </div>
              <Link
                to="/profile"
                className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs whitespace-nowrap transition-colors"
              >
                {tr('Đổi mật khẩu ngay →', 'Change Password Now →')}
              </Link>
            </div>
          )}
          <div key={location.pathname} className="animate-page-enter">
            <Outlet />
          </div>
        </main>

        <CmcUniversityFooter variant="compact" />
      </div>

      <CmcFloatingSupportWidget />
      <DonateModal open={donateOpen} onClose={() => setDonateOpen(false)} />
    </div>
  );
}
