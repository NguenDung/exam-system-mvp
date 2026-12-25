import { useCallback, useEffect, useState } from 'react';
import { teacherAPI } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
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

const PAGE_SIZE = 10;
const STATUS_KEYS = ['PENDING', 'REPLIED', 'REJECTED', 'RESOLVED'];

function getStatusLabel(status, tr) {
  switch (status) {
    case 'PENDING':
      return tr('Chờ xử lý', 'Pending');
    case 'REPLIED':
      return tr('Đã phản hồi', 'Replied');
    case 'REJECTED':
      return tr('Đã từ chối', 'Rejected');
    case 'RESOLVED':
      return tr('Đã xử lý', 'Resolved');
    default:
      return status;
  }
}

function getStatusBadgeClass(status) {
  switch (status) {
    case 'RESOLVED':
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'REJECTED':
      return 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300';
    case 'REPLIED':
      return 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300';
    default:
      return 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';
  }
}

function AppealDetailModal({ appealId, onClose, onUpdated }) {
  const { lang, locale, tr } = useLanguage();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [response, setResponse] = useState('');
  const [newScore, setNewScore] = useState('');
  const [working, setWorking] = useState(false);

  const loadAppeal = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await teacherAPI.getAppeal(appealId);
      setDetail(data);
      setResponse(data.appeal.teacher_response || '');
      setNewScore('');
    } catch (requestError) {
      setError(requestError.response?.data?.error || tr('Không thể tải chi tiết phúc khảo.', 'Unable to load appeal details.'));
    } finally {
      setLoading(false);
    }
  }, [appealId, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        loadAppeal();
      }
    });
    return () => {
      active = false;
    };
  }, [loadAppeal]);

  const updateAppeal = async (action) => {
    const trimmedResp = response.trim();
    if (!trimmedResp) {
      setError(
        tr(
          'Vui lòng nhập nội dung giải trình hoặc kết luận xử lý trước khi xác nhận.',
          'Please enter a written explanation or decision before submitting.'
        )
      );
      return;
    }

    const payload = { response: trimmedResp };
    if (action === 'resolve' && newScore !== '') {
      const parsed = parseFloat(newScore);
      const maxScore = Number(detail?.submission?.max_score || 0);
      if (Number.isNaN(parsed) || parsed < 0) {
        setError(tr('Điểm điều chỉnh phải là số không âm.', 'Adjusted score must be non-negative.'));
        return;
      }
      if (maxScore > 0 && parsed > maxScore + 1e-6) {
        setError(
          tr(
            `Điểm điều chỉnh không được vượt quá điểm tối đa của đề (${maxScore.toFixed(2)}).`,
            `Adjusted score cannot exceed the exam maximum (${maxScore.toFixed(2)}).`
          )
        );
        return;
      }
      payload.new_score = parsed;
    }

    setWorking(true);
    setError('');
    try {
      if (action === 'reply') await teacherAPI.replyAppeal(appealId, { response: trimmedResp });
      if (action === 'reject') await teacherAPI.rejectAppeal(appealId, payload);
      if (action === 'resolve') await teacherAPI.resolveAppeal(appealId, payload);
      onUpdated();
      await loadAppeal();
    } catch (requestError) {
      setError(requestError.response?.data?.error || tr('Cập nhật phúc khảo thất bại.', 'Failed to update appeal.'));
    } finally {
      setWorking(false);
    }
  };

  const canRespond = detail && ['PENDING', 'REPLIED'].includes(detail.appeal.status);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="teacher-appeal-title"
        className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white dark:bg-slate-900 p-5 shadow-xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 sm:p-6"
      >
        <div className="mb-5 flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 id="teacher-appeal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {tr('Chi tiết đơn phúc khảo', 'Appeal Details')}
            </h2>
            {detail && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {tr('Môn thi:', 'Exam:')} {detail.exam.title}
              </p>
            )}
          </div>
          <button onClick={onClose} className="btn-secondary btn-sm">{tr('Đóng', 'Close')}</button>
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Spinner size="lg" /></div>
        ) : error && !detail ? (
          <div role="alert" className="rounded-lg bg-red-50 dark:bg-rose-950/40 p-4 text-sm text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">{error}</div>
        ) : detail && (
          <div className="space-y-5">
            <div className="grid gap-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 p-4 border border-slate-200 dark:border-slate-700 sm:grid-cols-2 text-sm">
              <div>
                <p className="text-xs text-slate-500">{tr('Thí sinh', 'Student')}</p>
                <p className="font-semibold text-slate-900">{detail.student.full_name}</p>
                <p className="text-xs text-slate-500">{detail.student.email}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{tr('Điểm số bài thi', 'Exam Score')}</p>
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {Number(detail.submission.score).toFixed(2)} / {Number(detail.submission.max_score).toFixed(2)}
                  </p>
                  {detail.appeal.old_score !== undefined && detail.appeal.old_score !== null && detail.appeal.new_score !== undefined && detail.appeal.new_score !== null && (
                    <span className="inline-flex items-center rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-semibold">
                      {Number(detail.appeal.old_score).toFixed(2)} → {Number(detail.appeal.new_score).toFixed(2)}
                    </span>
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs text-slate-500">{tr('Thời gian làm bài', 'Attempt Duration')}</p>
                <p className="text-xs text-slate-700">
                  {new Date(detail.submission.started_at).toLocaleString(locale)} -{' '}
                  {detail.submission.submitted_at ? new Date(detail.submission.submitted_at).toLocaleString(locale) : '-'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{tr('Trạng thái xử lý', 'Status')}</p>
                <p className="font-medium text-slate-900">{getStatusLabel(detail.appeal.status, tr)}</p>
              </div>
            </div>

            <section className="border border-slate-200 rounded-md p-4">
              <h3 className="font-semibold text-slate-900 text-sm">{detail.appeal.title || tr('Đơn phúc khảo', 'Grade Appeal')}</h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700 leading-relaxed bg-slate-50 p-3 rounded border border-slate-100">
                {detail.appeal.content}
              </p>
            </section>

            <section>
              <h3 className="mb-3 font-semibold text-slate-900 text-sm">{tr('Bài làm chi tiết của thí sinh', 'Student Answers Breakdown')}</h3>
              <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                {detail.answers.map((answer, index) => {
                  const qType = normalizeQuestionType(answer.question_type);
                  const typeMeta = getQuestionTypeMeta(qType, lang);
                  const visibleOptions = getVisibleOptionLabels(qType);
                  const ptsAwarded = Number(answer.points_awarded ?? (answer.is_correct ? answer.points : 0));
                  const isPartial = !answer.is_correct && ptsAwarded > 0;
                  return (
                    <div key={answer.question_id} className="rounded border border-slate-200 dark:border-slate-700 p-3 text-sm">
                      {answer.passage_text && (
                        <div className="mb-2 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/60 dark:bg-indigo-950/30 p-2 text-xs text-slate-700 dark:text-slate-200">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 block mb-0.5">
                            {answer.group_key ? `${tr('Bài đọc', 'Passage')} · ${answer.group_key}` : tr('Đoạn văn chung', 'Shared Passage')}
                          </span>
                          <RichQuestionText text={answer.passage_text} />
                        </div>
                      )}
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="font-medium text-slate-900 dark:text-slate-100 flex-1 min-w-0">
                          <span>{tr(`Câu ${index + 1}:`, `Question ${index + 1}:`)} </span>
                          <RichQuestionText text={answer.prompt} inline />
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {qType !== 'single' && (
                            <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${typeMeta.badgeClass}`}>
                              {typeMeta.label}
                            </span>
                          )}
                          <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded ${
                            answer.is_correct
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : isPartial
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          }`}>
                            +{ptsAwarded.toFixed(2)}/{Number(answer.points || 0).toFixed(2)}
                          </span>
                        </div>
                      </div>
                      {answer.media_url && (
                        <QuestionMediaView
                          mediaUrl={answer.media_url}
                          mediaType={answer.media_type}
                          compact
                          className="mt-2"
                        />
                      )}
                      {qType === 'short_answer' ? (
                        <div className="mt-2 space-y-1.5 text-xs">
                          <div className={`rounded border p-2 font-mono ${
                            answer.is_correct
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                              : 'border-red-300 bg-red-50 text-red-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                          }`}>
                            <span className="font-sans font-semibold mr-1.5">{tr('Thí sinh nhập:', 'Student typed:')}</span>
                            <span>{answer.chosen_option || tr('(Chưa trả lời)', '(Blank)')}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/25 p-2">
                            <span className="font-semibold text-emerald-800 dark:text-emerald-300">{tr('Đáp án chuẩn:', 'Accepted keys:')}</span>
                            {parseShortAnswerCandidates(answer.correct_option).map((ans) => (
                              <span key={ans} className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 font-mono font-bold text-emerald-800 dark:text-emerald-200">
                                {ans}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {visibleOptions.map((option) => {
                            const isAns = isOptionSelected(answer.correct_option, option);
                            const isCh = isOptionSelected(answer.chosen_option, option);
                            return (
                              <div
                                key={option}
                                className={`rounded border p-2 text-xs ${
                                  isAns
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                                    : isCh
                                    ? 'border-red-300 bg-red-50 text-red-900 font-medium dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
                                    : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                                }`}
                              >
                                <strong>{option}.</strong> <RichQuestionText text={answer[`option_${option.toLowerCase()}`]} inline />
                                {isCh && <span className="ml-1 text-slate-700 dark:text-slate-300 font-normal">{tr('(Thí sinh chọn)', '(Student choice)')}</span>}
                                {isAns && <span className="ml-1 text-emerald-700 dark:text-emerald-400 font-semibold">{tr('(Đáp án chuẩn)', '(Correct answer)')}</span>}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {answer.explanation && (
                        <div className="mt-2 rounded-lg border border-sky-200 dark:border-sky-800/70 bg-sky-50/70 dark:bg-sky-950/30 px-2.5 py-1.5 text-xs text-sky-950 dark:text-sky-200">
                          <span className="font-bold text-sky-800 dark:text-sky-300 mr-1">
                            {tr('Giải thích:', 'Explanation:')}
                          </span>
                          <span className="whitespace-pre-wrap">{answer.explanation}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {detail.appeal.teacher_response && (
              <div className="rounded-md bg-slate-100 p-4 text-sm text-slate-800 border border-slate-200">
                <strong className="block text-xs uppercase tracking-wide text-slate-500 mb-1">
                  {tr('Ý kiến phản hồi của giảng viên:', 'Teacher response:')}
                </strong>
                <p className="whitespace-pre-wrap">{detail.appeal.teacher_response}</p>
              </div>
            )}

            {canRespond && (
              <section className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-4">
                <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/25 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label htmlFor="appeal-new-score" className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      {tr('Điều chỉnh điểm bài làm sau phúc khảo (tùy chọn)', 'Adjust Exam Score After Appeal (optional)')}
                    </label>
                    <span className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                      {tr(
                        `Hiện tại: ${Number(detail.submission.score).toFixed(2)} · Tối đa: ${Number(detail.submission.max_score).toFixed(2)}`,
                        `Current: ${Number(detail.submission.score).toFixed(2)} · Max: ${Number(detail.submission.max_score).toFixed(2)}`
                      )}
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <input
                      id="appeal-new-score"
                      type="number"
                      step="0.25"
                      min="0"
                      max={detail.submission.max_score > 0 ? detail.submission.max_score : 10000}
                      value={newScore}
                      onChange={(event) => {
                        setNewScore(event.target.value);
                        if (error) setError('');
                      }}
                      className="input sm:w-44 bg-white dark:bg-slate-900"
                      placeholder={tr('Giữ nguyên điểm', 'Keep current score')}
                    />
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {tr(
                        'Chỉ áp dụng khi bấm "Chấp thuận". Hệ thống sẽ tự cập nhật bảng điểm, lưu lịch sử điểm cũ → mới và ghi Audit Log.',
                        'Applied only on "Approve". Automatically updates the gradebook, records old → new score, and writes an Audit Log.'
                      )}
                    </p>
                  </div>
                </div>

                <div>
                  <label htmlFor="appeal-response" className="label">
                    {tr('Kết luận & Lý do xử lý gửi thí sinh *', 'Decision & Explanation for Student *')}
                  </label>
                  <textarea
                    id="appeal-response"
                    value={response}
                    onChange={(event) => {
                      setResponse(event.target.value);
                      if (error) setError('');
                    }}
                    rows={3}
                    maxLength={2000}
                    className="input resize-y"
                    placeholder={tr(
                      'Bắt buộc nhập lý do chấp thuận hoặc từ chối phúc khảo để minh bạch với sinh viên...',
                      'Required: explain your decision clearly for the student...'
                    )}
                  />
                </div>

                {error && <p role="alert" className="text-sm text-red-600 dark:text-rose-400">{error}</p>}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={working || !response.trim()}
                    onClick={() => updateAppeal('reply')}
                    className="btn-secondary btn-sm disabled:opacity-50"
                    title={tr('Gửi phản hồi trao đổi nhưng chưa chốt kết quả phúc khảo', 'Send an interim reply without closing the appeal')}
                  >
                    {tr('Phản hồi tạm (chưa đóng)', 'Interim Reply')}
                  </button>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={working || !response.trim()}
                      onClick={() => updateAppeal('reject')}
                      className="btn-danger btn-sm disabled:opacity-50"
                    >
                      {tr('Từ chối phúc khảo', 'Reject Appeal')}
                    </button>
                    <button
                      type="button"
                      disabled={working || !response.trim()}
                      onClick={() => updateAppeal('resolve')}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      {working ? <Spinner size="sm" /> : null}
                      {newScore !== ''
                        ? tr('Chấp thuận & Cập nhật điểm', 'Approve & Update Score')
                        : tr('Chấp thuận phúc khảo', 'Approve Appeal')}
                    </button>
                  </div>
                </div>
              </section>
            )}
            {error && detail && !canRespond && <p role="alert" className="text-sm text-red-600 dark:text-rose-400">{error}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ExamAppealsTab({ examId }) {
  const { locale, tr } = useLanguage();
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState('');
  const [searchValue, setSearchValue] = useState('');
  const [search, setSearch] = useState('');
  const [selectedAppeal, setSelectedAppeal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const loadAppeals = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await teacherAPI.listAppeals(examId, {
        page,
        page_size: PAGE_SIZE,
        status: status || undefined,
        q: search || undefined,
      });
      setItems(data.items || []);
      setTotal(data.pagination?.total || 0);
    } catch (requestError) {
      setError(requestError.response?.data?.error || tr('Không thể tải danh sách phúc khảo.', 'Unable to load appeals list.'));
    } finally {
      setLoading(false);
    }
  }, [examId, page, status, search, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        loadAppeals();
      }
    });
    return () => {
      active = false;
    };
  }, [loadAppeals, refreshKey]);

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchValue.trim());
  };
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <form onSubmit={handleSearch} className="flex flex-col gap-3 sm:flex-row">
        <input
          value={searchValue}
          onChange={(event) => setSearchValue(event.target.value)}
          className="input flex-1"
          placeholder={tr('Tìm theo tên thí sinh, tiêu đề hoặc nội dung...', 'Search by student name, title, or content...')}
          aria-label={tr('Tìm kiếm phúc khảo', 'Search appeals')}
        />
        <select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          className="input sm:max-w-xs"
          aria-label={tr('Lọc theo trạng thái', 'Filter by status')}
        >
          <option value="">{tr('Tất cả trạng thái', 'All statuses')}</option>
          {STATUS_KEYS.map((value) => (
            <option key={value} value={value}>{getStatusLabel(value, tr)}</option>
          ))}
        </select>
        <button type="submit" className="btn-primary">{tr('Tìm kiếm', 'Search')}</button>
      </form>

      {error && <div role="alert" className="rounded-lg bg-red-50 dark:bg-rose-950/40 p-4 text-sm text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">{error}</div>}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        {loading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : items.length === 0 ? (
          <div className="py-16 text-center text-slate-500 dark:text-slate-400">
            <p>
              {search || status
                ? tr('Không tìm thấy đơn phúc khảo phù hợp.', 'No matching appeals found.')
                : tr('Chưa có đơn phúc khảo nào cho đề thi này.', 'No grade appeals submitted for this exam yet.')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-left text-slate-600 dark:text-slate-300">
                  <th className="px-4 py-3 font-semibold">{tr('STT', '#')}</th>
                  <th className="px-4 py-3 font-semibold">{tr('Thí sinh', 'Student')}</th>
                  <th className="px-4 py-3 font-semibold">{tr('Tiêu đề', 'Title')}</th>
                  <th className="px-4 py-3 font-semibold">{tr('Nội dung', 'Content')}</th>
                  <th className="px-4 py-3 font-semibold">{tr('Ngày gửi', 'Submitted')}</th>
                  <th className="px-4 py-3 font-semibold text-center">{tr('Trạng thái', 'Status')}</th>
                  <th className="px-4 py-3 font-semibold text-right">{tr('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={item.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="px-4 py-3 text-slate-400 font-mono">{(page - 1) * PAGE_SIZE + index + 1}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{item.student_name}</p>
                      <p className="text-xs text-slate-500">{item.student_email}</p>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{item.title || tr('Đơn phúc khảo', 'Grade Appeal')}</td>
                    <td className="max-w-xs px-4 py-3">
                      <p className="truncate text-slate-600" title={item.content}>{item.content}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500 text-xs">
                      {new Date(item.created_at).toLocaleDateString(locale)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-block rounded px-2.5 py-0.5 text-xs font-semibold ${getStatusBadgeClass(item.status)}`}>
                        {getStatusLabel(item.status, tr)}
                      </span>
                      {item.old_score !== undefined && item.old_score !== null && item.new_score !== undefined && item.new_score !== null && (
                        <div className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {Number(item.old_score).toFixed(2)} → {Number(item.new_score).toFixed(2)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button onClick={() => setSelectedAppeal(item.id)} className="btn-secondary btn-sm">
                        {tr('Xem chi tiết', 'View Details')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!loading && total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <span>{tr(`Tổng số: ${total} đơn phúc khảo · Trang ${page}/${pageCount}`, `Total: ${total} appeals · Page ${page}/${pageCount}`)}</span>
          <div className="flex gap-2">
            <button disabled={page <= 1} onClick={() => setPage((v) => v - 1)} className="btn-secondary btn-sm">{tr('Trước', 'Previous')}</button>
            <button disabled={page >= pageCount} onClick={() => setPage((v) => v + 1)} className="btn-secondary btn-sm">{tr('Sau', 'Next')}</button>
          </div>
        </div>
      )}

      {selectedAppeal && (
        <AppealDetailModal
          appealId={selectedAppeal}
          onClose={() => setSelectedAppeal(null)}
          onUpdated={() => setRefreshKey((k) => k + 1)}
        />
      )}
    </div>
  );
}
