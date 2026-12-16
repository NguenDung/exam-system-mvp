import { useEffect, useState } from 'react';
import { useLanguage } from '../contexts/useLanguage';

const ACCOUNT_NUMBER = '1021144316';
const ACCOUNT_HOLDER = 'NGUYEN TIEN DUNG';
const BANK_NAME = 'Vietcombank';

export default function DonateModal({ open, onClose }) {
  const { tr } = useLanguage();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyAccount = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(ACCOUNT_NUMBER).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="donate-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#1E3A63] shadow-2xl animate-scale-in text-slate-900 dark:text-slate-100"
      >
        <div className="bg-gradient-to-r from-[#00357A] via-[#0066B3] to-[#7C3AED] text-white px-5 py-4 flex items-center justify-between gap-3 rounded-t-2xl">
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-200">
              {tr('GÓC TIẾP SỨC TÁC GIẢ · CUNI EXAM', 'SUPPORT THE DEVELOPER · CUNI EXAM')}
            </div>
            <h3 id="donate-modal-title" className="text-base font-extrabold leading-tight mt-0.5">
              {tr('Mời tác giả một ly cà phê ☕', 'Buy the Dev a Coffee ☕')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng', 'Close')}
            className="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white text-lg leading-none flex-shrink-0 transition-colors"
          >
            &times;
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed text-center">
            {tr(
              'Nếu CUni Exam giúp buổi demo hoặc quản lý thi của bạn mượt hơn một chút, một ly cà phê nhỏ là động lực siêu to cho đội ngũ phát triển fix bug xuyên đêm!',
              'If CUni Exam made your exam workflow or live demo smoother, a small coffee goes a long way toward fueling late-night coding & bug fixes!'
            )}
          </p>

          {/* VietQR Card */}
          <div className="flex justify-center">
            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-[#243B5E] shadow-lg bg-slate-950 max-w-[260px] w-full">
              <img
                src="/brand/donate-vietqr.jpg"
                alt={`VietQR ${BANK_NAME} - ${ACCOUNT_HOLDER} - ${ACCOUNT_NUMBER}`}
                className="w-full h-auto block"
              />
            </div>
          </div>

          {/* Bank Details + 1-click Copy */}
          <div className="rounded-xl bg-slate-50 dark:bg-[#0E1E38] border border-slate-200/90 dark:border-[#1E3557] p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">{tr('Ngân hàng', 'Bank')}</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">{BANK_NAME}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">{tr('Chủ tài khoản', 'Account Name')}</span>
              <span className="font-bold text-slate-900 dark:text-slate-100">{ACCOUNT_HOLDER}</span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/80 dark:border-[#1B3154]">
              <span className="text-slate-500 dark:text-slate-400">{tr('Số tài khoản', 'Account No.')}</span>
              <div className="flex items-center gap-2">
                <code className="font-mono font-extrabold text-sm text-[#0055B8] dark:text-[#7CD4FF]">
                  {ACCOUNT_NUMBER}
                </code>
                <button
                  type="button"
                  onClick={handleCopyAccount}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#EBF5FF] hover:bg-[#D6ECFF] dark:bg-[#132C54] dark:hover:bg-[#1A3B6E] text-[#0055B8] dark:text-[#7CD4FF] border border-[#CBE6FF] dark:border-[#244A82] transition-colors"
                >
                  {copied ? tr('✓ Đã chép', '✓ Copied') : tr('Chép STK', 'Copy')}
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-center text-slate-400 dark:text-slate-500">
            {tr(
              'Cảm ơn tấm lòng vàng của bạn rất nhiều! Chúc kỳ thi & buổi demo 10 điểm trọn vẹn ✨',
              'Thank you so much for your kindness! Wishing you a flawless 10/10 demo ✨'
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
