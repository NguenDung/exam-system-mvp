import { useState, useEffect, useCallback, useMemo } from 'react';
import { adminAPI } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { PageBannerHeader } from '../../components/CmcBrand';
import PaginationBar from '../../components/PaginationBar';
import Spinner from '../../components/Spinner';

function getActionMeta(action, tr) {
  const key = String(action || '').toUpperCase();
  const map = {
    UPDATE_SCORE: {
      label: tr('Điều chỉnh điểm', 'Score Adjusted'),
      cls: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    },
    SHORT_ANSWER_BATCH_GRADE: {
      label: tr('Chấm nhóm điền ngắn', 'Short-Answer Batch Grade'),
      cls: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
    },
    EXTEND_ATTEMPT_TIME: {
      label: tr('Gia hạn giờ thi', 'Extended Exam Time'),
      cls: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    },
    FORCE_SUBMIT_ATTEMPT: {
      label: tr('Buộc thu bài', 'Force Submitted'),
      cls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    },
    CHEATING_VIOLATION_AUTO_SUBMIT: {
      label: tr('Tự thu bài vi phạm', 'Violation Auto-Submit'),
      cls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    },
    EXAM_VIOLATION: {
      label: tr('Ghi nhận vi phạm', 'Exam Violation'),
      cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    },
    RESET_ATTEMPT: {
      label: tr('Cấp quyền thi lại', 'Retake Granted'),
      cls: 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
    },
    PUBLISH_EXAM: {
      label: tr('Xuất bản đề thi', 'Published Exam'),
      cls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    },
    CREATE_EXAM: {
      label: tr('Tạo đề thi', 'Created Exam'),
      cls: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    },
    SHARE_EXAM: {
      label: tr('Chia sẻ mẫu đề', 'Shared Exam'),
      cls: 'bg-cyan-100 text-cyan-800 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
    },
    BANK_BULK_UPDATE: {
      label: tr('Sửa hàng loạt Kho', 'Bank Bulk Edit'),
      cls: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    },
    BANK_BULK_DELETE: {
      label: tr('Xóa hàng loạt Kho', 'Bank Bulk Delete'),
      cls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    },
    SAVE_TO_BANK: {
      label: tr('Lưu vào Kho câu hỏi', 'Saved to Bank'),
      cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
    },
    REPLY_APPEAL: {
      label: tr('Phản hồi phúc khảo', 'Replied Appeal'),
      cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    },
    REJECT_APPEAL: {
      label: tr('Từ chối phúc khảo', 'Rejected Appeal'),
      cls: 'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    },
    RESOLVE_APPEAL: {
      label: tr('Chấp thuận phúc khảo', 'Resolved Appeal'),
      cls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    },
    UPDATE_QUESTION: {
      label: tr('Sửa câu hỏi', 'Updated Question'),
      cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
    },
    DELETE_QUESTION: {
      label: tr('Xóa câu hỏi', 'Deleted Question'),
      cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    },
    UPDATE_EXAM: {
      label: tr('Cập nhật đề thi', 'Updated Exam'),
      cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
    },
    DELETE_EXAM: {
      label: tr('Xóa đề thi', 'Deleted Exam'),
      cls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    },
    UPDATE_USER_ROLE: {
      label: tr('Thay đổi vai trò', 'Changed User Role'),
      cls: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
    },
    APPROVE_MEMBER: {
      label: tr('Duyệt SV vào lớp', 'Approved Member'),
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    },
    ROTATE_CLASS_CODE: {
      label: tr('Xoay mã mời lớp', 'Rotated Class Code'),
      cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
    },
    RESET_STUDENT_PASSWORD: {
      label: tr('Đặt lại mật khẩu SV', 'Reset Student Password'),
      cls: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800',
    },
    ADMIN_CREATE_DEPARTMENT: {
      label: tr('Tạo Khoa/Viện', 'Created Department'),
      cls: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
    },
    ADMIN_UPDATE_DEPARTMENT: {
      label: tr('Sửa Khoa/Viện', 'Updated Department'),
      cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800',
    },
    ADMIN_DELETE_DEPARTMENT: {
      label: tr('Xóa Khoa/Viện', 'Deleted Department'),
      cls: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    },
    ADMIN_CREATE_SEMESTER: {
      label: tr('Tạo Học kỳ', 'Created Semester'),
      cls: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800',
    },
    ADMIN_UPDATE_SEMESTER: {
      label: tr('Sửa Học kỳ', 'Updated Semester'),
      cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800',
    },
    ADMIN_SET_CURRENT_SEMESTER: {
      label: tr('Chuyển Học kỳ hiện hành', 'Switched Active Semester'),
      cls: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    },
  };
  return (
    map[key] || {
      label: key || tr('Thao tác', 'Action'),
      cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    }
  );
}

export default function AdminAuditLogsPage() {
  const { locale, tr } = useLanguage();
  const [logs, setLogs] = useState([]);
  const [actionCounts, setActionCounts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [page, setPage] = useState(1);

  const [actionFilter, setActionFilter] = useState('');
  const [actorInput, setActorInput] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedActor, setAppliedActor] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAuditLogs = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const params = { page, page_size: 20 };
      if (actionFilter) params.action = actionFilter;
      if (appliedActor) params.actor = appliedActor;
      if (appliedSearch) params.q = appliedSearch;
      const { data } = await adminAPI.getAuditLogs(params);
      setLogs(data.logs || []);
      setActionCounts(data.action_counts || []);
      setPagination(data.pagination || { page, page_size: 20, total: 0, total_pages: 1 });
      if (silent) setError('');
    } catch (err) {
      if (!silent) {
        setError(
          err.response?.data?.error ||
            tr('Không thể tải Nhật ký Kiểm toán Nghiệp vụ.', 'Unable to load Business Audit Logs.')
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, actionFilter, appliedActor, appliedSearch, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadAuditLogs();
    });
    return () => {
      active = false;
    };
  }, [loadAuditLogs]);

  useLiveRefresh(() => loadAuditLogs({ silent: true }), { pollIntervalMs: 30000 });

  const totalAllRecords = useMemo(
    () => actionCounts.reduce((sum, item) => sum + Number(item.count || 0), 0),
    [actionCounts]
  );

  const handleApplyFilters = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedActor(actorInput.trim());
    setAppliedSearch(searchInput.trim());
  };

  const handleReset = () => {
    setActionFilter('');
    setActorInput('');
    setSearchInput('');
    setAppliedActor('');
    setAppliedSearch('');
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <PageBannerHeader
        eyebrow={tr('TRUNG TÂM QUẢN TRỊ · KIỂM TOÁN NGHIỆP VỤ', 'ADMIN CENTER · BUSINESS AUDIT TRAIL')}
        title={tr('Lịch sử Tác động Nghiệp vụ (Audit Log)', 'University Business Audit Trail')}
        description={tr(
          'Theo dõi minh bạch toàn bộ thao tác quan trọng ảnh hưởng đến điểm số, đề thi, phúc khảo, phòng thi và cấu hình đào tạo toàn trường (lưu bền vững trong CSDL PostgreSQL).',
          'Transparent ledger of all high-impact academic operations — score overrides, exam publishing, appeals, proctoring interventions, and catalog changes.'
        )}
        actions={
          <button type="button" onClick={loadAuditLogs} disabled={loading} className="btn-secondary btn-sm">
            {loading ? tr('Đang tải...', 'Loading...') : tr('↻ Làm mới', '↻ Refresh')}
          </button>
        }
      />

      {/* Quick Action Chips */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3.5">
        <div className="flex flex-wrap items-center gap-1.5 pb-3 border-b border-slate-100 dark:border-slate-800">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-1">
            {tr('Loại sự kiện:', 'Event type:')}
          </span>
          <button
            type="button"
            onClick={() => {
              setActionFilter('');
              setPage(1);
            }}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
              actionFilter === ''
                ? 'bg-[#0055B8] text-white border-[#0055B8] shadow-sm'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
            }`}
          >
            {tr(`Tất cả (${totalAllRecords})`, `All (${totalAllRecords})`)}
          </button>
          {actionCounts.slice(0, 8).map((ac) => {
            const meta = getActionMeta(ac.action, tr);
            const active = actionFilter === ac.action;
            return (
              <button
                key={ac.action}
                type="button"
                onClick={() => {
                  setActionFilter(active ? '' : ac.action);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#0055B8] text-white border-[#0055B8] shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                }`}
              >
                {meta.label} ({ac.count})
              </button>
            );
          })}
        </div>

        <form onSubmit={handleApplyFilters} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
              {tr('Lọc theo hành động', 'Action filter')}
            </label>
            <select
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="input text-xs py-2"
            >
              <option value="">{tr('Mọi hành động nghiệp vụ', 'All business actions')}</option>
              {actionCounts.map((ac) => (
                <option key={ac.action} value={ac.action}>
                  {getActionMeta(ac.action, tr).label} ({ac.count})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
              {tr('Người thực hiện (Tên / Email / ID)', 'Actor (Name / Email / ID)')}
            </label>
            <input
              type="text"
              value={actorInput}
              onChange={(e) => setActorInput(e.target.value)}
              placeholder="teacher@test.com..."
              className="input text-xs py-2"
            />
          </div>

          <div className="lg:col-span-4">
            <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
              {tr('Từ khóa trong mô tả chi tiết', 'Keyword in details')}
            </label>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={tr('VD: CLD-DONE, phúc khảo, gia hạn, SV2026...', 'e.g. CLD-DONE, appeal, extend...')}
              className="input text-xs py-2"
            />
          </div>

          <div className="lg:col-span-2 flex gap-2">
            <button type="submit" className="btn-primary btn-sm flex-1">
              {tr('Lọc', 'Filter')}
            </button>
            <button type="button" onClick={handleReset} className="btn-secondary btn-sm">
              {tr('Xóa', 'Reset')}
            </button>
          </div>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Audit Ledger Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center">
            <Spinner size="md" />
          </div>
        ) : logs.length === 0 ? (
          <div className="py-14 px-6 text-center text-sm text-slate-500 dark:text-slate-400">
            {tr('Không tìm thấy bản ghi kiểm toán nào khớp bộ lọc.', 'No audit log entries match your current filter.')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">{tr('Thời điểm', 'Timestamp')}</th>
                  <th className="px-4 py-3 whitespace-nowrap">{tr('Người thực hiện', 'Actor')}</th>
                  <th className="px-4 py-3 whitespace-nowrap">{tr('Hành động', 'Action')}</th>
                  <th className="px-4 py-3 whitespace-nowrap">{tr('Đối tượng', 'Target')}</th>
                  <th className="px-4 py-3">{tr('Chi tiết tác động', 'Details')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {logs.map((row) => {
                  const meta = getActionMeta(row.action, tr);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {new Date(row.created_at).toLocaleString(locale)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            const val = row.actor_email || String(row.actor_id);
                            setActorInput(val);
                            setAppliedActor(val);
                            setPage(1);
                          }}
                          className="text-left group"
                          title={tr('Bấm để lọc mọi hành động của người này', 'Click to filter by this actor')}
                        >
                          <div className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[#0055B8] dark:group-hover:text-[#56C8FF]">
                            {row.actor_name || `User #${row.actor_id}`}
                            {row.actor_is_admin && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[9px] font-extrabold uppercase">
                                Admin
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.actor_email || `#${row.actor_id}`}</div>
                        </button>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.cls}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-500 dark:text-slate-400">
                        #{row.target_id}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-200 leading-relaxed min-w-[260px]">
                        {row.details}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <PaginationBar
        pagination={pagination}
        onPageChange={setPage}
        itemLabel={tr('bản ghi kiểm toán', 'audit records')}
        loading={loading}
      />
    </div>
  );
}
