import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { studentAPI } from '../../api/endpoints';
import Spinner from '../../components/Spinner';
import { PageBannerHeader } from '../../components/CmcBrand';

const PAGE_SIZE = 10;

const APPEAL_STATUS = {
  PENDING: 'Chờ xử lý',
  REPLIED: 'Đã phản hồi',
  REJECTED: 'Đã từ chối',
  RESOLVED: 'Đã xử lý',
};

function formatDate(value) {
  return value ? new Date(value).toLocaleString('vi-VN') : '-';
}

function AppealModal({ submission, onClose, onSuccess }) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = content.trim();
    if (trimmed.length < 10 || trimmed.length > 1000) {
      setError('Nội dung phúc khảo phải từ 10 đến 1000 ký tự.');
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
      setError(requestError.response?.data?.error || 'Gửi đơn phúc khảo không thành công. Vui lòng thử lại.');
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
          <h2 id="appeal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">Gửi đơn phúc khảo</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Môn thi: {submission.exam_title}</p>
        </div>
        <div>
          <label htmlFor="appeal-subject" className="label">Tiêu đề (tùy chọn)</label>
          <input
            id="appeal-subject"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={255}
            className="input"
            placeholder="Ví dụ: Xin xem xét lại câu hỏi số 3"
          />
        </div>
        <div>
          <label htmlFor="appeal-content" className="label">Nội dung giải trình *</label>
          <textarea
            id="appeal-content"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            required
            minLength={10}
            maxLength={1000}
            rows={5}
            className="input resize-y"
            placeholder="Nêu rõ lý do hoặc nội dung câu hỏi cần phúc khảo..."
          />
          <p className="mt-1 text-right text-xs text-slate-400">{content.trim().length}/1000 ký tự (tối thiểu 10)</p>
        </div>
        {error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700 border border-red-200">{error}</p>}
        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} disabled={submitting} className="btn-secondary">
            Hủy bỏ
          </button>
          <button type="submit" disabled={submitting || content.trim().length < 10} className="btn-primary">
            {submitting ? <Spinner size="sm" /> : 'Gửi đơn phúc khảo'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function StudentHistoryPage() {
  const navigate = useNavigate();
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

  const fetchHistory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await studentAPI.getHistory({
        page,
        page_size: PAGE_SIZE,
        q: search || undefined,
        appeal_status: status || undefined,
      });
      setItems(data.items || []);
      setPagination(data.pagination || { page, page_size: PAGE_SIZE, total: 0 });
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Không thể tải danh sách bài làm.');
    } finally {
      setLoading(false);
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

  const handleSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const pageCount = Math.max(1, Math.ceil(pagination.total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageBannerHeader
        eyebrow="CMC UNIVERSITY · LỊCH SỬ KHẢO THÍ"
        title="Lịch sử bài làm"
        description="Tra cứu toàn bộ các bài thi đã nộp, xem lại đáp án chi tiết và gửi yêu cầu phúc khảo trực tuyến."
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
          placeholder="Tìm theo tên bài thi..."
          aria-label="Tìm theo tên bài thi"
        />
        <select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
          className="input sm:w-64"
          aria-label="Lọc theo trạng thái phúc khảo"
        >
          <option value="">Tất cả trạng thái phúc khảo</option>
          {Object.entries(APPEAL_STATUS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <button type="submit" className="btn-primary whitespace-nowrap">Tìm kiếm</button>
      </form>

      {notice && (
        <div role="status" className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-sm text-emerald-800 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-lg border border-red-300 dark:border-rose-800 bg-red-50 dark:bg-rose-950/40 p-4 text-sm text-red-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        {loading ? (
          <div className="flex justify-center py-16"><Spinner size="lg" /></div>
        ) : items.length === 0 ? (
          <div className="px-6 py-16 text-center text-slate-500">
            <p>{search || status ? 'Không tìm thấy bài làm phù hợp với tiêu chí lọc.' : 'Bạn chưa có bài thi nào đã hoàn thành.'}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-left text-slate-600 dark:text-slate-400 text-xs uppercase tracking-wider">
                  <th className="px-3 py-3 font-semibold whitespace-nowrap w-10 text-center">STT</th>
                  <th className="px-3 py-3 font-semibold">Tên bài thi</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Thời gian làm bài</th>
                  <th className="px-3 py-3 text-center font-semibold whitespace-nowrap">Điểm số</th>
                  <th className="px-3 py-3 font-semibold whitespace-nowrap">Phúc khảo</th>
                  <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={item.submission_id} className="border-b border-slate-100 dark:border-slate-800 last:border-0 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-3 py-3.5 text-center text-slate-400 font-mono text-xs">{(page - 1) * PAGE_SIZE + index + 1}</td>
                    <td className="px-3 py-3.5 font-semibold text-slate-900 dark:text-slate-100 min-w-[180px] leading-snug">{item.exam_title}</td>
                    <td className="px-3 py-3.5 text-slate-500 dark:text-slate-400 text-xs whitespace-nowrap tabular-nums space-y-0.5">
                      <div><span className="text-slate-400 dark:text-slate-500">Bắt đầu:</span> {formatDate(item.started_at)}</div>
                      <div><span className="text-slate-400 dark:text-slate-500">Nộp bài:</span> {formatDate(item.submitted_at)}</div>
                    </td>
                    <td className="px-3 py-3.5 text-center font-extrabold text-slate-900 dark:text-slate-100 whitespace-nowrap tabular-nums">
                      {Number(item.score).toFixed(2)} / {Number(item.max_score).toFixed(2)}
                    </td>
                    <td className="px-3 py-3.5 whitespace-nowrap">
                      {item.appeal_status && item.appeal_status !== 'NOT_SUBMITTED' ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800 whitespace-nowrap">
                          {APPEAL_STATUS[item.appeal_status] || item.appeal_status}
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs whitespace-nowrap">Chưa gửi</span>
                      )}
                    </td>
                    <td className="px-3 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => navigate(`/student/history/${item.submission_id}`)}
                          className="btn-secondary btn-sm whitespace-nowrap px-2.5"
                        >
                          Chi tiết
                        </button>
                        <button
                          disabled={item.appeal_count >= 1 || (item.appeal_status && item.appeal_status !== 'NOT_SUBMITTED')}
                          title={
                            item.appeal_count >= 1 || (item.appeal_status && item.appeal_status !== 'NOT_SUBMITTED')
                              ? 'Mỗi bài thi chỉ được gửi tối đa 1 đơn phúc khảo'
                              : 'Gửi đơn phúc khảo (sau khi kết thúc thời gian thi)'
                          }
                          onClick={() => {
                            setNotice('');
                            setSelectedSubmission(item);
                          }}
                          className="btn-secondary btn-sm whitespace-nowrap px-2.5 disabled:opacity-55 disabled:cursor-not-allowed"
                        >
                          {item.appeal_status === 'PENDING'
                            ? 'Đang phúc khảo'
                            : item.appeal_count >= 1 || (item.appeal_status && item.appeal_status !== 'NOT_SUBMITTED')
                            ? 'Đã phúc khảo'
                            : 'Phúc khảo'}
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
          <span>Tổng số: {pagination.total} bài làm · Trang {page}/{pageCount}</span>
          <div className="flex gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
              className="btn-secondary btn-sm disabled:opacity-60"
            >
              Trước
            </button>
            <button
              disabled={page >= pageCount}
              onClick={() => setPage((current) => current + 1)}
              className="btn-secondary btn-sm disabled:opacity-60"
            >
              Sau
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
            setNotice('Gửi đơn phúc khảo thành công.');
            setRefreshKey((key) => key + 1);
          }}
        />
      )}
    </div>
  );
}
