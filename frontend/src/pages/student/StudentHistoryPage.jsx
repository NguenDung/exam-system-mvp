import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../contexts/useLanguage';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { studentAPI } from '../../api/endpoints';
import Spinner from '../../components/Spinner';
import { PageBannerHeader } from '../../components/CmcBrand';

const PAGE_SIZE = 10;

const APPEAL_STATUS = {
  PENDING: { vi: 'Chờ xử lý', en: 'Pending' },
  REPLIED: { vi: 'Đã phản hồi', en: 'Replied' },
  REJECTED: { vi: 'Đã từ chối', en: 'Rejected' },
  RESOLVED: { vi: 'Đã xử lý', en: 'Resolved' },
};

function formatDate(value, locale) {
  return value ? new Date(value).toLocaleString(locale) : '-';
}

function AppealModal({ submission, onClose, onSuccess }) {
  const { tr, resolveMessage } = useLanguage();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = content.trim();
    if (trimmed.length < 10 || trimmed.length > 1000) {
      setError({
        vi: 'Nội dung phúc khảo phải từ 10 đến 1000 ký tự.',
        en: 'Appeal details must be between 10 and 1000 characters.',
      });
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await studentAPI.createAppeal({
        submissionId: submission.submission_id,
        title: title.trim(),
        content: trimmed,
      });
      onSuccess();
    } catch (requestError) {
      setError(
        requestError.response?.data?.error || {
          vi: 'Gửi đơn phúc khảo không thành công. Vui lòng thử lại.',
          en: 'Failed to submit grade appeal. Please try again.',
        }
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="appeal-title"
        className="w-full max-w-lg space-y-4 rounded-xl bg-white dark:bg-slate-900 p-6 shadow-xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
      >
        <div>
          <h2 id="appeal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {tr('Gửi đơn phúc khảo', 'Submit Grade Appeal')}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {tr('Môn thi:', 'Exam:')} {submission.exam_title}
          </p>
        </div>
        <div>
          <label htmlFor="appeal-subject" className="label">
            {tr('Tiêu đề (tùy chọn)', 'Subject (optional)')}
          </label>
          <input
            id="appeal-subject"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={255}
            className="input"
            placeholder={tr('Ví dụ: Xin xem xét lại câu hỏi số 3', 'e.g., Request to review Question 3')}
          />
        </div>
        <div>
          <label htmlFor="appeal-content" className="label">
            {tr('Nội dung giải trình *', 'Appeal Explanation *')}
          </label>
          <textarea
            id="appeal-content"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            required
            minLength={10}
            maxLength={1000}
            rows={5}
            className="input resize-y"
            placeholder={tr(
              'Nêu rõ lý do hoặc nội dung câu hỏi cần phúc khảo...',
              'Explain clearly why you are requesting a grade review and which question(s) are affected...'
            )}
          />
          <p className="mt-1 text-right text-xs text-slate-400">
            {content.trim().length}/1000 {tr('ký tự (tối thiểu 10)', 'characters (minimum 10)')}
          </p>
        </div>
        {error && (
          <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700 border border-red-200">
            {resolveMessage(error)}
          </p>
        )}
        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={submitting} className="btn-secondary">
            {tr('Hủy bỏ', 'Cancel')}
          </button>
          <button type="submit" disabled={submitting || content.trim().length < 10} className="btn-primary">
            {submitting ? <Spinner size="sm" /> : tr('Gửi đơn phúc khảo', 'Submit Appeal')}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function StudentHistoryPage() {
  const navigate = useNavigate();
  const { locale, tr, resolveMessage } = useLanguage();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, page_size: PAGE_SIZE, total: 0 });
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [selectedSubmission, setSelectedSubmission] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchHistory = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const { data } = await studentAPI.getHistory({
        page,
        page_size: PAGE_SIZE,
        q: search || undefined,
        appeal_status: status || undefined,
      });
      setItems(data.items || []);
      setPagination(data.pagination || { page, page_size: PAGE_SIZE, total: 0 });
      if (silent) setError('');
    } catch (requestError) {
      if (!silent) {
        setError(
          requestError.response?.data?.error || {
            vi: 'Không thể tải danh sách bài làm.',
            en: 'Unable to load exam history.',
          }
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, search, status]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchHistory();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchHistory, refreshKey]);

  useLiveRefresh(() => fetchHistory({ silent: true }), { enabled: !selectedSubmission });

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const pageCount = Math.max(1, Math.ceil(pagination.total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageBannerHeader
        eyebrow={tr('CMC UNIVERSITY · LỊCH SỬ KHẢO THÍ', 'CMC UNIVERSITY · EXAM HISTORY')}
        title={tr('Lịch sử bài làm', 'Exam History')}
        description={tr(
          'Tra cứu toàn bộ các bài thi đã nộp, xem lại đáp án chi tiết và gửi yêu cầu phúc khảo trực tuyến.',
          'Review all submitted exams, inspect detailed answers, and submit online grade appeals.'
        )}
        icon={
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.85}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        }
      />

      <form onSubmit={handleSearch} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3 sm:flex-row sm:items-center shadow-sm">
        <input
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          className="input flex-1"
          placeholder={tr('Tìm theo tên bài thi...', 'Search by exam title...')}
          aria-label={tr('Tìm theo tên bài thi', 'Search by exam title')}
        />
        <select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          className="input sm:w-64"
          aria-label={tr('Lọc theo trạng thái phúc khảo', 'Filter by appeal status')}
        >
          <option value="">{tr('Tất cả trạng thái phúc khảo', 'All appeal statuses')}</option>
          {Object.entries(APPEAL_STATUS).map(([value, label]) => (
            <option key={value} value={value}>{tr(label.vi, label.en)}</option>
          ))}
        </select>
        <button type="submit" className="btn-primary whitespace-nowrap">{tr('Tìm kiếm', 'Search')}</button>
      </form>

      {notice && (
        <div role="status" className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-sm text-emerald-800 dark:text-emerald-300">
          {resolveMessage(notice)}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-red-300 dark:border-rose-800 bg-red-50 dark:bg-rose-950/40 p-4 text-sm text-red-700 dark:text-rose-300">
          {resolveMessage(error)}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        {loading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : items.length === 0 ? (
          <div className="px-6 py-16 text-center text-slate-500">
            <p>
              {search || status
                ? tr('Không tìm thấy bài làm phù hợp với tiêu chí lọc.', 'No submissions match your search or filter criteria.')
                : tr('Bạn chưa có bài thi nào đã hoàn thành.', 'You have not completed any exams yet.')}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-left text-slate-600 dark:text-slate-400 text-xs uppercase tracking-wider">
                  <th className="px-3 py-3 font-semibold whitespace-nowrap w-10 text-center">{tr('STT', '#')}</th>
                  <th className="px-3 py-3 font-semibold">{tr('Tên bài thi', 'Exam Title')}</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">{tr('Thời gian làm bài', 'Exam Time')}</th>
                  <th className="px-3 py-3 text-center font-semibold whitespace-nowrap">{tr('Điểm số', 'Score')}</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">{tr('Phúc khảo', 'Appeal')}</th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">{tr('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={item.submission_id} className="border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-3 py-3.5 text-center text-slate-400 font-mono text-xs">{(page - 1) * PAGE_SIZE + index + 1}</td>
                    <td className="px-3 py-3.5 font-semibold text-slate-900 dark:text-slate-100 min-w-[180px] leading-snug">{item.exam_title}</td>
                    <td className="px-3 py-3.5 text-slate-500 dark:text-slate-400 text-xs whitespace-nowrap tabular-nums space-y-0.5">
                      <div><span className="text-slate-400 dark:text-slate-500">{tr('Bắt đầu:', 'Started:')}</span> {formatDate(item.started_at, locale)}</div>
                      <div><span className="text-slate-400 dark:text-slate-500">{tr('Nộp bài:', 'Submitted:')}</span> {formatDate(item.submitted_at, locale)}</div>
                    </td>
                    <td className="px-3 py-3.5 text-center font-extrabold text-slate-900 dark:text-slate-100 whitespace-nowrap tabular-nums">
                      {Number(item.score).toFixed(2)} / {Number(item.max_score).toFixed(2)}
                    </td>
                    <td className="px-3 py-3.5 whitespace-nowrap">
                      {item.appeal_status && item.appeal_status !== 'NOT_SUBMITTED' ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800 whitespace-nowrap">
                          {APPEAL_STATUS[item.appeal_status]
                            ? tr(APPEAL_STATUS[item.appeal_status].vi, APPEAL_STATUS[item.appeal_status].en)
                            : item.appeal_status}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs whitespace-nowrap">{tr('Chưa gửi', 'Not submitted')}</span>
                      )}
                    </td>
                    <td className="px-3 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => navigate(`/student/history/${item.submission_id}`)}
                          className="btn-secondary btn-sm whitespace-nowrap px-2.5"
                        >
                          {tr('Chi tiết', 'Details')}
                        </button>
                        <button
                          disabled={item.appeal_count >= 1 || (item.appeal_status && item.appeal_status !== 'NOT_SUBMITTED')}
                          title={
                            item.appeal_count >= 1 || (item.appeal_status && item.appeal_status !== 'NOT_SUBMITTED')
                              ? tr('Mỗi bài thi chỉ được gửi tối đa 1 đơn phúc khảo', 'Each exam allows at most 1 grade appeal')
                              : tr('Gửi đơn phúc khảo (sau khi kết thúc thời gian thi)', 'Submit a grade appeal (available after the exam closes)')
                          }
                          onClick={() => {
                            setNotice('');
                            setSelectedSubmission(item);
                          }}
                          className="btn-secondary btn-sm whitespace-nowrap px-2.5 disabled:opacity-55 disabled:cursor-not-allowed"
                        >
                          {item.appeal_status === 'PENDING'
                            ? tr('Đang phúc khảo', 'Under Review')
                            : item.appeal_count >= 1 || (item.appeal_status && item.appeal_status !== 'NOT_SUBMITTED')
                            ? tr('Đã phúc khảo', 'Appealed')
                            : tr('Phúc khảo', 'Appeal')}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!loading && pagination.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600 dark:text-slate-400">
          <span>
            {tr(
              `Tổng số: ${pagination.total} bài làm · Trang ${page}/${pageCount}`,
              `Total: ${pagination.total} ${pagination.total === 1 ? 'submission' : 'submissions'} · Page ${page}/${pageCount}`
            )}
          </span>
          <div className="flex gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
              className="btn-secondary btn-sm disabled:opacity-60"
            >
              {tr('Trước', 'Previous')}
            </button>
            <button
              disabled={page >= pageCount}
              onClick={() => setPage((current) => current + 1)}
              className="btn-secondary btn-sm disabled:opacity-60"
            >
              {tr('Sau', 'Next')}
            </button>
          </div>
        </div>
      )}

      {selectedSubmission && (
        <AppealModal
          submission={selectedSubmission}
          onClose={() => setSelectedSubmission(null)}
          onSuccess={() => {
            setSelectedSubmission(null);
            setNotice({
              vi: 'Gửi đơn phúc khảo thành công.',
              en: 'Grade appeal submitted successfully.',
            });
            setRefreshKey((key) => key + 1);
          }}
        />
      )}
    </div>
  );
}
