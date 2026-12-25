import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../contexts/useLanguage';

export default function PwaInstallModal({
  open,
  onClose,
  isStandalone,
  isIOS,
  isAndroid,
  canPromptNative,
  onPromptNative,
}) {
  const { tr } = useLanguage();
  const [selectedTab, setSelectedTab] = useState(() => (isIOS ? 'ios' : isAndroid ? 'android' : 'ios'));
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleNativeInstall = async () => {
    setInstalling(true);
    try {
      await onPromptNative?.();
    } finally {
      setInstalling(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-4 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={tr('Cài đặt ứng dụng CUni Exam', 'Install CUni Exam App')}
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#1E3A63] shadow-2xl overflow-hidden animate-scale-in safe-pb">
        {/* Header with App Preview */}
        <div className="bg-gradient-to-r from-[#00307A] via-[#0060C0] to-[#009FE3] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/icons/icon-192.png"
              alt="CUni Exam"
              className="w-12 h-12 rounded-2xl shadow-lg border border-white/30 flex-shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-100">
                {tr('ỨNG DỤNG DI ĐỘNG · PWA', 'MOBILE WEB APP · PWA')}
              </div>
              <h3 className="text-sm sm:text-base font-extrabold leading-snug">
                {tr('Cài CUni Exam ra màn hình chính', 'Add CUni Exam to Home Screen')}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng', 'Close')}
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white text-lg leading-none flex-shrink-0"
          >
            &times;
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {isStandalone ? (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2.5">
              <span className="text-lg leading-none">✅</span>
              <div>
                <p className="font-bold">
                  {tr('Bạn đang dùng chế độ Ứng dụng độc lập!', 'You are already running in Standalone App mode!')}
                </p>
                <p className="opacity-90 mt-0.5">
                  {tr(
                    'CUni Exam đã được ghim ra màn hình chính và đang chạy toàn màn hình mượt mà.',
                    'CUni Exam is pinned to your home screen and running full-screen.'
                  )}
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Value props */}
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  {
                    icon: '📱',
                    title: tr('Toàn màn hình', 'Full Screen'),
                    desc: tr('Không thanh URL', 'No browser bar'),
                  },
                  {
                    icon: '⚡',
                    title: tr('Mở 1 chạm', '1-Tap Launch'),
                    desc: tr('Icon CMC riêng', 'Native app icon'),
                  },
                  {
                    icon: '🔄',
                    title: tr('Luôn mới nhất', 'Always Live'),
                    desc: tr('Tự động đồng bộ', 'Auto real-time sync'),
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="rounded-xl bg-slate-50 dark:bg-[#0F1E36] border border-slate-200/80 dark:border-[#1E3557] p-2.5"
                  >
                    <div className="text-base leading-none">{item.icon}</div>
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 mt-1.5">
                      {item.title}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.desc}
                    </div>
                  </div>
                ))}
              </div>

              {/* Native 1-click install CTA when browser supports beforeinstallprompt */}
              {canPromptNative && (
                <button
                  type="button"
                  onClick={handleNativeInstall}
                  disabled={installing}
                  className="btn-primary w-full py-3 text-sm font-extrabold shadow-lg shadow-[#0055B8]/30"
                >
                  <span>📲</span>
                  <span>
                    {installing
                      ? tr('Đang mở hộp thoại cài đặt...', 'Opening install prompt...')
                      : tr('Cài đặt CUni Exam ngay (1 chạm)', 'Install CUni Exam Now (1-Tap)')}
                  </span>
                </button>
              )}

              {/* Platform Guide Tabs */}
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#081224] border border-slate-200/80 dark:border-[#1B3154]">
                  {[
                    { id: 'ios', label: 'iPhone / iPad' },
                    { id: 'android', label: 'Android' },
                    { id: 'desktop', label: tr('Máy tính', 'Desktop') },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSelectedTab(tab.id)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-all ${
                        selectedTab === tab.id
                          ? 'bg-white dark:bg-[#132B52] text-[#0055B8] dark:text-[#7CD4FF] shadow-sm'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {selectedTab === 'ios' && (
                  <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                    <li className="flex items-start gap-3 p-3 rounded-xl bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73]">
                      <span className="w-6 h-6 rounded-full bg-[#0055B8] text-white font-extrabold text-xs flex items-center justify-center flex-shrink-0">
                        1
                      </span>
                      <div className="leading-relaxed">
                        <div className="font-bold text-[#002B5C] dark:text-sky-100">
                          {tr('Mở link CUni Exam bằng trình duyệt Safari', 'Open CUni Exam in Safari browser')}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          {tr(
                            'Bấm vào biểu tượng Chia sẻ (ô vuông có mũi tên hướng lên ⬆️) ở thanh công cụ phía dưới màn hình.',
                            'Tap the Share icon (square with upward arrow ⬆️) in the bottom toolbar.'
                          )}
                        </p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3 p-3 rounded-xl bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73]">
                      <span className="w-6 h-6 rounded-full bg-[#0055B8] text-white font-extrabold text-xs flex items-center justify-center flex-shrink-0">
                        2
                      </span>
                      <div className="leading-relaxed">
                        <div className="font-bold text-[#002B5C] dark:text-sky-100">
                          {tr('Chọn "Thêm vào MH chính" (Add to Home Screen)', 'Tap "Add to Home Screen"')}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          {tr(
                            'Cuộn danh sách xuống, chọn biểu tượng dấu cộng ➕ "Thêm vào MH chính" → bấm "Thêm" ở góc phải trên.',
                            'Scroll down the share sheet, tap ➕ "Add to Home Screen", then tap "Add" at the top right.'
                          )}
                        </p>
                      </div>
                    </li>
                  </ol>
                )}

                {selectedTab === 'android' && (
                  <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                    <li className="flex items-start gap-3 p-3 rounded-xl bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73]">
                      <span className="w-6 h-6 rounded-full bg-[#0055B8] text-white font-extrabold text-xs flex items-center justify-center flex-shrink-0">
                        1
                      </span>
                      <div className="leading-relaxed">
                        <div className="font-bold text-[#002B5C] dark:text-sky-100">
                          {tr('Mở bằng Chrome / Edge và bấm menu ⋮ góc phải trên', 'Open in Chrome / Edge and tap ⋮ menu')}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          {tr(
                            'Nếu nút "Cài đặt ngay (1 chạm)" hiện phía trên, bạn chỉ cần bấm trực tiếp nút đó.',
                            'If the "Install Now (1-Tap)" button appears above, just tap it directly.'
                          )}
                        </p>
                      </div>
                    </li>
                    <li className="flex items-start gap-3 p-3 rounded-xl bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73]">
                      <span className="w-6 h-6 rounded-full bg-[#0055B8] text-white font-extrabold text-xs flex items-center justify-center flex-shrink-0">
                        2
                      </span>
                      <div className="leading-relaxed">
                        <div className="font-bold text-[#002B5C] dark:text-sky-100">
                          {tr('Chọn "Cài đặt ứng dụng" / "Thêm vào màn hình chính"', 'Tap "Install app" or "Add to Home screen"')}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          {tr(
                            'Xác nhận "Cài đặt" — biểu tượng CUni Exam sẽ xuất hiện ngay trên màn hình chính Android.',
                            'Confirm "Install" — the CUni Exam app icon will appear right on your Android home screen.'
                          )}
                        </p>
                      </div>
                    </li>
                  </ol>
                )}

                {selectedTab === 'desktop' && (
                  <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                    <li className="flex items-start gap-3 p-3 rounded-xl bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73]">
                      <span className="w-6 h-6 rounded-full bg-[#0055B8] text-white font-extrabold text-xs flex items-center justify-center flex-shrink-0">
                        1
                      </span>
                      <div className="leading-relaxed">
                        <div className="font-bold text-[#002B5C] dark:text-sky-100">
                          {tr('Mở bằng Google Chrome hoặc Microsoft Edge', 'Open in Google Chrome or Microsoft Edge')}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          {tr(
                            'Bấm vào biểu tượng Cài đặt (màn hình có mũi tên tải xuống) ở góc phải thanh địa chỉ URL, hoặc chọn Menu ⋮ → Lưu và chia sẻ → Cài đặt trang dưới dạng ứng dụng.',
                            'Click the Install icon at the right side of the address bar, or open Menu ⋮ → Cast, save, and share → Install page as app.'
                          )}
                        </p>
                      </div>
                    </li>
                  </ol>
                )}
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed bg-slate-50 dark:bg-[#081224] border border-slate-200/70 dark:border-[#182A46] rounded-xl px-3 py-2">
                💡{' '}
                {tr(
                  'Mẹo: Trên điện thoại, hãy mở qua link HTTPS từ mục "Chia sẻ QR" (trycloudflare.com) để trình duyệt kích hoạt đầy đủ tính năng cài đặt app PWA.',
                  'Tip: On phones, open via the HTTPS link from "Share QR" (trycloudflare.com) so your browser enables full PWA installation.'
                )}
              </p>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            className="btn-secondary w-full text-xs font-bold"
          >
            {tr('Đã hiểu', 'Got it')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
