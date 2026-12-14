import { useState, useEffect, useCallback } from 'react';
import { teacherAPI } from '../../api/endpoints';
import Spinner from '../../components/Spinner';
import PaginationBar from '../../components/PaginationBar';
import {
  OPTION_LABELS,
  DIFFICULTY_OPTIONS,
  getDifficultyMeta,
  parseBulkQuestionsText,
  formatQuestionsAsJSON,
} from '../../utils/questionParser';

const EMPTY_ITEM = {
  category: '',
  difficulty: 'medium',
  prompt: '',
  option_a: '',
  option_b: '',
  option_c: '',
  option_d: '',
  correct_option: 'A',
  points: 1,
};

function BankItemModal({ item = null, categories = [], onSave, onClose, saving }) {
  const [form, setForm] = useState(() =>
    item
      ? {
          category: item.category || '',
          difficulty: item.difficulty || 'medium',
          prompt: item.prompt || '',
          option_a: item.option_a || '',
          option_b: item.option_b || '',
          option_c: item.option_c || '',
          option_d: item.option_d || '',
          correct_option: item.correct_option || 'A',
          points: item.points || 1,
        }
      : EMPTY_ITEM
  );
  const [error, setError] = useState('');

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await onSave({
        ...form,
        category: form.category.trim(),
        points: parseFloat(form.points) || 1,
      });
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Lưu câu hỏi không thành công');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {item ? `Chỉnh sửa câu hỏi #${item.id}` : 'Thêm câu hỏi vào Ngân hàng'}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none">
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Môn học / Chủ đề</label>
              <input
                list="question-bank-categories"
                value={form.category}
                onChange={set('category')}
                className="input"
                placeholder="VD: Mạng máy tính, Cơ sở dữ liệu..."
              />
              <datalist id="question-bank-categories">
                {categories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="label">Độ khó</label>
              <select value={form.difficulty} onChange={set('difficulty')} className="input">
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label">Nội dung câu hỏi *</label>
            <textarea
              value={form.prompt}
              onChange={set('prompt')}
              className="input resize-none"
              rows={3}
              placeholder="Nhập nội dung câu hỏi..."
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {['a', 'b', 'c', 'd'].map((opt) => (
              <div key={opt}>
                <label className="label">Đáp án {opt.toUpperCase()} *</label>
                <input
                  value={form[`option_${opt}`]}
                  onChange={set(`option_${opt}`)}
                  className="input"
                  placeholder={`Nội dung đáp án ${opt.toUpperCase()}`}
                  required
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="label">Đáp án đúng *</label>
              <div className="flex gap-2">
                {OPTION_LABELS.map((opt) => (
                  <label
                    key={opt}
                    className={`flex items-center gap-1.5 cursor-pointer px-3 py-1.5 rounded border text-sm font-semibold transition-all ${
                      form.correct_option === opt
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="bank_correct_option"
                      value={opt}
                      checked={form.correct_option === opt}
                      onChange={set('correct_option')}
                      className="sr-only"
                    />
                    {opt}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Điểm mặc định</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="100"
                value={form.points}
                onChange={set('points')}
                className="input"
                required
              />
            </div>
          </div>

          {error && (
            <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={onClose} disabled={saving} className="btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? <Spinner size="sm" /> : null} {item ? 'Lưu thay đổi' : 'Thêm vào ngân hàng'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function BulkBankImportModal({ categories = [], onImport, onClose, importing }) {
  const [content, setContent] = useState('');
  const [defaultCategory, setDefaultCategory] = useState('');
  const [defaultDifficulty, setDefaultDifficulty] = useState('medium');
  const [error, setError] = useState('');

  const sampleFormat = `Câu: Cổng mặc định của giao thức SSH là bao nhiêu?
A. 21
B. 22
C. 23
D. 25
Đáp án: B
Điểm: 1
Chủ đề: Mạng máy tính
Độ khó: Dễ

---

Câu: Cấu trúc dữ liệu nào hoạt động theo nguyên tắc LIFO?
A. Queue
B. Stack
C. Heap
D. Hash Table
Đáp án: B
Điểm: 1
Chủ đề: Cấu trúc dữ liệu
Độ khó: Trung bình`;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const parsed = parseBulkQuestionsText(content, {
        category: defaultCategory,
        difficulty: defaultDifficulty,
      });
      await onImport(parsed);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Lỗi định dạng dữ liệu');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Nhập nhanh câu hỏi vào Ngân hàng</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none">
            &times;
          </button>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Hỗ trợ định dạng Text phân cách câu bằng <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">---</code> (có thể thêm dòng <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">Chủ đề:</code> và <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">Độ khó:</code>) hoặc dán mảng JSON xuất từ đề thi khác.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">Chủ đề mặc định (nếu câu chưa ghi)</label>
              <input
                list="bulk-bank-categories"
                value={defaultCategory}
                onChange={(e) => setDefaultCategory(e.target.value)}
                className="input"
                placeholder="VD: Lập trình Web"
              />
              <datalist id="bulk-bank-categories">
                {categories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="label">Độ khó mặc định</label>
              <select
                value={defaultDifficulty}
                onChange={(e) => setDefaultDifficulty(e.target.value)}
                className="input"
              >
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="label mb-0">Nội dung câu hỏi *</label>
              <button
                type="button"
                onClick={() => setContent(sampleFormat)}
                className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Tải văn bản mẫu
              </button>
            </div>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="input font-mono text-xs resize-none"
              rows={11}
              placeholder={sampleFormat}
              required
            />
          </div>

          {error && (
            <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={onClose} disabled={importing} className="btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={importing || !content.trim()} className="btn-primary">
              {importing ? <Spinner size="sm" /> : null} Nhập vào ngân hàng
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function BankQuestionCard({ item, index, onEdit, onDelete }) {
  const [confirming, setConfirming] = useState(false);
  const diffMeta = getDifficultyMeta(item.difficulty);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex-shrink-0 w-7 h-7 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center">
          {index}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-2">
            {item.category && (
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                {item.category}
              </span>
            )}
            <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${diffMeta.badgeClass}`}>
              {diffMeta.label}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Điểm mặc định: <strong className="text-slate-700 dark:text-slate-200">{item.points}</strong>
            </span>
          </div>

          <p className="font-medium text-slate-900 dark:text-slate-100 mb-3 whitespace-pre-wrap">{item.prompt}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {OPTION_LABELS.map((opt) => (
              <div
                key={opt}
                className={`flex items-center gap-2 px-3 py-2 rounded border text-xs sm:text-sm ${
                  item.correct_option === opt
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                    : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                    item.correct_option === opt ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {opt}
                </span>
                <span className="truncate">{item[`option_${opt.toLowerCase()}`]}</span>
                {item.correct_option === opt && (
                  <span className="ml-auto text-xs text-emerald-700 dark:text-emerald-300 font-medium flex-shrink-0">Đáp án đúng</span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => onEdit(item)}
            className="btn-secondary btn-sm text-slate-700 dark:text-slate-200"
          >
            Sửa
          </button>
          {confirming ? (
            <div className="flex gap-1.5">
              <button type="button" onClick={() => onDelete(item.id)} className="btn-danger btn-sm">
                Xác nhận
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn-secondary btn-sm">
                Hủy
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="btn-secondary btn-sm text-red-600 hover:bg-red-50 hover:border-red-200"
            >
              Xóa
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TeacherQuestionBankPage() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedDifficulty, setSelectedDifficulty] = useState('');
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [saving, setSaving] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const fetchBank = useCallback(async (targetPage = page) => {
    setLoading(true);
    setFetchError('');
    try {
      const params = { page: targetPage, page_size: 20 };
      if (appliedQuery) params.q = appliedQuery;
      if (selectedCategory) params.category = selectedCategory;
      if (selectedDifficulty) params.difficulty = selectedDifficulty;
      const { data } = await teacherAPI.listQuestionBank(params);
      setItems(data.items || []);
      setCategories(data.categories || []);
      setPagination(data.pagination || { page: targetPage, page_size: 20, total: (data.items || []).length, total_pages: 1 });
    } catch (err) {
      setFetchError(err.response?.data?.error || 'Không thể tải ngân hàng câu hỏi.');
    } finally {
      setLoading(false);
    }
  }, [page, appliedQuery, selectedCategory, selectedDifficulty]);

  useEffect(() => {
    fetchBank(page);
  }, [fetchBank, page]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedQuery(searchInput.trim());
  };

  const handleCreate = async (payload) => {
    setSaving(true);
    try {
      await teacherAPI.createQuestionBankItem(payload);
      setShowCreateModal(false);
      showToast('Đã thêm câu hỏi vào ngân hàng.');
      setPage(1);
      fetchBank(1);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (payload) => {
    if (!editingItem) return;
    setSaving(true);
    try {
      await teacherAPI.updateQuestionBankItem(editingItem.id, payload);
      setEditingItem(null);
      showToast('Đã cập nhật câu hỏi trong ngân hàng.');
      fetchBank(page);
    } finally {
      setSaving(false);
    }
  };

  const handleBulkImport = async (parsedQuestions) => {
    setBulkImporting(true);
    try {
      const { data } = await teacherAPI.bulkCreateQuestionBankItems({ questions: parsedQuestions });
      setShowBulkModal(false);
      showToast(`Đã nhập ${data.count || parsedQuestions.length} câu hỏi vào ngân hàng.`);
      setPage(1);
      fetchBank(1);
    } finally {
      setBulkImporting(false);
    }
  };

  const handleDelete = async (itemId) => {
    try {
      await teacherAPI.deleteQuestionBankItem(itemId);
      showToast('Đã xóa câu hỏi khỏi ngân hàng.');
      fetchBank(page);
    } catch (err) {
      showToast(err.response?.data?.error || 'Không thể xóa câu hỏi.', 'error');
    }
  };

  const handleCopyJSON = async () => {
    if (items.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatQuestionsAsJSON(items));
      showToast(`Đã sao chép JSON của ${items.length} câu hỏi trong trang hiện tại.`);
    } catch {
      showToast('Trình duyệt không cho phép truy cập Clipboard.', 'error');
    }
  };

  const pageOffset = (pagination.page - 1) * pagination.page_size;

  return (
    <div>
      {toast && (
        <div
          className={`fixed top-4 right-4 z-[60] px-4 py-2.5 rounded-md shadow-lg text-white text-sm font-medium ${
            toast.type === 'error' ? 'bg-red-700' : 'bg-emerald-700'
          }`}
        >
          {toast.msg}
        </div>
      )}

      <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Ngân hàng câu hỏi</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Lưu trữ, phân loại và tái sử dụng câu hỏi nhanh chóng khi soạn đề thi nháp mới.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {items.length > 0 && (
            <button type="button" onClick={handleCopyJSON} className="btn-secondary btn-sm">
              Sao chép JSON
            </button>
          )}
          <button type="button" onClick={() => setShowBulkModal(true)} className="btn-secondary btn-sm">
            Nhập hàng loạt
          </button>
          <button type="button" onClick={() => setShowCreateModal(true)} className="btn-primary btn-sm">
            Thêm câu hỏi
          </button>
        </div>
      </div>

      {/* Filters */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 mb-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center shadow-sm"
      >
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Tìm theo nội dung câu hỏi, phương án hoặc chủ đề..."
          className="input flex-1 text-sm"
        />
        <select
          value={selectedCategory}
          onChange={(e) => {
            setSelectedCategory(e.target.value);
            setPage(1);
          }}
          className="input sm:w-48 text-sm"
        >
          <option value="">Tất cả chủ đề ({categories.length})</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <select
          value={selectedDifficulty}
          onChange={(e) => {
            setSelectedDifficulty(e.target.value);
            setPage(1);
          }}
          className="input sm:w-40 text-sm"
        >
          <option value="">Tất cả độ khó</option>
          {DIFFICULTY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <button type="submit" className="btn-primary btn-sm">
            Tìm kiếm
          </button>
          {(appliedQuery || selectedCategory || selectedDifficulty) && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setAppliedQuery('');
                setSelectedCategory('');
                setSelectedDifficulty('');
                setPage(1);
              }}
              className="btn-secondary btn-sm"
            >
              Đặt lại
            </button>
          )}
        </div>
      </form>

      {fetchError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 dark:bg-rose-950/40 dark:border-rose-800 p-3.5 text-sm text-red-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{fetchError}</span>
          <button type="button" onClick={() => fetchBank(page)} className="btn-secondary btn-sm">
            Thử lại
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-20">
          <Spinner size="lg" />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-14 text-center space-y-3">
          <p className="text-slate-600 dark:text-slate-300 font-medium">
            {appliedQuery || selectedCategory || selectedDifficulty
              ? 'Không tìm thấy câu hỏi nào khớp bộ lọc.'
              : 'Ngân hàng câu hỏi của bạn chưa có câu hỏi nào.'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Bạn có thể thêm câu hỏi trực tiếp tại đây, nhập hàng loạt, hoặc vào bất kỳ đề thi nào để bấm &ldquo;Lưu vào ngân hàng&rdquo;.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <button type="button" onClick={() => setShowBulkModal(true)} className="btn-secondary btn-sm">
              Nhập hàng loạt
            </button>
            <button type="button" onClick={() => setShowCreateModal(true)} className="btn-primary btn-sm">
              Thêm câu hỏi đầu tiên
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-3">
            {items.map((item, idx) => (
              <BankQuestionCard
                key={item.id}
                item={item}
                index={pageOffset + idx + 1}
                onEdit={(target) => setEditingItem(target)}
                onDelete={handleDelete}
              />
            ))}
          </div>
          <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel="câu hỏi" loading={loading} />
        </>
      )}

      {showCreateModal && (
        <BankItemModal
          categories={categories}
          onSave={handleCreate}
          onClose={() => setShowCreateModal(false)}
          saving={saving}
        />
      )}

      {editingItem && (
        <BankItemModal
          item={editingItem}
          categories={categories}
          onSave={handleUpdate}
          onClose={() => setEditingItem(null)}
          saving={saving}
        />
      )}

      {showBulkModal && (
        <BulkBankImportModal
          categories={categories}
          onImport={handleBulkImport}
          onClose={() => setShowBulkModal(false)}
          importing={bulkImporting}
        />
      )}
    </div>
  );
}
