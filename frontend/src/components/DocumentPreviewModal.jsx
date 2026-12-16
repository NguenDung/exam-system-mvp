import { useEffect } from 'react';
import { useLanguage } from '../contexts/useLanguage';
import { formatFileSize } from '../utils/questionParser';
import Spinner from './Spinner';

export default function DocumentPreviewModal({ preview, onClose, onDownload, downloading }) {
  const { tr } = useLanguage();

  useEffect(() => {
    if (!preview) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [preview, onClose]);

  if (!preview) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={preview.fileName || tr('Xem trước tài liệu', 'Document Preview')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-5"
    >
      <div className="bg-white dark:bg-[#0B1628] rounded-2xl shadow-2xl border border-slate-200 dark:border-[#1E3557] w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-[#182A46] flex items-center justify-between gap-3 flex-wrap bg-slate-50/90 dark:bg-[#0F1F3A]">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50 flex-shrink-0">
              {preview.label || 'FILE'}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate max-w-[220px] sm:max-w-md">
                {preview.fileName}
              </h3>
              {preview.fileSize > 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatFileSize(preview.fileSize)}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {!preview.loading && !preview.error && preview.blobUrl && (preview.kind === 'pdf' || preview.kind === 'image') && (
              <a
                href={preview.blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary btn-sm text-xs inline-flex items-center gap-1.5"
              >
                <span>{tr('Mở tab mới', 'Open in Tab')}</span>
                <span>&nearr;</span>
              </a>
            )}
            {onDownload && (
              <button
                type="button"
                disabled={downloading}
                onClick={onDownload}
                className="btn-primary btn-sm text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {downloading ? tr('Đang tải...', 'Downloading...') : tr('Tải về', 'Download')}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Đóng xem trước', 'Close preview')}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors text-xl leading-none"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto bg-slate-100 dark:bg-[#071122] min-h-[320px] flex items-center justify-center">
          {preview.loading ? (
            <div className="py-20 flex flex-col items-center gap-3">
              <Spinner size="lg" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tr('Đang tải tài liệu để xem trước...', 'Loading document preview...')}
              </p>
            </div>
          ) : preview.error ? (
            <div className="p-8 text-center max-w-md space-y-3">
              <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">{preview.error}</p>
              {onDownload && (
                <button type="button" onClick={onDownload} className="btn-primary btn-sm">
                  {tr('Tải tệp về máy', 'Download File Instead')}
                </button>
              )}
            </div>
          ) : preview.kind === 'pdf' ? (
            <iframe
              src={preview.blobUrl}
              title={preview.fileName || 'PDF Preview'}
              className="w-full h-[76vh] bg-white border-0"
            />
          ) : preview.kind === 'image' ? (
            <div className="p-4 flex items-center justify-center w-full">
              <img
                src={preview.blobUrl}
                alt={preview.fileName}
                className="max-h-[76vh] max-w-full object-contain rounded-lg shadow-md"
              />
            </div>
          ) : (
            <div className="w-full h-full self-start">
              <pre className="w-full max-h-[76vh] overflow-auto p-5 text-xs sm:text-sm font-mono whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100 leading-relaxed">
                {preview.textContent}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
