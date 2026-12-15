import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { teacherAPI, fetchAllPages } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import Spinner from '../../components/Spinner';
import PaginationBar from '../../components/PaginationBar';
import CreateExamModal from '../../components/CreateExamModal';
import BulkQuestionImportModal from '../../components/BulkQuestionImportModal';
import { PageBannerHeader } from '../../components/CmcBrand';
import {
  OPTION_LABELS,
  getDifficultyOptions,
  getDifficultyMeta,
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
  const { lang, tr } = useLanguage();
  const difficultyOptions = useMemo(() => getDifficultyOptions(lang), [lang]);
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
      setError(err.response?.data?.error || err.message || tr('Lưu câu hỏi không thành công', 'Failed to save question'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {item
              ? tr(`Chỉnh sửa câu hỏi #${item.id}`, `Edit Question #${item.id}`)
              : tr('Thêm câu hỏi vào Kho', 'Add Question to Bank')}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none">
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">{tr('Môn học / Chủ đề', 'Subject / Category')}</label>
              <input
                list="question-bank-categories"
                value={form.category}
                onChange={set('category')}
                className="input"
                placeholder={tr('VD: Mạng máy tính, Cơ sở dữ liệu...', 'e.g. Computer Networks, Databases...')}
              />
              <datalist id="question-bank-categories">
                {categories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="label">{tr('Độ khó', 'Difficulty')}</label>
              <select value={form.difficulty} onChange={set('difficulty')} className="input">
                {difficultyOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label">{tr('Nội dung câu hỏi *', 'Question Prompt *')}</label>
            <textarea
              value={form.prompt}
              onChange={set('prompt')}
              className="input resize-none"
              rows={3}
              placeholder={tr('Nhập nội dung câu hỏi...', 'Enter question prompt...')}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {['a', 'b', 'c', 'd'].map((opt) => (
              <div key={opt}>
                <label className="label">{tr(`Đáp án ${opt.toUpperCase()} *`, `Option ${opt.toUpperCase()} *`)}</label>
                <input
                  value={form[`option_${opt}`]}
                  onChange={set(`option_${opt}`)}
                  className="input"
                  placeholder={tr(`Nội dung đáp án ${opt.toUpperCase()}`, `Option ${opt.toUpperCase()} text`)}
                  required
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="label">{tr('Đáp án đúng *', 'Correct Answer *')}</label>
              <div className="flex gap-2">
                {OPTION_LABELS.map((opt) => (
                  <label
                    key={opt}
                    className={`flex items-center gap-1.5 cursor-pointer px-3 py-1.5 rounded-lg border text-sm font-semibold transition-all ${
                      form.correct_option === opt
                        ? 'border-[#0055B8] bg-[#EBF5FF] text-[#0055B8] dark:bg-[#0055B8]/30 dark:text-[#56C8FF] dark:border-[#36B3FF]'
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
              <label className="label">{tr('Điểm mặc định', 'Default Points')}</label>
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
              {tr('Hủy', 'Cancel')}
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? <Spinner size="sm" /> : null} {item ? tr('Lưu thay đổi', 'Save Changes') : tr('Thêm vào Kho', 'Add to Bank')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AddToDraftExamModal({ selectedIds, onAdded, onSwitchToCreateNew, onClose }) {
  const { locale, tr } = useLanguage();
  const [drafts, setDrafts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAllPages(teacherAPI.listExams, 'exams')
      .then((list) => {
        const onlyDrafts = list.filter((ex) => ex.status === 'draft');
        setDrafts(onlyDrafts);
        if (onlyDrafts.length > 0) {
          setSelectedExamId(String(onlyDrafts[0].id));
        }
      })
      .catch((err) => {
        setError(err.response?.data?.error || tr('Không thể tải danh sách đề thi nháp.', 'Unable to load draft exams.'));
      })
      .finally(() => setLoading(false));
  }, [tr]);

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!selectedExamId) return;
    setSubmitting(true);
    setError('');
    try {
      const targetExam = drafts.find((d) => String(d.id) === String(selectedExamId));
      const { data } = await teacherAPI.copyQuestionsToExam(parseInt(selectedExamId, 10), {
        bank_item_ids: selectedIds,
      });
      onAdded(targetExam, (data.questions || []).length || selectedIds.length);
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể đưa câu hỏi vào đề nháp.', 'Unable to add questions to the draft exam.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr(`Đưa ${selectedIds.length} câu hỏi vào đề thi nháp`, `Add ${selectedIds.length} question(s) to draft exam`)}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr('Chỉ các đề đang ở trạng thái Bản nháp mới nhận thêm câu hỏi.', 'Only exams in Draft status can accept additional questions.')}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">
            &times;
          </button>
        </div>

        {loading ? (
          <div className="py-10 flex justify-center">
            <Spinner size="md" />
          </div>
        ) : drafts.length === 0 ? (
          <div className="py-6 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">
              {tr('Hiện chưa có đề thi nháp nào để thêm câu hỏi.', 'No draft exams available to add questions to.')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                `Bạn có thể tạo ngay một đề thi mới từ ${selectedIds.length} câu hỏi đang chọn.`,
                `You can create a new exam right away using these ${selectedIds.length} selected questions.`
              )}
            </p>
            <div className="flex justify-center gap-2 pt-2">
              <button type="button" onClick={onClose} className="btn-secondary btn-sm">
                {tr('Đóng', 'Close')}
              </button>
              <button type="button" onClick={onSwitchToCreateNew} className="btn-primary btn-sm">
                {tr(`Tạo đề mới từ ${selectedIds.length} câu này`, `Create new exam (${selectedIds.length} Qs)`)}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-4">
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {drafts.map((ex) => {
                const checked = String(ex.id) === String(selectedExamId);
                return (
                  <label
                    key={ex.id}
                    className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-all ${
                      checked
                        ? 'border-[#0055B8] bg-[#EBF5FF]/70 dark:bg-[#0055B8]/25 dark:border-[#36B3FF]'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      name="target_draft_exam"
                      value={ex.id}
                      checked={checked}
                      onChange={() => setSelectedExamId(String(ex.id))}
                      className="mt-1 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <code className="text-[11px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                          {ex.exam_code}
                        </code>
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {ex.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {tr(
                          `Thời lượng: ${ex.duration} phút · Mở: ${new Date(ex.start_time).toLocaleString(locale)}`,
                          `Duration: ${ex.duration} min · Opens: ${new Date(ex.start_time).toLocaleString(locale)}`
                        )}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>

            {error && (
              <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={onSwitchToCreateNew}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {tr('+ Hoặc tạo đề thi mới', '+ Or create a new exam')}
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={onClose} disabled={submitting} className="btn-secondary btn-sm">
                  {tr('Hủy', 'Cancel')}
                </button>
                <button type="submit" disabled={submitting || !selectedExamId} className="btn-primary btn-sm">
                  {submitting ? <Spinner size="sm" /> : null} {tr('Đưa vào đề đã chọn', 'Add to Selected Exam')}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function BankQuestionCard({ item, index, checked, onToggleSelect, onEdit, onDelete }) {
  const { lang, tr } = useLanguage();
  const [confirming, setConfirming] = useState(false);
  const diffMeta = getDifficultyMeta(item.difficulty, lang);

  return (
    <div
      className={`bg-white dark:bg-[#0B1628] rounded-2xl border p-5 shadow-sm transition-all duration-200 ${
        checked
          ? 'border-[#009FE3] ring-2 ring-[#009FE3]/25 bg-[#F0F8FF]/60 dark:bg-[#0E2444]/60 dark:border-[#36B3FF]'
          : 'border-slate-200/90 dark:border-[#182A46] hover:border-[#7CC9FF] dark:hover:border-[#009FE3]/50 hover:shadow-md'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="flex items-center gap-2.5 flex-shrink-0 pt-0.5">
          <input
            type="checkbox"
            checked={checked}
            onChange={() => onToggleSelect(item.id)}
            aria-label={tr(`Chọn câu hỏi ${index}`, `Select question ${index}`)}
            className="h-4 w-4 rounded border-slate-300 dark:border-[#2C4770] cursor-pointer"
          />
          <span className="w-7 h-7 rounded-lg bg-[#EBF5FF] dark:bg-[#13284A] text-[#0055B8] dark:text-[#56C8FF] font-bold text-xs flex items-center justify-center">
            {index}
          </span>
        </div>

        <div
          className="flex-1 min-w-0 cursor-pointer"
          onClick={() => onToggleSelect(item.id)}
        >
          <div className="flex items-center gap-2 flex-wrap mb-2">
            {item.category && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50">
                {item.category}
              </span>
            )}
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${diffMeta.badgeClass}`}>
              {diffMeta.label}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {tr('Điểm mặc định:', 'Default points:')} <strong className="text-slate-700 dark:text-slate-200">{item.points}</strong>
            </span>
          </div>

          <p className="font-semibold text-slate-900 dark:text-slate-100 mb-3 whitespace-pre-wrap leading-relaxed">{item.prompt}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {OPTION_LABELS.map((opt) => {
              const isCorrect = item.correct_option === opt;
              return (
                <div
                  key={opt}
                  className={`flex items-start gap-2.5 px-3 py-2.5 rounded-xl border text-xs sm:text-sm transition-colors ${
                    isCorrect
                      ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950 font-semibold dark:bg-emerald-950/40 dark:border-emerald-700/80 dark:text-emerald-200'
                      : 'bg-slate-50/80 border-slate-200/80 text-slate-700 dark:bg-[#0F1E36] dark:border-[#1E3354] dark:text-slate-300'
                  }`}
                >
                  <span
                    className={`w-5 h-5 mt-0.5 rounded-md flex items-center justify-center text-[11px] font-bold flex-shrink-0 ${
                      isCorrect ? 'bg-emerald-600 text-white shadow-sm' : 'bg-slate-200/90 dark:bg-[#1B3154] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {opt}
                  </span>
                  <div className="flex-1 min-w-0 leading-snug break-words">
                    <span>{item[`option_${opt.toLowerCase()}`]}</span>
                    {isCorrect && (
                      <span className="inline-flex items-center gap-1 ml-2 align-middle px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-600/15 text-emerald-800 dark:bg-emerald-500/25 dark:text-emerald-300 whitespace-nowrap">
                        {tr('✓ Đáp án đúng', '✓ Correct answer')}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => onEdit(item)}
            className="btn-secondary btn-sm"
          >
            {tr('Sửa', 'Edit')}
          </button>
          {confirming ? (
            <div className="flex gap-1.5">
              <button type="button" onClick={() => onDelete(item.id)} className="btn-danger btn-sm">
                {tr('Xác nhận', 'Confirm')}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="btn-secondary btn-sm">
                {tr('Hủy', 'Cancel')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="btn-danger-outline btn-sm"
            >
              {tr('Xóa', 'Delete')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TeacherQuestionBankPage() {
  const navigate = useNavigate();
  const { lang, tr } = useLanguage();
  const difficultyOptions = useMemo(() => getDifficultyOptions(lang), [lang]);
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
  const [showToolsMenu, setShowToolsMenu] = useState(false);

  // 2-way multi-select state
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [showAddToDraftModal, setShowAddToDraftModal] = useState(false);
  const [showCreateExamFromBankModal, setShowCreateExamFromBankModal] = useState(false);

  const [toast, setToast] = useState(null);

  const showToast = useCallback((msg, type = 'success', action = null) => {
    setToast({ msg, type, action });
    setTimeout(() => setToast(null), action ? 6000 : 3500);
  }, []);

  useEffect(() => {
    if (!showToolsMenu) return undefined;
    const handleOutside = () => setShowToolsMenu(false);
    document.addEventListener('click', handleOutside);
    return () => document.removeEventListener('click', handleOutside);
  }, [showToolsMenu]);

  // Debounced live search
  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedQuery((prev) => {
        const next = searchInput.trim();
        if (prev !== next) setPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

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
      setFetchError(err.response?.data?.error || tr('Không thể tải Kho câu hỏi.', 'Unable to load the Question Bank.'));
    } finally {
      setLoading(false);
    }
  }, [page, appliedQuery, selectedCategory, selectedDifficulty, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchBank(page);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchBank, page]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectCurrentPage = () => {
    const pageIds = items.map((i) => i.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      pageIds.forEach((id) => {
        if (allSelected) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  };

  const handleCreate = async (payload) => {
    setSaving(true);
    try {
      await teacherAPI.createQuestionBankItem(payload);
      setShowCreateModal(false);
      showToast(tr('Đã thêm câu hỏi vào Kho.', 'Question added to bank.'));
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
      showToast(tr('Đã cập nhật câu hỏi trong Kho.', 'Bank question updated.'));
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
      const count = data.count || parsedQuestions.length;
      showToast(tr(`Đã nhập ${count} câu hỏi vào Kho.`, `Imported ${count} question(s) into the bank.`));
      setPage(1);
      fetchBank(1);
    } finally {
      setBulkImporting(false);
    }
  };

  const handleDelete = async (itemId) => {
    try {
      await teacherAPI.deleteQuestionBankItem(itemId);
      setSelectedIds((prev) => {
        if (!prev.has(itemId)) return prev;
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
      showToast(tr('Đã xóa câu hỏi khỏi Kho.', 'Question removed from bank.'));
      fetchBank(page);
    } catch (err) {
      showToast(err.response?.data?.error || tr('Không thể xóa câu hỏi.', 'Unable to delete question.'), 'error');
    }
  };

  const handleCopyJSON = async () => {
    if (items.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatQuestionsAsJSON(items));
      showToast(
        tr(
          `Đã sao chép JSON của ${items.length} câu hỏi trong trang hiện tại.`,
          `Copied JSON for ${items.length} question(s) on this page.`
        )
      );
    } catch {
      showToast(tr('Trình duyệt không cho phép truy cập Clipboard.', 'Browser clipboard access was denied.'), 'error');
    }
  };

  const pageOffset = (pagination.page - 1) * pagination.page_size;
  const selectedArray = Array.from(selectedIds);
  const allCurrentPageSelected = items.length > 0 && items.every((i) => selectedIds.has(i.id));
  const hasFilters = Boolean(searchInput || selectedCategory || selectedDifficulty);

  return (
    <div className={selectedIds.size > 0 ? 'pb-24' : ''}>
      {toast && (
        <div
          className={`fixed top-4 right-4 z-[60] px-4 py-3 rounded-lg shadow-lg text-white text-sm font-medium flex items-center gap-3 ${
            toast.type === 'error' ? 'bg-red-700' : 'bg-emerald-700'
          }`}
        >
          <span>{toast.msg}</span>
          {toast.action && (
            <button
              type="button"
              onClick={toast.action.onClick}
              className="underline font-bold text-white hover:text-emerald-100 whitespace-nowrap"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}

      <div className="mb-5">
        <PageBannerHeader
          eyebrow={tr('CMC UNIVERSITY · TÁI SỬ DỤNG CÂU HỎI', 'CMC UNIVERSITY · REUSABLE QUESTIONS')}
          title={tr('Kho câu hỏi', 'Question Bank')}
          description={tr(
            'Lưu trữ, phân loại theo chủ đề & độ khó. Tích chọn các câu hỏi bất kỳ để tạo đề thi mới hoặc đưa nhanh vào đề nháp.',
            'Organize questions by category and difficulty. Select any questions to build a new exam or add them directly into a draft.'
          )}
          icon={
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.85}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.429 9.75L2.25 12l4.179 2.25m0-4.5l5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L21.75 12l-4.179 2.25m0 0l4.179 2.25L12 21.75 2.25 16.5l4.179-2.25m11.142 0l-5.571 3-5.571-3" />
            </svg>
          }
          actions={
            <>
              <button type="button" onClick={() => setShowBulkModal(true)} className="btn-secondary btn-sm">
                {tr('Dán nhanh nhiều câu', 'Bulk Paste')}
              </button>
              <button type="button" onClick={() => setShowCreateModal(true)} className="btn-primary btn-sm">
                {tr('+ Thêm câu hỏi', '+ Add Question')}
              </button>
              {items.length > 0 && (
                <div className="relative" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setShowToolsMenu((prev) => !prev)}
                    className="btn-secondary btn-sm px-2.5"
                    aria-label={tr('Công cụ khác', 'More tools')}
                    title={tr('Công cụ khác', 'More tools')}
                  >
                    ⋯
                  </button>
                  {showToolsMenu && (
                    <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#182A46] shadow-xl py-1.5 z-30 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setShowToolsMenu(false);
                          handleCopyJSON();
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-[#F0F8FF] dark:hover:bg-[#102038] text-slate-700 dark:text-slate-200 font-medium whitespace-nowrap"
                      >
                        {tr('Sao chép dữ liệu JSON (nâng cao)', 'Copy JSON data (advanced)')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          }
        />
      </div>

      {/* Live Filters + Category Quick Chips */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 mb-4 space-y-3 shadow-sm">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <div className="relative flex-1">
            <svg
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={tr('Gõ để tìm nội dung câu hỏi, đáp án hoặc chủ đề...', 'Search by prompt, option, or category...')}
              className="input pl-9 text-sm"
            />
          </div>
          <select
            value={selectedDifficulty}
            onChange={(e) => {
              setSelectedDifficulty(e.target.value);
              setPage(1);
            }}
            className="input sm:w-44 text-sm"
          >
            <option value="">{tr('Mọi độ khó', 'All difficulties')}</option>
            {difficultyOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {hasFilters && (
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
              {tr('Xóa lọc', 'Clear filters')}
            </button>
          )}
        </div>

        {categories.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mr-1">
              {tr('Chủ đề:', 'Category:')}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('');
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                selectedCategory === ''
                  ? 'bg-[#0055B8] text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-[#13223A] text-slate-600 dark:text-slate-300 hover:bg-[#EBF5FF] hover:text-[#0055B8] dark:hover:bg-[#182F52]'
              }`}
            >
              {tr('Tất cả', 'All')}
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                  selectedCategory === cat
                    ? 'bg-[#0055B8] text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-[#13223A] text-slate-600 dark:text-slate-300 hover:bg-[#EBF5FF] hover:text-[#0055B8] dark:hover:bg-[#182F52]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Selection helper bar */}
      {!loading && items.length > 0 && (
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-3 px-1">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleSelectCurrentPage}
              className="text-[#0055B8] dark:text-[#56C8FF] font-semibold hover:underline"
            >
              {allCurrentPageSelected ? tr('Bỏ chọn trang này', 'Deselect this page') : tr('Chọn tất cả trang này', 'Select all on this page')}
            </button>
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-rose-600 dark:text-rose-400 hover:underline"
              >
                {tr(`Bỏ chọn tất cả (${selectedIds.size})`, `Clear all (${selectedIds.size})`)}
              </button>
            )}
          </div>
          <span>
            {tr(`Hiển thị ${items.length} / ${pagination.total} câu hỏi`, `Showing ${items.length} of ${pagination.total} questions`)}
          </span>
        </div>
      )}

      {fetchError && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 dark:bg-rose-950/40 dark:border-rose-800 p-3.5 text-sm text-red-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{fetchError}</span>
          <button type="button" onClick={() => fetchBank(page)} className="btn-secondary btn-sm">
            {tr('Thử lại', 'Retry')}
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
              ? tr('Không tìm thấy câu hỏi nào khớp bộ lọc.', 'No questions match your filters.')
              : tr('Kho câu hỏi của bạn chưa có câu hỏi nào.', 'Your Question Bank does not have any questions yet.')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {tr(
              'Bạn có thể thêm câu hỏi trực tiếp tại đây, dán nhanh nhiều câu, hoặc mở bất kỳ đề thi nào rồi bấm "Lưu vào Kho".',
              'Add questions directly here, bulk paste them, or open any exam and click "Save to Bank".'
            )}
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <button type="button" onClick={() => setShowBulkModal(true)} className="btn-secondary btn-sm">
              {tr('Dán nhanh nhiều câu', 'Bulk Paste')}
            </button>
            <button type="button" onClick={() => setShowCreateModal(true)} className="btn-primary btn-sm">
              {tr('+ Thêm câu hỏi đầu tiên', '+ Add First Question')}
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
                checked={selectedIds.has(item.id)}
                onToggleSelect={toggleSelect}
                onEdit={(target) => setEditingItem(target)}
                onDelete={handleDelete}
              />
            ))}
          </div>
          <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel={tr('câu hỏi', 'questions')} loading={loading} />
        </>
      )}

      {/* Floating Bottom Action Bar for 2-Way Reuse (Light & Dark Adaptive) */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-4 left-4 right-4 md:left-[17rem] z-40">
          <div className="max-w-4xl mx-auto rounded-2xl bg-white/95 dark:bg-[#0B2245]/95 backdrop-blur-md text-slate-900 dark:text-white shadow-2xl shadow-[#0055B8]/15 dark:shadow-[#00163A]/50 border border-[#7CC9FF] dark:border-[#009FE3]/50 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#0055B8] dark:bg-[#009FE3] text-white text-xs font-bold shadow-sm">
                {tr(`${selectedIds.size} câu đã chọn`, `${selectedIds.size} selected`)}
              </span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-xs font-semibold text-slate-600 hover:text-rose-600 dark:text-sky-200 dark:hover:text-white underline"
              >
                {tr('Bỏ chọn', 'Clear')}
              </button>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowAddToDraftModal(true)}
                className="btn-secondary btn-sm"
              >
                {tr('Đưa vào đề nháp...', 'Add to draft exam...')}
              </button>
              <button
                type="button"
                onClick={() => setShowCreateExamFromBankModal(true)}
                className="btn-primary btn-sm"
              >
                {tr(`+ Tạo đề mới từ ${selectedIds.size} câu này`, `+ New exam with ${selectedIds.size} Qs`)}
              </button>
            </div>
          </div>
        </div>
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
        <BulkQuestionImportModal
          title={tr('Dán nhanh nhiều câu hỏi vào Kho', 'Bulk Import into Question Bank')}
          submitLabel={tr('Nhập vào Kho', 'Import to Bank')}
          showBankMeta
          categories={categories}
          onImport={handleBulkImport}
          onClose={() => setShowBulkModal(false)}
          importing={bulkImporting}
        />
      )}

      {showAddToDraftModal && (
        <AddToDraftExamModal
          selectedIds={selectedArray}
          onClose={() => setShowAddToDraftModal(false)}
          onSwitchToCreateNew={() => {
            setShowAddToDraftModal(false);
            setShowCreateExamFromBankModal(true);
          }}
          onAdded={(targetExam, count) => {
            setShowAddToDraftModal(false);
            setSelectedIds(new Set());
            showToast(
              tr(
                `Đã đưa ${count} câu hỏi vào đề "${targetExam?.title || 'nháp'}".`,
                `Added ${count} question(s) to "${targetExam?.title || 'draft'}".`
              ),
              'success',
              targetExam?.id
                ? {
                    label: tr('Mở đề ngay →', 'Open exam →'),
                    onClick: () => navigate(`/teacher/exams/${targetExam.id}?tab=questions`),
                  }
                : null
            );
          }}
        />
      )}

      {showCreateExamFromBankModal && (
        <CreateExamModal
          selectedBankIds={selectedArray}
          onClose={() => setShowCreateExamFromBankModal(false)}
          onCreated={(exam) => {
            setShowCreateExamFromBankModal(false);
            setSelectedIds(new Set());
            navigate(`/teacher/exams/${exam.id}?tab=questions`);
          }}
        />
      )}
    </div>
  );
}
