import { useTheme } from '../contexts/useTheme';
import { useLanguage } from '../contexts/useLanguage';

export default function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useTheme();
  const { tr } = useLanguage();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? tr('Chuyển sang chế độ sáng', 'Switch to light mode') : tr('Chuyển sang chế độ tối', 'Switch to dark mode')}
      title={isDark ? tr('Chuyển sang giao diện Sáng', 'Switch to Light theme') : tr('Chuyển sang giao diện Tối', 'Switch to Dark theme')}
      className={`p-2 rounded-xl border border-slate-200/90 bg-white/90 text-slate-600 hover:text-[#0055B8] hover:border-[#7CC9FF] hover:bg-[#F0F8FF] dark:border-[#1E3A63] dark:bg-[#0F2342]/90 dark:text-amber-300 dark:hover:text-amber-200 dark:hover:border-[#36B3FF] dark:hover:bg-[#16315B] shadow-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009FE3]/50 ${className}`}
    >
      {isDark ? (
        <svg
          className="w-4 h-4 text-amber-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z"
          />
        </svg>
      ) : (
        <svg
          className="w-4 h-4 text-slate-600"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z"
          />
        </svg>
      )}
    </button>
  );
}
