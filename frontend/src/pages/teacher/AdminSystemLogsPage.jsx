import { useState, useEffect, useCallback, Fragment } from 'react';
import { Link } from 'react-router-dom';
import { adminAPI } from '../../api/endpoints';
import { useAuth } from '../../contexts/useAuth';
import { useLanguage } from '../../contexts/useLanguage';
import Spinner from '../../components/Spinner';

const LEVEL_STYLES = {
  ERROR: 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
  WARN: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
  INFO: 'bg-sky-100 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
  DEBUG: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const CLASS_STYLES = {
  '2xx': 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  '3xx': 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  '4xx': 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  '5xx': 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
};

const INITIAL_FILTERS = {
  date: '',
  stream: 'app',
  userInput: '',
  traceId: '',
  sessionId: '',
  level: '',
  component: '',
  responseClass: '',
  q: '',
  limit: 100,
};

export default function AdminSystemLogsPage() {
  const { user } = useAuth();
  const { tr, locale } = useLanguage();

  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(INITIAL_FILTERS);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedKey, setExpandedKey] = useState(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const fetchLogs = useCallback(async (activeFilters) => {
    if (!user?.is_admin) return;
    setLoading(true);
    setError('');
    try {
      const params = {
        stream: activeFilters.stream || 'app',
        limit: activeFilters.limit || 100,
      };
      if (activeFilters.date) params.date = activeFilters.date;
      if (activeFilters.traceId.trim()) params.trace_id = activeFilters.traceId.trim();
      if (activeFilters.sessionId.trim()) params.session_id = activeFilters.sessionId.trim();
      if (activeFilters.level) params.level = activeFilters.level;
      if (activeFilters.component) params.component = activeFilters.component;
      if (activeFilters.responseClass) params.response_class = activeFilters.responseClass;
      if (activeFilters.q.trim()) params.q = activeFilters.q.trim();

      const rawUser = activeFilters.userInput.trim();
      if (rawUser) {
        if (/^\d+$/.test(rawUser)) {
          params.user_id = Number(rawUser);
        } else {
          params.user_email = rawUser;
        }
      }

      const { data } = await adminAPI.getSystemLogs(params);
      setResult(data);
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          tr('Không thể tải nhật ký hệ thống.', 'Failed to load system logs.')
      );
    } finally {
      setLoading(false);
    }
  }, [user?.is_admin, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchLogs(appliedFilters);
      }
    });
    return () => {
      active = false;
    };
  }, [appliedFilters, fetchLogs]);

  const handleApply = (e) => {
    e.preventDefault();
    setExpandedKey(null);
    setAppliedFilters({ ...filters });
  };

  const handleQuickPatch = (patch) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    setExpandedKey(null);
    setAppliedFilters(next);
  };

  const handleReset = () => {
    setFilters(INITIAL_FILTERS);
    setExpandedKey(null);
    setAppliedFilters(INITIAL_FILTERS);
  };

  const handleExportJSON = () => {
    if (!result?.entries?.length) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `system-logs-${result.date || 'latest'}-${result.stream || 'app'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!user?.is_admin) {
    return (
      <div className="max-w-2xl mx-auto mt-10 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center shadow-sm">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          {tr('Khu vực dành riêng cho Quản trị viên', 'Administrator Access Only')}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
          {tr(
            'Chỉ tài khoản Quản trị viên (Admin) mới được phép tra cứu nhật ký hệ thống và truy vết trace_id.',
            'Only Administrator accounts are authorized to inspect structured system logs and trace_id timelines.'
          )}
        </p>
        <Link
          to="/teacher"
          className="inline-flex items-center justify-center mt-4 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
        >
          {tr('Quay lại trang Giảng viên', 'Back to Lecturer Dashboard')}
        </Link>
      </div>
    );
  }

  const entries = result?.entries || [];
  const summary = result?.summary || {
    total_scanned: 0,
    matched: 0,
    by_level: { INFO: 0, WARN: 0, ERROR: 0 },
    by_class: { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 },
  };
  const availableDates = result?.available_dates || [];
  const activeDate = result?.date || filters.date || '';

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-[#0A2540] via-[#0E3666] to-[#0055B8] p-5 sm:p-6 text-white shadow-lg border border-white/10">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold tracking-wide uppercase mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              {tr('Quản trị & Observability · JSON Daily Split', 'Admin Observability · Daily JSON Split')}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {tr('Nhật ký Hệ thống & Truy vết Người dùng', 'System Logs & User-Trace Console')}
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/90 mt-1 max-w-2xl">
              {tr(
                'Tra cứu trực tiếp log xoay vòng theo ngày (app.log & error.log), lọc theo email/ID sinh viên, phiên đăng nhập và bấm vào bất kỳ trace_id nào để xem trọn chuỗi HTTP → Auth → Service → SQL.',
                'Inspect daily rotating JSON logs (app.log & error.log), filter by user email/ID or session prefix, and click any trace_id to drill into the full HTTP → Auth → Service → SQL timeline.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-white/10 p-1 border border-white/15">
              <button
                type="button"
                onClick={() => handleQuickPatch({ stream: 'app' })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  appliedFilters.stream === 'app'
                    ? 'cmc-btn-white bg-white text-[#0A2540] shadow-sm'
                    : 'text-blue-100 hover:bg-white/10'
                }`}
              >
                app.log ({tr('Toàn bộ', 'All')})
              </button>
              <button
                type="button"
                onClick={() => handleQuickPatch({ stream: 'error' })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  appliedFilters.stream === 'error'
                    ? 'bg-rose-500 text-white shadow-sm'
                    : 'text-blue-100 hover:bg-white/10'
                }`}
              >
                error.log ({tr('Cảnh báo & Lỗi', 'Warn & Error')})
              </button>
            </div>

            <button
              type="button"
              onClick={() => fetchLogs(appliedFilters)}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white border border-white/20 transition-colors disabled:opacity-50"
            >
              {loading ? tr('Đang tải...', 'Refreshing...') : tr('Làm mới', 'Refresh')}
            </button>

            <button
              type="button"
              onClick={handleExportJSON}
              disabled={entries.length === 0}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-xs font-semibold text-white shadow-sm transition-colors disabled:opacity-40"
            >
              {tr('Xuất JSON', 'Export JSON')}
            </button>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {tr('Bản ghi khớp / Đã quét', 'Matched / Scanned')}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-slate-100">{summary.matched}</span>
            <span className="text-xs text-slate-400">/ {summary.total_scanned}</span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {activeDate ? `${activeDate} · ${appliedFilters.stream}.log` : `${appliedFilters.stream}.log`}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-600 dark:text-sky-400">
            INFO / 2xx
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-slate-100">{summary.by_level?.INFO || 0}</span>
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
              ({summary.by_class?.['2xx'] || 0} HTTP 2xx)
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {tr('Thao tác bình thường & sự kiện nghiệp vụ', 'Normal requests & domain events')}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
            WARN / 4xx
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-slate-100">{summary.by_level?.WARN || 0}</span>
            <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
              ({summary.by_class?.['4xx'] || 0} HTTP 4xx)
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {tr('Đăng nhập sai, vi phạm thi, slow query', 'Auth failures, violations, slow SQL')}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-rose-600 dark:text-rose-400">
            ERROR / 5xx
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-slate-100">{summary.by_level?.ERROR || 0}</span>
            <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              ({summary.by_class?.['5xx'] || 0} HTTP 5xx)
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {tr('Lỗi server, lỗi truy vấn DB hoặc panic', 'Server errors, DB errors or panics')}
          </div>
        </div>
      </div>

      {/* Filter Panel with 1-Click Presets & Collapsible Advanced Fields */}
      <form
        onSubmit={handleApply}
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3"
      >
        {/* 1-Click Friendly Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
              {tr('Lọc nhanh:', 'Quick views:')}
            </span>
            {[
              {
                id: 'all',
                label: tr('Tất cả hoạt động', 'All activity'),
                active: appliedFilters.stream === 'app' && !appliedFilters.component && !appliedFilters.level,
                patch: { stream: 'app', component: '', level: '', responseClass: '' },
              },
              {
                id: 'errors',
                label: tr('⚠ Chỉ Lỗi & Cảnh báo', '⚠ Warnings & Errors'),
                active: appliedFilters.stream === 'error' && !appliedFilters.component,
                patch: { stream: 'error', component: '', level: '', responseClass: '' },
              },
              {
                id: 'auth',
                label: tr('🔐 Đăng nhập & Bảo mật', '🔐 Auth & Security'),
                active: appliedFilters.component === 'auth',
                patch: { stream: 'app', component: 'auth', level: '', responseClass: '' },
              },
              {
                id: 'exam',
                label: tr('📝 Phòng thi & Nộp bài', '📝 Exams & Submissions'),
                active: appliedFilters.component === 'exam',
                patch: { stream: 'app', component: 'exam', level: '', responseClass: '' },
              },
              {
                id: 'gorm',
                label: tr('🐢 Truy vấn CSDL', '🐢 Database SQL'),
                active: appliedFilters.component === 'gorm',
                patch: { stream: 'app', component: 'gorm', level: '', responseClass: '' },
              },
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleQuickPatch(preset.patch)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  preset.active
                    ? 'bg-[#0055B8] text-white border-[#0055B8] shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowAdvancedFilters((v) => !v)}
            className="text-[11px] font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline whitespace-nowrap"
          >
            {showAdvancedFilters || appliedFilters.traceId || appliedFilters.sessionId
              ? tr('Thu gọn lọc nâng cao ▲', 'Hide advanced ▲')
              : tr('Bộ lọc nâng cao (Trace / HTTP) ▼', 'Advanced filters (Trace / HTTP) ▼')}
          </button>
        </div>

        {/* Clean Essential Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {tr('Tìm theo người dùng (Email hoặc User ID)', 'Filter by User (Email or User ID)')}
            </label>
            <input
              type="text"
              value={filters.userInput}
              onChange={(e) => setFilters((f) => ({ ...f, userInput: e.target.value }))}
              placeholder={tr('VD: student@test.com hoặc 2', 'e.g. student@test.com or 2')}
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          <div className="lg:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {tr('Tìm từ khóa (Đường dẫn, mã lỗi, nội dung)', 'Search keyword (Path, code, message)')}
            </label>
            <input
              type="text"
              value={filters.q}
              onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
              placeholder={tr('VD: SESSION_REVOKED, /submit...', 'e.g. SESSION_REVOKED, /submit...')}
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {tr('Ngày log', 'Log Date')}
            </label>
            <select
              value={filters.date}
              onChange={(e) => handleQuickPatch({ date: e.target.value })}
              className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              <option value="">{tr('Mới nhất', 'Latest')}</option>
              {availableDates.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 px-3 py-2 rounded-xl bg-[#0055B8] hover:bg-[#004494] text-white text-xs font-semibold transition-colors"
            >
              {tr('Tìm', 'Search')}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors"
            >
              {tr('Xóa', 'Reset')}
            </button>
          </div>
        </div>

        {/* Advanced Technical Filters (Collapsible) */}
        {(showAdvancedFilters || appliedFilters.traceId || appliedFilters.sessionId) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800">
            <div className="lg:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Trace ID
              </label>
              <input
                type="text"
                value={filters.traceId}
                onChange={(e) => setFilters((f) => ({ ...f, traceId: e.target.value }))}
                placeholder={tr('Dán trace_id để xem trọn 1 request...', 'Paste trace_id...')}
                className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {tr('Phiên (Session)', 'Session Prefix')}
              </label>
              <input
                type="text"
                value={filters.sessionId}
                onChange={(e) => setFilters((f) => ({ ...f, sessionId: e.target.value }))}
                placeholder="sid_a1b2c3d4"
                className="w-full px-3 py-2 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {tr('Mức độ', 'Level')}
              </label>
              <select
                value={filters.level}
                onChange={(e) => handleQuickPatch({ level: e.target.value })}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="">{tr('Tất cả', 'All')}</option>
                <option value="INFO">INFO</option>
                <option value="WARN">WARN</option>
                <option value="ERROR">ERROR</option>
                <option value="DEBUG">DEBUG</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {tr('Nhóm HTTP', 'HTTP Class')}
              </label>
              <select
                value={filters.responseClass}
                onChange={(e) => handleQuickPatch({ responseClass: e.target.value })}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="">{tr('Tất cả', 'All')}</option>
                <option value="2xx">2xx</option>
                <option value="3xx">3xx</option>
                <option value="4xx">4xx</option>
                <option value="5xx">5xx</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                {tr('Số dòng', 'Limit')}
              </label>
              <select
                value={filters.limit}
                onChange={(e) => handleQuickPatch({ limit: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
              </select>
            </div>
          </div>
        )}

        {/* Active drilldown pills */}
        {(appliedFilters.traceId || appliedFilters.userInput || appliedFilters.sessionId) && (
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {tr('Đang truy vết:', 'Active trace filters:')}
            </span>
            {appliedFilters.userInput && (
              <button
                type="button"
                onClick={() => handleQuickPatch({ userInput: '' })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-200 dark:border-blue-800"
              >
                <span>User: {appliedFilters.userInput}</span>
                <span aria-hidden="true">×</span>
              </button>
            )}
            {appliedFilters.traceId && (
              <button
                type="button"
                onClick={() => handleQuickPatch({ traceId: '' })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
              >
                <span>Trace: {appliedFilters.traceId}</span>
                <span aria-hidden="true">×</span>
              </button>
            )}
            {appliedFilters.sessionId && (
              <button
                type="button"
                onClick={() => handleQuickPatch({ sessionId: '' })}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800"
              >
                <span>Session: {appliedFilters.sessionId}</span>
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>
        )}
      </form>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Results Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {loading && !result ? (
          <div className="py-14 flex flex-col items-center justify-center gap-3">
            <Spinner size="md" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr('Đang đọc nhật ký hệ thống...', 'Reading structured logs...')}
            </p>
          </div>
        ) : entries.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              {tr('Không tìm thấy bản ghi log phù hợp.', 'No matching log entries found.')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {tr(
                'Thử xóa bớt bộ lọc, chuyển giữa app.log và error.log hoặc chọn ngày khác.',
                'Try clearing filters, switching between app.log and error.log, or picking another date.'
              )}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-2.5 py-3 whitespace-nowrap">{tr('Thời gian', 'Time')}</th>
                  <th className="px-2.5 py-3 whitespace-nowrap">{tr('Mức', 'Level')}</th>
                  <th className="px-2.5 py-3 whitespace-nowrap">{tr('Thành phần & Sự kiện', 'Component & Event')}</th>
                  <th className="px-2.5 py-3 whitespace-nowrap">{tr('Người dùng / Phiên', 'User / Session')}</th>
                  <th className="px-2.5 py-3 whitespace-nowrap">{tr('HTTP / Mã kết quả', 'HTTP / Code')}</th>
                  <th className="px-2.5 py-3 whitespace-nowrap text-right">Trace ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {entries.map((entry, idx) => {
                  const rowKey = `${entry.time}-${entry.trace_id || ''}-${idx}`;
                  const isExpanded = expandedKey === rowKey;
                  const levelCls = LEVEL_STYLES[entry.level] || LEVEL_STYLES.INFO;
                  const classCls = CLASS_STYLES[entry.response_class] || 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';
                  const parsedTime = entry.time ? new Date(entry.time) : null;
                  const timeLabel = parsedTime && !Number.isNaN(parsedTime.getTime())
                    ? parsedTime.toLocaleTimeString(locale, { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
                    : entry.time || '-';
                  const displayEmail = entry.user_email || entry.extra?.attempted_email || '';

                  return (
                    <Fragment key={rowKey}>
                      <tr
                        onClick={() => setExpandedKey(isExpanded ? null : rowKey)}
                        className={`cursor-pointer transition-colors ${
                          isExpanded
                            ? 'bg-blue-50/50 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-2.5 py-2.5 whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          {timeLabel}
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold border ${levelCls}`}>
                            {entry.level || 'INFO'}
                          </span>
                        </td>
                        <td className="px-2.5 py-2.5 max-w-[240px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {entry.component && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-[10px] font-semibold">
                                {entry.component}
                              </span>
                            )}
                            {entry.event && (
                              <span className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                                {entry.event}
                              </span>
                            )}
                          </div>
                          <div className="text-slate-800 dark:text-slate-200 font-medium truncate mt-0.5" title={entry.msg}>
                            {entry.msg}
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap max-w-[190px]">
                          {displayEmail || entry.user_id ? (
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickPatch({ userInput: displayEmail || String(entry.user_id) });
                                }}
                                className="text-left text-blue-600 dark:text-blue-400 hover:underline font-medium truncate max-w-[180px]"
                                title={tr('Lọc tất cả log của người dùng này', 'Filter all logs for this user')}
                              >
                                {displayEmail || `User #${entry.user_id}`}
                              </button>
                              <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                                {entry.user_id ? <span>#{entry.user_id}</span> : null}
                                {entry.user_role ? <span className="uppercase">{entry.user_role}</span> : null}
                                {entry.session_id ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleQuickPatch({ sessionId: entry.session_id });
                                    }}
                                    className="font-mono text-purple-600 dark:text-purple-400 hover:underline"
                                    title={tr('Lọc theo phiên đăng nhập này', 'Filter by this login session')}
                                  >
                                    {entry.session_id}
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap max-w-[230px]">
                          {entry.method || entry.status ? (
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {entry.status ? (
                                  <span className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold flex-shrink-0 ${classCls}`}>
                                    {entry.status}
                                  </span>
                                ) : null}
                                <span
                                  className="font-mono text-[11px] text-slate-800 dark:text-slate-200 font-semibold truncate max-w-[175px]"
                                  title={`${entry.method || ''} ${entry.path || ''}`}
                                >
                                  {entry.method} {entry.path}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                {entry.response_code && <span>{entry.response_code}</span>}
                                {typeof entry.latency_ms === 'number' && (
                                  <span>{entry.latency_ms.toFixed(1)} ms</span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {typeof entry.latency_ms === 'number' ? `${entry.latency_ms.toFixed(1)} ms` : '—'}
                            </span>
                          )}
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap text-right">
                          {entry.trace_id ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQuickPatch({ traceId: entry.trace_id });
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 dark:bg-slate-800 dark:hover:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono text-[11px] transition-colors"
                              title={tr('Bấm để gom trọn chuỗi log có cùng trace_id', 'Click to trace full request lifecycle')}
                            >
                              {entry.trace_id.length > 10 ? `${entry.trace_id.slice(0, 10)}…` : entry.trace_id}
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/80 dark:bg-slate-950/60">
                          <td colSpan={6} className="px-4 py-3.5">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                              <div className="space-y-1.5">
                                <div>
                                  <span className="font-semibold text-slate-500 dark:text-slate-400">Timestamp: </span>
                                  <span className="font-mono text-slate-800 dark:text-slate-200">{entry.time}</span>
                                </div>
                                {entry.trace_id && (
                                  <div>
                                    <span className="font-semibold text-slate-500 dark:text-slate-400">Full Trace ID: </span>
                                    <span className="font-mono text-indigo-700 dark:text-indigo-300 break-all">{entry.trace_id}</span>
                                  </div>
                                )}
                                {entry.route && (
                                  <div>
                                    <span className="font-semibold text-slate-500 dark:text-slate-400">Route: </span>
                                    <span className="font-mono text-slate-800 dark:text-slate-200">{entry.route}</span>
                                  </div>
                                )}
                                {entry.query && (
                                  <div>
                                    <span className="font-semibold text-slate-500 dark:text-slate-400">Query (Redacted): </span>
                                    <span className="font-mono text-slate-800 dark:text-slate-200 break-all">{entry.query}</span>
                                  </div>
                                )}
                                {entry.client_ip && (
                                  <div>
                                    <span className="font-semibold text-slate-500 dark:text-slate-400">Client IP: </span>
                                    <span className="font-mono text-slate-800 dark:text-slate-200">{entry.client_ip}</span>
                                  </div>
                                )}
                                {entry.errors && (
                                  <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-mono break-all">
                                    {entry.errors}
                                  </div>
                                )}
                                {entry.sql && (
                                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-mono whitespace-pre-wrap break-all">
                                    {entry.sql}
                                  </div>
                                )}
                              </div>

                              <div>
                                <div className="font-semibold text-slate-500 dark:text-slate-400 mb-1">
                                  {tr('Chi tiết JSON đầy đủ', 'Structured JSON Payload')}
                                </div>
                                <pre className="p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto max-h-56">
                                  {JSON.stringify(entry, null, 2)}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
