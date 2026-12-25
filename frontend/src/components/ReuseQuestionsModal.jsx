import { useState, useEffect, useCallback, useMemo } from 'react';
import { teacherAPI, fetchAllPages } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';
import Spinner from './Spinner';
import PaginationBar from './PaginationBar';
import {
  getDifficultyOptions,
  getDifficultyMeta,
  getQuestionTypeMeta,
  getVisibleOptionLabels,
  isOptionSelected,
  parseShortAnswerCandidates,
} from '../utils/questionParser';

function normalizePrompt(text) {
  return String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export default function ReuseQuestionsModal({ examId, existingPrompts = [], onCopied, onClose }) {
  const { lang, isEn, tr } = useLanguage();
  const difficultyOptions = useMemo(() => getDifficultyOptions(lang), [lang]);
  const [activeTab, setActiveTab] = useState('bank'); // 'bank' | 'department' | 'exams'

  const existingPromptSet = useMemo(() => {
    const set = new Set();
    (existingPrompts || []).forEach((p) => {
      const norm = normalizePrompt(p);
      if (norm) set.add(norm);
    });
    return set;
  }, [existingPrompts]);

  // Bank tab state
  const [bankItems, setBankItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [department, setDepartment] = useState('');
  const [bankPage, setBankPage] = useState(1);
  const [bankPagination, setBankPagination] = useState({ page: 1, page_size: 10, total: 0, total_pages: 1 });
  const [bankQueryInput, setBankQueryInput] = useState('');
  const [bankQuery, setBankQuery] = useState('');
  const [bankCategory, setBankCategory] = useState('');
  const [bankDifficulty, setBankDifficulty] = useState('');
  const [bankLoading, setBankLoading] = useState(true);
  const [selectedBankIds, setSelectedBankIds] = useState(() => new Set());

  // Other exams tab state
  const [otherExams, setOtherExams] = useState([]);
  const [examQuestions, setExamQuestions] = useState([]);
  const [examQPage, setExamQPage] = useState(1);
  const [examQPagination, setExamQPagination] = useState({ page: 1, page_size: 10, total: 0, total_pages: 1 });
  const [examQueryInput, setExamQueryInput] = useState('');
  const [examQuery, setExamQuery] = useState('');
  const [filterExamId, setFilterExamId] = useState('');
  const [examQLoading, setExamQLoading] = useState(false);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState(() => new Set());

  const [submitting, setSubmitting] = useState(false);
  const [quickAddingKey, setQuickAddingKey] = useState(null); // e.g. "bank:12" or "exam:45"
  const [sessionAddedCount, setSessionAddedCount] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAllPages(teacherAPI.listExams, 'exams')
      .then((list) => setOtherExams(list.filter((e) => String(e.id) !== String(examId))))
      .catch(() => {});
  }, [examId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBankQuery((prev) => {
        const next = bankQueryInput.trim();
        if (prev !== next) setBankPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [bankQueryInput]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setExamQuery((prev) => {
        const next = examQueryInput.trim();
        if (prev !== next) setExamQPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [examQueryInput]);

  const fetchBank = useCallback(async (targetPage = bankPage, targetScope = activeTab === 'department' ? 'department' : 'mine') => {
    setBankLoading(true);
    setError('');
    try {
      const params = { page: targetPage, page_size: 10, scope: targetScope };
      if (bankQuery) params.q = bankQuery;
      if (bankCategory) params.category = bankCategory;
      if (bankDifficulty) params.difficulty = bankDifficulty;
      const { data } = await teacherAPI.listQuestionBank(params);
      setBankItems(data.items || []);
      setCategories(data.categories || []);
      setDepartment(data.department || '');
      setBankPagination(data.pagination || { page: targetPage, page_size: 10, total: (data.items || []).length, total_pages: 1 });
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể tải Kho câu hỏi.', 'Unable to load the Question Bank.'));
    } finally {
      setBankLoading(false);
    }
  }, [activeTab, bankPage, bankQuery, bankCategory, bankDifficulty, tr]);

  const fetchExamQuestions = useCallback(async (targetPage = examQPage) => {
    setExamQLoading(true);
    setError('');
    try {
      const params = { page: targetPage, page_size: 10, exclude_exam_id: examId };
      if (examQuery) params.q = examQuery;
      if (filterExamId) params.exam_id = filterExamId;
      const { data } = await teacherAPI.listReusableQuestions(params);
      setExamQuestions(data.questions || []);
      setExamQPagination(data.pagination || { page: targetPage, page_size: 10, total: (data.questions || []).length, total_pages: 1 });
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể tải danh sách câu hỏi từ đề cũ.', 'Unable to load questions from other exams.'));
    } finally {
      setExamQLoading(false);
    }
  }, [examId, examQPage, examQuery, filterExamId, tr]);

  useEffect(() => {
    if (activeTab === 'bank' || activeTab === 'department') {
      let active = true;
      const scope = activeTab === 'department' ? 'department' : 'mine';
      Promise.resolve().then(() => {
        if (active) {
          fetchBank(bankPage, scope);
        }
      });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [activeTab, bankPage, fetchBank]);

  useEffect(() => {
    if (activeTab === 'exams') {
      let active = true;
      Promise.resolve().then(() => {
        if (active) {
          fetchExamQuestions(examQPage);
        }
      });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [activeTab, examQPage, fetchExamQuestions]);

  const toggleBankId = (id) => {
    setSelectedBankIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleQuestionId = (id) => {
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectableBankItems = useMemo(
    () => bankItems.filter((item) => !existingPromptSet.has(normalizePrompt(item.prompt))),
    [bankItems, existingPromptSet]
  );

  const selectableExamQuestions = useMemo(
    () => examQuestions.filter((q) => !existingPromptSet.has(normalizePrompt(q.prompt))),
    [examQuestions, existingPromptSet]
  );

  const toggleAllCurrentBankPage = () => {
    const targetItems = selectableBankItems.length > 0 ? selectableBankItems : bankItems;
    const pageIds = targetItems.map((i) => i.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedBankIds.has(id));
    setSelectedBankIds((prev) => {
      const next = new Set(prev);
      pageIds.forEach((id) => {
        if (allSelected) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  };

  const toggleAllCurrentExamPage = () => {
    const targetItems = selectableExamQuestions.length > 0 ? selectableExamQuestions : examQuestions;
    const pageIds = targetItems.map((q) => q.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedQuestionIds.has(id));
    setSelectedQuestionIds((prev) => {
      const next = new Set(prev);
      pageIds.forEach((id) => {
        if (allSelected) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  };

  const totalSelected = selectedBankIds.size + selectedQuestionIds.size;

  const handleQuickAddSingle = async (source, id) => {
    if (quickAddingKey || submitting) return;
    const key = `${source}:${id}`;
    setQuickAddingKey(key);
    setError('');
    try {
      const payload =
        source === 'bank'
          ? { bank_item_ids: [id], question_ids: [] }
          : { bank_item_ids: [], question_ids: [id] };
      const { data } = await teacherAPI.copyQuestionsToExam(examId, payload);
      const copied = data.questions || [];
      setSessionAddedCount((c) => c + copied.length);
      if (source === 'bank') {
        setSelectedBankIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      } else {
        setSelectedQuestionIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
      // Keep drawer open so teacher can click + Thêm on multiple questions effortlessly
      onCopied(copied, { keepOpen: true });
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể thêm câu hỏi vào đề thi.', 'Unable to add question to exam.'));
    } finally {
      setQuickAddingKey(null);
    }
  };

  const handleConfirmCopy = async () => {
    if (totalSelected === 0) return;
    setSubmitting(true);
    setError('');
    try {
      const { data } = await teacherAPI.copyQuestionsToExam(examId, {
        bank_item_ids: Array.from(selectedBankIds),
        question_ids: Array.from(selectedQuestionIds),
      });
      onCopied(data.questions || [], { keepOpen: false });
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể sao chép câu hỏi vào đề thi.', 'Unable to copy questions into exam.'));
    } finally {
      setSubmitting(false);
    }
  };

  const hasBankFilter = Boolean(bankQueryInput || bankCategory || bankDifficulty);
  const hasExamFilter = Boolean(examQueryInput || filterExamId);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 w-full max-w-2xl h-full flex flex-col shadow-2xl border-l border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 animate-slide-in-right"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr('Kho câu hỏi & Đề cũ', 'Question Bank & Past Exams')}
              </h3>
              {sessionAddedCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
                  {tr(`+${sessionAddedCount} vừa thêm`, `+${sessionAddedCount} added`)}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isEn ? (
                <>
                  Click <strong>+ Add</strong> to insert a question immediately, or check multiple to add them all at once.
                </>
              ) : (
                <>
                  Bấm <strong>+ Thêm</strong> để đưa ngay 1 câu vào đề, hoặc tích chọn nhiều câu để thêm cùng lúc.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 text-xl leading-none p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label={tr('Đóng ngăn kéo', 'Close drawer')}
          >
            &times;
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap flex-shrink-0">
          <div className="flex gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setActiveTab('bank');
                setBankCategory('');
                setBankPage(1);
              }}
              className={`px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'bank'
                  ? 'border-[#0055B8] text-[#0055B8] dark:text-[#56C8FF]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              {tr('Kho của tôi', 'My Bank')} {selectedBankIds.size > 0 && `(${selectedBankIds.size})`}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('department');
                setBankCategory('');
                setBankPage(1);
              }}
              className={`px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'department'
                  ? 'border-[#0055B8] text-[#0055B8] dark:text-[#56C8FF]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              {tr('Kho chung cùng Khoa', 'Faculty Shared')}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('exams')}
              className={`px-3 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'exams'
                  ? 'border-[#0055B8] text-[#0055B8] dark:text-[#56C8FF]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              {tr('Từ đề thi khác', 'From Other Exams')} {selectedQuestionIds.size > 0 && `(${selectedQuestionIds.size})`}
            </button>
          </div>

          {totalSelected > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedBankIds(new Set());
                setSelectedQuestionIds(new Set());
              }}
              className="text-xs text-rose-600 dark:text-rose-400 hover:underline pb-2 font-medium"
            >
              {tr(`Bỏ chọn (${totalSelected})`, `Clear selection (${totalSelected})`)}
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
              {error}
            </div>
          )}

          {activeTab === 'bank' || activeTab === 'department' ? (
            <>
              {activeTab === 'department' && (
                <div className="rounded-xl bg-sky-50/80 dark:bg-[#0D2140] border border-sky-200/80 dark:border-[#1E3B68] px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-200">
                  {department
                    ? tr(
                        `Đang hiển thị câu hỏi được chia sẻ bởi đồng nghiệp thuộc ${department}. Bạn có thể bấm "+ Thêm" để chép sang đề của mình.`,
                        `Showing shared questions from colleagues in ${department}. Click "+ Add" to copy them into your draft exam.`
                      )
                    : tr(
                        'Bạn chưa thiết lập Khoa / Bộ môn trong Hồ sơ cá nhân nên chưa thể xem Kho chung cùng Khoa.',
                        'Set your Faculty / Department in your Profile to browse colleagues’ shared questions.'
                      )}
                </div>
              )}
              <div className="space-y-2.5">
                <div className="relative">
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
                    value={bankQueryInput}
                    onChange={(e) => setBankQueryInput(e.target.value)}
                    placeholder={tr('Gõ để tìm nội dung câu hỏi, đáp án hoặc chủ đề...', 'Search by prompt, option, or category...')}
                    className="input pl-9 text-xs"
                  />
                </div>

                <div className="flex flex-wrap gap-2 items-center">
                  <select
                    value={bankCategory}
                    onChange={(e) => {
                      setBankCategory(e.target.value);
                      setBankPage(1);
                    }}
                    className="input w-auto min-w-[160px] flex-1 text-xs py-1.5"
                  >
                    <option value="">{tr(`Tất cả chủ đề (${categories.length})`, `All categories (${categories.length})`)}</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <select
                    value={bankDifficulty}
                    onChange={(e) => {
                      setBankDifficulty(e.target.value);
                      setBankPage(1);
                    }}
                    className="input w-36 text-xs py-1.5"
                  >
                    <option value="">{tr('Mọi độ khó', 'All difficulties')}</option>
                    {difficultyOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {hasBankFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setBankQueryInput('');
                        setBankQuery('');
                        setBankCategory('');
                        setBankDifficulty('');
                        setBankPage(1);
                      }}
                      className="btn-secondary btn-sm"
                    >
                      {tr('Xóa lọc', 'Clear filters')}
                    </button>
                  )}
                </div>
              </div>

              {bankItems.length > 0 && (
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <button type="button" onClick={toggleAllCurrentBankPage} className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">
                    {(selectableBankItems.length > 0 ? selectableBankItems : bankItems).every((i) => selectedBankIds.has(i.id))
                      ? tr('Bỏ chọn trang này', 'Deselect this page')
                      : selectableBankItems.length < bankItems.length && selectableBankItems.length > 0
                        ? tr(`Chọn nhanh ${selectableBankItems.length} câu chưa có`, `Select ${selectableBankItems.length} new questions`)
                        : tr('Chọn tất cả trang này', 'Select all on this page')}
                  </button>
                  <span>{tr(`Hiển thị ${bankItems.length} / ${bankPagination.total} câu`, `Showing ${bankItems.length} of ${bankPagination.total}`)}</span>
                </div>
              )}

              {bankLoading ? (
                <div className="flex justify-center py-12">
                  <Spinner size="md" />
                </div>
              ) : bankItems.length === 0 ? (
                <div className="text-center py-10 space-y-3">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {hasBankFilter
                      ? tr('Không có câu hỏi nào trong Kho khớp bộ lọc.', 'No bank questions match your filters.')
                      : activeTab === 'department'
                        ? department
                          ? tr(`Chưa có đồng nghiệp nào trong ${department} chia sẻ câu hỏi.`, `No colleagues in ${department} have shared bank questions yet.`)
                          : tr('Hãy cập nhật Khoa / Bộ môn trong Hồ sơ cá nhân để dùng Kho chung cùng Khoa.', 'Update your Faculty in Profile to access the Faculty Shared Bank.')
                        : tr('Kho câu hỏi hiện chưa có câu hỏi nào.', 'Your Question Bank is currently empty.')}
                  </p>
                  {!hasBankFilter && activeTab === 'bank' && otherExams.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('exams')}
                      className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300"
                    >
                      {tr('Chuyển sang lấy từ đề thi khác →', 'Switch to other exams →')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {bankItems.map((item) => {
                    const checked = selectedBankIds.has(item.id);
                    const alreadyInExam = existingPromptSet.has(normalizePrompt(item.prompt));
                    const isAddingThis = quickAddingKey === `bank:${item.id}`;
                    const diffMeta = getDifficultyMeta(item.difficulty, lang);
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-3.5 transition-all ${
                          checked
                            ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 dark:border-indigo-600'
                            : alreadyInExam
                              ? 'border-emerald-200/80 bg-emerald-50/20 dark:border-emerald-900/60 dark:bg-emerald-950/10'
                              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleBankId(item.id)}
                            aria-label={tr(`Chọn câu hỏi ${item.id}`, `Select question ${item.id}`)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer flex-shrink-0"
                          />
                          <div
                            className="flex-1 min-w-0 cursor-pointer"
                            onClick={() => toggleBankId(item.id)}
                          >
                            <div className="flex items-center gap-1.5 flex-wrap mb-1">
                              {item.category && (
                                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                  {item.category}
                                </span>
                              )}
                              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${diffMeta.badgeClass}`}>
                                {diffMeta.label}
                              </span>
                              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${getQuestionTypeMeta(item.question_type, lang).badgeClass}`}>
                                {getQuestionTypeMeta(item.question_type, lang).shortLabel}
                              </span>
                              {item.group_key && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold font-mono bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                                  {item.group_key}
                                </span>
                              )}
                              {activeTab === 'department' && item.owner_name && (
                                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800">
                                  {tr(`GV: ${item.owner_name}`, `By: ${item.owner_name}`)}
                                </span>
                              )}
                              {item.media_url && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                                  {item.media_type === 'audio' ? 'Audio' : tr('Ảnh', 'Image')}
                                </span>
                              )}
                              <span className="text-[11px] text-slate-500">{tr(`${item.points} điểm`, `${item.points} pts`)}</span>
                            </div>
                            {item.passage_text && (
                              <p className="text-[11px] text-indigo-900 dark:text-indigo-200 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70 rounded px-2 py-1 mb-1.5 line-clamp-2">
                                {item.passage_text}
                              </p>
                            )}
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-2 leading-snug">{item.prompt}</p>
                            {item.question_type === 'short_answer' ? (
                              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <span className="text-[11px] font-medium text-teal-700 dark:text-teal-300">{tr('Đáp án:', 'Accepted:')}</span>
                                {parseShortAnswerCandidates(item.correct_option).map((ans) => (
                                  <span key={ans} className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 font-mono font-semibold text-teal-800 dark:text-teal-200">
                                    {ans}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                                {getVisibleOptionLabels(item).map((opt) => (
                                  <div
                                    key={opt}
                                    className={`px-2 py-1 rounded truncate ${
                                      isOptionSelected(item.correct_option, opt)
                                        ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/40 dark:text-emerald-300'
                                        : 'bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-400'
                                    }`}
                                  >
                                    <strong>{opt}.</strong> {item[`option_${opt.toLowerCase()}`]}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex-shrink-0">
                            {alreadyInExam ? (
                              <span className="inline-flex items-center px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                                {tr('✓ Đã có', '✓ Added')}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(quickAddingKey) || submitting}
                                onClick={() => handleQuickAddSingle('bank', item.id)}
                                className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 whitespace-nowrap"
                              >
                                {isAddingThis ? <Spinner size="sm" /> : tr('+ Thêm', '+ Add')}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <PaginationBar pagination={bankPagination} onPageChange={setBankPage} itemLabel={tr('câu hỏi', 'questions')} loading={bankLoading} />
            </>
          ) : (
            <>
              <div className="space-y-2.5">
                <div className="relative">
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
                    value={examQueryInput}
                    onChange={(e) => setExamQueryInput(e.target.value)}
                    placeholder={tr('Gõ để tìm câu hỏi, mã đề hoặc tên đề...', 'Search by question, exam code, or title...')}
                    className="input pl-9 text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <select
                    value={filterExamId}
                    onChange={(e) => {
                      setFilterExamId(e.target.value);
                      setExamQPage(1);
                    }}
                    className="input flex-1 text-xs py-1.5"
                  >
                    <option value="">{tr(`Tất cả đề thi khác (${otherExams.length})`, `All other exams (${otherExams.length})`)}</option>
                    {otherExams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        [{ex.exam_code}] {ex.title}
                      </option>
                    ))}
                  </select>
                  {hasExamFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setExamQueryInput('');
                        setExamQuery('');
                        setFilterExamId('');
                        setExamQPage(1);
                      }}
                      className="btn-secondary btn-sm"
                    >
                      {tr('Xóa lọc', 'Clear filters')}
                    </button>
                  )}
                </div>
              </div>

              {examQuestions.length > 0 && (
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <button type="button" onClick={toggleAllCurrentExamPage} className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">
                    {(selectableExamQuestions.length > 0 ? selectableExamQuestions : examQuestions).every((q) => selectedQuestionIds.has(q.id))
                      ? tr('Bỏ chọn trang này', 'Deselect this page')
                      : selectableExamQuestions.length < examQuestions.length && selectableExamQuestions.length > 0
                        ? tr(`Chọn nhanh ${selectableExamQuestions.length} câu chưa có`, `Select ${selectableExamQuestions.length} new questions`)
                        : tr('Chọn tất cả trang này', 'Select all on this page')}
                  </button>
                  <span>{tr(`Hiển thị ${examQuestions.length} / ${examQPagination.total} câu`, `Showing ${examQuestions.length} of ${examQPagination.total}`)}</span>
                </div>
              )}

              {examQLoading ? (
                <div className="flex justify-center py-12">
                  <Spinner size="md" />
                </div>
              ) : examQuestions.length === 0 ? (
                <p className="text-center py-10 text-sm text-slate-500 dark:text-slate-400">
                  {tr('Không tìm thấy câu hỏi nào từ các đề thi khác.', 'No questions found from other exams.')}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {examQuestions.map((q) => {
                    const checked = selectedQuestionIds.has(q.id);
                    const alreadyInExam = existingPromptSet.has(normalizePrompt(q.prompt));
                    const isAddingThis = quickAddingKey === `exam:${q.id}`;
                    return (
                      <div
                        key={q.id}
                        className={`rounded-xl border p-3.5 transition-all ${
                          checked
                            ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 dark:border-indigo-600'
                            : alreadyInExam
                              ? 'border-emerald-200/80 bg-emerald-50/20 dark:border-emerald-900/60 dark:bg-emerald-950/10'
                              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleQuestionId(q.id)}
                            aria-label={tr(`Chọn câu hỏi ${q.id}`, `Select question ${q.id}`)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer flex-shrink-0"
                          />
                          <div
                            className="flex-1 min-w-0 cursor-pointer"
                            onClick={() => toggleQuestionId(q.id)}
                          >
                            <div className="flex items-center gap-1.5 flex-wrap mb-1">
                              <span className="px-2 py-0.5 rounded font-mono text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                {q.exam_code}
                              </span>
                              <span className="text-xs text-slate-600 dark:text-slate-400 truncate max-w-[200px]">
                                {q.exam_title}
                              </span>
                              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${getQuestionTypeMeta(q.question_type, lang).badgeClass}`}>
                                {getQuestionTypeMeta(q.question_type, lang).shortLabel}
                              </span>
                              {q.group_key && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold font-mono bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                                  {q.group_key}
                                </span>
                              )}
                              {q.media_url && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                                  {q.media_type === 'audio' ? 'Audio' : tr('Ảnh', 'Image')}
                                </span>
                              )}
                              <span className="text-[11px] text-slate-500">{tr(`${q.points} điểm`, `${q.points} pts`)}</span>
                            </div>
                            {q.passage_text && (
                              <p className="text-[11px] text-indigo-900 dark:text-indigo-200 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/70 rounded px-2 py-1 mb-1.5 line-clamp-2">
                                {q.passage_text}
                              </p>
                            )}
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-2 leading-snug">{q.prompt}</p>
                            {q.question_type === 'short_answer' ? (
                              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <span className="text-[11px] font-medium text-teal-700 dark:text-teal-300">{tr('Đáp án:', 'Accepted:')}</span>
                                {parseShortAnswerCandidates(q.correct_option).map((ans) => (
                                  <span key={ans} className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 font-mono font-semibold text-teal-800 dark:text-teal-200">
                                    {ans}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                                {getVisibleOptionLabels(q).map((opt) => (
                                  <div
                                    key={opt}
                                    className={`px-2 py-1 rounded truncate ${
                                      isOptionSelected(q.correct_option, opt)
                                        ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/40 dark:text-emerald-300'
                                        : 'bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-400'
                                    }`}
                                  >
                                    <strong>{opt}.</strong> {q[`option_${opt.toLowerCase()}`]}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex-shrink-0">
                            {alreadyInExam ? (
                              <span className="inline-flex items-center px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                                {tr('✓ Đã có', '✓ Added')}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(quickAddingKey) || submitting}
                                onClick={() => handleQuickAddSingle('exam', q.id)}
                                className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 whitespace-nowrap"
                              >
                                {isAddingThis ? <Spinner size="sm" /> : tr('+ Thêm', '+ Add')}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <PaginationBar pagination={examQPagination} onPageChange={setExamQPage} itemLabel={tr('câu hỏi', 'questions')} loading={examQLoading} />
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex-shrink-0">
          <span className="text-xs text-slate-600 dark:text-slate-300">
            {totalSelected > 0 ? (
              isEn ? (
                <>
                  Selected <strong>{totalSelected}</strong> questions ({selectedBankIds.size} from Bank, {selectedQuestionIds.size} from other exams)
                </>
              ) : (
                <>
                  Đã tích chọn <strong>{totalSelected}</strong> câu ({selectedBankIds.size} từ Kho, {selectedQuestionIds.size} từ đề khác)
                </>
              )
            ) : sessionAddedCount > 0 ? (
              <span className="text-emerald-700 dark:text-emerald-300 font-medium">
                {tr(`Đã thêm nhanh ${sessionAddedCount} câu vào đề thi.`, `Quick-added ${sessionAddedCount} question(s) to the exam.`)}
              </span>
            ) : (
              tr('Chọn từng câu hoặc tích nhiều câu để thêm một lượt', 'Quick-add one by one or select multiple to add together')
            )}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={submitting} className="btn-secondary btn-sm">
              {sessionAddedCount > 0 && totalSelected === 0 ? tr('Xong', 'Done') : tr('Đóng', 'Close')}
            </button>
            {totalSelected > 0 && (
              <button
                type="button"
                onClick={handleConfirmCopy}
                disabled={submitting}
                className="btn-primary btn-sm"
              >
                {submitting ? <Spinner size="sm" /> : null} {tr(`Thêm ${totalSelected} câu vào đề`, `Add ${totalSelected} questions`)}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
