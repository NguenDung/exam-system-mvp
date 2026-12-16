import { useState } from 'react';
import { resolveMediaUrl } from '../api/axios';
import { useLanguage } from '../contexts/useLanguage';

/**
 * Renders an attached question image (with click-to-zoom lightbox) or audio player.
 */
export default function QuestionMediaView({ mediaUrl, mediaType, compact = false, className = '' }) {
  const { tr } = useLanguage();
  const [zoomed, setZoomed] = useState(false);

  const src = resolveMediaUrl(mediaUrl);
  if (!src) return null;

  const inferredType =
    String(mediaType || '').toLowerCase() ||
    (/\.(mp3|wav|ogg|m4a)(\?.*)?$/i.test(src) ? 'audio' : 'image');

  if (inferredType === 'audio') {
    return (
      <div
        className={`rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 p-3 ${className}`}
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-sky-800 dark:text-sky-300 mb-2">
          <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z"
            />
          </svg>
          <span>{tr('Đoạn âm thanh đính kèm (Listening)', 'Attached Audio Clip')}</span>
        </div>
        <audio controls preload="metadata" src={src} className="w-full h-10">
          {tr('Trình duyệt không hỗ trợ phát âm thanh.', 'Your browser does not support audio playback.')}
        </audio>
      </div>
    );
  }

  return (
    <>
      <div className={`inline-block max-w-full ${className}`}>
        <button
          type="button"
          onClick={() => setZoomed(true)}
          className="group relative block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 focus:outline-none focus:ring-2 focus:ring-blue-500"
          title={tr('Bấm để phóng to hình ảnh', 'Click to zoom image')}
        >
          <img
            src={src}
            alt={tr('Hình minh họa câu hỏi', 'Question illustration')}
            className={`${compact ? 'max-h-40' : 'max-h-72'} w-auto max-w-full object-contain`}
            loading="lazy"
          />
          <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-900/75 text-white opacity-85 group-hover:opacity-100 transition-opacity">
            {tr('Phóng to', 'Zoom')}
          </span>
        </button>
      </div>

      {zoomed && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setZoomed(false)}
        >
          <div className="relative max-w-5xl max-h-[92vh]" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomed(false)}
              className="absolute -top-3 -right-3 w-8 h-8 rounded-full bg-white text-slate-900 shadow-lg font-bold text-lg flex items-center justify-center hover:bg-slate-100"
              aria-label={tr('Đóng', 'Close')}
            >
              &times;
            </button>
            <img
              src={src}
              alt={tr('Hình minh họa phóng to', 'Zoomed illustration')}
              className="max-w-full max-h-[88vh] rounded-xl shadow-2xl bg-white"
            />
          </div>
        </div>
      )}
    </>
  );
}
