import { useState, useEffect, useCallback } from 'react';
import { teacherAPI } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';
import Spinner from './Spinner';
import RichQuestionText from './RichQuestionText';

export default function ShortAnswerGradingPanel({ examId, showToast, onMutated }) {
  const { tr } = useLanguage();
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [addToAcceptedMap, setAddToAcceptedMap] = useState({});
  const [expandedGroup, setExpandedGroup] = useState({});

  const loadGroups = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await teacherAPI.getShortAnswerGroups(examId);
      setQuestions(data.questions || []);
    } catch (err) {
      setError(
        err.response?.data?.error ||
          tr('Không thể tải danh sách câu trả lời ngắn.', 'Unable to load short-answer responses.')
      );
    } finally {
      setLoading(false);
    }
  }, [examId, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadGroups();
    });
    return () => {
      active = false;
    };
  }, [loadGroups]);

  const handleGradeGroup = async (question, group, accept) => {
    const key = `${question.question_id}:${group.normalized_key}`;
    const addToAccepted = accept && (addToAcceptedMap[key] !== false);
    setBusyKey(key);
    try {
      const { data } = await teacherAPI.gradeShortAnswerGroup(examId, {
        question_id: question.question_id,
        normalized_answer: group.display_text,
        is_correct: accept,
        points_awarded: accept ? question.points : 0,
        add_to_accepted: addToAccepted,
      });
      showToast?.(
        accept
          ? tr(
              `Đã chấp nhận "${group.display_text}" (+${question.points}đ) cho ${data.updated_attempts || 0} lượt thi và tự tính lại điểm.`,
              `Accepted "${group.display_text}" (+${question.points} pts) across ${data.updated_attempts || 0} attempt(s) and recalculated scores.`
            )
          : tr(
              `Đã cập nhật "${group.display_text}" thành 0đ cho ${data.updated_attempts || 0} lượt thi.`,
              `Marked "${group.display_text}" as 0 pts across ${data.updated_attempts || 0} attempt(s).`
            )
      );
      await loadGroups();
      onMutated?.();
    } catch (err) {
      showToast?.(
        err.response?.data?.error || tr('Không thể chấm nhóm đáp án này.', 'Unable to grade this response group.'),
        'error'
      );
    } finally {
      setBusyKey('');
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-5 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
        <span>{error}</span>
        <button type="button" onClick={loadGroups} className="btn-secondary btn-sm">
          {tr('Thử lại', 'Retry')}
        </button>
      </div>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
        {tr('Đề thi này không có câu hỏi dạng Trả lời ngắn (short_answer).', 'This exam does not contain any short-answer questions.')}
      </div>
    );
  }

  const totalPending = questions.reduce((sum, q) => sum + Number(q.needs_review_count || 0), 0);
  const totalSubmissions = questions.reduce((sum, q) => sum + Number(q.total_submissions || 0), 0);
  const totalCorrect = questions.reduce((sum, q) => sum + Number(q.correct_count || 0), 0);

  return (
    <div className="space-y-5">
      {/* Header + KPI Strip */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {tr('Chấm nhanh gom nhóm cho câu Trả lời ngắn', 'Grouped Short-Answer Review & Batch Grading')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                'Hệ thống tự gom các câu trả lời giống nhau của sinh viên. Bấm Chấp nhận 1 lần để cộng điểm lại cho toàn bộ nhóm & tự bổ sung vào danh sách đáp án đúng.',
                'Identical student text answers are automatically grouped. Accept once to batch-regrade all matching submissions and optionally save as an accepted synonym.'
              )}
            </p>
          </div>
          <button type="button" onClick={loadGroups} className="btn-secondary btn-sm">
            {tr('Làm mới', 'Refresh')}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {tr('Câu trả lời ngắn', 'Short-Answer Qs')}
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
              {questions.length}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {tr(`${totalSubmissions} lượt trả lời đã nộp`, `${totalSubmissions} submitted responses`)}
            </div>
          </div>

          <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              {tr('Chưa khớp đáp án chuẩn', 'Unmatched / Needs Review')}
            </div>
            <div className="mt-1 text-2xl font-extrabold text-amber-700 dark:text-amber-300 tabular-nums">
              {totalPending}
            </div>
            <div className="text-[11px] text-amber-800/80 dark:text-amber-200/70">
              {tr('Lượt trả lời khác đáp án mẫu để rà soát', 'Non-exact answers ready to review')}
            </div>
          </div>

          <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/80 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              {tr('Đã chấm đúng', 'Marked Correct')}
            </div>
            <div className="mt-1 text-2xl font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
              {totalCorrect}
            </div>
            <div className="text-[11px] text-emerald-800/80 dark:text-emerald-200/70">
              {totalSubmissions > 0
                ? tr(`Tỷ lệ đúng ${Math.round((totalCorrect / totalSubmissions) * 100)}%`, `${Math.round((totalCorrect / totalSubmissions) * 100)}% correct rate`)
                : tr('Chưa có bài nộp', 'No submissions yet')}
            </div>
          </div>
        </div>
      </div>

      {/* Per-Question Grouped Answer Cards */}
      {questions.map((q) => (
        <div
          key={q.question_id}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300 font-bold text-xs">
                  {tr(`Câu ${q.sort_order}`, `Q${q.sort_order}`)} · {Number(q.points || 0).toFixed(1)}đ
                </span>
                {q.needs_review_count > 0 ? (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                    {tr(`${q.needs_review_count} bài chưa khớp`, `${q.needs_review_count} to review`)}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {tr('Đã rà soát gọn', 'All reviewed')}
                  </span>
                )}
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {tr(`${q.correct_count}/${q.total_submissions} sinh viên đúng`, `${q.correct_count}/${q.total_submissions} correct`)}
              </span>
            </div>

            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              <RichQuestionText text={q.prompt} />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs pt-1">
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                {tr('Đáp án chuẩn đang chấp nhận:', 'Accepted keys:')}
              </span>
              {(q.accepted_answers || []).map((acc) => (
                <span
                  key={acc}
                  className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-mono font-semibold text-[11px]"
                >
                  {acc}
                </span>
              ))}
            </div>
          </div>

          {!q.groups || q.groups.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {tr('Chưa có sinh viên nào nộp bài cho câu hỏi này.', 'No completed submissions for this question yet.')}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {q.groups.map((grp) => {
                const gKey = `${q.question_id}:${grp.normalized_key}`;
                const isBusy = busyKey === gKey;
                const isExpanded = Boolean(expandedGroup[gKey]);
                const saveKeyChecked = addToAcceptedMap[gKey] !== false;

                return (
                  <div
                    key={gKey}
                    className={`px-5 py-3.5 transition-colors ${
                      grp.is_unanswered
                        ? 'bg-slate-50/40 dark:bg-slate-900/40'
                        : grp.is_correct
                          ? 'bg-emerald-50/25 dark:bg-emerald-950/15'
                          : 'bg-amber-50/35 dark:bg-amber-950/15'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {grp.is_unanswered ? (
                            <span className="italic text-xs text-slate-400 dark:text-slate-500">
                              {tr('(Sinh viên bỏ trống)', '(Unanswered)')}
                            </span>
                          ) : (
                            <code className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold text-slate-900 dark:text-slate-100 break-all">
                              {grp.display_text}
                            </code>
                          )}

                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-200/80 dark:bg-slate-700 text-slate-800 dark:text-slate-100">
                            {tr(`${grp.count} sinh viên`, `${grp.count} student(s)`)}
                          </span>

                          {grp.is_correct ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                              ✓ {tr(`Đúng (+${Number(grp.points_awarded || 0).toFixed(1)}đ)`, `Correct (+${Number(grp.points_awarded || 0).toFixed(1)})`)}
                            </span>
                          ) : grp.is_unanswered ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              0đ
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              {tr('Chưa khớp · 0đ', 'Unmatched · 0 pts')}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                          <span>
                            {(grp.students || [])
                              .slice(0, 3)
                              .map((s) => `${s.full_name}${s.student_code ? ` (${s.student_code})` : ''}`)
                              .join(', ')}
                            {grp.students?.length > 3 ? ` +${grp.students.length - 3}` : ''}
                          </span>
                          {grp.students?.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedGroup((prev) => ({ ...prev, [gKey]: !prev[gKey] }))
                              }
                              className="text-[#0055B8] dark:text-[#56C8FF] font-semibold hover:underline"
                            >
                              {isExpanded ? tr('Ẩn danh sách', 'Hide list') : tr('Xem chi tiết SV', 'Show students')}
                            </button>
                          )}
                        </div>
                      </div>

                      {!grp.is_unanswered && (
                        <div className="flex items-center gap-2.5 flex-wrap flex-shrink-0">
                          {!grp.is_correct && !grp.in_accepted_list && (
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={saveKeyChecked}
                                onChange={(e) =>
                                  setAddToAcceptedMap((prev) => ({ ...prev, [gKey]: e.target.checked }))
                                }
                                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                              />
                              <span>{tr('Lưu vào đáp án chuẩn', 'Add to accepted keys')}</span>
                            </label>
                          )}

                          {!grp.is_correct ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleGradeGroup(q, grp, true)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
                            >
                              {isBusy
                                ? tr('Đang chấm lại...', 'Regrading...')
                                : tr(`✓ Chấp nhận (+${Number(q.points).toFixed(1)}đ · ${grp.count} SV)`, `✓ Accept (+${Number(q.points).toFixed(1)} · ${grp.count})`)}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleGradeGroup(q, grp, false)}
                              className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold transition-colors disabled:opacity-50"
                            >
                              {isBusy ? tr('Đang cập nhật...', 'Updating...') : tr('Hoàn lại 0đ', 'Revert to 0')}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {isExpanded && grp.students?.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {grp.students.map((st) => (
                          <div
                            key={st.attempt_id}
                            className="rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {st.full_name}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {st.student_code || st.email}
                              </div>
                            </div>
                            <span className="font-mono font-bold text-[#0055B8] dark:text-[#56C8FF] flex-shrink-0">
                              {Number(st.current_score || 0).toFixed(2)}đ
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
