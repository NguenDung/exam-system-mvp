import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { studentAPI } from '../../api/endpoints';
import Spinner from '../../components/Spinner';

const OPTIONS = ['A', 'B', 'C', 'D'];
const APPEAL_STATUS = {
  PENDING: { vi: 'Chờ xử lý', en: 'Pending' },
  REPLIED: { vi: 'Đã phản hồi', en: 'Replied' },
  REJECTED: { vi: 'Đã từ chối', en: 'Rejected' },
  RESOLVED: { vi: 'Đã xử lý', en: 'Resolved' },
};

function formatDate(value, locale) {
  return value ? new Date(value).toLocaleString(locale) : '-';
}

export default function StudentHistoryDetailPage() {
  const { submissionId } = useParams();
  const navigate = useNavigate();
  const { locale, tr } = useLanguage();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const resolveMessage = (msg) => (msg && typeof msg === 'object' ? tr(msg.vi, msg.en) : msg);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await studentAPI.getHistoryDetail(submissionId);
      setDetail(data);
    } catch (requestError) {
      setError(
        requestError.response?.data?.error || {
          vi: 'Không thể tải chi tiết bài làm.',
          en: 'Unable to load submission details.',
        }
      );
    } finally {
      setLoading(false);
    }
  }, [submissionId]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        loadDetail();
      }
    });
    return () => {
      active = false;
    };
  }, [loadDetail]);

  if (loading) return <div className="flex justify-center py-20"><Spinner size="lg" /></div>;
  if (error) {
    return (
      <div role="alert" className="bg-white dark:bg-slate-900 rounded-xl border border-red-200 dark:border-rose-900/60 p-8 mx-auto max-w-xl text-center shadow-sm">
        <p className="text-red-700 dark:text-rose-300 text-sm">{resolveMessage(error)}</p>
        <button onClick={() => navigate('/student/history')} className="btn-primary mt-4">
          {tr('Quay lại lịch sử bài làm', 'Back to Exam History')}
        </button>
      </div>
    );
  }
  if (!detail) return null;

  const showCorrectAnswers = Boolean(detail.show_correct_answers);

  return (
    <div className="space-y-6">
      <div>
        <button
          type="button"
          onClick={() => navigate('/student/history')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
        >
          <span>&larr;</span>
          <span>{tr('Quay lại lịch sử bài làm', 'Back to Exam History')}</span>
        </button>
      </div>

      {/* CMC Branded Submission Summary Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#002259] via-[#0055B8] to-[#009FE3] text-white p-6 shadow-xl shadow-[#0055B8]/20 border border-white/15 space-y-4">
        <div className="pointer-events-none absolute inset-0 cmc-circuit-grid opacity-60" aria-hidden="true" />
        <img
          src="/brand/cmc-icon.png"
          alt=""
          aria-hidden="true"
          className="pointer-events-none select-none absolute -right-4 -bottom-5 w-36 h-36 object-contain brightness-0 invert opacity-[0.12]"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-bold uppercase tracking-wider text-[#FFE84D]">
              <span>{tr('CMC UNIVERSITY · CHI TIẾT BÀI NỘP', 'CMC UNIVERSITY · SUBMISSION DETAILS')}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white leading-snug">
              {detail.exam.title}
            </h1>
            <div className="text-xs text-sky-100/90 flex items-center gap-3 flex-wrap">
              <span>
                {tr('Mã đề:', 'Exam code:')}{' '}
                <code className="font-mono font-bold bg-white/15 px-2 py-0.5 rounded-md text-white">
                  {detail.exam.exam_code}
                </code>
              </span>
              <span>{tr('Bắt đầu:', 'Started:')} {formatDate(detail.started_at, locale)}</span>
              <span>{tr('Nộp bài:', 'Submitted:')} {formatDate(detail.submitted_at, locale)}</span>
            </div>
          </div>

          <div className="rounded-2xl bg-[#00183D]/55 backdrop-blur-md border border-white/25 px-5 py-3.5 text-center shadow-lg flex-shrink-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-sky-200">
              {tr('Điểm đạt được', 'Score Earned')}
            </p>
            <p className="mt-1 text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
              {Number(detail.score).toFixed(2)}{' '}
              <span className="text-sm font-semibold text-[#FFE84D]">/ {Number(detail.max_score).toFixed(2)}</span>
            </p>
          </div>
        </div>

        {detail.teacher_note && (
          <div className="relative z-10 rounded-xl bg-white/15 backdrop-blur-sm border border-white/25 p-3.5 text-xs sm:text-sm text-sky-50">
            <span className="font-bold text-[#FFE84D]">{tr('Ghi chú từ giảng viên: ', 'Instructor Note: ')}</span>
            {detail.teacher_note}
          </div>
        )}
      </section>

      {!showCorrectAnswers && (
        <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-300">
          {tr(
            `Đáp án chuẩn sẽ được hiển thị sau khi kỳ thi chính thức kết thúc thời gian làm bài (${formatDate(detail.exam.end_time, locale)}).`,
            `Correct answers will be revealed after the exam session officially ends (${formatDate(detail.exam.end_time, locale)}).`
          )}
        </div>
      )}

      <div>
        <h2 className="mb-4 text-base font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
          {tr('Chi tiết bài làm', 'Submission Breakdown')}
        </h2>
        {detail.answers.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-slate-500 dark:text-slate-400 shadow-sm">
            {tr('Bài thi không có câu hỏi.', 'This exam has no questions.')}
          </div>
        ) : (
          <div className="space-y-4">
            {detail.answers.map((answer, index) => {
              const canReveal = showCorrectAnswers && answer.correct_option !== undefined && answer.is_correct !== undefined;
              return (
              <article
                key={answer.question_id}
                className={`bg-white dark:bg-slate-900 rounded-xl border p-5 shadow-sm ${
                  !canReveal
                    ? 'border-slate-200 dark:border-slate-800'
                    : answer.is_correct
                    ? 'border-emerald-200 dark:border-emerald-800/80'
                    : 'border-red-200 dark:border-rose-800/80'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                      {tr('Câu', 'Question')} {index + 1}: {answer.prompt}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {tr('Trọng số:', 'Weight:')} {answer.points} {tr('điểm', 'pts')}
                    </p>
                  </div>
                  {canReveal ? (
                    <span
                      className={`rounded px-2.5 py-0.5 text-xs font-semibold ${
                        answer.is_correct
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border dark:border-emerald-800'
                          : 'bg-red-100 text-red-800 dark:bg-rose-950/60 dark:text-rose-300 dark:border dark:border-rose-800'
                      }`}
                    >
                      {answer.is_correct ? tr('Đúng', 'Correct') : tr('Chưa chính xác', 'Incorrect')}
                    </span>
                  ) : (
                    <span className="rounded px-2.5 py-0.5 text-xs font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {tr('Chưa mở đáp án', 'Key locked')}
                    </span>
                  )}
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {OPTIONS.map((option) => {
                    const isCorrect = canReveal && answer.correct_option === option;
                    const isChosen = answer.chosen_option === option;
                    return (
                      <div
                        key={option}
                        className={`rounded-lg border p-2.5 text-xs sm:text-sm ${
                          isCorrect
                            ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-medium'
                            : isChosen && canReveal
                            ? 'border-red-300 dark:border-rose-700 bg-red-50 dark:bg-rose-950/40 text-red-900 dark:text-rose-200 font-medium'
                            : isChosen
                            ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 font-medium'
                            : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span className="mr-2 font-bold">{option}.</span>
                        {answer[`option_${option.toLowerCase()}`]}
                        {isChosen && (
                          <span className="ml-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                            {tr('(Lựa chọn của bạn)', '(Your choice)')}
                          </span>
                        )}
                        {isCorrect && (
                          <span className="ml-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                            {tr('(Đáp án đúng)', '(Correct answer)')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-2">
                  <span>
                    {tr('Bạn đã chọn:', 'Your answer:')}{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {answer.chosen_option || tr('Chưa chọn', 'Not answered')}
                    </strong>
                  </span>
                  {canReveal && (
                    <span>
                      {tr('Đáp án chuẩn:', 'Correct answer:')}{' '}
                      <strong className="text-emerald-700 dark:text-emerald-400">{answer.correct_option}</strong>
                    </span>
                  )}
                  {canReveal && answer.points_awarded !== undefined && (
                    <span>
                      {tr('Điểm đạt:', 'Points earned:')}{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {Number(answer.points_awarded).toFixed(2)} / {Number(answer.points).toFixed(2)}
                      </strong>
                    </span>
                  )}
                </div>
              </article>
              );
            })}
          </div>
        )}
      </div>

      {detail.appeals?.length > 0 && (
        <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <h2 className="mb-3 font-bold text-slate-900 dark:text-slate-100 text-sm uppercase tracking-wide">
            {tr('Lịch sử phúc khảo', 'Appeal History')}
          </h2>
          <div className="space-y-3">
            {detail.appeals.map((appeal) => (
              <div key={appeal.id} className="rounded-lg border border-slate-200 dark:border-slate-750 p-4 bg-slate-50 dark:bg-slate-800/50">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <strong className="text-slate-900 dark:text-slate-100">
                    {appeal.title || tr('Đơn phúc khảo', 'Grade Appeal')}
                  </strong>
                  <span className="rounded px-2 py-0.5 text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:border dark:border-amber-800">
                    {APPEAL_STATUS[appeal.status]
                      ? tr(APPEAL_STATUS[appeal.status].vi, APPEAL_STATUS[appeal.status].en)
                      : appeal.status}
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">{appeal.content}</p>
                {appeal.teacher_response && (
                  <div className="mt-3 rounded-lg bg-white dark:bg-slate-900 p-3 text-sm text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                    <span className="block text-xs font-semibold uppercase text-slate-500 dark:text-slate-400 mb-1">
                      {tr('Ý kiến phản hồi từ giảng viên:', 'Instructor Response:')}
                    </span>
                    <p className="whitespace-pre-wrap">{appeal.teacher_response}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
