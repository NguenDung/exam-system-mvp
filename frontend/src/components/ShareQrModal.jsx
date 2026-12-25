import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { systemAPI } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';
import { usePwa } from '../contexts/usePwa';
import { CmcLogoMark } from './CmcBrand';

/**
 * Instant Mobile & Remote Share QR Modal.
 * Automatically loads the live Cloudflare Quick Tunnel public HTTPS URL from `/api/system/share`
 * (created automatically on `docker compose up -d`) and renders a crisp offline QR PNG data URL
 * so anyone with a phone or laptop can scan and test CUni Exam immediately.
 */
export default function ShareQrModal({ open, onClose }) {
  const { tr } = useLanguage();
  const { openInstallModal } = usePwa();
  const [loading, setLoading] = useState(false);
  const [tunnelEnabled, setTunnelEnabled] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const loadShareInfo = useCallback(async () => {
    setLoading(true);
    let resolvedUrl = window.location.origin;
    let isPublic = false;

    try {
      const { data } = await systemAPI.getShareInfo();
      if (data?.enabled && data?.public_url) {
        resolvedUrl = data.public_url;
        isPublic = true;
      }
    } catch {
      // Fallback to current window origin if backend share info is unavailable
    }

    setTunnelEnabled(isPublic);
    setShareUrl(resolvedUrl);

    try {
      const dataUrl = await QRCode.toDataURL(resolvedUrl, {
        width: 260,
        margin: 2,
        color: {
          dark: '#00204A',
          light: '#FFFFFF',
        },
        errorCorrectionLevel: 'M',
      });
      setQrDataUrl(dataUrl);
    } catch {
      setQrDataUrl('');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadShareInfo();
    });
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, loadShareInfo, onClose]);

  // Auto-poll every 3s while the modal is open and tunnel is still registering (~30s max)
  useEffect(() => {
    if (!open || tunnelEnabled) return undefined;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      loadShareInfo();
      if (tries >= 10) {
        clearInterval(timer);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [open, tunnelEnabled, loadShareInfo]);

  if (!open) return null;

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard?.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be restricted in non-HTTPS contexts
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-5 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={tr('Chia sẻ mã QR mở trên điện thoại', 'Share QR Code for Mobile')}
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#1E3A63] shadow-2xl overflow-hidden animate-scale-in">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#00357A] via-[#0066B3] to-[#009FE3] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <CmcLogoMark size="md" variant="glass" />
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-sky-200">
                {tr('CHIA SẺ NHANH · ĐIỆN THOẠI & MÁY KHÁC', 'INSTANT SHARE · PHONE & REMOTE PC')}
              </div>
              <h3 className="text-base font-bold leading-tight truncate">
                {tr('Quét mã QR để vào CUni Exam', 'Scan QR to Open CUni Exam')}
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

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Status badge */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {tunnelEnabled ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {tr('Đang phát link HTTPS công khai (4G/5G/WiFi)', 'Live Public HTTPS Tunnel (4G/5G/WiFi)')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                {tr('Đang dùng địa chỉ cục bộ (Chưa thấy Tunnel)', 'Local address (Public Tunnel not ready)')}
              </span>
            )}
            <button
              type="button"
              onClick={loadShareInfo}
              disabled={loading}
              className="text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline disabled:opacity-50"
            >
              {loading ? tr('Đang tải...', 'Refreshing...') : tr('Làm mới', 'Refresh')}
            </button>
          </div>

          {/* QR Code Card */}
          <div className="flex flex-col items-center justify-center py-4 px-4 rounded-2xl bg-slate-50 dark:bg-[#081224] border border-slate-200 dark:border-[#1E3557]">
            {qrDataUrl ? (
              <div className="p-3 bg-white rounded-2xl shadow-md border border-slate-200">
                <img
                  src={qrDataUrl}
                  alt={tr('Mã QR truy cập CUni Exam', 'QR code for CUni Exam')}
                  className="w-56 h-56 block"
                />
              </div>
            ) : (
              <div className="w-56 h-56 rounded-xl bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs text-slate-500">
                {tr('Đang tạo mã QR...', 'Generating QR...')}
              </div>
            )}
            <p className="mt-3 text-xs text-center text-slate-600 dark:text-slate-300">
              {tunnelEnabled
                ? tr(
                    'Mở camera điện thoại hoặc Zalo quét mã này để vào web ngay — không cần cùng WiFi hay cài Docker!',
                    'Scan with any phone camera to open immediately over 4G/5G or WiFi — zero setup required!'
                  )
                : tr(
                    'Nếu mới bật Docker, bấm "Làm mới" sau vài giây hoặc chạy docker compose up -d để kích hoạt Public Tunnel.',
                    'If Docker just started, click "Refresh" in a few seconds or run docker compose up -d to enable Public Tunnel.'
                  )}
            </p>
          </div>

          {/* URL Copy Row */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(e) => e.target.select()}
              className="input font-mono text-xs py-2 flex-1 min-w-0 bg-slate-50 dark:bg-slate-900"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="btn-primary btn-sm whitespace-nowrap px-3.5 py-2 text-xs font-semibold"
            >
              {copied ? tr('✓ Đã chép', '✓ Copied') : tr('Chép link', 'Copy')}
            </button>
          </div>

          {/* Demo Accounts Quick Reference */}
          <div className="rounded-xl bg-[#F0F8FF] dark:bg-[#0F2342] border border-[#CBE6FF] dark:border-[#1E3F73] p-3 text-[11px] text-slate-700 dark:text-slate-200 space-y-1">
            <div className="font-bold text-[#002B5C] dark:text-sky-200">
              {tr('Tài khoản demo (Mật khẩu chung: 123456)', 'Demo Accounts (Shared Password: 123456)')}
            </div>
            <div className="flex items-center justify-between gap-2 font-mono">
              <span>{tr('Giảng viên:', 'Lecturer:')}</span>
              <strong>teacher@test.com</strong>
            </div>
            <div className="flex items-center justify-between gap-2 font-mono">
              <span>{tr('Sinh viên:', 'Student:')}</span>
              <strong>student@test.com / student3@test.com</strong>
            </div>
          </div>

          {/* PWA Add to Home Screen Tip */}
          <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/70 p-3 flex items-center justify-between gap-2.5 text-[11px]">
            <div className="text-emerald-900 dark:text-emerald-200 leading-snug">
              <strong>📱 {tr('Cài như App điện thoại:', 'Install as Mobile App:')}</strong>{' '}
              {tr(
                'Quét xong bấm "Cài App" hoặc Thêm vào màn hình chính để mở toàn màn hình.',
                'After scanning, tap "Install App" or Add to Home Screen for full-screen mode.'
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                onClose?.();
                openInstallModal();
              }}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] whitespace-nowrap flex-shrink-0 transition-colors"
            >
              {tr('Hướng dẫn', 'Guide')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
