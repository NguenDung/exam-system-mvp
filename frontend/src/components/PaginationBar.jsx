export default function PaginationBar({
  pagination,
  onPageChange,
  itemLabel = 'mục',
  loading = false,
}) {
  const page = Number(pagination?.page) || 1;
  const pageSize = Number(pagination?.page_size) || 20;
  const total = Number(pagination?.total) || 0;
  const totalPages =
    Number(pagination?.total_pages) ||
    Math.max(1, Math.ceil(total / pageSize));

  if (total === 0 || totalPages <= 1) {
    return null;
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs sm:text-sm text-slate-600 dark:text-slate-400 shadow-sm">
      <span>
        Tổng số: <strong className="text-slate-900 dark:text-slate-100">{total}</strong> {itemLabel} · Trang{' '}
        <strong className="text-slate-900 dark:text-slate-100">{page}</strong>/{totalPages}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={loading || page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="btn-secondary btn-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Trước
        </button>
        <button
          type="button"
          disabled={loading || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="btn-secondary btn-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Sau
        </button>
      </div>
    </div>
  );
}
