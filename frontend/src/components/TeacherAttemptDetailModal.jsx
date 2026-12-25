import { useState, useEffect, useMemo } from 'react';
import { teacherAPI } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';
import Spinner from './Spinner';
import QuestionMediaView from './QuestionMediaView';
import RichQuestionText from './RichQuestionText';
import {
  getQuestionTypeMeta,
  getVisibleOptionLabels,
  isOptionSelected,
  normalizeQuestionType,
  parseShortAnswerCandidates,
} from '../utils/questionParser';

const OPTION_FIELDS = { A: 'option_a', B: 'option_b', C: 'option_c', D: 'option_d' };

function isLiveAnswerCorrect(a) {
  const chosen = String(a?.chosen_option || '').trim();
  const correct = String(a?.correct_option || '').trim();
  if (!chosen || !correct) return false;
  if (normalizeQuestionType(a?.question_type) === 'short_answer') {
    const normChosen = chosen.replace(/\s+/g, ' ').toLowerCase();
    return parseShortAnswerCandidates(correct).some((c) => c.toLowerCase() === normChosen);
  }
  return chosen === correct;
}

export default function TeacherAttemptDetailModal({ attemptId, onClose }) {
  const { lang, locale, tr } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const { data: res } = await teacherAPI.getAttemptDetail(attemptId);
        if (!active) return;
        setData(res);
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.error || tr('Không thể tải chi tiết bài làm của sinh viên.', 'Unable to load student attempt details.'));
      } finally {
        if (active) setLoading(false);
      }
    })();

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      active = false;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [attemptId, onClose, tr]);

  const indexedAnswers = useMemo(
    () => (data?.answers || []).map((item, idx) => ({ ...item, _index: idx + 1 })),
    [data]
  );

  const summary = useMemo(() => {
    const total = indexedAnswers.length;
    const isCompleted = data?.attempt?.status === 'completed';
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    indexedAnswers.forEach((a) => {
      if (!a.chosen_option) {
        skipped += 1;
      } else if (isCompleted) {
        if (a.is_correct) correct += 1;
        else wrong += 1;
      } else if (isLiveAnswerCorrect(a)) {
        correct += 1;
      } else {
        wrong += 1;
      }
    });
    return { total, correct, wrong, skipped };
  }, [data, indexedAnswers]);

  const filteredAnswers = useMemo(() => {
    const isCompleted = data?.attempt?.status === 'completed';
    if (filter === 'all') return indexedAnswers;
    return indexedAnswers.filter((a) => {
      if (filter === 'skipped') return !a.chosen_option;
      if (!a.chosen_option) return false;
      const isRight = isCompleted ? Boolean(a.is_correct) : isLiveAnswerCorrect(a);
      return filter === 'correct' ? isRight : !isRight;
    });
  }, [data, indexedAnswers, filter]);

  const attempt = data?.attempt;
  const student = data?.student;
  const exam = data?.exam;
  const totalPoints = Number(data?.total_points || 0);
  const isCompleted = attempt?.status === 'completed';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr('Chi tiết bài làm sinh viên', 'Student Attempt Details')}
              </h3>
              {attempt && (
                <span
                  className={`px-2 py-0.5 rounded text-xs font-semibold ${
                    isCompleted
                      ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  }`}
                >
                  {isCompleted ? tr('Đã nộp bài', 'Submitted') : tr('Đang làm bài', 'In progress')}
                </span>
              )}
            </div>
            {student && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {student.full_name || tr(`SV #${student.id}`, `Student #${student.id}`)}
                </span>
                {student.email ? ` • ${student.email}` : ''}
                {student.student_code ? ` • ${tr('MSSV', 'ID')}: ${student.student_code}` : ''}
                {exam ? ` • ${tr('Đề', 'Exam')}: ${exam.exam_code}` : ''}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng chi tiết bài làm', 'Close attempt details')}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-2xl leading-none px-1"
          >
            &times;
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {loading ? (
            <div className="flex justify-center py-16">
              <Spinner size="lg" />
            </div>
          ) : error ? (
            <div className="rounded-lg bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 p-4 text-sm text-red-700 dark:text-rose-300">
              {error}
            </div>
          ) : (
            <>
              {/* Overview stats */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-center">
                  <div className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                    {isCompleted ? `${Number(attempt.score).toFixed(2)} / ${totalPoints.toFixed(2)}` : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{tr('Điểm số', 'Score')}</div>
                </div>
                <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-3 text-center">
                  <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{summary.correct}</div>
                  <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300">
                    {isCompleted ? tr('Đúng', 'Correct') : tr('Đúng (tạm tính)', 'Correct (provisional)')}
                  </div>
                </div>
                <div className="rounded-lg bg-red-50/70 dark:bg-rose-950/30 border border-red-200 dark:border-rose-900 p-3 text-center">
                  <div className="text-lg font-bold text-red-600 dark:text-rose-400">{summary.wrong}</div>
                  <div className="text-[11px] text-red-700/80 dark:text-rose-300">
                    {isCompleted ? tr('Chọn sai', 'Incorrect') : tr('Sai (tạm tính)', 'Incorrect (provisional)')}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-center">
                  <div className="text-lg font-bold text-slate-600 dark:text-slate-300">{summary.skipped}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isCompleted ? tr('Bỏ trống', 'Skipped') : tr('Chưa chọn', 'Unanswered')}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 text-center">
                  <div className={`text-lg font-bold ${attempt.violation_count > 0 ? 'text-red-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'}`}>
                    {attempt.violation_count || 0}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{tr('Vi phạm', 'Violations')}</div>
                </div>
              </div>

              {/* Timestamps & teacher note */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <span>{tr('Bắt đầu:', 'Started:')} <strong className="text-slate-700 dark:text-slate-200">{new Date(attempt.started_at).toLocaleString(locale)}</strong></span>
                  {attempt.submitted_at && (
                    <span>{tr('Nộp bài:', 'Submitted:')} <strong className="text-slate-700 dark:text-slate-200">{new Date(attempt.submitted_at).toLocaleString(locale)}</strong></span>
                  )}
                </div>
                {attempt.teacher_note && (
                  <span className="text-indigo-700 dark:text-indigo-300 font-medium">
                    {tr('Ghi chú GV:', 'Teacher note:')} {attempt.teacher_note}
                  </span>
                )}
              </div>

              {/* Filter tabs */}
              <div className="flex items-center gap-2 flex-wrap">
                {[
                  { id: 'all', label: tr(`Tất cả (${summary.total})`, `All (${summary.total})`) },
                  { id: 'correct', label: tr(`Đúng (${summary.correct})`, `Correct (${summary.correct})`) },
                  { id: 'wrong', label: tr(`Sai (${summary.wrong})`, `Incorrect (${summary.wrong})`) },
                  { id: 'skipped', label: tr(`Bỏ trống (${summary.skipped})`, `Skipped (${summary.skipped})`) },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-colors border ${
                      filter === tab.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Questions list */}
              {filteredAnswers.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {tr('Không có câu hỏi nào trong nhóm lọc này.', 'No questions match this filter.')}
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredAnswers.map((a) => {
                    const isUnanswered = !a.chosen_option;
                    const isCorrect = isCompleted ? Boolean(a.is_correct) : isLiveAnswerCorrect(a);
                    const ptsAwarded = Number(a.points_awarded ?? 0);
                    const isPartial = isCompleted && !isCorrect && ptsAwarded > 0;
                    const qType = normalizeQuestionType(a.question_type);
                    const typeMeta = getQuestionTypeMeta(qType, lang);
                    const visibleOptions = getVisibleOptionLabels(qType);

                    return (
                      <div
                        key={a.question_id}
                        className={`rounded-xl border p-4 bg-white dark:bg-slate-900 ${
                          isUnanswered
                            ? 'border-slate-200 dark:border-slate-800'
                            : isCorrect
                              ? 'border-emerald-200 dark:border-emerald-800/80'
                              : isPartial
                                ? 'border-amber-200 dark:border-amber-800/80'
                                : 'border-red-200 dark:border-rose-800/80'
                        }`}
                      >
                        {a.passage_text && (
                          <div className="mb-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/60 dark:bg-indigo-950/30 p-2.5 text-xs text-slate-700 dark:text-slate-200">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 block mb-0.5">
                              {a.group_key ? `${tr('Bài đọc', 'Passage')} · ${a.group_key}` : tr('Đoạn văn chung', 'Shared Passage')}
                            </span>
                            <RichQuestionText text={a.passage_text} />
                          </div>
                        )}
                        <div className="flex items-start gap-3 mb-3">
                          <span className="flex-shrink-0 w-6 h-6 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center">
                            {a._index}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-slate-900 dark:text-slate-100 text-sm">
                              <RichQuestionText text={a.prompt} />
                            </div>
                            <div className="flex items-center gap-2 flex-wrap mt-1">
                              <span className="text-xs text-slate-400 dark:text-slate-500">
                                {tr(`Trọng số: ${a.points} điểm`, `Weight: ${a.points} pts`)}
                              </span>
                              {qType !== 'single' && (
                                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${typeMeta.badgeClass}`}>
                                  {typeMeta.label}
                                </span>
                              )}
                            </div>
                          </div>
                          {isCompleted ? (
                            <span
                              className={`text-xs font-bold px-2 py-0.5 rounded flex-shrink-0 ${
                                isCorrect
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                                  : isPartial
                                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                                    : 'bg-red-50 dark:bg-rose-950/50 text-red-600 dark:text-rose-400'
                              }`}
                            >
                              {isCorrect
                                ? `+${ptsAwarded.toFixed(2)}`
                                : isPartial
                                  ? `+${ptsAwarded.toFixed(2)} (${tr('1 phần', 'Partial')})`
                                  : '0.00'}
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 flex-shrink-0">
                              {tr('Chưa nộp', 'In progress')}
                            </span>
                          )}
                        </div>

                        {a.media_url && (
                          <QuestionMediaView
                            mediaUrl={a.media_url}
                            mediaType={a.media_type}
                            compact
                            className="mb-3"
                          />
                        )}

                        {qType === 'short_answer' ? (
                          <div className="space-y-2 text-xs">
                            <div className={`px-3 py-2 rounded border font-mono ${
                              isCorrect
                                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                                : 'border-red-300 dark:border-rose-700 bg-red-50 dark:bg-rose-950/40 text-red-900 dark:text-rose-200'
                            }`}>
                              <span className="font-sans font-semibold mr-2">{tr('SV nhập:', 'Student typed:')}</span>
                              <span>{a.chosen_option || tr('(Chưa trả lời)', '(Blank)')}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/25">
                              <span className="font-semibold text-emerald-800 dark:text-emerald-300">{tr('Đáp án chấp nhận:', 'Accepted keys:')}</span>
                              {parseShortAnswerCandidates(a.correct_option).map((ans) => (
                                <span key={ans} className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 font-mono font-bold text-emerald-800 dark:text-emerald-200">
                                  {ans}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            {visibleOptions.map((opt) => {
                              const field = OPTION_FIELDS[opt];
                              const isChosen = isOptionSelected(a.chosen_option, opt);
                              const isAnswer = isOptionSelected(a.correct_option, opt);

                              let cls = 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200';
                              if (isAnswer) {
                                cls = 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold';
                              }
                              if (isChosen && !isAnswer) {
                                cls = 'border-red-300 dark:border-rose-700 bg-red-50 dark:bg-rose-950/40 text-red-900 dark:text-rose-200 font-semibold';
                              }

                              return (
                                <div key={opt} className={`flex items-center gap-2 px-3 py-2 rounded border ${cls}`}>
                                  <span
                                    className={`w-5 h-5 rounded flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                                      isAnswer
                                        ? 'bg-emerald-600 text-white'
                                        : isChosen
                                          ? 'bg-red-600 text-white'
                                          : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {opt}
                                  </span>
                                  <span className="flex-1 break-words">{a[field]}</span>
                                  {isChosen && (
                                    <span className="ml-auto text-[11px] font-semibold flex-shrink-0">
                                      {isAnswer ? tr('(SV chọn • Đúng)', '(Selected • Correct)') : tr('(SV chọn)', '(Selected)')}
                                    </span>
                                  )}
                                  {isAnswer && !isChosen && (
                                    <span className="ml-auto text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex-shrink-0">
                                      {tr('(Đáp án)', '(Answer)')}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {a.explanation && (
                          <div className="mt-2.5 rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 text-xs text-sky-950 dark:text-sky-200 leading-relaxed">
                            <span className="font-bold text-sky-800 dark:text-sky-300 mr-1.5">
                              {tr('Giải thích đáp án:', 'Explanation:')}
                            </span>
                            <span className="whitespace-pre-wrap">{a.explanation}</span>
                          </div>
                        )}
                        {isUnanswered && (
                          <p className="text-xs text-slate-400 dark:text-slate-500 mt-2 italic">
                            {tr('Sinh viên chưa chọn đáp án cho câu này.', 'The student did not select an answer for this question.')}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end px-6 py-3 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={onClose} className="btn-secondary btn-sm">
            {tr('Đóng', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
