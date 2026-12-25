import { useState, useEffect, useCallback } from 'react';
import { teacherAPI } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';
import Spinner from './Spinner';

function formatCountdown(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

/**
 * Live Proctoring Dashboard tab for TeacherExamDetailPage.
 * Auto-polls GET /api/teacher/exams/:id/live every 5s and lets teachers extend time
 * (+5/+10/+15m) or force-submit any active student attempt in real time.
 */
export default function LiveProctoringPanel({ examId, onInspectAttempt, showToast, onMutated }) {
  const { locale, tr } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [tickOffset, setTickOffset] = useState(0);
  const [filter, setFilter] = useState('all'); // 'all' | 'in_progress' | 'violated' | 'completed'
  const [search, setSearch] = useState('');

  // Action modals
  const [extendTarget, setExtendTarget] = useState(null);
  const [extendMinutes, setExtendMinutes] = useState(5);
  const [extendReason, setExtendReason] = useState('');
  const [forceTarget, setForceTarget] = useState(null);
  const [forceReason, setForceReason] = useState('');
  const [busyId, setBusyId] = useState(null);

  const fetchSnapshot = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      try {
        const { data: res } = await teacherAPI.getLiveMonitor(examId);
        setData(res);
        setError('');
        setLastSyncedAt(new Date());
        setTickOffset(0);
      } catch (err) {
        if (!silent) {
          setError(err.response?.data?.error || tr('Không thể tải dữ liệu giám sát phòng thi.', 'Failed to load live proctoring data.'));
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [examId, tr]
  );

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchSnapshot({ silent: false });
      }
    });
    return () => {
      active = false;
    };
  }, [fetchSnapshot]);

  // Auto-poll every 5 seconds while enabled + instant SSE push trigger
  useEffect(() => {
    if (!autoRefresh) return undefined;
    const poll = setInterval(() => {
      fetchSnapshot({ silent: true });
    }, 5000);
    const handleSSE = (event) => {
      const detail = event?.detail;
      if (!detail || detail.type !== 'proctoring_update') return;
      const payloadExamId = detail.data?.exam_id;
      if (payloadExamId && Number(payloadExamId) !== Number(examId)) return;
      fetchSnapshot({ silent: true });
    };
    window.addEventListener('app:sse', handleSSE);
    return () => {
      clearInterval(poll);
      window.removeEventListener('app:sse', handleSSE);
    };
  }, [autoRefresh, examId, fetchSnapshot]);

  // Smooth 1-second local countdown interpolation between polls
  useEffect(() => {
    const t = setInterval(() => {
      setTickOffset((n) => n + 1);
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const handleQuickExtend = async (attempt, minutes, reason = '') => {
    setBusyId(attempt.attempt_id);
    try {
      const { data: res } = await teacherAPI.extendAttemptTime(attempt.attempt_id, {
        extra_minutes: minutes,
        reason: reason.trim(),
      });
      showToast(
        res.message ||
          tr(
            `Đã gia hạn +${minutes} phút cho ${attempt.full_name}`,
            `Extended +${minutes} min for ${attempt.full_name}`
          )
      );
      setExtendTarget(null);
      setExtendReason('');
      await fetchSnapshot({ silent: true });
      onMutated?.();
    } catch (err) {
      showToast(err.response?.data?.error || tr('Gia hạn thời gian thất bại.', 'Failed to extend attempt time.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleForceSubmit = async () => {
    if (!forceTarget) return;
    setBusyId(forceTarget.attempt_id);
    try {
      const { data: res } = await teacherAPI.forceSubmitAttempt(forceTarget.attempt_id, {
        reason: forceReason.trim(),
      });
      showToast(
        res.message ||
          tr(
            `Đã thu bài thành công của ${forceTarget.full_name}`,
            `Force-submitted ${forceTarget.full_name}'s exam`
          )
      );
      setForceTarget(null);
      setForceReason('');
      await fetchSnapshot({ silent: true });
      onMutated?.();
    } catch (err) {
      showToast(err.response?.data?.error || tr('Buộc thu bài thất bại.', 'Failed to force-submit attempt.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-5 text-center space-y-3">
        <p className="text-sm text-rose-700 dark:text-rose-300 font-medium">{error}</p>
        <button type="button" onClick={() => fetchSnapshot({ silent: false })} className="btn-secondary btn-sm">
          {tr('Thử lại', 'Retry')}
        </button>
      </div>
    );
  }

  const summary = data?.summary || { total_attempts: 0, in_progress: 0, completed: 0, flagged_violations: 0 };
  const attempts = data?.attempts || [];
  const totalQ = data?.total_questions || 0;
  const qTerm = search.trim().toLowerCase();

  const filtered = attempts.filter((a) => {
    if (filter === 'in_progress' && a.status !== 'in_progress') return false;
    if (filter === 'completed' && a.status !== 'completed') return false;
    if (filter === 'violated' && Number(a.violation_count || 0) <= 0) return false;
    if (!qTerm) return true;
    return (
      (a.full_name || '').toLowerCase().includes(qTerm) ||
      (a.email || '').toLowerCase().includes(qTerm) ||
      (a.student_code || '').toLowerCase().includes(qTerm)
    );
  });

  return (
    <div className="space-y-4">
      {/* Live Status Control Bar */}
      <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#182A46] p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5">
            {autoRefresh && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            )}
            <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${autoRefresh ? 'bg-emerald-500' : 'bg-slate-400'}`} />
          </span>
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {tr('Trung tâm Giám sát Phòng thi Trực tiếp', 'Live Exam Proctoring Console')}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {autoRefresh
                ? tr('Đẩy tức thời qua SSE · Dự phòng 5s', 'Real-time SSE push · 5s fallback')
                : tr('Đang tạm dừng tự động đồng bộ', 'Auto-sync paused')}
              {lastSyncedAt && (
                <span>
                  {' · '}
                  {tr('Cập nhật:', 'Updated:')} {lastSyncedAt.toLocaleTimeString(locale)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              autoRefresh
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                : 'btn-secondary'
            }`}
          >
            {autoRefresh ? tr('Đang bật Live (Tạm dừng)', 'Live On (Pause)') : tr('Bật lại Live 5s', 'Resume 5s Live')}
          </button>
          <button type="button" onClick={() => fetchSnapshot({ silent: false })} className="btn-secondary btn-sm">
            {tr('Làm mới ngay', 'Refresh Now')}
          </button>
        </div>
      </div>

      {/* 4 Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-emerald-200/80 dark:border-emerald-800/60 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            {tr('Đang làm bài', 'In Progress')}
          </div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {summary.in_progress}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {tr('Thí sinh đang trong phòng thi', 'Active examinees now')}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#182A46] p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-sky-400">
            {tr('Đã nộp bài', 'Submitted')}
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {summary.completed}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {tr('Đã chấm điểm tự động', 'Auto-graded attempts')}
          </div>
        </div>

        <div
          className={`rounded-xl border p-4 shadow-sm ${
            summary.flagged_violations > 0
              ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/70'
              : 'bg-white dark:bg-[#0B1628] border-slate-200 dark:border-[#182A46]'
          }`}
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            {tr('Cảnh báo vi phạm', 'Flagged Violations')}
          </div>
          <div className="mt-1 text-2xl font-extrabold text-rose-700 dark:text-rose-300 tabular-nums">
            {summary.flagged_violations}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {tr('Rời màn hình / thoát Fullscreen', 'Tab switch / fullscreen exit')}
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#182A46] p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {tr('Tổng lượt tham gia', 'Total Examinees')}
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {summary.total_attempts}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(`${totalQ} câu hỏi · ${data?.duration || 0} phút`, `${totalQ} questions · ${data?.duration || 0} min`)}
          </div>
        </div>
      </div>

      {/* Filters & Live Examinee Table */}
      <div className="rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#182A46] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-[#182A46] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all', label: tr(`Tất cả (${attempts.length})`, `All (${attempts.length})`) },
              { id: 'in_progress', label: tr(`Đang làm (${summary.in_progress})`, `Active (${summary.in_progress})`) },
              { id: 'violated', label: tr(`Có vi phạm (${summary.flagged_violations})`, `Violations (${summary.flagged_violations})`) },
              { id: 'completed', label: tr(`Đã nộp (${summary.completed})`, `Submitted (${summary.completed})`) },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  filter === item.id
                    ? 'bg-[#0055B8] text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-[#EBF5FF] hover:text-[#0055B8]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tr('Tìm tên, email hoặc mã SV...', 'Search name, email, or ID...')}
            className="input sm:w-60 py-1.5 text-xs"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {attempts.length === 0
              ? tr('Chưa có sinh viên nào vào phòng thi này.', 'No students have entered this exam room yet.')
              : tr('Không có thí sinh nào khớp bộ lọc hiện tại.', 'No examinees match the active filter.')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-[#182A46] text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">{tr('Thí sinh', 'Examinee')}</th>
                  <th className="px-4 py-3 font-semibold text-center">{tr('Trạng thái', 'Status')}</th>
                  <th className="px-4 py-3 font-semibold min-w-[140px]">{tr('Tiến độ làm bài', 'Progress')}</th>
                  <th className="px-4 py-3 font-semibold text-center">{tr('Thời gian còn', 'Time Left')}</th>
                  <th className="px-4 py-3 font-semibold text-center">{tr('Vi phạm', 'Violations')}</th>
                  <th className="px-4 py-3 font-semibold text-right">{tr('Điều khiển trực tiếp', 'Proctor Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#182A46]">
                {filtered.map((att) => {
                  const isActive = att.status === 'in_progress';
                  const liveRemaining = isActive ? Math.max(0, (att.remaining_seconds || 0) - tickOffset) : 0;
                  const pct = totalQ > 0 ? Math.min(100, Math.round((att.answered_count / totalQ) * 100)) : 0;
                  const viol = Number(att.violation_count || 0);
                  const isBusy = busyId === att.attempt_id;

                  return (
                    <tr key={att.attempt_id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {att.avatar_url ? (
                            <img
                              src={att.avatar_url}
                              alt={att.full_name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 flex-shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#0055B8] text-white font-bold text-xs flex items-center justify-center flex-shrink-0">
                              {(att.full_name || 'S').charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                              <span>{att.full_name}</span>
                              {att.student_code && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                  {att.student_code}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                              {att.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {isActive ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            {tr('Đang thi', 'Active')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {tr('Đã nộp', 'Done')} · {Number(att.score || 0).toFixed(2)}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center justify-between text-[11px] font-semibold mb-1">
                          <span className="text-slate-700 dark:text-slate-200 tabular-nums">
                            {att.answered_count}/{totalQ} {tr('câu', 'qs')}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums">{pct}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              pct >= 80 ? 'bg-emerald-500' : pct >= 40 ? 'bg-[#009FE3]' : 'bg-amber-500'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        {isActive ? (
                          <div className="inline-flex flex-col items-center">
                            <span
                              className={`font-mono font-bold text-sm tabular-nums ${
                                liveRemaining <= 120
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {formatCountdown(liveRemaining)}
                            </span>
                            {Number(att.extra_minutes || 0) > 0 && (
                              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                +{att.extra_minutes} {tr('phút gia hạn', 'min ext')}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                            viol >= 2
                              ? 'bg-rose-100 text-rose-700 border border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-700 animate-pulse'
                              : viol === 1
                                ? 'bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {viol}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isActive ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickExtend(att, 5, tr('Gia hạn nhanh +5 phút', 'Quick +5 min extension'))}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 dark:text-emerald-300 dark:border-emerald-800 transition-colors disabled:opacity-50"
                              title={tr('Cộng nhanh 5 phút ngay lập tức', 'Instantly add 5 minutes')}
                            >
                              +5p
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setExtendTarget(att);
                                setExtendMinutes(10);
                                setExtendReason('');
                              }}
                              className="btn-secondary btn-sm text-xs"
                              title={tr('Tùy chọn số phút gia hạn & ghi lý do', 'Custom time extension with reason')}
                            >
                              {tr('Gia hạn...', 'Extend...')}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setForceTarget(att);
                                setForceReason('');
                              }}
                              className="btn-danger-outline btn-sm text-xs"
                            >
                              {tr('Buộc thu bài', 'Force Submit')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onInspectAttempt?.(att.attempt_id)}
                            className="btn-secondary btn-sm text-xs"
                          >
                            {tr('Xem bài', 'Inspect')}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: Custom Extend Time */}
      {extendTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#1E3557] shadow-2xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                {tr('Gia hạn thời gian làm bài', 'Extend Student Exam Time')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {tr('Sinh viên:', 'Student:')} <strong className="text-slate-800 dark:text-slate-200">{extendTarget.full_name}</strong> ({extendTarget.email})
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="label">{tr('Số phút cộng thêm', 'Extra Minutes')}</label>
                <div className="flex items-center gap-2 mb-2">
                  {[5, 10, 15, 30].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setExtendMinutes(m)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                        extendMinutes === m
                          ? 'bg-[#0055B8] text-white border-[#0055B8]'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      +{m}p
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={extendMinutes}
                  onChange={(e) => setExtendMinutes(Math.max(1, Math.min(120, Number(e.target.value) || 5)))}
                  className="input font-mono"
                />
              </div>

              <div>
                <label className="label">{tr('Lý do gia hạn (lưu vào Nhật ký)', 'Reason (recorded in Audit Log)')}</label>
                <input
                  type="text"
                  maxLength={300}
                  value={extendReason}
                  onChange={(e) => setExtendReason(e.target.value)}
                  placeholder={tr('VD: Mất kết nối Wi-Fi phòng máy 5 phút', 'e.g. Lab Wi-Fi disconnect for 5 minutes')}
                  className="input"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-[#182A46]">
              <button
                type="button"
                disabled={busyId === extendTarget.attempt_id}
                onClick={() => setExtendTarget(null)}
                className="btn-secondary btn-sm"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === extendTarget.attempt_id}
                onClick={() => handleQuickExtend(extendTarget, extendMinutes, extendReason)}
                className="btn-primary btn-sm"
              >
                {busyId === extendTarget.attempt_id ? <Spinner size="sm" /> : tr(`Xác nhận +${extendMinutes} phút`, `Confirm +${extendMinutes} min`)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Force Submit */}
      {forceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0B1628] border border-rose-200 dark:border-rose-900 shadow-2xl p-6 space-y-4">
            <div>
              <h3 className="text-base font-extrabold text-rose-700 dark:text-rose-400">
                {tr('Xác nhận buộc thu bài ngay lập tức', 'Confirm Force-Submit Exam')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                {tr(
                  `Hệ thống sẽ khóa phòng thi của sinh viên ${forceTarget.full_name} và tự động chấm điểm dựa trên ${forceTarget.answered_count}/${totalQ} câu đã lưu. Màn hình làm bài của sinh viên sẽ tự chuyển sang trang kết quả.`,
                  `This will immediately lock ${forceTarget.full_name}'s session and auto-grade their ${forceTarget.answered_count}/${totalQ} saved answers.`
                )}
              </p>
            </div>

            <div>
              <label className="label">{tr('Lý do buộc thu bài (tùy chọn)', 'Reason (optional)')}</label>
              <input
                type="text"
                maxLength={300}
                value={forceReason}
                onChange={(e) => setForceReason(e.target.value)}
                placeholder={tr('VD: Vi phạm quy chế coi thi trực tiếp', 'e.g. In-room proctoring violation')}
                className="input"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-[#182A46]">
              <button
                type="button"
                disabled={busyId === forceTarget.attempt_id}
                onClick={() => setForceTarget(null)}
                className="btn-secondary btn-sm"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === forceTarget.attempt_id}
                onClick={handleForceSubmit}
                className="btn-danger btn-sm"
              >
                {busyId === forceTarget.attempt_id ? <Spinner size="sm" /> : tr('Buộc thu bài & Chấm điểm', 'Force Submit & Grade')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
