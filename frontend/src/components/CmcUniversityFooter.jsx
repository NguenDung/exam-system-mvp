import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCmcUniversityData } from '../data/cmcUniversityInfo';
import { useLanguage } from '../contexts/useLanguage';
import { useAuth } from '../contexts/useAuth';
import { usePwa } from '../contexts/usePwa';
import { getSupportQuickSuggestions, resolveSupportReply } from '../utils/cmcSupportBot';
import { CmcLogoMark, CmcFullLogo } from './CmcBrand';
import CmcConstellationCanvas from './CmcConstellationCanvas';
import LanguageToggle from './LanguageToggle';
import DonateModal from './DonateModal';
import ShareQrModal from './ShareQrModal';

function SocialBrandIcon({ id }) {
  if (id === 'facebook') {
    return (
      <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M22.675 0h-21.35c-.732 0-1.325.593-1.325 1.325v21.351c0 .731.593 1.324 1.325 1.324h11.495v-9.294h-3.128v-3.622h3.128v-2.671c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12v9.293h6.116c.73 0 1.323-.593 1.323-1.325v-21.35c0-.732-.593-1.325-1.325-1.325z" />
      </svg>
    );
  }
  if (id === 'instagram') {
    return (
      <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg className="w-7 h-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

/**
 * Full-screen interactive 5-campus map & official contacts modal.
 */
export function CmcCampusMapModal({ open, onClose, initialCampusId = null }) {
  const { lang, tr } = useLanguage();
  const { campuses, departments, ecosystemLinks } = getCmcUniversityData(lang);
  const [selectedCampusId, setSelectedCampusId] = useState(initialCampusId || campuses[0]?.id || 'duy-tan');
  const [copiedText, setCopiedText] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const activeCampus = campuses.find((c) => c.id === selectedCampusId) || campuses[0];
  const encodedQuery = encodeURIComponent(activeCampus.mapQuery);
  const embedUrl = `https://maps.google.com/maps?q=${encodedQuery}&t=&z=16&ie=UTF8&iwloc=&output=embed`;
  const externalMapUrl = `https://www.google.com/maps/search/?api=1&query=${encodedQuery}`;

  const handleCopy = (text) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedText(text);
      setTimeout(() => setCopiedText(''), 2000);
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-5 animate-fade-in"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#1E3A63] shadow-2xl animate-scale-in"
      >
        <div className="bg-gradient-to-r from-[#00357A] via-[#0066B3] to-[#0089D6] text-white px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <CmcLogoMark size="md" variant="glass" />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-200">
                {tr('CMC UNIVERSITY · HỆ THỐNG CƠ SỞ & HỖ TRỢ', 'CMC UNIVERSITY · CAMPUSES & SUPPORT')}
              </div>
              <h3 className="text-base sm:text-lg font-bold leading-tight truncate">
                {tr('Bản đồ 5 cơ sở & Kênh liên hệ Trường Đại học CMC', '5-Campus Map & Official CMC University Contacts')}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng bản đồ', 'Close map')}
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white text-lg leading-none flex-shrink-0 transition-colors"
          >
            &times;
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF]">
                {tr('Chọn cơ sở để xem vị trí trên bản đồ', 'Select a campus to view on the map')}
              </span>
              <a
                href={externalMapUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
              >
                <span>{tr('Mở trên Google Maps', 'Open in Maps')}</span>
                <span>&#8599;</span>
              </a>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {campuses.map((campus) => {
                const selected = campus.id === activeCampus.id;
                return (
                  <button
                    key={campus.id}
                    type="button"
                    onClick={() => setSelectedCampusId(campus.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
                      selected
                        ? 'bg-[#0055B8] text-white border-[#0055B8] shadow-sm'
                        : 'bg-slate-50 dark:bg-[#0F1E36] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#1E3557] hover:border-[#009FE3] hover:text-[#0055B8] dark:hover:text-[#56C8FF]'
                    }`}
                  >
                    <span>{campus.shortName}</span>
                    <span
                      className={`ml-1.5 text-[10px] px-1.5 py-0.2 rounded ${
                        selected
                          ? 'bg-white/20 text-sky-100'
                          : 'bg-slate-200/80 dark:bg-[#192F52] text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {campus.region}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-[#1E3557] bg-slate-50 dark:bg-[#081224]">
              <div className="px-4 py-3 bg-[#F0F8FF] dark:bg-[#0D1F3B] border-b border-[#CBE6FF] dark:border-[#1B355B] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#002B5C] dark:text-slate-100">
                    {activeCampus.name}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {activeCampus.address}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(activeCampus.address)}
                    className="btn-secondary btn-sm whitespace-nowrap"
                  >
                    {copiedText === activeCampus.address
                      ? tr('✓ Đã chép địa chỉ', '✓ Address copied')
                      : tr('Chép địa chỉ', 'Copy address')}
                  </button>
                  <a
                    href={`tel:${activeCampus.hotline.replace(/\s+/g, '')}`}
                    className="btn-primary btn-sm whitespace-nowrap"
                  >
                    {tr('Gọi', 'Call')} {activeCampus.hotline}
                  </a>
                </div>
              </div>

              <div className="relative h-64 sm:h-72 w-full bg-slate-100 dark:bg-[#091529]">
                <iframe
                  key={activeCampus.id}
                  title={tr(`Bản đồ ${activeCampus.name}`, `Map of ${activeCampus.name}`)}
                  src={embedUrl}
                  className="w-full h-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              {tr('Đầu mối hỗ trợ sinh viên & giảng viên', 'Student & Faculty Support Desks')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {departments.map((dept) => (
                <div
                  key={dept.id}
                  className="rounded-xl border border-slate-200/90 dark:border-[#182A46] bg-slate-50/70 dark:bg-[#0D1B33] p-3.5 space-y-2"
                >
                  <div className="text-xs font-bold text-[#002B5C] dark:text-slate-100">
                    {dept.title}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {dept.note}
                  </p>
                  <div className="space-y-1 pt-1 border-t border-slate-200/70 dark:border-[#1A3154] text-xs">
                    {dept.phones.map((p) => (
                      <div key={p.number} className="flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400 text-[11px]">{p.label}:</span>
                        <a
                          href={`tel:${p.number.replace(/\s+/g, '')}`}
                          className="font-mono font-bold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
                        >
                          {p.number}
                        </a>
                      </div>
                    ))}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400 text-[11px]">Email:</span>
                      <a
                        href={`mailto:${dept.email}`}
                        className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:text-[#0055B8] dark:hover:text-[#56C8FF] truncate"
                      >
                        {dept.email}
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-[#182A46] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {tr('Hệ sinh thái CMCU:', 'CMCU Ecosystem:')}
              </span>
              {ecosystemLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73] text-[#0055B8] dark:text-[#7CD4FF] font-semibold hover:bg-[#0055B8] hover:text-white dark:hover:bg-[#0072CE] dark:hover:text-white transition-colors"
                >
                  <span>{link.label}</span>
                  <span className="text-[10px]">&#8599;</span>
                </a>
              ))}
            </div>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              &copy; 2026 CMC University
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Iconic cmcu.edu.vn Top Blue Utility Ribbon sitting above the main navbar.
 */
export function CmcTopUtilityBar() {
  const { tr } = useLanguage();
  const { isStandalone, triggerInstall } = usePwa();
  const [mapOpen, setMapOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  return (
    <>
      <div className="season-topbar relative overflow-hidden bg-[#0082C8] dark:bg-[#071C42] text-white text-[11px] border-b border-white/15 transition-all duration-300 safe-pt">
        <div className="px-3 sm:px-6 h-8 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3.5 min-w-0 overflow-hidden">
            <a
              href="https://ilib.cmcu.edu.vn/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#FFE84D] transition-colors font-medium whitespace-nowrap"
            >
              I-Library
            </a>
            <span className="text-white/30 hidden md:inline">|</span>
            <a
              href="https://iu.cmcu.edu.vn/sinhvien/login/sinhvien"
              target="_blank"
              rel="noreferrer"
              className="hidden md:inline hover:text-[#FFE84D] transition-colors font-medium whitespace-nowrap"
            >
              {tr('Cổng Đào tạo IU', 'Student Intranet (IU)')}
            </a>
            <span className="text-white/30 hidden lg:inline">|</span>
            <a
              href="https://cmcu.edu.vn/"
              target="_blank"
              rel="noreferrer"
              className="hidden lg:inline hover:text-[#FFE84D] transition-colors font-medium whitespace-nowrap"
            >
              cmcu.edu.vn
            </a>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 flex-shrink-0">
            {!isStandalone && (
              <>
                <button
                  type="button"
                  onClick={triggerInstall}
                  title={tr('Cài CUni Exam ra màn hình chính như app di động', 'Add CUni Exam to Home Screen as a mobile app')}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-400/25 hover:bg-emerald-400/35 border border-emerald-200/35 text-white hover:text-[#FFE84D] transition-colors font-semibold whitespace-nowrap"
                >
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 1.5H8.25A2.25 2.25 0 006 3.75v16.5a2.25 2.25 0 002.25 2.25h7.5A2.25 2.25 0 0018 20.25V3.75a2.25 2.25 0 00-2.25-2.25H13.5m-3 0V3h3V1.5m-3 0h3m-3 18.75h3" />
                  </svg>
                  <span>{tr('Cài App', 'Install App')}</span>
                </button>
                <span className="text-white/30">|</span>
              </>
            )}
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              title={tr('Hiện mã QR & link chia sẻ cho điện thoại', 'Show QR code & public share link')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 hover:text-[#FFE84D] transition-colors font-semibold whitespace-nowrap"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 013.75 9.375v-4.5zM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 01-1.125-1.125v-4.5zM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0113.5 9.375v-4.5z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 14.25h.008v.008H13.5v-.008zm0 3h.008v.008H13.5v-.008zm3-3h.008v.008H16.5v-.008zm0 3h.008v.008H16.5v-.008zm3-3h.008v.008H19.5v-.008zm0 3h.008v.008H19.5v-.008z" />
              </svg>
              <span className="hidden sm:inline">{tr('Chia sẻ QR', 'Share QR')}</span>
            </button>
            <span className="text-white/30">|</span>
            <button
              type="button"
              onClick={() => setMapOpen(true)}
              title={tr('Xem bản đồ 5 cơ sở CMC', 'View 5 CMC campuses map')}
              className="inline-flex items-center gap-1 hover:text-[#FFE84D] transition-colors font-semibold whitespace-nowrap"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
              </svg>
              <span className="hidden sm:inline">{tr('Cơ sở', 'Campus')}</span>
            </button>
            <span className="text-white/30 hidden lg:inline">|</span>
            <a
              href="tel:02471019999"
              className="hidden lg:inline font-mono font-semibold text-white hover:text-[#FFE84D] whitespace-nowrap"
            >
              Hotline: 024 7101 9999
            </a>
            <span className="text-white/30">|</span>
            <LanguageToggle variant="topbar" />
          </div>
        </div>
      </div>

      <CmcCampusMapModal open={mapOpen} onClose={() => setMapOpen(false)} />
      <ShareQrModal open={qrOpen} onClose={() => setQrOpen(false)} />
    </>
  );
}

/**
 * Bright CMC Blue 5-Star Student Testimonial Carousel (direct match to cmcu.edu.vn bottom band).
 */
export function CmcTestimonialSlider() {
  const { lang, tr } = useLanguage();
  const { studentQuotes } = getCmcUniversityData(lang);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = studentQuotes.length;

  useEffect(() => {
    if (count <= 1 || paused) return undefined;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % count);
    }, 7000);
    return () => clearInterval(timer);
  }, [count, paused]);

  if (count === 0) return null;

  const current = studentQuotes[index % count];
  const goPrev = () => setIndex((prev) => (prev - 1 + count) % count);
  const goNext = () => setIndex((prev) => (prev + 1) % count);

  return (
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="bg-[#0083C8] dark:bg-[#073A6B] text-white py-10 px-4 sm:px-8 border-t border-white/15"
    >
      <div className="max-w-5xl mx-auto relative flex items-center justify-between gap-4 sm:gap-8">
        <button
          type="button"
          onClick={goPrev}
          aria-label={tr('Cảm nhận trước', 'Previous testimonial')}
          className="w-10 h-10 rounded-full bg-white hover:bg-sky-50 text-[#0083C8] dark:bg-white/15 dark:hover:bg-white/25 dark:text-white dark:border dark:border-white/30 shadow-md flex items-center justify-center flex-shrink-0 transition-transform hover:scale-105"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
          </svg>
        </button>

        <div className="flex-1 text-center space-y-4 max-w-3xl mx-auto">
          {/* 5 Gold Stars */}
          <div
            className="flex items-center justify-center gap-1 text-[#FBBF24]"
            aria-label={tr(`${current.stars || 5} sao`, `${current.stars || 5} stars`)}
          >
            {Array.from({ length: current.stars || 5 }).map((_, starIdx) => (
              <svg key={starIdx} className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
              </svg>
            ))}
          </div>

          <p className="text-xs sm:text-sm text-white/95 leading-relaxed">
            {current.quote}
          </p>

          <div className="pt-1 flex flex-col items-center gap-2.5">
            {current.avatar ? (
              <img
                src={current.avatar}
                alt={current.name}
                className="w-16 h-16 rounded-lg object-cover object-top border-2 border-white/80 shadow-md bg-white"
              />
            ) : (
              <div className="w-16 h-16 rounded-lg bg-white/15 border-2 border-white/75 text-white flex items-center justify-center font-bold text-lg shadow-md">
                {current.initials}
              </div>
            )}
            <div>
              <div className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-white">
                {current.name}
              </div>
              <div className="text-[11px] sm:text-xs text-sky-100/90 mt-0.5">
                {current.role}
              </div>
            </div>
          </div>

          {count > 1 && (
            <div className="flex items-center justify-center gap-1.5 pt-1">
              {studentQuotes.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setIndex(idx)}
                  aria-label={tr(`Xem cảm nhận ${idx + 1}`, `View testimonial ${idx + 1}`)}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === index % count
                      ? 'w-6 bg-white dark:bg-sky-300'
                      : 'w-1.5 bg-white/40 hover:bg-white/70'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={goNext}
          aria-label={tr('Cảm nhận tiếp theo', 'Next testimonial')}
          className="w-10 h-10 rounded-full bg-white hover:bg-sky-50 text-[#0083C8] dark:bg-white/15 dark:hover:bg-white/25 dark:text-white dark:border dark:border-white/30 shadow-md flex items-center justify-center flex-shrink-0 transition-transform hover:scale-105"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
          </svg>
        </button>
      </div>
    </section>
  );
}

/**
 * Full 2-Tier cmcu.edu.vn Footer (`variant="full"`, used on public /login)
 * and Compact 1-Tier Constellation Footer (`variant="compact"`, used inside Teacher/Student portals).
 */
export function CmcUniversityFooter({ variant = 'full' }) {
  const { lang, tr } = useLanguage();
  const {
    campuses,
    admissionsLinks,
    academicLinks,
    socialLinks,
    ecosystemLinks,
  } = getCmcUniversityData(lang);
  const [hanoiCampusId, setHanoiCampusId] = useState('van-phuc-1');
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [donateOpen, setDonateOpen] = useState(false);

  const hanoiCampuses = campuses.filter((c) => c.id !== 'tan-thuan');
  const hcmcCampus = campuses.find((c) => c.id === 'tan-thuan') || campuses[campuses.length - 1];
  const hqCampus = campuses.find((c) => c.id === 'duy-tan') || campuses[0];

  if (variant === 'compact') {
    return (
      <>
        <footer className="mt-8 border-t border-slate-200 dark:border-[#182A46]">
          <div className="relative overflow-hidden bg-[#151A22] text-slate-200">
            <img
              src="/brand/cmc-teacher-hero.jpg"
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-[0.14] grayscale"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#111720]/85 via-[#151C26]/78 to-[#0E131B]/95"
            />

            <CmcConstellationCanvas density={24000} />

            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <CmcFullLogo white className="h-9" />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                    <span>{hqCampus.address}</span>
                    <span className="text-slate-600">·</span>
                    <span>
                      Hotline:{' '}
                      <a href="tel:02471019999" className="font-mono font-semibold text-[#7CD4FF] hover:underline">
                        024 7101 9999
                      </a>
                    </span>
                    <span className="text-slate-600">·</span>
                    <span>
                      {tr('CTSV:', 'OSA:')}{' '}
                      <a href="mailto:osa@cmcu.edu.vn" className="font-mono font-semibold text-[#7CD4FF] hover:underline">
                        osa@cmcu.edu.vn
                      </a>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    {ecosystemLinks.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        target="_blank"
                        rel="noreferrer"
                        className="text-slate-300 hover:text-[#7CD4FF] transition-colors inline-flex items-center gap-1 font-medium whitespace-nowrap"
                      >
                        <span>{link.label}</span>
                        <span className="text-[10px]">&#8599;</span>
                      </a>
                    ))}
                  </div>

                  <span className="hidden sm:inline-block h-4 w-px bg-white/15" aria-hidden="true" />

                  <div className="flex items-center gap-3">
                    {socialLinks.map((social) => (
                      <a
                        key={social.id}
                        href={social.href}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={social.label}
                        title={social.label}
                        className="text-[#36B3FF] hover:text-white transition-colors"
                      >
                        <SocialBrandIcon id={social.id} />
                      </a>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setMapModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00C4B4] hover:bg-[#00A89A] text-[#041C2C] font-bold text-xs shadow transition-colors whitespace-nowrap"
                  >
                    <span>{tr('Bản đồ 5 cơ sở', '5-Campus Map')}</span>
                    <span>&#8599;</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDonateOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400/95 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow transition-colors whitespace-nowrap"
                  >
                    <span>☕ {tr('Ủng hộ tác giả', 'Support Dev')}</span>
                  </button>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px] text-slate-400">
                <span>@2026 CMC University. All Rights Reserved</span>
                <span>
                  {tr(
                    'CUni Exam · Hệ thống Khảo thí Trực tuyến Trường Đại học CMC',
                    'CUni Exam · Online Examination System, CMC University'
                  )}
                </span>
              </div>
            </div>
          </div>
        </footer>

        <CmcCampusMapModal
          key={hanoiCampusId}
          open={mapModalOpen}
          onClose={() => setMapModalOpen(false)}
          initialCampusId={hanoiCampusId}
        />
        <DonateModal open={donateOpen} onClose={() => setDonateOpen(false)} />
      </>
    );
  }

  const activeHanoi = hanoiCampuses.find((c) => c.id === hanoiCampusId) || hanoiCampuses[0];
  const hanoiQuery = encodeURIComponent(activeHanoi.mapQuery);
  const hanoiEmbedUrl = `https://maps.google.com/maps?q=${hanoiQuery}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  const hanoiExternalUrl = `https://www.google.com/maps/search/?api=1&query=${hanoiQuery}`;

  const hcmcQuery = encodeURIComponent(hcmcCampus.mapQuery);
  const hcmcEmbedUrl = `https://maps.google.com/maps?q=${hcmcQuery}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  const hcmcExternalUrl = `https://www.google.com/maps/search/?api=1&query=${hcmcQuery}`;

  return (
    <>
      <footer className="mt-10 border-t border-slate-200 dark:border-[#182A46]">
        {/* TIER 1: Contact + Social Icons Strip (exact match to cmcu.edu.vn pre-footer band) */}
        <div className="bg-white dark:bg-[#0B1628] text-slate-700 dark:text-slate-200 border-b border-slate-200/80 dark:border-[#182A46]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-4 space-y-1.5 text-xs">
              <div className="text-sm font-bold text-[#002B5C] dark:text-white">
                {tr('Tuyển sinh', 'Admissions')}
              </div>
              <div>
                {tr('Hà Nội:', 'Hanoi:')}{' '}
                <a href="tel:02471029999" className="font-mono font-bold text-[#0072CE] dark:text-[#56C8FF] hover:underline">
                  024 7102 9999
                </a>
                <span className="mx-2 text-slate-300 dark:text-slate-700">|</span>
                {tr('TP. HCM:', 'HCMC:')}{' '}
                <a href="tel:02871039999" className="font-mono font-bold text-[#0072CE] dark:text-[#56C8FF] hover:underline">
                  028 7103 9999
                </a>
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                Email:{' '}
                <a href="mailto:tuyensinh@cmcu.edu.vn" className="font-mono text-[#0072CE] dark:text-[#56C8FF] hover:underline">
                  tuyensinh@cmcu.edu.vn
                </a>
              </div>
            </div>

            <div className="md:col-span-4 space-y-1.5 text-xs">
              <div className="text-sm font-bold text-[#002B5C] dark:text-white">
                {tr('Văn phòng & Công tác Sinh viên', 'Administration & Student Affairs')}
              </div>
              <div>
                {tr('Tổng đài Trường:', 'University Hotline:')}{' '}
                <a href="tel:02471019999" className="font-mono font-bold text-[#0072CE] dark:text-[#56C8FF] hover:underline">
                  024 7101 9999
                </a>
              </div>
              <div className="text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                <a href="mailto:oga@cmcu.edu.vn" className="font-mono text-[#0072CE] dark:text-[#56C8FF] hover:underline">
                  oga@cmcu.edu.vn
                </a>
                <span>·</span>
                <a href="mailto:osa@cmcu.edu.vn" className="font-mono text-[#0072CE] dark:text-[#56C8FF] hover:underline">
                  osa@cmcu.edu.vn
                </a>
              </div>
            </div>

            <div className="md:col-span-4 space-y-2">
              <div className="text-sm font-bold text-[#002B5C] dark:text-white">
                {tr('Mạng xã hội', 'Social Media')}
              </div>
              <div className="flex items-center gap-5">
                {socialLinks.map((social) => (
                  <a
                    key={social.id}
                    href={social.href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={social.label}
                    title={social.label}
                    className="text-[#0082C8] hover:text-[#0055B8] dark:text-[#36B3FF] dark:hover:text-white transition-colors"
                  >
                    <SocialBrandIcon id={social.id} />
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* TIER 2: Dark Architectural Photo + Live Constellation Particle Network + 2 Side-by-Side Maps */}
        <div className="relative overflow-hidden bg-[#151A22] text-slate-200">
          {/* Subtle campus building backdrop */}
          <img
            src="/brand/cmc-teacher-hero.jpg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-[0.16] grayscale"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#111720]/80 via-[#151C26]/70 to-[#0E131B]/92"
          />

          {/* Interactive 60fps Constellation Network Canvas */}
          <CmcConstellationCanvas />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-6 space-y-7">
            {/* Official White CMC University Logo */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <CmcFullLogo white className="h-11 sm:h-12" />
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setDonateOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400/95 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow transition-colors"
                >
                  <span>☕ {tr('Mời tác giả ly cà phê', 'Buy Dev a Coffee')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMapModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00C4B4] hover:bg-[#00A89A] text-[#041C2C] font-bold text-xs shadow transition-colors"
                >
                  <span>{tr('Phóng to Bản đồ 5 cơ sở', 'Expand 5-Campus Map')}</span>
                  <span>&#8599;</span>
                </button>
              </div>
            </div>

            {/* 3 Columns: Địa chỉ | Tuyển sinh | Đào tạo (exact match to cmcu.edu.vn) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 text-xs">
              <div className="lg:col-span-6 space-y-2.5">
                <h3 className="text-sm font-bold text-white">{tr('Địa chỉ', 'Addresses')}</h3>
                <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  {tr('CƠ SỞ HÀ NỘI', 'HANOI CAMPUSES')}
                </div>
                <ul className="space-y-1.5 text-slate-300 leading-relaxed">
                  {hanoiCampuses.map((campus) => {
                    const active = campus.id === activeHanoi.id;
                    return (
                      <li key={campus.id}>
                        <button
                          type="button"
                          onClick={() => setHanoiCampusId(campus.id)}
                          className={`text-left transition-colors hover:text-[#7CD4FF] ${
                            active ? 'text-white font-semibold' : 'text-slate-300'
                          }`}
                          title={tr(
                            'Bấm để xem cơ sở này trên bản đồ Hà Nội bên dưới',
                            'Click to view this campus on the Hanoi map below'
                          )}
                        >
                          <strong className="text-white">{campus.name}:</strong> {campus.address}
                        </button>
                      </li>
                    );
                  })}
                </ul>

                <div className="pt-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                  {tr('CƠ SỞ TP. HỒ CHÍ MINH', 'HO CHI MINH CITY CAMPUS')}
                </div>
                <p className="text-slate-300 leading-relaxed">
                  <strong className="text-white">{hcmcCampus.name}:</strong> {hcmcCampus.address}
                </p>
              </div>

              <div className="lg:col-span-3 space-y-2.5">
                <h3 className="text-sm font-bold text-white">{tr('Tuyển sinh', 'Admissions')}</h3>
                <ul className="space-y-2">
                  {admissionsLinks.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noreferrer"
                        className="text-slate-300 hover:text-[#7CD4FF] transition-colors inline-flex items-center gap-1.5"
                      >
                        <span className="text-sky-400 font-bold">.</span>
                        <span>{link.label}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-3 space-y-2.5">
                <h3 className="text-sm font-bold text-white">{tr('Đào tạo', 'Academics')}</h3>
                <ul className="space-y-2">
                  {academicLinks.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noreferrer"
                        className="text-slate-300 hover:text-[#7CD4FF] transition-colors inline-flex items-center gap-1.5"
                      >
                        <span className="text-sky-400 font-bold">.</span>
                        <span>{link.label}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* 2 Side-by-Side Live Embedded Google Maps (Hà Nội + TP. HCM) matching cmcu.edu.vn */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Map 1: Hà Nội */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {hanoiCampuses.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setHanoiCampusId(c.id)}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                          c.id === activeHanoi.id
                            ? 'bg-[#0082C8] text-white'
                            : 'bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white'
                        }`}
                      >
                        {c.shortName.replace(/\s*\(.*?\)$/, '')}
                      </button>
                    ))}
                  </div>
                  <a
                    href={hanoiExternalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-semibold text-[#7CD4FF] hover:underline whitespace-nowrap"
                  >
                    {tr('Mở trên Google Maps', 'Open in Maps')} &#8599;
                  </a>
                </div>
                <div className="h-52 rounded-lg overflow-hidden border border-white/15 bg-[#0F1722] shadow-lg">
                  <iframe
                    key={activeHanoi.id}
                    title={tr(`Bản đồ ${activeHanoi.name}`, `Map of ${activeHanoi.name}`)}
                    src={hanoiEmbedUrl}
                    className="w-full h-full border-0"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              </div>

              {/* Map 2: TP. Hồ Chí Minh (Tân Thuận) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#0082C8] text-white text-[11px] font-semibold">
                    {tr('Cơ sở Tân Thuận (TP. HCM)', 'Tan Thuan Campus (HCMC)')}
                  </span>
                  <a
                    href={hcmcExternalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-semibold text-[#7CD4FF] hover:underline whitespace-nowrap"
                  >
                    {tr('Mở trên Google Maps', 'Open in Maps')} &#8599;
                  </a>
                </div>
                <div className="h-52 rounded-lg overflow-hidden border border-white/15 bg-[#0F1722] shadow-lg">
                  <iframe
                    title={tr(`Bản đồ ${hcmcCampus.name}`, `Map of ${hcmcCampus.name}`)}
                    src={hcmcEmbedUrl}
                    className="w-full h-full border-0"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              </div>
            </div>

            {/* Bottom Copyright Bar */}
            <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>@2026 CMC University. All Rights Reserved</span>
              <span className="text-slate-400">
                {tr(
                  'CUni Exam · Hệ thống Khảo thí Trực tuyến Trường Đại học CMC',
                  'CUni Exam · Online Examination System, CMC University'
                )}
              </span>
            </div>
          </div>
        </div>
      </footer>

      <CmcCampusMapModal
        key={hanoiCampusId}
        open={mapModalOpen}
        onClose={() => setMapModalOpen(false)}
        initialCampusId={hanoiCampusId}
      />
      <DonateModal open={donateOpen} onClose={() => setDonateOpen(false)} />
    </>
  );
}

/**
 * Interactive cmcu.edu.vn-style Online Support & Smart Helpdesk Widget (bottom-right corner).
 * Preserves the clean 4 quick-contact cards while adding a live role-aware VI/EN Q&A bot.
 */
export function CmcFloatingSupportWidget() {
  const { lang, tr } = useLanguage();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { departments } = getCmcUniversityData(lang);
  const [open, setOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [messages, setMessages] = useState([]);
  const [showQuickChannels, setShowQuickChannels] = useState(true);
  const messagesEndRef = useRef(null);
  const msgSeqRef = useRef(0);

  const role = user?.role || 'student';
  const officeDept = departments.find((d) => d.id === 'office') || departments[0];
  const osaDept = departments.find((d) => d.id === 'student-affairs') || departments[1];
  const hotline = officeDept?.phones?.[0]?.number || '024 7101 9999';
  const osaEmail = osaDept?.email || 'osa@cmcu.edu.vn';
  const quickSuggestions = getSupportQuickSuggestions(role, lang);

  useEffect(() => {
    if (open && messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages]);

  const submitQuestion = (rawText) => {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) return;
    const reply = resolveSupportReply(trimmed, { role, lang });
    msgSeqRef.current += 1;
    const seq = msgSeqRef.current;
    setMessages((prev) => [
      ...prev,
      { id: `u-${seq}`, sender: 'user', text: trimmed },
      { id: `b-${seq}`, sender: 'bot', ...reply },
    ]);
    setInputValue('');
    setShowQuickChannels(false);
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitQuestion(inputValue);
  };

  const handleBotAction = (action) => {
    if (action.type === 'ask') {
      submitQuestion(action.target);
      return;
    }
    if (action.type === 'map') {
      setOpen(false);
      setMapOpen(true);
      return;
    }
    if (action.type === 'route') {
      setOpen(false);
      navigate(action.target);
    }
  };

  return (
    <>
      <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] right-3.5 lg:bottom-5 lg:right-5 z-40 flex flex-col items-end gap-2.5">
        {open && (
          <div className="w-[340px] sm:w-[368px] max-w-[calc(100vw-1.75rem)] max-h-[calc(100dvh-10rem)] rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#1E3A63] shadow-2xl overflow-hidden animate-scale-in flex flex-col">
            <div className="bg-[#0082C8] text-white px-4 py-3 flex items-center justify-between gap-2 flex-shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-white p-1.5 flex items-center justify-center flex-shrink-0 shadow-sm">
                  <img src="/brand/cmc-icon.png" alt="CMC" className="w-full h-full object-contain" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate flex items-center gap-1.5">
                    <span>{tr('Trường Đại học CMC', 'CMC University')}</span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/40 text-[9px] font-bold text-emerald-100">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                      ONLINE
                    </span>
                  </div>
                  <div className="text-[10px] text-sky-100/90 truncate">
                    {tr('Trợ lý khảo thí & CTSV trực tuyến', 'Exam Helpdesk & Student Affairs')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setShowQuickChannels(true);
                    }}
                    title={tr('Quay lại kênh liên hệ nhanh', 'Reset chat & show quick channels')}
                    className="px-2 py-1 rounded-md bg-white/15 hover:bg-white/25 text-[10px] font-semibold text-white transition-colors"
                  >
                    {tr('Mục nhanh', 'Menu')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label={tr('Đóng hộp hỗ trợ', 'Close support box')}
                  className="text-white/80 hover:text-white text-lg leading-none px-1"
                >
                  &times;
                </button>
              </div>
            </div>

            <div className="p-3.5 space-y-3 text-xs max-h-[380px] overflow-y-auto">
              {showQuickChannels && (
                <>
                  <div className="rounded-lg bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73] p-3 text-slate-700 dark:text-slate-200 leading-relaxed">
                    {tr(
                      'Chào mừng bạn đến với Trường Đại học CMC! Chọn kênh bên dưới hoặc gõ câu hỏi (SĐT, địa chỉ, phúc khảo, vào lớp, tái sử dụng đề...) để trợ lý hướng dẫn ngay:',
                      'Welcome to CMC University! Choose a channel below or type any question (hotline, campuses, appeals, classes, reusing exams...) for instant guidance:'
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <a
                      href={`tel:${hotline.replace(/\s+/g, '')}`}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-[#182A46] hover:border-[#009FE3] hover:bg-[#F0F8FF] dark:hover:bg-[#102038] transition-colors"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {tr('Tổng đài Trường ĐH CMC', 'CMC University Hotline')}
                      </span>
                      <span className="font-mono font-bold text-[#0055B8] dark:text-[#56C8FF]">{hotline}</span>
                    </a>
                    <a
                      href={`mailto:${osaEmail}`}
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-[#182A46] hover:border-[#009FE3] hover:bg-[#F0F8FF] dark:hover:bg-[#102038] transition-colors"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {tr('Phòng Công tác SV', 'Student Affairs (OSA)')}
                      </span>
                      <span className="font-mono font-semibold text-[#0055B8] dark:text-[#56C8FF]">{osaEmail}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        setMapOpen(true);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-[#182A46] hover:border-[#009FE3] hover:bg-[#F0F8FF] dark:hover:bg-[#102038] transition-colors text-left"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {tr('Xem bản đồ 5 cơ sở CMC', 'View 5-Campus Map')}
                      </span>
                      <span className="text-[#0055B8] dark:text-[#56C8FF] font-bold">&rarr;</span>
                    </button>
                    <a
                      href="https://iu.cmcu.edu.vn/sinhvien/login/sinhvien"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-[#182A46] hover:border-[#009FE3] hover:bg-[#F0F8FF] dark:hover:bg-[#102038] transition-colors"
                    >
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {tr('Mở Cổng Đào tạo IU', 'Open IU Academic Portal')}
                      </span>
                      <span className="text-[#0055B8] dark:text-[#56C8FF] font-bold">&#8599;</span>
                    </a>
                  </div>
                </>
              )}

              {messages.length > 0 && (
                <div className="space-y-2.5">
                  {messages.map((msg) =>
                    msg.sender === 'user' ? (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[85%] px-3 py-2 rounded-2xl rounded-br-sm bg-[#0066B3] text-white font-medium leading-relaxed shadow-sm">
                          {msg.text}
                        </div>
                      </div>
                    ) : (
                      <div key={msg.id} className="flex justify-start">
                        <div className="max-w-[92%] px-3 py-2.5 rounded-2xl rounded-bl-sm bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73] text-slate-800 dark:text-slate-100 space-y-2 leading-relaxed">
                          <p className="font-semibold text-[#002B5C] dark:text-sky-100">{msg.text}</p>
                          {msg.note && (
                            <p className="text-[11px] italic text-[#0066B3] dark:text-sky-300/90">
                              {msg.note}
                            </p>
                          )}
                          {Array.isArray(msg.bullets) && msg.bullets.length > 0 && (
                            <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300 list-disc pl-4">
                              {msg.bullets.map((line, i) => (
                                <li key={i}>{line}</li>
                              ))}
                            </ul>
                          )}
                          {Array.isArray(msg.actions) && msg.actions.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {msg.actions.map((act, idx) =>
                                act.type === 'external' ? (
                                  <a
                                    key={idx}
                                    href={act.target}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#0082C8] hover:bg-[#0066B3] text-white text-[11px] font-semibold transition-colors"
                                  >
                                    {act.label}
                                  </a>
                                ) : act.type === 'tel' ? (
                                  <a
                                    key={idx}
                                    href={`tel:${act.target}`}
                                    className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#0082C8] hover:bg-[#0066B3] text-white text-[11px] font-semibold transition-colors"
                                  >
                                    {act.label}
                                  </a>
                                ) : act.type === 'mailto' ? (
                                  <a
                                    key={idx}
                                    href={`mailto:${act.target}`}
                                    className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#0082C8] hover:bg-[#0066B3] text-white text-[11px] font-semibold transition-colors"
                                  >
                                    {act.label}
                                  </a>
                                ) : (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => handleBotAction(act)}
                                    className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#0082C8] hover:bg-[#0066B3] text-white text-[11px] font-semibold transition-colors"
                                  >
                                    {act.label}
                                  </button>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  )}
                  <div ref={messagesEndRef} />
                </div>
              )}

              <div className="pt-1 border-t border-slate-100 dark:border-[#182A46]">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
                  {tr('Hỏi nhanh trợ lý', 'Quick Questions')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {quickSuggestions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => submitQuestion(q)}
                      className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-[#EBF5FF] dark:bg-[#102038] dark:hover:bg-[#163058] text-slate-700 hover:text-[#0055B8] dark:text-slate-200 dark:hover:text-[#7CD4FF] border border-slate-200/80 dark:border-[#1E3557] text-[11px] font-medium transition-colors text-left"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <form
              onSubmit={handleFormSubmit}
              className="px-3 py-2.5 bg-slate-50 dark:bg-[#081224] border-t border-slate-200 dark:border-[#182A46] flex items-center gap-2 flex-shrink-0"
            >
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder={tr(
                  'Nhập câu hỏi (VD: SĐT, phúc khảo, tái sử dụng đề...)',
                  'Ask a question (e.g., hotline, appeal, reuse exam...)'
                )}
                className="flex-1 min-w-0 text-xs px-3 py-2 rounded-lg bg-white dark:bg-[#0F1E36] border border-slate-300 dark:border-[#1E3557] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#009FE3] focus:border-[#009FE3]"
              />
              <button
                type="submit"
                disabled={!inputValue.trim()}
                aria-label={tr('Gửi câu hỏi', 'Send question')}
                className="px-3 py-2 rounded-lg bg-[#0082C8] hover:bg-[#0066B3] disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold text-xs flex items-center justify-center transition-colors flex-shrink-0"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
                </svg>
              </button>
            </form>
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={tr('Hỗ trợ trực tuyến Trường Đại học CMC', 'CMC University Online Support')}
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-[#00B5C8] hover:bg-[#0099B8] text-white font-semibold text-xs shadow-lg border border-white/25 transition-all hover:-translate-y-0.5 active:scale-95"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
          </svg>
          <span className="hidden sm:inline">{tr('Hỗ trợ CMCU', 'CMCU Support')}</span>
        </button>
      </div>

      <CmcCampusMapModal open={mapOpen} onClose={() => setMapOpen(false)} />
    </>
  );
}
