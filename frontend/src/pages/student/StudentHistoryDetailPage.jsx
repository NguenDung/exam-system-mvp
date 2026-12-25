import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { getServerNowMs } from '../../api/axios';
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

const APPEAL_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const APPEAL_STATUS = {
  PENDING: { vi: 'Chờ xử lý', en: 'Pending', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:border dark:border-amber-800' },
  REPLIED: { vi: 'Đã phản hồi', en: 'Replied', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 dark:border dark:border-sky-800' },
  REJECTED: { vi: 'Đã từ chối', en: 'Rejected', cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 dark:border dark:border-rose-800' },
  RESOLVED: { vi: 'Đã chấp thuận', en: 'Approved', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border dark:border-emerald-800' },
};

function formatDate(value, locale) {
  return value ? new Date(value).toLocaleString(locale) : '-';
}

function StudentDetailAppealModal({ detail, onClose, onSubmitted }) {
  const { tr } = useLanguage();
  const [selectedQuestions, setSelectedQuestions] = useState([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const toggleQuestionRef = (qNum) => {
    setSelectedQuestions((prev) => {
      const exists = prev.includes(qNum);
      const next = exists ? prev.filter((n) => n !== qNum) : [...prev, qNum].sort((a, b) => a - b);
      if (next.length > 0 && (!title.trim() || title.startsWith('Phúc khảo Câu') || title.startsWith('Appeal Question'))) {
        const listStr = next.map((n) => `${n}`).join(', ');
        setTitle(tr(`Phúc khảo Câu ${listStr}`, `Appeal Question ${listStr}`));
      }
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (trimmed.length < 10 || trimmed.length > 1000) {
      setError(tr('Nội dung phúc khảo phải từ 10 đến 1000 ký tự.', 'Appeal content must be between 10 and 1000 characters.'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await studentAPI.createAppeal({
        submission_id: detail.submission_id,
        title: title.trim() || tr('Đề nghị phúc khảo điểm bài thi', 'Grade Appeal Request'),
        content: trimmed,
      });
      onSubmitted();
    } catch (requestError) {
      setError(requestError.response?.data?.error || tr('Không thể gửi đơn phúc khảo.', 'Failed to submit appeal.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-appeal-modal-title"
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h2 id="detail-appeal-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr('Gửi đơn phúc khảo bài thi', 'Submit Exam Grade Appeal')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {detail.exam.title} · {tr('Điểm hiện tại:', 'Current score:')}{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {Number(detail.score).toFixed(2)} / {Number(detail.max_score).toFixed(2)}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none"
            aria-label={tr('Đóng', 'Close')}
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {detail.answers?.length > 0 && (
            <div>
              <span className="label">{tr('Chọn nhanh câu hỏi cần phúc khảo (tùy chọn)', 'Quick-select question(s) to reference (optional)')}</span>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-1">
                {detail.answers.map((ans, idx) => {
                  const qNum = idx + 1;
                  const active = selectedQuestions.includes(qNum);
                  const isWrong = ans.is_correct === false;
                  return (
                    <button
                      key={ans.question_id}
                      type="button"
                      onClick={() => toggleQuestionRef(qNum)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-[#0055B8] text-white border-[#0055B8]'
                          : isWrong
                            ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {tr(`Câu ${qNum}`, `Q${qNum}`)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="detail-appeal-title" className="label">{tr('Tiêu đề đơn phúc khảo', 'Appeal Subject')}</label>
            <input
              id="detail-appeal-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={255}
              className="input"
              placeholder={tr('Ví dụ: Đề nghị kiểm tra lại đáp án Câu 3', 'e.g. Please review the answer key for Question 3')}
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="detail-appeal-content" className="label">{tr('Nội dung trình bày *', 'Explanation *')}</label>
              <span className="text-[11px] text-slate-400">{content.trim().length}/1000</span>
            </div>
            <textarea
              id="detail-appeal-content"
              rows={4}
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                if (error) setError('');
              }}
              maxLength={1000}
              className="input resize-y"
              placeholder={tr(
                'Nêu rõ số thứ tự câu hỏi và căn cứ chuyên môn để giảng viên đối chiếu (tối thiểu 10 ký tự)...',
                'Clearly describe the question number(s) and your reasoning for the instructor (at least 10 characters)...'
              )}
              required
            />
          </div>

          <p className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 rounded-lg px-3 py-2">
            {tr(
              'Lưu ý: Mỗi bài thi chỉ được gửi tối đa 1 đơn phúc khảo trong vòng 14 ngày sau khi kết thúc ca thi.',
              'Note: Only 1 appeal is allowed per submission within 14 days after the exam ends.'
            )}
          </p>

          {error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={onClose} disabled={submitting} className="btn-secondary btn-sm">
              {tr('Hủy bỏ', 'Cancel')}
            </button>
            <button type="submit" disabled={submitting} className="btn-primary btn-sm">
              {submitting ? <Spinner size="sm" /> : null} {tr('Gửi đơn phúc khảo', 'Submit Appeal')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function StudentHistoryDetailPage() {
  const { submissionId } = useParams();
  const navigate = useNavigate();
  const { lang, locale, tr, resolveMessage } = useLanguage();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAppealModal, setShowAppealModal] = useState(false);
  const [appealNotice, setAppealNotice] = useState('');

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
  const hasAppeal = (detail.appeals?.length || 0) > 0;
  const examEndMs = detail.exam?.end_time ? new Date(detail.exam.end_time).getTime() : NaN;
  const withinAppealWindow =
    showCorrectAnswers && !Number.isNaN(examEndMs) && getServerNowMs() <= examEndMs + APPEAL_WINDOW_MS;
  const canSubmitAppeal = withinAppealWindow && !hasAppeal;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => navigate('/student/history')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
        >
          <span>&larr;</span>
          <span>{tr('Quay lại lịch sử bài làm', 'Back to Exam History')}</span>
        </button>

        {canSubmitAppeal && (
          <button
            type="button"
            onClick={() => setShowAppealModal(true)}
            className="btn-primary btn-sm inline-flex items-center gap-1.5"
          >
            <span>{tr('Gửi đơn phúc khảo', 'Submit Grade Appeal')}</span>
          </button>
        )}
      </div>

      {appealNotice && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 font-medium">
          {appealNotice}
        </div>
      )}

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
              const ptsAwarded = Number(answer.points_awarded ?? 0);
              const isPartial = canReveal && !answer.is_correct && ptsAwarded > 0;
              const qType = normalizeQuestionType(answer.question_type);
              const typeMeta = getQuestionTypeMeta(qType, lang);
              const visibleOptions = getVisibleOptionLabels(qType);
              return (
              <article
                key={answer.question_id}
                className={`bg-white dark:bg-slate-900 rounded-xl border p-5 shadow-sm ${
                  !canReveal
                    ? 'border-slate-200 dark:border-slate-800'
                    : answer.is_correct
                    ? 'border-emerald-200 dark:border-emerald-800/80'
                    : isPartial
                    ? 'border-amber-200 dark:border-amber-800/80'
                    : 'border-red-200 dark:border-rose-800/80'
                }`}
              >
                {answer.passage_text && (
                  <div className="mb-3 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/60 dark:bg-indigo-950/30 p-3 text-xs text-slate-700 dark:text-slate-200">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 block mb-0.5">
                      {answer.group_key ? `${tr('Bài đọc', 'Passage')} · ${answer.group_key}` : tr('Đoạn văn chung', 'Shared Passage')}
                    </span>
                    <RichQuestionText text={answer.passage_text} />
                  </div>
                )}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 text-sm sm:text-base">
                      <span>{tr('Câu', 'Question')} {index + 1}: </span>
                      <RichQuestionText text={answer.prompt} inline />
                    </div>
                    <div className="mt-1 flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {tr('Trọng số:', 'Weight:')} {answer.points} {tr('điểm', 'pts')}
                      </span>
                      {qType !== 'single' && (
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${typeMeta.badgeClass}`}>
                          {typeMeta.label}
                        </span>
                      )}
                    </div>
                  </div>
                  {canReveal ? (
                    <span
                      className={`rounded px-2.5 py-0.5 text-xs font-semibold ${
                        answer.is_correct
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border dark:border-emerald-800'
                          : isPartial
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:border dark:border-amber-800'
                          : 'bg-red-100 text-red-800 dark:bg-rose-950/60 dark:text-rose-300 dark:border dark:border-rose-800'
                      }`}
                    >
                      {answer.is_correct
                        ? tr('Đúng', 'Correct')
                        : isPartial
                          ? tr('Đúng một phần', 'Partial Credit')
                          : tr('Chưa chính xác', 'Incorrect')}
                    </span>
                  ) : (
                    <span className="rounded px-2.5 py-0.5 text-xs font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {tr('Chưa mở đáp án', 'Key locked')}
                    </span>
                  )}
                </div>
                {answer.media_url && (
                  <QuestionMediaView
                    mediaUrl={answer.media_url}
                    mediaType={answer.media_type}
                    compact
                    className="mt-3"
                  />
                )}
                {qType === 'short_answer' ? (
                  <div className="mt-4 space-y-2 text-xs sm:text-sm">
                    <div className={`rounded-lg border p-3 font-mono ${
                      !canReveal
                        ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200'
                        : answer.is_correct
                        ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                        : 'border-red-300 dark:border-rose-700 bg-red-50 dark:bg-rose-950/40 text-red-900 dark:text-rose-200'
                    }`}>
                      <span className="font-sans font-semibold mr-2">{tr('Câu trả lời của bạn:', 'Your answer:')}</span>
                      <span>{answer.chosen_option || tr('(Chưa trả lời)', '(Blank)')}</span>
                    </div>
                    {canReveal && (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5 text-xs">
                        <span className="font-semibold text-emerald-800 dark:text-emerald-300">{tr('Đáp án chấp nhận:', 'Accepted keys:')}</span>
                        {parseShortAnswerCandidates(answer.correct_option).map((ans) => (
                          <span key={ans} className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 font-mono font-bold text-emerald-800 dark:text-emerald-200">
                            {ans}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {visibleOptions.map((option) => {
                      const isCorrect = canReveal && isOptionSelected(answer.correct_option, option);
                      const isChosen = isOptionSelected(answer.chosen_option, option);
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
                          <RichQuestionText text={answer[`option_${option.toLowerCase()}`]} inline />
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
                )}
                {canReveal && answer.explanation && (
                  <div className="mt-3 rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 text-xs text-sky-950 dark:text-sky-200 leading-relaxed">
                    <span className="font-bold text-sky-800 dark:text-sky-300 mr-1.5">
                      {tr('Giải thích đáp án:', 'Explanation:')}
                    </span>
                    <RichQuestionText text={answer.explanation} inline />
                  </div>
                )}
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
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <strong className="text-slate-900 dark:text-slate-100">
                    {appeal.title || tr('Đơn phúc khảo', 'Grade Appeal')}
                  </strong>
                  <div className="flex items-center gap-2 flex-wrap">
                    {appeal.old_score !== undefined && appeal.old_score !== null && appeal.new_score !== undefined && appeal.new_score !== null && (
                      <span className="rounded-full px-2.5 py-0.5 text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 tabular-nums">
                        {tr('Điểm:', 'Score:')} {Number(appeal.old_score).toFixed(2)} → {Number(appeal.new_score).toFixed(2)}
                      </span>
                    )}
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-semibold ${
                        APPEAL_STATUS[appeal.status]?.cls ||
                        'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {APPEAL_STATUS[appeal.status]
                        ? tr(APPEAL_STATUS[appeal.status].vi, APPEAL_STATUS[appeal.status].en)
                        : appeal.status}
                    </span>
                  </div>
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

      {showAppealModal && (
        <StudentDetailAppealModal
          detail={detail}
          onClose={() => setShowAppealModal(false)}
          onSubmitted={() => {
            setShowAppealModal(false);
            setAppealNotice(
              tr(
                'Đã gửi đơn phúc khảo thành công. Giảng viên sẽ xem xét và phản hồi cho bạn.',
                'Your grade appeal has been submitted. The instructor will review and respond.'
              )
            );
            loadDetail();
          }}
        />
      )}
    </div>
  );
}
