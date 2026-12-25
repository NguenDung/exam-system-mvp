import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { adminAPI } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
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
  const [showTechDetails, setShowTechDetails] = useState(false);

  const loadOverview = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const res = await adminAPI.getOverview();
      setData(res.data);
      if (silent) setError('');
    } catch (err) {
      if (!silent) {
        setError(
          err?.response?.data?.error ||
            tr('Không thể tải dữ liệu tổng quan hệ thống.', 'Unable to load system overview.')
        );
      }
    } finally {
      if (!silent) setLoading(false);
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

  useLiveRefresh(() => loadOverview({ silent: true }), { pollIntervalMs: 20000 });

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

  const quickActions = [
    {
      to: '/directory',
      badge: tr('Tài khoản & Vai trò', 'Accounts & Roles'),
      badgeClass: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
      title: tr('Danh bạ & Phân quyền Toàn trường', 'University Directory & Roles'),
      desc: tr(
        'Tra cứu toàn bộ Giảng viên & Sinh viên, nâng/hạ vai trò tài khoản và kiểm tra hồ sơ theo Khoa.',
        'Search all lecturers & students, promote/demote account roles, and inspect department rosters.'
      ),
      meta: tr(`${users.teachers ?? 0} giảng viên · ${users.students ?? 0} sinh viên`, `${users.teachers ?? 0} lecturers · ${users.students ?? 0} students`),
      cta: tr('Mở Danh bạ →', 'Open Directory →'),
    },
    {
      to: '/admin/catalog',
      badge: tr('Cấu trúc Đào tạo', 'Academic Catalog'),
      badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
      title: tr('Quản lý Khoa / Viện & Học kỳ', 'Departments & Semesters'),
      desc: tr(
        'Thêm/sửa danh mục Khoa/Viện, mở học kỳ mới, chuyển học kỳ hiện hành hoặc lưu trữ kỳ đã kết thúc.',
        'Manage normalized departments, switch the current academic semester, or archive past terms.'
      ),
      meta: tr(`${academics.departments ?? 0} khoa · ${academics.semesters ?? 0} học kỳ`, `${academics.departments ?? 0} depts · ${academics.semesters ?? 0} semesters`),
      cta: tr('Cấu hình danh mục →', 'Manage Catalog →'),
    },
    {
      to: '/admin/audit-logs',
      badge: tr('Kiểm toán Nghiệp vụ', 'Audit Trail'),
      badgeClass: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
      title: tr('Lịch sử Tác động Nghiệp vụ (Audit Log)', 'Business Audit Ledger'),
      desc: tr(
        'Theo dõi minh bạch mọi hành động sửa điểm, chấm nhóm, xuất bản đề, duyệt phúc khảo và đổi danh mục toàn trường.',
        'Inspect all academic & admin actions — score edits, exam publishing, appeals, and catalog changes.'
      ),
      meta: tr('Lưu trữ PostgreSQL · Chống chối bỏ', 'PostgreSQL ledger · Tamper-evident'),
      cta: tr('Mở Kiểm toán →', 'Open Audit Trail →'),
    },
    {
      to: '/admin/logs',
      badge: tr('Giám sát & Sự cố', 'Monitoring & Logs'),
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
      title: tr('Nhật ký Kỹ thuật & Truy vết', 'System Logs & Incident Tracer'),
      desc: tr(
        'Lọc nhanh lỗi đăng nhập, vi phạm phòng thi, sự cố API 4xx/5xx và truy vết thao tác theo từng tài khoản.',
        'Quickly filter login failures, exam violations, 4xx/5xx errors, and per-user activity timelines.'
      ),
      meta: tr(`${exams.flagged_attempts ?? 0} bài thi có cảnh báo vi phạm`, `${exams.flagged_attempts ?? 0} flagged exam attempts`),
      cta: tr('Mở Nhật ký →', 'Open Logs →'),
    },
    {
      to: '/teacher',
      badge: tr('Vận hành Khảo thí', 'Exam Operations'),
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
      title: tr('Vào Cổng Giảng viên (Đề thi & Lớp)', 'Switch to Lecturer Portal'),
      desc: tr(
        'Quay về khu vực soạn đề thi, rút đề từ kho, mở lớp học phần, giám sát phòng thi và xử lý đơn phúc khảo.',
        'Return to exam authoring, question bank, course classes, live proctoring, and grade appeals.'
      ),
      meta: tr(`${exams.live_now ?? 0} ca đang mở · ${exams.pending_appeals ?? 0} phúc khảo chờ`, `${exams.live_now ?? 0} live exams · ${exams.pending_appeals ?? 0} pending appeals`),
      cta: tr('Mở Cổng Giảng viên →', 'Go to Lecturer Portal →'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0A2463] via-[#004E98] to-[#0077C8] text-white p-5 sm:p-6 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-[10px] font-bold uppercase tracking-wider text-[#FFE84D]">
              CUNI EXAM v2.2 · TRUNG TÂM QUẢN TRỊ
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-300/30 text-[11px] font-semibold text-emerald-100">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {tr('Hệ thống ổn định', 'System Healthy')} · {formatUptime(runtime.uptime_seconds)}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold mt-2 tracking-tight">
            {tr('Bảng điều khiển Quản trị Toàn trường', 'University Administration Dashboard')}
          </h1>
          <p className="text-xs sm:text-sm text-sky-100/90 mt-1">
            {academics.current_semester
              ? tr(
                  `Học kỳ đang áp dụng: ${academics.current_semester.name} (${academics.current_semester.code})`,
                  `Active Semester: ${academics.current_semester.name} (${academics.current_semester.code})`
                )
              : tr('Chưa chọn học kỳ hiện hành — bấm "Khoa & Học kỳ" để thiết lập.', 'No active semester set — open Departments & Semesters to configure.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold transition-colors"
          >
            {loading ? tr('Đang làm mới...', 'Refreshing...') : tr('↻ Làm mới số liệu', '↻ Refresh')}
          </button>
          <Link
            to="/admin/catalog"
            className="cmc-btn-white px-3.5 py-2 rounded-xl bg-white text-[#004E98] hover:bg-sky-50 text-xs font-extrabold shadow-sm transition-colors"
          >
            {tr('Khoa & Học kỳ →', 'Catalog →')}
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* 4 Clickable KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Link to="/directory" className="card p-5 space-y-1.5 hover:border-blue-400 dark:hover:border-blue-600 hover:shadow-md transition-all group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
              {tr('Tổng tài khoản', 'Total Accounts')}
            </span>
            <span className="text-xs text-blue-600 dark:text-blue-400 font-semibold group-hover:translate-x-0.5 transition-transform">→</span>
          </div>
          <div className="text-3xl font-extrabold text-[#0055B8] dark:text-[#56C8FF] tabular-nums">
            {users.total ?? 0}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              `${users.teachers ?? 0} giảng viên · ${users.students ?? 0} sinh viên · ${users.admins ?? 0} admin`,
              `${users.teachers ?? 0} lecturers · ${users.students ?? 0} students · ${users.admins ?? 0} admins`
            )}
          </div>
        </Link>

        <Link to="/admin/catalog" className="card p-5 space-y-1.5 hover:border-indigo-400 dark:hover:border-indigo-600 hover:shadow-md transition-all group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
              {tr('Lớp học phần', 'Course Classes')}
            </span>
            <span className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold group-hover:translate-x-0.5 transition-transform">→</span>
          </div>
          <div className="text-3xl font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
            {academics.classrooms ?? 0}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              `${academics.departments ?? 0} khoa · ${academics.semesters ?? 0} học kỳ · ${academics.archived_classes ?? 0} lưu trữ`,
              `${academics.departments ?? 0} depts · ${academics.semesters ?? 0} semesters · ${academics.archived_classes ?? 0} archived`
            )}
          </div>
        </Link>

        <Link to="/schedule" className="card p-5 space-y-1.5 hover:border-emerald-400 dark:hover:border-emerald-600 hover:shadow-md transition-all group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
              {tr('Lượt thi trực tiếp', 'Live Attempts')}
            </span>
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold group-hover:translate-x-0.5 transition-transform">→</span>
          </div>
          <div className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {exams.live_attempts ?? 0}
            <span className="text-sm font-semibold text-slate-400 ml-1.5">
              / {exams.live_now ?? 0} {tr('ca mở', 'live')}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              `Tổng ${exams.total ?? 0} đề (${exams.practice_mode ?? 0} luyện tập) · ${exams.total_attempts ?? 0} lượt thi`,
              `${exams.total ?? 0} exams (${exams.practice_mode ?? 0} practice) · ${exams.total_attempts ?? 0} attempts`
            )}
          </div>
        </Link>

        <Link to="/admin/logs" className="card p-5 space-y-1.5 hover:border-amber-400 dark:hover:border-amber-600 hover:shadow-md transition-all group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
              {tr('Phúc khảo & Vi phạm', 'Appeals & Flags')}
            </span>
            <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold group-hover:translate-x-0.5 transition-transform">→</span>
          </div>
          <div className="text-3xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">
            {exams.pending_appeals ?? 0}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              `Đơn chờ xử lý · ${exams.flagged_attempts ?? 0} bài có cảnh báo`,
              `Pending appeals · ${exams.flagged_attempts ?? 0} flagged attempts`
            )}
          </div>
        </Link>
      </div>

      {/* University-Wide Visual Analytics (7-Day Activity + Department Pass Rates) */}
      {data?.analytics && (() => {
        const daily = data.analytics.daily_attempts_7d || [];
        const depts = data.analytics.department_stats || [];
        const maxDayAttempts = Math.max(1, ...daily.map((d) => Number(d.total_attempts || 0)));

        return (
          <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {/* 7-Day Activity Bar Chart */}
            <div className="card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    {tr('Hoạt động Khảo thí 7 ngày gần nhất', 'Exam Activity (Last 7 Days)')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr('Số lượt sinh viên bắt đầu & nộp bài theo từng ngày', 'Daily started & submitted attempts across all classes')}
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EBF5FF] text-[#0055B8] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF]">
                  {tr(`${daily.reduce((s, d) => s + (d.total_attempts || 0), 0)} lượt / 7 ngày`, `${daily.reduce((s, d) => s + (d.total_attempts || 0), 0)} / 7d`)}
                </span>
              </div>

              <div className="grid grid-cols-7 gap-2 items-end h-40 pt-4 pb-1 px-1">
                {daily.map((pt) => {
                  const total = Number(pt.total_attempts || 0);
                  const completed = Number(pt.completed_attempts || 0);
                  const heightPct = total > 0 ? Math.max(12, Math.round((total / maxDayAttempts) * 100)) : 4;
                  return (
                    <div
                      key={pt.date}
                      className="flex flex-col items-center justify-end h-full gap-1.5 group"
                      title={`${pt.date}: ${total} lượt (${completed} đã nộp${pt.avg_score_10 ? `, TB ${pt.avg_score_10}/10` : ''})`}
                    >
                      <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                        {total > 0 ? total : '0'}
                      </span>
                      <div className="w-full max-w-[36px] flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-lg transition-all duration-300 ${
                            total > 0
                              ? 'bg-gradient-to-t from-[#0055B8] to-[#009FE3] group-hover:brightness-110 shadow-sm'
                              : 'bg-slate-200 dark:bg-slate-800'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        {pt.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Department Pass Rate & Average Score (Scalable Horizontal Bars) */}
            <div className="card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    {tr('Tỷ lệ Đạt & Điểm TB theo Khoa / Viện', 'Pass Rate & Avg Score by Department')}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr('Tính theo các bài đã nộp quy đổi thang 10 (Đạt ≥ 5.0)', 'Based on completed exams normalized to 10-pt scale (Pass ≥ 5.0)')}
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {tr(`${depts.length} đơn vị`, `${depts.length} depts`)}
                </span>
              </div>

              {depts.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  {tr('Chưa có dữ liệu điểm thi theo Khoa.', 'No department exam data yet.')}
                </div>
              ) : (
                <div className="space-y-3 max-h-48 overflow-y-auto pr-1">
                  {depts.map((dept) => {
                    const hasAttempts = dept.completed_attempts > 0;
                    const rate = Number(dept.pass_rate_pct || 0);
                    const barColor = !hasAttempts
                      ? 'bg-slate-300 dark:bg-slate-700'
                      : rate >= 80
                        ? 'bg-emerald-500'
                        : rate >= 60
                          ? 'bg-[#009FE3]'
                          : 'bg-amber-500';
                    return (
                      <div key={dept.department} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-100 truncate" title={dept.department}>
                            {dept.department}
                          </span>
                          <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap flex-shrink-0">
                            {hasAttempts
                              ? tr(
                                  `Đạt ${rate.toFixed(0)}% · TB ${Number(dept.avg_score_10).toFixed(2)} (${dept.completed_attempts} bài)`,
                                  `${rate.toFixed(0)}% pass · Avg ${Number(dept.avg_score_10).toFixed(2)} (${dept.completed_attempts})`
                                )
                              : tr(`${dept.students} SV · Chưa có bài nộp`, `${dept.students} students · No attempts`)}
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                            style={{ width: `${hasAttempts ? Math.max(6, Math.min(100, rate)) : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        );
      })()}

      {/* Action-First Quick Action Hub */}
      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
            {tr('Các khu vực quản trị chính', 'Core Administration Areas')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              'Chọn nhanh chức năng bạn cần thao tác — mọi công cụ quản trị đều tập trung tại đây.',
              'Jump straight to the management area you need.'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {quickActions.map((act) => (
            <Link
              key={act.to}
              to={act.to}
              className="card p-5 flex flex-col justify-between gap-4 hover:border-blue-400 dark:hover:border-blue-600 hover:shadow-md transition-all group"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${act.badgeClass}`}>
                    {act.badge}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {act.meta}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-[#0055B8] dark:group-hover:text-[#56C8FF] transition-colors">
                  {act.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {act.desc}
                </p>
              </div>
              <div className="text-xs font-bold text-[#0055B8] dark:text-[#56C8FF]">
                {act.cta}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Collapsible Technical / DevOps Health Panel (cleanly tucked away for non-technical admins) */}
      <section className="card overflow-hidden">
        <button
          type="button"
          onClick={() => setShowTechDetails((v) => !v)}
          className="w-full px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
        >
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {tr('Thông số Kỹ thuật & Hạ tầng (Dành cho IT / DevOps)', 'Technical Runtime & Database Migrations (IT / DevOps)')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                `SSE: ${runtime.sse_active_connections ?? 0} luồng · DB Pool: ${runtime.db_in_use_connections ?? 0}/${runtime.db_open_connections ?? 0} · ${migrations.length} bản SQL migration`,
                `SSE: ${runtime.sse_active_connections ?? 0} streams · DB Pool: ${runtime.db_in_use_connections ?? 0}/${runtime.db_open_connections ?? 0} · ${migrations.length} SQL migrations`
              )}
            </p>
          </div>
          <span className="px-3 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            {showTechDetails ? tr('Thu gọn ▲', 'Hide ▲') : tr('Xem chi tiết ▼', 'Inspect ▼')}
          </span>
        </button>

        {showTechDetails && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {tr('Hạ tầng Runtime', 'Server Runtime')}
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                  <div className="text-slate-500 dark:text-slate-400">{tr('Thời gian chạy', 'Uptime')}</div>
                  <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                    {formatUptime(runtime.uptime_seconds)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                  <div className="text-slate-500 dark:text-slate-400">{tr('Luồng SSE trực tiếp', 'Active SSE')}</div>
                  <div className="text-base font-bold font-mono text-[#0055B8] dark:text-[#56C8FF] mt-1">
                    {runtime.sse_active_connections ?? 0}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                  <div className="text-slate-500 dark:text-slate-400">{tr('DB Pool (Mở / Dùng)', 'DB Pool (Open / Use)')}</div>
                  <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                    {runtime.db_open_connections ?? 0} / {runtime.db_in_use_connections ?? 0}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70">
                  <div className="text-slate-500 dark:text-slate-400">{tr('Kho / Câu hỏi đề', 'Bank / Exam Qs')}</div>
                  <div className="text-base font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                    {exams.bank_items ?? 0} / {exams.questions ?? 0}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {tr('Lịch sử SQL Migrations', 'Applied SQL Migrations')}
                </h3>
                <span className="text-xs font-mono text-slate-500">{migrations.length}</span>
              </div>
              {migrations.length === 0 ? (
                <p className="text-xs text-slate-500">{tr('Chưa có bản ghi migration.', 'No migrations recorded.')}</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {migrations.map((m) => (
                    <div
                      key={m.version}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-[#0055B8] dark:text-[#56C8FF] truncate">{m.version}</div>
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
        )}
      </section>
    </div>
  );
}
