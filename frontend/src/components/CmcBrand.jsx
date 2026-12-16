import { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../contexts/useLanguage';

/**
 * CMC Corporation / CMC University (CUni) Brand UI Primitives
 * Living animated banners, cursor-reactive spotlight, aurora particles & interactive carousel.
 */

const PARTICLE_DOTS = [
  { left: '12%', bottom: '12%', size: 'w-1.5 h-1.5', delay: '0s', duration: '6.5s' },
  { left: '28%', bottom: '8%', size: 'w-1 h-1', delay: '1.6s', duration: '7.4s' },
  { left: '46%', bottom: '16%', size: 'w-2 h-2', delay: '2.8s', duration: '8.2s' },
  { left: '63%', bottom: '10%', size: 'w-1.5 h-1.5', delay: '0.9s', duration: '6.9s' },
  { left: '79%', bottom: '18%', size: 'w-1 h-1', delay: '3.5s', duration: '7.8s' },
  { left: '90%', bottom: '14%', size: 'w-1.5 h-1.5', delay: '2.1s', duration: '6.4s' },
];

export function CmcLogoMark({ size = 'md', variant = 'badge' }) {
  const dims =
    size === 'lg'
      ? 'w-11 h-11 rounded-2xl p-2'
      : size === 'sm'
        ? 'w-8 h-8 rounded-lg p-1.5'
        : 'w-9 h-9 rounded-xl p-1.5';

  if (variant === 'glass') {
    return (
      <div
        className={`${dims} bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-md flex-shrink-0 transition-transform duration-300 hover:scale-105`}
      >
        <img
          src="/brand/cmc-icon.png"
          alt="CMC University"
          className="w-full h-full object-contain brightness-0 invert"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dims} bg-white dark:bg-[#0D213F] border border-[#CBE6FF] dark:border-[#1E3F73] flex items-center justify-center shadow-sm shadow-[#0055B8]/15 flex-shrink-0 transition-transform duration-300 hover:scale-105`}
    >
      <img
        src="/brand/cmc-icon.png"
        alt="CMC University"
        className="w-full h-full object-contain dark:brightness-125"
      />
    </div>
  );
}

export function CmcFullLogo({ white = false, className = 'h-10' }) {
  return (
    <img
      src="/brand/cmc-logo-full.png"
      alt="CMC University - Aspire to Inspire the Digital World"
      className={`${className} w-auto object-contain select-none ${white ? 'brightness-0 invert' : ''}`}
    />
  );
}

/**
 * Lightweight GPU-accelerated ambient effects: floating cyan particles, aurora glow orbs, and periodic glass sheen.
 */
export function CmcAmbientEffects({ showScan = false, showShimmer = true, dense = false }) {
  const dots = dense ? PARTICLE_DOTS : PARTICLE_DOTS.slice(0, 4);

  return (
    <div className="pointer-events-none select-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Drifting luminous CMC aurora orbs */}
      <div className="absolute -top-16 -left-12 w-56 h-56 rounded-full bg-[#38BDF8]/25 blur-3xl animate-cmc-aurora" />
      <div className="absolute -bottom-20 right-1/4 w-64 h-64 rounded-full bg-[#009FE3]/20 blur-3xl animate-cmc-aurora-reverse" />

      {/* Periodic diagonal light sweep sheen */}
      {showShimmer && (
        <div className="absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/15 to-transparent animate-cmc-shimmer" />
      )}

      {/* Subtle AI horizontal cyber scan line */}
      {showScan && (
        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-[#38BDF8]/15 to-transparent animate-cmc-scan" />
      )}

      {/* Rising glowing cyber particles */}
      {dots.map((dot, idx) => (
        <span
          key={idx}
          className={`absolute rounded-full bg-[#7DD3FC] shadow-[0_0_8px_rgba(56,189,248,0.85)] animate-cmc-particle ${dot.size}`}
          style={{
            left: dot.left,
            bottom: dot.bottom,
            animationDelay: dot.delay,
            animationDuration: dot.duration,
          }}
        />
      ))}
    </div>
  );
}

/**
 * Geometric SVG tech-grid, drifting aurora glow & subtle CMC emblem watermark overlay for banners.
 */
export function CmcBannerPattern({ showWatermark = false, animated = true }) {
  return (
    <>
      {/* cmcu.edu.vn signature architectural 32px square grid */}
      <div className="pointer-events-none absolute inset-0 cmc-circuit-grid opacity-80" aria-hidden="true" />
      <svg
        className="pointer-events-none absolute inset-0 w-full h-full opacity-30"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <pattern id="cmc-dot-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.1" fill="#FFFFFF" fillOpacity="0.4" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#cmc-dot-grid)" />
        {/* Digital circuit globe arcs inspired by cmcu.edu.vn hero */}
        <circle cx="88%" cy="50%" r="165" fill="none" stroke="#7DD3FC" strokeOpacity="0.32" strokeWidth="1.2" strokeDasharray="6 6" />
        <circle cx="88%" cy="50%" r="120" fill="none" stroke="#FFFFFF" strokeOpacity="0.24" strokeWidth="1" />
        <circle cx="88%" cy="50%" r="76" fill="none" stroke="#38BDF8" strokeOpacity="0.3" strokeWidth="1" strokeDasharray="3 5" />
        <circle cx="92%" cy="-15%" r="170" fill="#38BDF8" fillOpacity="0.22" />
        <circle cx="80%" cy="115%" r="130" fill="#00204A" fillOpacity="0.32" />
        <path
          d="M0 160 Q 260 110 540 155 T 1120 120 L 1120 260 L 0 260 Z"
          fill="#FFFFFF"
          fillOpacity="0.06"
        />
      </svg>
      {animated && <CmcAmbientEffects showShimmer dense={false} />}
      {showWatermark && (
        <img
          src="/brand/cmc-icon.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute -right-4 -bottom-4 w-28 h-28 object-contain brightness-0 invert opacity-[0.14] transition-transform duration-700 group-hover:scale-110 group-hover:-rotate-6"
        />
      )}
    </>
  );
}

/**
 * Interactive Living CMC/CUni Hero Banner for Dashboard screens (Teacher & Student Home).
 * Features Ken Burns slow cinematic photo motion, mouse-follow cyan spotlight, floating particles & sheen.
 */
export function CmcHeroBanner({
  eyebrow,
  title,
  highlightText = null,
  subtitle,
  variant = 'teacher', // 'teacher' | 'student'
  backgroundImage = null,
  floatingBadge = null,
  quickLinks = [],
  actions = null,
  stats = [],
}) {
  const { tr } = useLanguage();
  const resolvedEyebrow = eyebrow ?? tr('CMC UNIVERSITY · CỔNG KHẢO THÍ SỐ', 'CMC UNIVERSITY · DIGITAL EXAM PORTAL');
  const sectionRef = useRef(null);
  const bgClass = variant === 'student' ? 'cmc-student-hero-bg' : 'cmc-hero-bg';
  const overlayClass =
    variant === 'student'
      ? 'bg-gradient-to-r from-[#002259]/95 via-[#004CA6]/80 to-[#0072CE]/40 lg:from-[#002259]/94 lg:via-[#004CA6]/76 lg:via-55% lg:to-transparent'
      : 'bg-gradient-to-r from-[#00163A]/95 via-[#00357A]/82 to-[#0072CE]/40 lg:from-[#00163A]/94 lg:via-[#00357A]/78 lg:via-55% lg:to-transparent';
  const imagePosClass = variant === 'student' ? 'object-right-top' : 'object-right';

  const handleMouseMove = (e) => {
    const el = sectionRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  const renderStatCards = (compact = false) =>
    stats.length > 0 && (
      <div
        className={
          compact
            ? 'grid grid-cols-3 gap-2 sm:gap-2.5 pt-2 max-w-lg'
            : 'grid grid-cols-3 gap-2.5 sm:gap-3 lg:min-w-[330px] flex-shrink-0'
        }
      >
        {stats.map((stat) => {
          const Wrapper = stat.onClick ? 'button' : 'div';
          return (
            <Wrapper
              key={stat.label}
              type={stat.onClick ? 'button' : undefined}
              onClick={stat.onClick}
              className={`rounded-xl bg-[#001F45]/50 backdrop-blur-md border border-white/25 ${
                compact ? 'px-3 py-2.5' : 'px-3.5 py-3'
              } text-left shadow-lg transition-all duration-200 ${
                stat.onClick
                  ? 'hover:bg-[#001F45]/75 hover:border-[#7DD3FC]/70 hover:-translate-y-0.5 hover:shadow-[#009FE3]/30 cursor-pointer'
                  : ''
              }`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-100/90 truncate">
                {stat.label}
              </div>
              <div
                className={`mt-1 ${
                  compact ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
                } font-extrabold text-white tabular-nums leading-none`}
              >
                {stat.value}
              </div>
              {stat.sub && (
                <div className="mt-1 text-[10px] text-sky-100/80 truncate">{stat.sub}</div>
              )}
            </Wrapper>
          );
        })}
      </div>
    );

  return (
    <section
      ref={sectionRef}
      onMouseMove={handleMouseMove}
      className={`group relative overflow-hidden rounded-2xl ${bgClass} text-white shadow-xl shadow-[#0055B8]/20 border border-white/15 flex flex-col justify-between`}
    >
      <div
        className={`relative p-6 sm:p-7 lg:p-8 ${
          backgroundImage ? 'min-h-[250px] lg:min-h-[275px]' : 'min-h-[210px]'
        } flex items-center`}
      >
        {backgroundImage ? (
          <>
            <img
              src={backgroundImage}
              alt=""
              aria-hidden="true"
              className={`pointer-events-none select-none absolute inset-0 w-full h-full object-cover ${imagePosClass} animate-cmc-kenburns`}
            />
            <div className={`pointer-events-none absolute inset-0 ${overlayClass}`} />
            <div className="pointer-events-none absolute inset-0 cmc-circuit-grid opacity-55" aria-hidden="true" />
            <CmcAmbientEffects showShimmer showScan={variant === 'teacher'} dense />
          </>
        ) : (
          <CmcBannerPattern showWatermark animated />
        )}

        {/* Interactive cursor-following cyan spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 cmc-spotlight-layer opacity-0 group-hover:opacity-100 transition-opacity duration-500"
        />

        {/* Subtle floating animated CMC badge at bottom-right (stays clear of subjects/faces) */}
        {floatingBadge && (
          <div className="hidden lg:flex items-center gap-2 absolute bottom-4 right-5 z-10 px-3 py-1.5 rounded-full bg-[#00163A]/65 backdrop-blur-md border border-white/25 shadow-lg animate-cmc-float">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FFE84D] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#FFE84D]" />
            </span>
            <span className="text-[11px] font-semibold tracking-wide text-sky-50">{floatingBadge}</span>
          </div>
        )}

        {backgroundImage ? (
          <div className="relative z-10 w-full lg:max-w-[58%] space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-[#E3F6FF]">
              <img
                src="/brand/cmc-icon.png"
                alt=""
                aria-hidden="true"
                className="w-4 h-4 object-contain brightness-0 invert"
              />
              <span>{resolvedEyebrow}</span>
            </div>

            <h1 className="text-xl sm:text-2xl lg:text-[28px] font-extrabold tracking-tight text-white leading-snug drop-shadow-sm">
              {title}
              {highlightText && (
                <span className="text-[#FFE84D]"> {highlightText}</span>
              )}
            </h1>

            {subtitle && (
              <p className="text-xs sm:text-sm text-sky-50/90 leading-relaxed max-w-lg drop-shadow-sm">
                {subtitle}
              </p>
            )}

            {actions && <div className="flex items-center gap-2.5 flex-wrap pt-1.5">{actions}</div>}
            {renderStatCards(true)}
          </div>
        ) : (
          <div className="relative z-10 w-full flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-[#E3F6FF]">
                <img
                  src="/brand/cmc-icon.png"
                  alt=""
                  aria-hidden="true"
                  className="w-4 h-4 object-contain brightness-0 invert"
                />
                <span>{resolvedEyebrow}</span>
              </div>

              <h1 className="text-xl sm:text-2xl lg:text-[28px] font-extrabold tracking-tight text-white leading-snug drop-shadow-sm">
                {title}
                {highlightText && (
                  <span className="text-[#FFE84D]"> {highlightText}</span>
                )}
              </h1>

              {subtitle && (
                <p className="text-xs sm:text-sm text-sky-50/90 leading-relaxed max-w-lg drop-shadow-sm">
                  {subtitle}
                </p>
              )}

              {actions && <div className="flex items-center gap-2.5 flex-wrap pt-2">{actions}</div>}
            </div>

            {renderStatCards(false)}
          </div>
        )}
      </div>

      {/* Iconic cmcu.edu.vn Bottom Quick-Nav Ribbon Bar */}
      {quickLinks.length > 0 && (
        <div className="relative z-10 bg-[#004E9A]/92 dark:bg-[#061C42]/92 backdrop-blur-md border-t border-white/20 px-4 sm:px-6 py-2.5">
          <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-0 overflow-x-auto no-scrollbar divide-x divide-white/20">
            {quickLinks.map((item) =>
              item.href ? (
                <a
                  key={item.label}
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 first:pl-0 text-[11px] sm:text-xs font-semibold text-sky-50 hover:text-[#FFE84D] transition-colors whitespace-nowrap"
                >
                  {item.label}
                </a>
              ) : (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className="px-3 first:pl-0 text-[11px] sm:text-xs font-semibold text-sky-50 hover:text-[#FFE84D] transition-colors whitespace-nowrap"
                >
                  {item.label}
                </button>
              )
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Auto-playing animated CMC Banner Carousel with Ken Burns zoom, smooth crossfade,
 * pause-on-hover, progress-bar indicators, and prev/next glass controls.
 */
export function CmcBannerCarousel({
  slides = [],
  intervalMs = 5200,
  heightClass = 'h-52 xl:h-56',
  compact = false,
}) {
  const { tr } = useLanguage();
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const count = slides.length;

  useEffect(() => {
    if (count <= 1 || paused) return undefined;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [count, paused, intervalMs]);

  if (count === 0) return null;

  const current = slides[activeIndex % count];
  const goPrev = () => setActiveIndex((prev) => (prev - 1 + count) % count);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % count);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`group relative overflow-hidden rounded-2xl border border-white/25 shadow-2xl shadow-[#00102A]/45 bg-[#001A4D] ${heightClass}`}
    >
      {/* Crossfading Ken Burns slides */}
      {slides.map((slide, idx) => {
        const isActive = idx === activeIndex % count;
        return (
          <div
            key={slide.id || idx}
            className={`absolute inset-0 transition-opacity duration-700 ease-out ${
              isActive ? 'opacity-100 z-[1]' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            <img
              src={slide.image}
              alt={slide.title || 'CMC University'}
              className={`w-full h-full object-cover ${slide.position || 'object-center'} ${
                isActive ? 'animate-cmc-kenburns' : ''
              }`}
            />
          </div>
        );
      })}

      {/* Readability gradient */}
      <div className="pointer-events-none absolute inset-0 z-[2] bg-gradient-to-t from-[#00102A]/95 via-[#00183D]/50 to-[#00102A]/20" />

      {/* Top Tag + Publish Date (no arrows covering subject faces!) */}
      <div className="absolute top-3 inset-x-3 z-10 flex items-center justify-between gap-2">
        {current.tag && !current.minimalCaption ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#001A4D]/80 backdrop-blur-md border border-white/25 text-[10px] font-bold uppercase tracking-wider text-[#7DD3FC] whitespace-nowrap truncate max-w-[70%]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] flex-shrink-0" />
            <span className="truncate">{current.tag}</span>
          </span>
        ) : (
          <span />
        )}

        {current.date && (
          <span className="px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-[10px] font-mono font-semibold text-sky-100 whitespace-nowrap flex-shrink-0">
            {current.date}
          </span>
        )}
      </div>

      {/* Bottom Caption + Progress Dots + Controls (cleanly aligned at bottom) */}
      <div className={`absolute bottom-0 inset-x-0 z-10 ${compact ? 'p-3' : 'p-4'} space-y-2`}>
        {!current.minimalCaption ? (
          <div>
            {current.href ? (
              <a
                href={current.href}
                target="_blank"
                rel="noreferrer"
                className={`${compact ? 'text-xs' : 'text-sm'} font-extrabold text-white hover:text-[#7CD4FF] transition-colors leading-snug line-clamp-2 drop-shadow-sm block`}
              >
                {current.title}
              </a>
            ) : (
              <div className={`${compact ? 'text-xs' : 'text-sm'} font-extrabold text-white leading-snug line-clamp-2 drop-shadow-sm`}>
                {current.title}
              </div>
            )}
            {current.subtitle && !compact && (
              <p className="text-[11px] text-sky-100/85 leading-relaxed line-clamp-1 mt-0.5">
                {current.subtitle}
              </p>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-sky-100/95 tracking-wide drop-shadow-sm line-clamp-1">
              {current.title}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5">
          {count > 1 ? (
            <div className="flex items-center gap-1.5">
              {slides.map((slide, idx) => {
                const isActive = idx === activeIndex % count;
                return (
                  <button
                    key={slide.id || idx}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={tr(`Xem tin ${idx + 1}`, `View slide ${idx + 1}`)}
                    className={`relative h-1.5 rounded-full overflow-hidden transition-all duration-300 ${
                      isActive ? 'w-7 bg-white/30' : 'w-1.5 bg-white/40 hover:bg-white/70'
                    }`}
                  >
                    {isActive && (
                      <span
                        key={`${activeIndex}-${paused}`}
                        className="block h-full w-full origin-left bg-[#38BDF8] rounded-full"
                        style={{
                          animation: paused
                            ? 'none'
                            : `cmcProgressFill ${intervalMs}ms linear forwards`,
                        }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {current.href && !compact && (
              <a
                href={current.href}
                target="_blank"
                rel="noreferrer"
                className="px-2 py-0.5 rounded-md bg-white/15 hover:bg-[#0082C8] border border-white/25 text-[10px] font-bold text-white transition-colors whitespace-nowrap"
              >
                {tr('Đọc tin ↗', 'Read ↗')}
              </a>
            )}
            {count > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label={tr('Tin trước', 'Previous item')}
                  className="w-6 h-6 rounded-full bg-[#00163A]/75 hover:bg-[#0082C8] backdrop-blur-md border border-white/25 text-white flex items-center justify-center transition-colors"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label={tr('Tin tiếp theo', 'Next item')}
                  className="w-6 h-6 rounded-full bg-[#00163A]/75 hover:bg-[#0082C8] backdrop-blur-md border border-white/25 text-white flex items-center justify-center transition-colors"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Unified Animated CMC Sub-page Banner Header for secondary pages (Classes, Question Bank, Students, Schedule, Directory).
 */
export function PageBannerHeader({
  icon,
  eyebrow,
  title,
  description,
  actions = null,
}) {
  return (
    <div className="group relative overflow-hidden rounded-xl bg-gradient-to-r from-[#EBF5FF] via-[#F7FBFF] to-white dark:from-[#0B1E3B] dark:via-[#0B1628] dark:to-[#0B1628] border border-[#CBE6FF] dark:border-[#1A355C] p-5 sm:p-6 shadow-sm animate-fade-in">
      {/* Animated top CMC gradient accent strip */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 inset-x-0 h-[3px] bg-gradient-to-r from-[#0055B8] via-[#00C6FF] to-[#0055B8] animate-cmc-gradient"
      />

      {/* Subtle CMC logo watermark on right edge */}
      <img
        src="/brand/cmc-icon.png"
        alt=""
        aria-hidden="true"
        className="pointer-events-none select-none absolute -right-3 -bottom-5 w-28 h-28 object-contain opacity-[0.08] dark:opacity-[0.10] dark:brightness-0 dark:invert"
      />
      <div className="pointer-events-none absolute -right-12 -top-12 w-48 h-48 rounded-full bg-[#009FE3]/15 blur-2xl dark:bg-[#009FE3]/20" />

      <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          {icon && (
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#0055B8] to-[#009FE3] text-white flex items-center justify-center shadow-md shadow-[#0055B8]/25 flex-shrink-0 transition-transform duration-300 group-hover:scale-105">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            {eyebrow && (
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#0072CE] dark:text-[#36B3FF] mb-0.5">
                {eyebrow}
              </div>
            )}
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0055B8] dark:text-slate-50 leading-tight">
              {title}
            </h1>
            <div className="mt-1.5 w-12 h-[3px] rounded-full bg-gradient-to-r from-[#009FE3] to-[#0055B8]" />
            {description && (
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed max-w-2xl">
                {description}
              </p>
            )}
          </div>
        </div>
        {actions && <div className="flex items-center gap-2 flex-wrap flex-shrink-0">{actions}</div>}
      </div>
    </div>
  );
}

/**
 * cmcu.edu.vn-inspired 4-Tile Quick Portal Strip placed below Hero banners.
 */
export function CmcQuickPortalStrip({ heading = null, items = [] }) {
  const { tr } = useLanguage();
  if (!items.length) return null;

  return (
    <div className="space-y-2.5">
      {heading && (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <span className="w-1 h-4 rounded-full bg-gradient-to-b from-[#009FE3] to-[#0055B8]" />
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#002B5C] dark:text-slate-200">
              {heading}
            </h2>
          </div>
          <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 hidden sm:inline">
            {tr('Truy cập nhanh · 1 chạm', 'Quick access · 1 click')}
          </span>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map((item) => {
          const accent = item.accent || 'from-[#0055B8] to-[#009FE3]';
          const Wrapper = item.href ? 'a' : 'button';
          return (
            <Wrapper
              key={item.title}
              type={item.href ? undefined : 'button'}
              href={item.href || undefined}
              target={item.href ? '_blank' : undefined}
              rel={item.href ? 'noreferrer' : undefined}
              onClick={item.onClick}
              className="group relative overflow-hidden rounded-2xl bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] hover:border-[#009FE3] dark:hover:border-[#36B3FF] p-3.5 text-left shadow-sm hover:shadow-lg hover:shadow-[#0055B8]/10 hover:-translate-y-0.5 transition-all duration-200 flex items-start gap-3"
            >
              <div
                className={`w-10 h-10 rounded-xl bg-gradient-to-br ${accent} text-white flex items-center justify-center shadow-sm flex-shrink-0 transition-transform duration-300 group-hover:scale-105`}
              >
                {item.icon}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-[#002B5C] dark:text-slate-100 group-hover:text-[#0055B8] dark:group-hover:text-[#56C8FF] transition-colors truncate">
                    {item.title}
                  </span>
                  <span className="text-xs font-bold text-[#009FE3] transition-transform duration-200 group-hover:translate-x-0.5 flex-shrink-0">
                    {item.href ? '↗' : '→'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug line-clamp-2">
                  {item.desc}
                </p>
              </div>
            </Wrapper>
          );
        })}
      </div>
    </div>
  );
}
