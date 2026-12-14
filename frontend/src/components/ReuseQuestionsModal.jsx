import { useState, useEffect, useCallback } from 'react';
import { teacherAPI, fetchAllPages } from '../api/endpoints';
import Spinner from './Spinner';
import PaginationBar from './PaginationBar';
import { OPTION_LABELS, DIFFICULTY_OPTIONS, getDifficultyMeta } from '../utils/questionParser';

export default function ReuseQuestionsModal({ examId, onCopied, onClose }) {
  const [activeTab, setActiveTab] = useState('bank'); // 'bank' | 'exams'

  // Bank tab state
  const [bankItems, setBankItems] = useState([]);
  const [categories, setCategories] = useState([]);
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
  const [error, setError] = useState('');

  useEffect(() => {
    fetchAllPages(teacherAPI.listExams, 'exams')
      .then((list) => setOtherExams(list.filter((e) => String(e.id) !== String(examId))))
      .catch(() => {});
  }, [examId]);

  const fetchBank = useCallback(async (targetPage = bankPage) => {
    setBankLoading(true);
    setError('');
    try {
      const params = { page: targetPage, page_size: 10 };
      if (bankQuery) params.q = bankQuery;
      if (bankCategory) params.category = bankCategory;
      if (bankDifficulty) params.difficulty = bankDifficulty;
      const { data } = await teacherAPI.listQuestionBank(params);
      setBankItems(data.items || []);
      setCategories(data.categories || []);
      setBankPagination(data.pagination || { page: targetPage, page_size: 10, total: (data.items || []).length, total_pages: 1 });
    } catch (err) {
      setError(err.response?.data?.error || 'Không thể tải ngân hàng câu hỏi.');
    } finally {
      setBankLoading(false);
    }
  }, [bankPage, bankQuery, bankCategory, bankDifficulty]);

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
      setError(err.response?.data?.error || 'Không thể tải danh sách câu hỏi từ đề cũ.');
    } finally {
      setExamQLoading(false);
    }
  }, [examId, examQPage, examQuery, filterExamId]);

  useEffect(() => {
    if (activeTab === 'bank') {
      fetchBank(bankPage);
    }
  }, [activeTab, bankPage, fetchBank]);

  useEffect(() => {
    if (activeTab === 'exams') {
      fetchExamQuestions(examQPage);
    }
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

  const toggleAllCurrentBankPage = () => {
    const pageIds = bankItems.map((i) => i.id);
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
    const pageIds = examQuestions.map((q) => q.id);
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

  const handleConfirmCopy = async () => {
    if (totalSelected === 0) return;
    setSubmitting(true);
    setError('');
    try {
      const { data } = await teacherAPI.copyQuestionsToExam(examId, {
        bank_item_ids: Array.from(selectedBankIds),
        question_ids: Array.from(selectedQuestionIds),
      });
      onCopied(data.questions || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Không thể sao chép câu hỏi vào đề thi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Chọn câu hỏi tái sử dụng vào đề thi
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Chọn câu hỏi từ Ngân hàng câu hỏi cá nhân hoặc sao chép trực tiếp từ các đề thi trước đây.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none">
            &times;
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('bank')}
              className={`px-3.5 py-2 text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'bank'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              Ngân hàng câu hỏi {selectedBankIds.size > 0 && `(${selectedBankIds.size})`}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('exams')}
              className={`px-3.5 py-2 text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'exams'
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              Từ đề thi khác {selectedQuestionIds.size > 0 && `(${selectedQuestionIds.size})`}
            </button>
          </div>

          {totalSelected > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedBankIds(new Set());
                setSelectedQuestionIds(new Set());
              }}
              className="text-xs text-rose-600 dark:text-rose-400 hover:underline pb-2"
            >
              Bỏ chọn tất cả ({totalSelected})
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {error && (
            <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
              {error}
            </div>
          )}

          {activeTab === 'bank' ? (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setBankPage(1);
                  setBankQuery(bankQueryInput.trim());
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={bankQueryInput}
                  onChange={(e) => setBankQueryInput(e.target.value)}
                  placeholder="Tìm nội dung câu hỏi hoặc chủ đề..."
                  className="input flex-1 text-xs"
                />
                <select
                  value={bankCategory}
                  onChange={(e) => {
                    setBankCategory(e.target.value);
                    setBankPage(1);
                  }}
                  className="input sm:w-44 text-xs"
                >
                  <option value="">Tất cả chủ đề</option>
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
                  className="input sm:w-36 text-xs"
                >
                  <option value="">Mọi độ khó</option>
                  {DIFFICULTY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn-secondary btn-sm">
                  Lọc
                </button>
              </form>

              {bankItems.length > 0 && (
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <button type="button" onClick={toggleAllCurrentBankPage} className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline">
                    {bankItems.every((i) => selectedBankIds.has(i.id)) ? 'Bỏ chọn trang này' : 'Chọn tất cả trang này'}
                  </button>
                  <span>Hiển thị {bankItems.length} / {bankPagination.total} câu</span>
                </div>
              )}

              {bankLoading ? (
                <div className="flex justify-center py-12">
                  <Spinner size="md" />
                </div>
              ) : bankItems.length === 0 ? (
                <p className="text-center py-10 text-sm text-slate-500 dark:text-slate-400">
                  Không có câu hỏi nào trong ngân hàng phù hợp bộ lọc.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {bankItems.map((item) => {
                    const checked = selectedBankIds.has(item.id);
                    const diffMeta = getDifficultyMeta(item.difficulty);
                    return (
                      <label
                        key={item.id}
                        className={`block rounded-lg border p-3.5 cursor-pointer transition-all ${
                          checked
                            ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 dark:border-indigo-600'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleBankId(item.id)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              {item.category && (
                                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                  {item.category}
                                </span>
                              )}
                              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${diffMeta.badgeClass}`}>
                                {diffMeta.label}
                              </span>
                              <span className="text-[11px] text-slate-500">{item.points} điểm</span>
                            </div>
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-2">{item.prompt}</p>
                            <div className="grid grid-cols-2 gap-1.5 text-xs">
                              {OPTION_LABELS.map((opt) => (
                                <div
                                  key={opt}
                                  className={`px-2 py-1 rounded truncate ${
                                    item.correct_option === opt
                                      ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/40 dark:text-emerald-300'
                                      : 'bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-400'
                                  }`}
                                >
                                  <strong>{opt}.</strong> {item[`option_${opt.toLowerCase()}`]}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              <PaginationBar pagination={bankPagination} onPageChange={setBankPage} itemLabel="câu hỏi" loading={bankLoading} />
            </>
          ) : (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setExamQPage(1);
                  setExamQuery(examQueryInput.trim());
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={examQueryInput}
                  onChange={(e) => setExamQueryInput(e.target.value)}
                  placeholder="Tìm nội dung câu hỏi, mã đề hoặc tên đề..."
                  className="input flex-1 text-xs"
                />
                <select
                  value={filterExamId}
                  onChange={(e) => {
                    setFilterExamId(e.target.value);
                    setExamQPage(1);
                  }}
                  className="input sm:w-64 text-xs"
                >
                  <option value="">Tất cả đề thi khác ({otherExams.length})</option>
                  {otherExams.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      [{ex.exam_code}] {ex.title}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn-secondary btn-sm">
                  Lọc
                </button>
              </form>

              {examQuestions.length > 0 && (
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <button type="button" onClick={toggleAllCurrentExamPage} className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline">
                    {examQuestions.every((q) => selectedQuestionIds.has(q.id)) ? 'Bỏ chọn trang này' : 'Chọn tất cả trang này'}
                  </button>
                  <span>Hiển thị {examQuestions.length} / {examQPagination.total} câu</span>
                </div>
              )}

              {examQLoading ? (
                <div className="flex justify-center py-12">
                  <Spinner size="md" />
                </div>
              ) : examQuestions.length === 0 ? (
                <p className="text-center py-10 text-sm text-slate-500 dark:text-slate-400">
                  Không tìm thấy câu hỏi nào từ các đề thi khác.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {examQuestions.map((q) => {
                    const checked = selectedQuestionIds.has(q.id);
                    return (
                      <label
                        key={q.id}
                        className={`block rounded-lg border p-3.5 cursor-pointer transition-all ${
                          checked
                            ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 dark:border-indigo-600'
                            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleQuestionId(q.id)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className="px-2 py-0.5 rounded font-mono text-[11px] font-semibold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                {q.exam_code}
                              </span>
                              <span className="text-xs text-slate-600 dark:text-slate-400 truncate max-w-xs">
                                {q.exam_title}
                              </span>
                              <span className="text-[11px] text-slate-500 ml-auto">{q.points} điểm</span>
                            </div>
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-2">{q.prompt}</p>
                            <div className="grid grid-cols-2 gap-1.5 text-xs">
                              {OPTION_LABELS.map((opt) => (
                                <div
                                  key={opt}
                                  className={`px-2 py-1 rounded truncate ${
                                    q.correct_option === opt
                                      ? 'bg-emerald-50 text-emerald-800 font-semibold dark:bg-emerald-950/40 dark:text-emerald-300'
                                      : 'bg-slate-50 text-slate-600 dark:bg-slate-800/60 dark:text-slate-400'
                                  }`}
                                >
                                  <strong>{opt}.</strong> {q[`option_${opt.toLowerCase()}`]}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              <PaginationBar pagination={examQPagination} onPageChange={setExamQPage} itemLabel="câu hỏi" loading={examQLoading} />
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 rounded-b-xl">
          <span className="text-xs text-slate-600 dark:text-slate-300">
            Đã chọn <strong>{totalSelected}</strong> câu hỏi ({selectedBankIds.size} từ ngân hàng, {selectedQuestionIds.size} từ đề khác)
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={submitting} className="btn-secondary btn-sm">
              Hủy
            </button>
            <button
              type="button"
              onClick={handleConfirmCopy}
              disabled={submitting || totalSelected === 0}
              className="btn-primary btn-sm"
            >
              {submitting ? <Spinner size="sm" /> : null} Thêm {totalSelected > 0 ? `${totalSelected} câu ` : ''}vào đề
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
