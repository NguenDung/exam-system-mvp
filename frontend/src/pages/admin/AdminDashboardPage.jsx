import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { adminAPI } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import Spinner from '../../components/Spinner';

function formatUptime(sec) {
  const s = Math.max(0, Number(sec || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${s % 60}s`;
}

export default function AdminDashboardPage() {
  const { tr, locale } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminAPI.getOverview();
      setData(res.data);
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          tr('Không thể tải dữ liệu tổng quan hệ thống.', 'Unable to load system overview.')
      );
    } finally {
      setLoading(false);
    }
  }, [tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadOverview();
    });
    return () => {
      active = false;
    };
  }, [loadOverview]);

  if (loading && !data) {
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr('Đang tải số liệu toàn trường...', 'Loading university-wide metrics...')}
        </p>
      </div>
    );
  }

  const users = data?.users || {};
  const academics = data?.academics || {};
  const exams = data?.exams || {};
  const runtime = data?.runtime || {};
  const migrations = runtime.applied_migrations || [];

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-r from-[#0A2463] via-[#004E98] to-[#0077C8] text-white p-6 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-[#FFE84D]">
            CUNI EXAM v2.0 · ADMIN CONTROL CENTER
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold mt-2 tracking-tight">
            {tr('Bảng điều khiển Quản trị Toàn trường', 'University Administration Dashboard')}
          </h1>
          <p className="text-xs sm:text-sm text-sky-100/85 mt-1">
            {academics.current_semester
              ? tr(
                  `Học kỳ hiện hành: ${academics.current_semester.name} (${academics.current_semester.code})`,
                  `Current Semester: ${academics.current_semester.name} (${academics.current_semester.code})`
                )
              : tr('Chưa thiết lập học kỳ hiện hành', 'No active semester selected')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold transition-colors"
          >
            {loading ? tr('Đang làm mới...', 'Refreshing...') : tr('↻ Làm mới số liệu', '↻ Refresh Metrics')}
          </button>
          <Link
            to="/admin/catalog"
            className="px-3.5 py-2 rounded-xl bg-white text-[#004E98] hover:bg-sky-50 text-xs font-extrabold shadow-sm transition-colors"
          >
            {tr('Quản lý Khoa & Học kỳ →', 'Manage Departments & Semesters →')}
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card p-5 space-y-1">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
            {tr('Tổng tài khoản', 'Total Accounts')}
          </div>
          <div className="text-3xl font-extrabold text-[#0055B8] dark:text-[#56C8FF] tabular-nums">
            {users.total ?? 0}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 pt-1">
            {tr(
              `${users.teachers ?? 0} giảng viên · ${users.students ?? 0} sinh viên · ${users.admins ?? 0} admin`,
              `${users.teachers ?? 0} lecturers · ${users.students ?? 0} students · ${users.admins ?? 0} admins`
            )}
          </div>
        </div>

        <div className="card p-5 space-y-1">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
            {tr('Học vụ & Lớp học phần', 'Academics & Classes')}
          </div>
          <div className="text-3xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
            {academics.classrooms ?? 0}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 pt-1">
            {tr(
              `${academics.departments ?? 0} khoa · ${academics.semesters ?? 0} học kỳ · ${academics.archived_classes ?? 0} lớp lưu trữ`,
              `${academics.departments ?? 0} depts · ${academics.semesters ?? 0} semesters · ${academics.archived_classes ?? 0} archived`
            )}
          </div>
        </div>

        <div className="card p-5 space-y-1">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
            {tr('Ca thi & Lượt thi trực tiếp', 'Live Exams & Active Attempts')}
          </div>
          <div className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {exams.live_attempts ?? 0}
            <span className="text-sm font-semibold text-slate-400 ml-1.5">
              / {exams.live_now ?? 0} {tr('ca mở', 'live')}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 pt-1">
            {tr(
              `Tổng ${exams.total ?? 0} đề (${exams.practice_mode ?? 0} luyện tập) · ${exams.total_attempts ?? 0} lượt thi`,
              `${exams.total ?? 0} total exams (${exams.practice_mode ?? 0} practice) · ${exams.total_attempts ?? 0} attempts`
            )}
          </div>
        </div>

        <div className="card p-5 space-y-1">
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
            {tr('Cảnh báo & Phúc khảo', 'Proctoring & Appeals')}
          </div>
          <div className="text-3xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
            {exams.pending_appeals ?? 0}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 pt-1">
            {tr(
              `Đơn phúc khảo chờ xử lý · ${exams.flagged_attempts ?? 0} bài có vi phạm`,
              `Pending appeals · ${exams.flagged_attempts ?? 0} flagged attempts`
            )}
          </div>
        </div>
      </div>

      {/* Infrastructure Runtime & Versioned Migrations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {tr('Hạ tầng & Thời gian thực (Runtime)', 'Runtime & Real-Time Health')}
            </h2>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              {tr('Đang hoạt động', 'Healthy')}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
              <div className="text-slate-500 dark:text-slate-400">{tr('Thời gian chạy (Uptime)', 'Server Uptime')}</div>
              <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                {formatUptime(runtime.uptime_seconds)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
              <div className="text-slate-500 dark:text-slate-400">{tr('Kết nối SSE trực tiếp', 'Active SSE Streams')}</div>
              <div className="text-base font-bold font-mono text-[#0055B8] dark:text-[#56C8FF] mt-1">
                {runtime.sse_active_connections ?? 0}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
              <div className="text-slate-500 dark:text-slate-400">{tr('Kết nối DB (Open / In-Use)', 'DB Pool (Open / In-Use)')}</div>
              <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                {runtime.db_open_connections ?? 0} / {runtime.db_in_use_connections ?? 0}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
              <div className="text-slate-500 dark:text-slate-400">{tr('Kho & Câu hỏi thi', 'Question Bank / Exam Qs')}</div>
              <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                {exams.bank_items ?? 0} / {exams.questions ?? 0}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link to="/admin/logs" className="btn-secondary text-xs">
              {tr('Mở Trình truy vết Log →', 'Open System Log Tracer →')}
            </Link>
            <Link to="/directory" className="btn-secondary text-xs">
              {tr('Quản trị Danh bạ & Quyền →', 'Manage Directory & Roles →')}
            </Link>
          </div>
        </div>

        <div className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {tr('Lịch sử SQL Migrations (schema_migrations)', 'Applied SQL Migrations')}
            </h2>
            <span className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400">
              {migrations.length} {tr('phiên bản', 'applied')}
            </span>
          </div>
          {migrations.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr('Chưa có bản ghi migration nào.', 'No migration records found.')}
            </p>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {migrations.map((m) => (
                <div
                  key={m.version}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-[#0055B8] dark:text-[#56C8FF] truncate">
                      {m.version}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 truncate">{m.name}</div>
                  </div>
                  <div className="text-[11px] text-slate-400 whitespace-nowrap font-mono">
                    {m.applied_at ? new Date(m.applied_at).toLocaleString(locale) : '—'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
