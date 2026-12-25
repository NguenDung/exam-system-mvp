import { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { studentAPI } from '../../api/endpoints';
import Spinner from '../../components/Spinner';
import QuestionMediaView from '../../components/QuestionMediaView';
import RichQuestionText from '../../components/RichQuestionText';
import {
  getQuestionTypeMeta,
  getVisibleOptionLabels,
  isOptionSelected,
  normalizeQuestionType,
  parseShortAnswerCandidates,
} from '../../utils/questionParser';

const OPTION_FIELDS = { A: 'option_a', B: 'option_b', C: 'option_c', D: 'option_d' };

export default function ExamResultPage() {
  const { attempt_id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { lang, locale, tr, resolveMessage } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadResult = async () => {
      await Promise.resolve();
      if (!active) return;
      setLoading(true);
      setError('');
      try {
        const { data: d } = await studentAPI.getResult(attempt_id);
        if (active) setData(d);
      } catch (err) {
        if (active) {
          setError(
            err.response?.data?.error || {
              vi: 'Không thể tải kết quả bài thi',
              en: 'Unable to load exam results.',
            }
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadResult();
    return () => {
      active = false;
    };
  }, [attempt_id]);

  if (loading) return <div className="flex justify-center py-20"><Spinner size="lg" /></div>;

  if (error) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-red-200 dark:border-rose-900/60 text-center py-12 px-6 max-w-md mx-auto shadow-sm">
        <p className="text-red-700 dark:text-rose-300 font-medium text-sm">{resolveMessage(error)}</p>
        <button onClick={() => navigate('/student')} className="btn-primary mt-4">
          {tr('Quay về trang chủ', 'Back to Home')}
        </button>
      </div>
    );
  }

  if (!data || !data.attempt) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-center py-12 px-6 max-w-md mx-auto shadow-sm">
        <p className="text-slate-600 dark:text-slate-300 font-medium text-sm">
          {tr('Không có dữ liệu kết quả bài thi.', 'No exam result data available.')}
        </p>
        <button onClick={() => navigate('/student')} className="btn-primary mt-4">
          {tr('Quay về trang chủ', 'Back to Home')}
        </button>
      </div>
    );
  }

  const { attempt, exam, answers, show_correct_answers } = data;
  const maxScore = (answers || []).reduce((total, answer) => total + Number(answer.points || 0), 0);
  const skippedCount = (answers || []).filter((a) => !a.chosen_option).length;
  const wrongAnsweredCount = Math.max(0, (attempt.wrong_count || 0) - skippedCount);
  const scorePercent =
    answers && answers.length > 0 ? Math.round((attempt.correct_count / answers.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {(location.state?.violationNotice || attempt.violation_count >= 3) && (
        <div className="rounded-lg bg-red-50 dark:bg-rose-950/40 border border-red-300 dark:border-rose-800 p-4 text-sm text-red-800 dark:text-rose-200 space-y-1">
          <p className="font-bold text-red-900 dark:text-rose-100">
            {tr('Thông báo từ ban giám thị / phòng thi:', 'Proctoring / Exam Room Notice:')}
          </p>
          <p>
            {resolveMessage(location.state?.violationNotice) ||
              tr(
                'Bài thi đã bị khóa và thu bài tự động do phát hiện rời khỏi màn hình làm bài thi 3 lần.',
                'The exam was automatically locked and submitted after leaving the exam screen 3 times.'
              )}
          </p>
        </div>
      )}

      {location.state?.lateSubmissionNotice && (
        <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 p-4 text-sm text-amber-900 dark:text-amber-200 space-y-1">
          <p className="font-bold text-amber-950 dark:text-amber-100">
            {tr('Lưu ý thời điểm nộp bài:', 'Submission Timing Notice:')}
          </p>
          <p>{resolveMessage(location.state.lateSubmissionNotice)}</p>
          {location.state.unappliedAnswersCount > 0 && (
            <p className="text-xs text-amber-800 dark:text-amber-300">
              {tr(
                `Có ${location.state.unappliedAnswersCount} đáp án gửi kèm lúc nộp trễ không được ghi nhận do đã quá thời gian ân hạn.`,
                `${location.state.unappliedAnswersCount} ${location.state.unappliedAnswersCount === 1 ? 'answer' : 'answers'} sent with the late submission could not be recorded because the grace period had expired.`
              )}
            </p>
          )}
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={() => navigate('/student')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
        >
          <span>&larr;</span>
          <span>{tr('Quay lại trang chủ sinh viên', 'Back to Student Portal')}</span>
        </button>
      </div>

      {/* Flagship CMC Score Result Banner Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#002259] via-[#0055B8] to-[#009FE3] text-white p-6 sm:p-8 max-w-3xl mx-auto shadow-xl shadow-[#0055B8]/25 border border-white/15">
        <div className="pointer-events-none absolute inset-0 cmc-circuit-grid opacity-60" aria-hidden="true" />
        <img
          src="/brand/cmc-icon.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute -right-5 -bottom-6 w-40 h-40 object-contain brightness-0 invert opacity-[0.12]"
        />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5 flex-1 min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-[10px] font-bold uppercase tracking-wider text-[#FFE84D]">
              <img src="/brand/cmc-icon.png" alt="" aria-hidden="true" className="w-3.5 h-3.5 object-contain brightness-0 invert" />
              <span>{tr('CMC UNIVERSITY · PHIẾU KẾT QUẢ THI', 'CMC UNIVERSITY · EXAM SCORE REPORT')}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold leading-snug text-white drop-shadow-sm">
              {exam?.title}
            </h1>
            <div className="flex items-center gap-3 flex-wrap text-xs text-sky-100/90">
              <span>
                {tr('Mã đề:', 'Exam code:')}{' '}
                <code className="font-mono font-bold bg-white/15 px-2 py-0.5 rounded-md text-white">
                  {exam?.exam_code}
                </code>
              </span>
              {attempt.submitted_at && (
                <span>
                  {tr('Nộp lúc:', 'Submitted:')} {new Date(attempt.submitted_at).toLocaleString(locale)}
                </span>
              )}
            </div>

            {/* Accuracy Progress Bar */}
            <div className="pt-2 max-w-sm space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-sky-100">
                <span>{tr('Tỷ lệ trả lời chính xác', 'Answer Accuracy')}</span>
                <span className="font-mono text-[#FFE84D]">{scorePercent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FFE84D] to-[#4ADE80] transition-all duration-700"
                  style={{ width: `${scorePercent}%` }}
                />
              </div>
            </div>
          </div>

          {/* Score Spotlight Pill */}
          <div className="rounded-2xl bg-[#00183D]/55 backdrop-blur-md border border-white/25 px-6 py-5 text-center shadow-xl min-w-[200px] flex-shrink-0">
            <div className="text-[10px] font-bold uppercase tracking-widest text-sky-200">
              {tr('Điểm đạt được', 'Score Earned')}
            </div>
            <div className="mt-1 text-4xl sm:text-5xl font-extrabold text-white tabular-nums leading-none">
              {Number(attempt.score).toFixed(2)}
            </div>
            <div className="mt-1.5 text-xs font-medium text-sky-100/85">
              {tr('trên tổng', 'out of')} <strong className="text-[#FFE84D]">{maxScore.toFixed(2)}</strong> {tr('điểm', 'pts')}
            </div>
          </div>
        </div>

        {/* 3 Glass Stat Tiles */}
        <div className="relative z-10 grid grid-cols-3 gap-2.5 sm:gap-3 mt-6 pt-5 border-t border-white/15">
          <div className="rounded-xl bg-white/12 backdrop-blur-sm border border-white/15 p-3 text-center">
            <div className="text-xl sm:text-2xl font-extrabold text-emerald-300 tabular-nums">{attempt.correct_count}</div>
            <div className="text-[11px] text-sky-100/85 mt-0.5">{tr('Số câu đúng', 'Correct')}</div>
          </div>
          <div className="rounded-xl bg-white/12 backdrop-blur-sm border border-white/15 p-3 text-center">
            <div className="text-xl sm:text-2xl font-extrabold text-rose-300 tabular-nums">{wrongAnsweredCount}</div>
            <div className="text-[11px] text-sky-100/85 mt-0.5">{tr('Số câu sai', 'Incorrect')}</div>
          </div>
          <div className="rounded-xl bg-white/12 backdrop-blur-sm border border-white/15 p-3 text-center">
            <div className="text-xl sm:text-2xl font-extrabold text-sky-100 tabular-nums">{skippedCount}</div>
            <div className="text-[11px] text-sky-100/85 mt-0.5">{tr('Bỏ qua', 'Skipped')}</div>
          </div>
        </div>

        {!show_correct_answers && (
          <div className="relative z-10 mt-4 text-xs text-amber-100 bg-amber-500/20 border border-amber-300/40 rounded-xl p-3">
            {tr(
              'Đáp án chuẩn sẽ được hiển thị sau khi kỳ thi chính thức kết thúc thời gian làm bài.',
              'Correct answers will be revealed once the exam session has officially ended.'
            )}
          </div>
        )}
      </div>

      {/* Answers list */}
      {answers && answers.length > 0 && (
        <div className="max-w-3xl mx-auto space-y-4">
          <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm uppercase tracking-wide">
            {tr('Chi tiết các câu hỏi', 'Question Breakdown')}
            {!show_correct_answers && (
              <span className="text-xs font-normal text-slate-400 dark:text-slate-500 ml-2">
                {tr('(Chưa mở đáp án đúng)', '(Answer key locked)')}
              </span>
            )}
          </h3>

          <div className="space-y-3">
            {answers.map((a, idx) => {
              const canReveal = Boolean(show_correct_answers) && a.is_correct !== undefined && a.correct_option !== undefined;
              const isCorrect = canReveal && Boolean(a.is_correct);
              const ptsAwarded = Number(a.points_awarded ?? 0);
              const isPartial = canReveal && !isCorrect && ptsAwarded > 0;
              const isUnanswered = !a.chosen_option;
              const qType = normalizeQuestionType(a.question_type);
              const typeMeta = getQuestionTypeMeta(qType, lang);
              const visibleOptions = getVisibleOptionLabels(qType);

              return (
                <div
                  key={a.question_id}
                  className={`bg-white dark:bg-slate-900 rounded-xl border p-4 shadow-sm ${!canReveal || isUnanswered
                    ? 'border-slate-200 dark:border-slate-800'
                    : isCorrect
                      ? 'border-emerald-200 dark:border-emerald-800'
                      : isPartial
                        ? 'border-amber-200 dark:border-amber-800'
                        : 'border-red-200 dark:border-rose-800'
                    }`}
                >
                  <div className="flex items-start gap-3 mb-3">
                    <span className="flex-shrink-0 w-6 h-6 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      {a.passage_text && (
                        <div className="mb-2 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/60 dark:bg-indigo-950/30 p-2.5 text-xs text-slate-700 dark:text-slate-200">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 block mb-0.5">
                            {a.group_key ? `${tr('Bài đọc', 'Passage')} · ${a.group_key}` : tr('Đoạn văn chung', 'Shared Passage')}
                          </span>
                          <RichQuestionText text={a.passage_text} />
                        </div>
                      )}
                      <div className="font-medium text-slate-900 dark:text-slate-100 text-sm">
                        <RichQuestionText text={a.prompt} />
                      </div>
                      <div className="flex items-center gap-2 flex-wrap mt-1">
                        <span className="text-xs text-slate-400 dark:text-slate-500">
                          {tr('Trọng số:', 'Weight:')} {a.points} {tr('điểm', 'pts')}
                        </span>
                        {qType !== 'single' && (
                          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${typeMeta.badgeClass}`}>
                            {typeMeta.label}
                          </span>
                        )}
                      </div>
                    </div>
                    {canReveal ? (
                      <span className="text-xs font-semibold flex-shrink-0">
                        {isCorrect ? (
                          <span className="text-emerald-700 dark:text-emerald-400">+{ptsAwarded.toFixed(2)}</span>
                        ) : isPartial ? (
                          <span className="text-amber-700 dark:text-amber-300">+{ptsAwarded.toFixed(2)} ({tr('1 phần', 'Partial')})</span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">0</span>
                        )}
                      </span>
                    ) : (
                      <span className="rounded px-2 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {tr('Chưa mở đáp án', 'Key locked')}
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
                      <div className={`px-3 py-2.5 rounded border font-mono ${
                        !canReveal
                          ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200'
                          : isCorrect
                            ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                            : 'border-red-300 dark:border-rose-700 bg-red-50 dark:bg-rose-950/40 text-red-900 dark:text-rose-200'
                      }`}>
                        <span className="font-sans font-semibold mr-2">{tr('Bài làm của bạn:', 'Your answer:')}</span>
                        <span>{a.chosen_option || tr('(Chưa trả lời)', '(Blank)')}</span>
                      </div>
                      {canReveal && (
                        <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30">
                          <span className="font-semibold text-emerald-800 dark:text-emerald-300">{tr('Đáp án chấp nhận:', 'Accepted keys:')}</span>
                          {parseShortAnswerCandidates(a.correct_option).map((ans) => (
                            <span key={ans} className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 font-mono font-bold text-emerald-800 dark:text-emerald-200">
                              {ans}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {visibleOptions.map((opt) => {
                        const field = OPTION_FIELDS[opt];
                        const isChosen = isOptionSelected(a.chosen_option, opt);
                        const isAnswer = canReveal && isOptionSelected(a.correct_option, opt);

                        let cls = 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200';
                        if (!canReveal) {
                          if (isChosen) cls = 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-semibold';
                        } else {
                          if (isAnswer) cls = 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold';
                          if (isChosen && !isAnswer) cls = 'border-red-300 dark:border-rose-700 bg-red-50 dark:bg-rose-950/40 text-red-900 dark:text-rose-200 font-semibold';
                        }

                        return (
                          <div key={opt} className={`flex items-center gap-2 px-3 py-2 rounded border ${cls}`}>
                            <span
                              className={`w-5 h-5 rounded flex items-center justify-center text-xs font-bold flex-shrink-0 ${!canReveal
                                ? isChosen
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                : isAnswer
                                  ? 'bg-emerald-600 text-white'
                                  : isChosen
                                    ? 'bg-red-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                            >
                              {opt}
                            </span>
                            <span className="break-words flex-1">
                              <RichQuestionText text={a[field]} inline />
                            </span>
                            {isChosen && (
                              <span className="ml-auto text-xs font-medium flex-shrink-0">
                                {canReveal
                                  ? isAnswer
                                    ? tr('(Đúng)', '(Correct)')
                                    : tr('(Bạn chọn)', '(Your choice)')
                                  : tr('(Bạn chọn)', '(Your choice)')}
                              </span>
                            )}
                            {isAnswer && !isChosen && (
                              <span className="ml-auto text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex-shrink-0">
                                {tr('(Đáp án)', '(Answer)')}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {canReveal && a.explanation && (
                    <div className="mt-3 rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 text-xs text-sky-950 dark:text-sky-200 leading-relaxed">
                      <span className="font-bold text-sky-800 dark:text-sky-300 mr-1.5">
                        {tr('Giải thích đáp án:', 'Explanation:')}
                      </span>
                      <RichQuestionText text={a.explanation} inline />
                    </div>
                  )}
                  {isUnanswered && (
                    <p className="text-xs text-slate-400 mt-2 italic">
                      {tr('Câu hỏi này chưa được trả lời', 'This question was not answered')}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="text-center pt-4 pb-8">
        <button onClick={() => navigate('/student')} className="btn-secondary">
          {tr('Quay lại trang chủ', 'Back to Home')}
        </button>
      </div>
    </div>
  );
}
