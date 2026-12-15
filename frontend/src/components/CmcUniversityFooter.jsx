import { useState, useEffect } from 'react';
import {
  CMC_CAMPUSES,
  CMC_DEPARTMENTS,
  CMC_ECOSYSTEM_LINKS,
} from '../data/cmcUniversityInfo';
import { CmcLogoMark, CmcFullLogo } from './CmcBrand';

/**
 * Full-screen interactive 5-campus map & official contacts modal (used from Top Ribbon, Login, Directory & Footer).
 */
export function CmcCampusMapModal({ open, onClose, initialCampusId = null }) {
  const [selectedCampusId, setSelectedCampusId] = useState(initialCampusId || CMC_CAMPUSES[0].id);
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

  const activeCampus = CMC_CAMPUSES.find((c) => c.id === selectedCampusId) || CMC_CAMPUSES[0];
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
        className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#1E3A63] shadow-2xl animate-scale-in"
      >
        <div className="relative overflow-hidden bg-gradient-to-r from-[#001F4A] via-[#0055B8] to-[#009FE3] text-white px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <CmcLogoMark size="md" variant="glass" />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFE84D]">
                CMC UNIVERSITY · HỆ THỐNG CƠ SỞ &amp; HỖ TRỢ
              </div>
              <h3 className="text-base sm:text-lg font-extrabold leading-tight truncate">
                Bản đồ 5 cơ sở &amp; Kênh liên hệ Trường Đại học CMC
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bản đồ"
            className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white text-lg leading-none flex-shrink-0 transition-colors"
          >
            &times;
          </button>
        </div>

        <div className="p-5 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF]">
                Chọn cơ sở để xem vị trí trên bản đồ
              </span>
              <a
                href={externalMapUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
              >
                <span>Mở trên Google Maps</span>
                <span>&#8599;</span>
              </a>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {CMC_CAMPUSES.map((campus) => {
                const selected = campus.id === activeCampus.id;
                return (
                  <button
                    key={campus.id}
                    type="button"
                    onClick={() => setSelectedCampusId(campus.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                      selected
                        ? 'bg-[#0055B8] text-white border-[#0055B8] shadow-sm shadow-[#0055B8]/25'
                        : 'bg-slate-50 dark:bg-[#0F1E36] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#1E3557] hover:border-[#009FE3] hover:text-[#0055B8] dark:hover:text-[#56C8FF]'
                    }`}
                  >
                    <span>{campus.shortName}</span>
                    <span
                      className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full ${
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

            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-[#1E3557] bg-slate-50 dark:bg-[#081224]">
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
                    {copiedText === activeCampus.address ? '✓ Đã chép địa chỉ' : 'Chép địa chỉ'}
                  </button>
                  <a
                    href={`tel:${activeCampus.hotline.replace(/\s+/g, '')}`}
                    className="btn-primary btn-sm whitespace-nowrap"
                  >
                    Gọi {activeCampus.hotline}
                  </a>
                </div>
              </div>

              <div className="relative h-64 sm:h-72 w-full bg-slate-100 dark:bg-[#091529]">
                <iframe
                  key={activeCampus.id}
                  title={`Bản đồ ${activeCampus.name}`}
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
              Đầu mối hỗ trợ sinh viên &amp; giảng viên
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {CMC_DEPARTMENTS.map((dept) => (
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
                Hệ sinh thái CMCU:
              </span>
              {CMC_ECOSYSTEM_LINKS.map((link) => (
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
export function CmcTopUtilityBar({ clockText = '' }) {
  const [mapOpen, setMapOpen] = useState(false);

  return (
    <>
      <div className="bg-gradient-to-r from-[#0055B8] via-[#0077C8] to-[#009FE3] dark:from-[#06183A] dark:via-[#0A2C66] dark:to-[#0055B8] text-white text-[11px] border-b border-white/15">
        <div className="px-4 sm:px-6 h-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3.5 overflow-x-auto no-scrollbar">
            <a
              href="https://ilib.cmcu.edu.vn/"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#FFE84D] transition-colors font-medium whitespace-nowrap"
            >
              I-Library
            </a>
            <span className="text-white/30">|</span>
            <a
              href="https://iu.cmcu.edu.vn/sinhvien/login/sinhvien"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#FFE84D] transition-colors font-medium whitespace-nowrap"
            >
              Student Intranet (IU)
            </a>
            <span className="text-white/30 hidden sm:inline">|</span>
            <a
              href="https://cmcu.edu.vn/"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline hover:text-[#FFE84D] transition-colors font-medium whitespace-nowrap"
            >
              cmcu.edu.vn
            </a>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3.5 flex-shrink-0">
            <button
              type="button"
              onClick={() => setMapOpen(true)}
              className="inline-flex items-center gap-1 hover:text-[#FFE84D] transition-colors font-semibold whitespace-nowrap"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
              </svg>
              <span>Campus (5 cơ sở)</span>
            </button>
            <span className="text-white/30 hidden md:inline">|</span>
            <a
              href="tel:02471019999"
              className="hidden md:inline font-mono font-bold text-[#FFE84D] hover:underline whitespace-nowrap"
            >
              Hotline: 024 7101 9999
            </a>
            {clockText && (
              <>
                <span className="text-white/30 hidden lg:inline">|</span>
                <span className="hidden lg:inline-flex items-center gap-1.5 font-mono font-semibold text-sky-100 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                  {clockText}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      <CmcCampusMapModal open={mapOpen} onClose={() => setMapOpen(false)} />
    </>
  );
}

/**
 * Full cmcu.edu.vn-style institutional footer with LIVE EMBEDDED GOOGLE MAP directly visible on page!
 */
export function CmcUniversityFooter() {
  const [selectedCampusId, setSelectedCampusId] = useState(CMC_CAMPUSES[0].id);
  const [mapModalOpen, setMapModalOpen] = useState(false);

  const activeCampus = CMC_CAMPUSES.find((c) => c.id === selectedCampusId) || CMC_CAMPUSES[0];
  const encodedQuery = encodeURIComponent(activeCampus.mapQuery);
  const embedUrl = `https://maps.google.com/maps?q=${encodedQuery}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  const externalMapUrl = `https://www.google.com/maps/search/?api=1&query=${encodedQuery}`;

  return (
    <>
      <footer className="mt-12 border-t border-[#CBE6FF] dark:border-[#182A46] bg-white dark:bg-[#081224] text-slate-700 dark:text-slate-300">
        {/* Top cmcu.edu.vn Signature Cyan Contact & Quick Action Strip */}
        <div className="bg-gradient-to-r from-[#004A99] via-[#0072CE] to-[#009FE3] text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-white/15 font-bold uppercase text-[10px] tracking-wider text-[#FFE84D]">
                  Văn phòng
                </span>
                <a href="tel:02471019999" className="font-mono font-bold hover:underline">
                  024 7101 9999
                </a>
                <span className="text-white/40">·</span>
                <a href="mailto:oga@cmcu.edu.vn" className="font-mono text-sky-100 hover:underline">
                  oga@cmcu.edu.vn
                </a>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-white/15 font-bold uppercase text-[10px] tracking-wider text-[#FFE84D]">
                  Phòng CTSV
                </span>
                <a href="tel:0976373596" className="font-mono font-bold hover:underline">
                  0976 373 596
                </a>
                <span className="text-white/40">·</span>
                <a href="mailto:osa@cmcu.edu.vn" className="font-mono text-sky-100 hover:underline">
                  osa@cmcu.edu.vn
                </a>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMapModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#00D2C4] hover:bg-[#00B8AD] text-[#00204A] font-extrabold text-xs shadow-md transition-all whitespace-nowrap self-start md:self-auto"
            >
              <span>Phóng to Bản đồ 5 cơ sở</span>
              <span>&#8599;</span>
            </button>
          </div>
        </div>

        {/* Main 3-Column Footer with LIVE Interactive Campus Map */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Column 1 (5 cols): Official Logo + Interactive 5-Campus Selector List */}
          <div className="lg:col-span-5 space-y-3.5">
            <div className="flex items-center gap-3">
              <CmcFullLogo className="h-11 dark:hidden" />
              <CmcFullLogo white className="h-11 hidden dark:block" />
            </div>

            <div className="text-[11px] font-bold uppercase tracking-wider text-[#0072CE] dark:text-[#56C8FF]">
              Hệ thống 5 cơ sở đào tạo (Bấm cơ sở để chuyển bản đồ)
            </div>

            <div className="space-y-1.5">
              {CMC_CAMPUSES.map((campus) => {
                const selected = campus.id === activeCampus.id;
                return (
                  <button
                    key={campus.id}
                    type="button"
                    onClick={() => setSelectedCampusId(campus.id)}
                    className={`w-full text-left px-3 py-2 rounded-xl border transition-all text-xs flex items-start gap-2.5 ${
                      selected
                        ? 'bg-[#EBF5FF] dark:bg-[#0F264A] border-[#009FE3] text-[#002B5C] dark:text-white shadow-sm'
                        : 'bg-slate-50/70 dark:bg-[#0B182E] border-slate-200/70 dark:border-[#162947] text-slate-600 dark:text-slate-300 hover:border-[#7CC9FF] dark:hover:border-[#009FE3]/60'
                    }`}
                  >
                    <span
                      className={`mt-1 w-2 h-2 rounded-full flex-shrink-0 ${
                        selected ? 'bg-[#009FE3] ring-4 ring-[#009FE3]/20' : 'bg-slate-300 dark:bg-slate-600'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold flex items-center justify-between gap-2">
                        <span className="truncate">{campus.name}</span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-white/80 dark:bg-[#13284A] text-[#0055B8] dark:text-[#7CD4FF] flex-shrink-0">
                          {campus.region}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {campus.address}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Column 2 (3 cols): Ecosystem Links & Department Contacts */}
          <div className="lg:col-span-3 space-y-4">
            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#002B5C] dark:text-slate-100 mb-2.5 flex items-center gap-2">
                <span className="w-1 h-4 rounded-full bg-[#009FE3]" />
                <span>Cổng thông tin CMCU</span>
              </div>
              <ul className="space-y-1.5 text-xs">
                {CMC_ECOSYSTEM_LINKS.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-[#0055B8] dark:hover:text-[#56C8FF] font-medium transition-colors"
                    >
                      <span className="text-[#009FE3]">&rsaquo;</span>
                      <span>{link.label}</span>
                      <span className="text-[10px] opacity-60">&#8599;</span>
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-[#162947] space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#002B5C] dark:text-slate-100 flex items-center gap-2">
                <span className="w-1 h-4 rounded-full bg-[#F97316]" />
                <span>Tuyển sinh &amp; Hỗ trợ</span>
              </div>
              <div className="text-[11px] space-y-1 text-slate-600 dark:text-slate-400">
                <div>
                  Tuyển sinh HN:{' '}
                  <a href="tel:02471029999" className="font-mono font-bold text-[#0055B8] dark:text-[#56C8FF] hover:underline">
                    024 7102 9999
                  </a>
                </div>
                <div>
                  Tuyển sinh HCM:{' '}
                  <a href="tel:02871039999" className="font-mono font-bold text-[#0055B8] dark:text-[#56C8FF] hover:underline">
                    028 7103 9999
                  </a>
                </div>
                <div>
                  Email CTSV:{' '}
                  <a href="mailto:osa@cmcu.edu.vn" className="font-mono font-semibold text-slate-700 dark:text-slate-200 hover:underline">
                    osa@cmcu.edu.vn
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Column 3 (4 cols): LIVE Interactive Google Map Card */}
          <div className="lg:col-span-4 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#002B5C] dark:text-slate-100 flex items-center gap-2 truncate">
                <span className="w-1 h-4 rounded-full bg-[#009FE3] flex-shrink-0" />
                <span className="truncate">Bản đồ · {activeCampus.shortName}</span>
              </div>
              <a
                href={externalMapUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[11px] font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline whitespace-nowrap"
              >
                Google Maps &#8599;
              </a>
            </div>
            <div className="flex-1 min-h-[210px] rounded-2xl overflow-hidden border border-[#CBE6FF] dark:border-[#1E3A63] shadow-sm bg-slate-100 dark:bg-[#0B182E]">
              <iframe
                key={activeCampus.id}
                title={`Bản đồ ${activeCampus.name}`}
                src={embedUrl}
                className="w-full h-full min-h-[210px] border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="border-t border-slate-100 dark:border-[#162947] bg-slate-50/70 dark:bg-[#060E1B]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>&copy; 2026 CMC University (Trường Đại học CMC). All Rights Reserved.</span>
            <span className="font-medium text-[#0072CE] dark:text-[#56C8FF]">
              CUni Exam · Aspire to Inspire the Digital World
            </span>
          </div>
        </div>
      </footer>

      <CmcCampusMapModal
        key={selectedCampusId}
        open={mapModalOpen}
        onClose={() => setMapModalOpen(false)}
        initialCampusId={selectedCampusId}
      />
    </>
  );
}

/**
 * Iconic cmcu.edu.vn Floating Cyan Online Support Widget (bottom-right corner).
 */
export function CmcFloatingSupportWidget() {
  const [open, setOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);

  return (
    <>
      <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2.5">
        {open && (
          <div className="w-80 max-w-[calc(100vw-2.5rem)] rounded-2xl bg-white dark:bg-[#0B1628] border border-[#CBE6FF] dark:border-[#1E3A63] shadow-2xl shadow-[#00204A]/25 overflow-hidden animate-scale-in">
            <div className="bg-gradient-to-r from-[#0055B8] to-[#009FE3] text-white px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-white p-1.5 flex items-center justify-center flex-shrink-0 shadow-sm">
                  <img src="/brand/cmc-icon.png" alt="CMC" className="w-full h-full object-contain" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold truncate flex items-center gap-1.5">
                    <span>Trường Đại học CMC</span>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full bg-emerald-400/25 border border-emerald-300/40 text-[9px] font-bold text-emerald-100">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                      ONLINE
                    </span>
                  </div>
                  <div className="text-[10px] text-sky-100/90 truncate">
                    Kênh hỗ trợ khảo thí &amp; CTSV trực tuyến
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng hộp hỗ trợ"
                className="text-white/80 hover:text-white text-lg leading-none px-1"
              >
                &times;
              </button>
            </div>

            <div className="p-3.5 space-y-2.5 text-xs">
              <div className="rounded-xl bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73] p-3 text-slate-700 dark:text-slate-200 leading-relaxed">
                Chào mừng bạn đến với <strong className="text-[#0055B8] dark:text-[#56C8FF]">CUni Exam</strong>! Cần hỗ trợ sự cố ca thi, mã lớp hay phúc khảo? Chọn nhanh kênh bên dưới:
              </div>

              <div className="space-y-1.5">
                <a
                  href="tel:02471019999"
                  className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-[#182A46] hover:border-[#009FE3] hover:bg-[#F0F8FF] dark:hover:bg-[#102038] transition-colors"
                >
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Tổng đài Trường ĐH CMC</span>
                  <span className="font-mono font-bold text-[#0055B8] dark:text-[#56C8FF]">024 7101 9999</span>
                </a>
                <a
                  href="mailto:osa@cmcu.edu.vn"
                  className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-[#182A46] hover:border-[#009FE3] hover:bg-[#F0F8FF] dark:hover:bg-[#102038] transition-colors"
                >
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Phòng Công tác SV</span>
                  <span className="font-mono font-semibold text-[#0055B8] dark:text-[#56C8FF]">osa@cmcu.edu.vn</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setMapOpen(true);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-[#182A46] hover:border-[#009FE3] hover:bg-[#F0F8FF] dark:hover:bg-[#102038] transition-colors text-left"
                >
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Xem bản đồ 5 cơ sở CMC</span>
                  <span className="text-[#0055B8] dark:text-[#56C8FF] font-bold">&rarr;</span>
                </button>
                <a
                  href="https://iu.cmcu.edu.vn/sinhvien/login/sinhvien"
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between px-3 py-2 rounded-xl border border-slate-200 dark:border-[#182A46] hover:border-[#009FE3] hover:bg-[#F0F8FF] dark:hover:bg-[#102038] transition-colors"
                >
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Mở Cổng Đào tạo IU</span>
                  <span className="text-[#0055B8] dark:text-[#56C8FF] font-bold">&#8599;</span>
                </a>
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Hỗ trợ trực tuyến Trường Đại học CMC"
          className="group relative flex items-center gap-2.5 pl-3.5 pr-4 py-2.5 rounded-full bg-gradient-to-r from-[#00A8E8] to-[#00C4B4] hover:from-[#0088CC] hover:to-[#00A89A] text-white font-bold text-xs shadow-xl shadow-[#009FE3]/35 border border-white/30 transition-all hover:-translate-y-0.5 active:scale-95"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FFE84D] opacity-80" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FFE84D]" />
          </span>
          <span className="hidden sm:inline">Hỗ trợ CMCU</span>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
          </svg>
        </button>
      </div>

      <CmcCampusMapModal open={mapOpen} onClose={() => setMapOpen(false)} />
    </>
  );
}
