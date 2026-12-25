import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../contexts/useLanguage';
import { downloadWordReport, printHtmlViaIframe } from '../utils/printReport';

/**
 * Interactive A4 Report Preview Modal.
 * Lets instructors inspect the generated official report, optionally edit header/signatory/remark
 * fields live, download an editable Word (.doc) file directly to disk, or explicitly print / save PDF.
 */
export default function ReportPreviewModal({
  isOpen,
  onClose,
  title,
  filenameBase = 'bien-ban-a4',
  landscape = false,
  initialDepartment = '',
  initialProctorName = '',
  initialNote = '',
  buildHtml,
  onDownloadSuccess,
}) {
  const { tr } = useLanguage();
  const iframeRef = useRef(null);

  const [department, setDepartment] = useState(initialDepartment);
  const [proctorName, setProctorName] = useState(initialProctorName);
  const [note, setNote] = useState(initialNote);
  const [showCustomize, setShowCustomize] = useState(false);
  const [iframeHeight, setIframeHeight] = useState(landscape ? 760 : 1060);

  const syncIframeHeight = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (!doc?.body) return;
      const contentH = Math.max(doc.body.scrollHeight, doc.documentElement?.scrollHeight || 0);
      if (contentH > 200) {
        setIframeHeight(Math.max(contentH + 36, landscape ? 720 : 980));
      }
    } catch {
      // Ignore cross-origin or detached iframe
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        setDepartment(initialDepartment || '');
        setProctorName(initialProctorName || '');
        setNote(initialNote || '');
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen, initialDepartment, initialProctorName, initialNote]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const html = useMemo(() => {
    if (!isOpen || typeof buildHtml !== 'function') return '';
    return buildHtml({ department, proctorName, note });
  }, [isOpen, buildHtml, department, proctorName, note]);

  if (!isOpen) return null;

  const handleDownloadWord = () => {
    const savedName = downloadWordReport(html, filenameBase);
    onDownloadSuccess?.(savedName);
  };

  const handlePrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      try {
        win.focus();
        win.print();
        return;
      } catch {
        // Fallback to hidden iframe printer
      }
    }
    printHtmlViaIframe(html);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title || tr('Xem trước biên bản A4', 'A4 Report Preview')}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-6xl h-[92vh] flex flex-col overflow-hidden">
        {/* Top Toolbar */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
              </svg>
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  {title || tr('Xem trước biên bản A4', 'A4 Report Preview')}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {landscape ? tr('Khổ A4 ngang', 'A4 Landscape') : tr('Khổ A4 dọc', 'A4 Portrait')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {tr(
                  'Kiểm tra nội dung bên dưới trước khi tải file Word (.doc) về máy hoặc in / xuất PDF.',
                  'Review the document below before downloading as Word (.doc) or printing / saving as PDF.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowCustomize((v) => !v)}
              className={`btn-secondary btn-sm text-xs flex items-center gap-1.5 ${
                showCustomize ? 'ring-2 ring-blue-500/40 border-blue-400 dark:border-blue-600' : ''
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931z" />
              </svg>
              {tr('Chỉnh thông tin đơn', 'Edit Header')}
            </button>
            <button
              type="button"
              onClick={handleDownloadWord}
              className="btn-primary btn-sm text-xs bg-emerald-600 hover:bg-emerald-700 flex items-center gap-1.5 font-semibold"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              {tr('Lưu về máy (.doc Word)', 'Save as Word (.doc)')}
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="btn-primary btn-sm text-xs flex items-center gap-1.5 font-semibold"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0110.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0l.229 2.523a1.125 1.125 0 01-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0021 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 00-1.913-.247M6.34 18H5.25A2.25 2.25 0 013 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.041 48.041 0 011.913-.247m10.5 0a48.536 48.536 0 00-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659" />
              </svg>
              {tr('In / Lưu PDF', 'Print / Save PDF')}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Đóng', 'Close')}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Live Customizable Header Fields */}
        {showCustomize && (
          <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-blue-50/50 dark:bg-slate-800/60 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Khoa / Đơn vị chủ quản', 'Department / Unit')}
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder={tr('VD: Khoa Công nghệ thông tin', 'e.g. Faculty of IT')}
                className="input text-xs py-1.5"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Cán bộ coi thi / Xác nhận (cột trái)', 'Proctor / Approver (left column)')}
              </label>
              <input
                type="text"
                value={proctorName}
                onChange={(e) => setProctorName(e.target.value)}
                placeholder={tr('Để trống nếu ký tay...', 'Leave blank to sign manually...')}
                className="input text-xs py-1.5"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {tr('Ghi chú / Nhận xét chung', 'General Remarks')}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tr('VD: Ca thi diễn ra nghiêm túc, đúng quy chế.', 'e.g. Exam conducted smoothly.')}
                className="input text-xs py-1.5"
              />
            </div>
          </div>
        )}

        {/* Live A4 Paper Sheet Preview */}
        <div className="flex-1 overflow-auto bg-slate-200/80 dark:bg-slate-950 p-3 sm:p-6">
          <div
            className="mx-auto cmc-btn-white bg-white shadow-xl border border-slate-300 rounded-sm overflow-hidden"
            style={{
              width: landscape ? 'min(100%, 1080px)' : 'min(100%, 820px)',
            }}
          >
            <iframe
              ref={iframeRef}
              title={title || 'A4 Report Preview'}
              srcDoc={html}
              onLoad={syncIframeHeight}
              className="w-full border-0 cmc-btn-white bg-white block"
              style={{
                height: `${iframeHeight}px`,
                backgroundColor: '#ffffff',
              }}
            />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
