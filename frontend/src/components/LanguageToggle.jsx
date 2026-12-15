import { useLanguage } from '../contexts/useLanguage';

/**
 * Compact VI / EN language switcher matching cmcu.edu.vn top utility aesthetics.
 * variant="topbar"  -> translucent pill on CMC blue / dark header bars
 * variant="surface" -> crisp bordered pill on light/dark cards & headers
 */
export default function LanguageToggle({ variant = 'surface', className = '' }) {
  const { lang, setLang, tr } = useLanguage();

  const isTopbar = variant === 'topbar';

  return (
    <div
      role="group"
      aria-label={tr('Chuyển ngôn ngữ giao diện', 'Switch interface language')}
      className={`inline-flex items-center rounded-lg p-0.5 text-[11px] font-bold tracking-wide select-none ${
        isTopbar
          ? 'bg-white/15 border border-white/25 text-white'
          : 'bg-slate-100 dark:bg-[#0D1E38] border border-slate-200 dark:border-[#1E3557] text-slate-600 dark:text-slate-300'
      } ${className}`}
    >
      <button
        type="button"
        onClick={() => setLang('vi')}
        aria-pressed={lang === 'vi'}
        title="Tiếng Việt"
        className={`px-2 py-0.5 rounded-md transition-colors leading-tight ${
          lang === 'vi'
            ? isTopbar
              ? 'bg-white text-[#0055B8] shadow-sm'
              : 'bg-[#0055B8] text-white shadow-sm'
            : isTopbar
              ? 'text-white/85 hover:text-white'
              : 'hover:text-[#0055B8] dark:hover:text-[#56C8FF]'
        }`}
      >
        VI
      </button>
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={lang === 'en'}
        title="English"
        className={`px-2 py-0.5 rounded-md transition-colors leading-tight ${
          lang === 'en'
            ? isTopbar
              ? 'bg-white text-[#0055B8] shadow-sm'
              : 'bg-[#0055B8] text-white shadow-sm'
            : isTopbar
              ? 'text-white/85 hover:text-white'
              : 'hover:text-[#0055B8] dark:hover:text-[#56C8FF]'
        }`}
      >
        EN
      </button>
    </div>
  );
}
