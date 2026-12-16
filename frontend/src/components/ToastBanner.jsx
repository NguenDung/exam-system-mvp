export default function ToastBanner({ toast }) {
  if (!toast) return null;
  return (
    <div
      className={`fixed top-4 right-4 z-[60] px-4 py-3 rounded-xl shadow-lg text-white text-sm font-medium flex items-center gap-3 ${
        toast.type === 'error' ? 'bg-rose-700' : 'bg-emerald-700'
      }`}
    >
      <span>{toast.msg}</span>
      {toast.action && (
        <button
          type="button"
          onClick={toast.action.onClick}
          className="underline font-bold text-white hover:text-emerald-100 whitespace-nowrap"
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}
