import { useState, useEffect } from 'react';
import { teacherAPI } from '../api/endpoints';
import { useLanguage } from '../contexts/useLanguage';
import Spinner from './Spinner';

export default function RandomDrawModal({ examId, onDrawn, onClose }) {
  const { tr } = useLanguage();
  const [categories, setCategories] = useState([]);
  const [department, setDepartment] = useState('');
  const [category, setCategory] = useState('');
  const [includeShared, setIncludeShared] = useState(false);
  const [easyCount, setEasyCount] = useState(2);
  const [mediumCount, setMediumCount] = useState(2);
  const [hardCount, setHardCount] = useState(1);
  const [loadingCats, setLoadingCats] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resultNotice, setResultNotice] = useState('');

  useEffect(() => {
    let active = true;
    teacherAPI
      .listQuestionBank({ page: 1, page_size: 1, scope: includeShared ? 'all' : 'mine' })
      .then(({ data }) => {
        if (!active) return;
        setCategories(data.categories || []);
        setDepartment(data.department || '');
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingCats(false);
      });
    return () => {
      active = false;
    };
  }, [includeShared]);

  const totalRequested =
    Math.max(0, parseInt(easyCount, 10) || 0) +
    Math.max(0, parseInt(mediumCount, 10) || 0) +
    Math.max(0, parseInt(hardCount, 10) || 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (totalRequested <= 0) {
      setError(tr('Vui lòng nhập ít nhất 1 câu hỏi cần rút.', 'Please request at least 1 question.'));
      return;
    }
    setSubmitting(true);
    setError('');
    setResultNotice('');
    try {
      const payload = {
        category: category.trim(),
        easy_count: Math.max(0, parseInt(easyCount, 10) || 0),
        medium_count: Math.max(0, parseInt(mediumCount, 10) || 0),
        hard_count: Math.max(0, parseInt(hardCount, 10) || 0),
        include_department_shared: includeShared,
      };
      const { data } = await teacherAPI.randomDrawQuestions(examId, payload);
      const added = data.questions || [];
      const shortages = data.shortages || {};
      const missingParts = [];
      if (shortages.easy > 0) missingParts.push(tr(`thiếu ${shortages.easy} câu Dễ`, `short ${shortages.easy} Easy`));
      if (shortages.medium > 0) missingParts.push(tr(`thiếu ${shortages.medium} câu Trung bình`, `short ${shortages.medium} Medium`));
      if (shortages.hard > 0) missingParts.push(tr(`thiếu ${shortages.hard} câu Khó`, `short ${shortages.hard} Hard`));

      if (added.length === 0) {
        setResultNotice(
          tr(
            'Không còn câu hỏi phù hợp chưa có trong đề ở bộ lọc hiện tại. Hãy chọn "Tất cả chủ đề" hoặc bổ sung thêm câu hỏi vào Kho.',
            'No unused matching questions remain in the Question Bank for this filter. Try "All categories" or add more bank items.'
          )
        );
        return;
      }

      const shortageText = missingParts.length > 0 ? ` (${missingParts.join(', ')})` : '';
      onDrawn(added, shortageText);
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể rút câu hỏi ngẫu nhiên từ Kho.', 'Failed to draw random questions.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-lg w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 animate-scale-in">
        <div className="flex items-start justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr('Rút câu hỏi ngẫu nhiên theo ma trận độ khó', 'Random Draw by Difficulty Matrix')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                'Hệ thống tự động chọn ngẫu nhiên từ Kho câu hỏi và bỏ qua các câu đã tồn tại trong đề.',
                'Automatically draws random questions from your Question Bank while skipping duplicates already in this exam.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none"
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">{tr('Lọc theo Môn học / Chủ đề', 'Filter by Subject / Category')}</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={loadingCats || submitting}
              className="input"
            >
              <option value="">
                {tr(`Tất cả chủ đề trong Kho (${categories.length})`, `All Bank Categories (${categories.length})`)}
              </option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
            <input
              type="checkbox"
              checked={includeShared}
              onChange={(e) => {
                setLoadingCats(true);
                setIncludeShared(e.target.checked);
                setCategory('');
              }}
              disabled={submitting}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0055B8] focus:ring-[#009FE3]"
            />
            <span className="text-xs leading-relaxed">
              <strong className="block text-slate-900 dark:text-slate-100">
                {tr('Bao gồm câu hỏi chia sẻ từ đồng nghiệp cùng Khoa', 'Include shared questions from Faculty colleagues')}
                {department ? ` (${department})` : ''}
              </strong>
              <span className="text-slate-500 dark:text-slate-400">
                {tr(
                  'Mở rộng nguồn rút ngẫu nhiên sang các câu hỏi được bật chia sẻ trong cùng Khoa của bạn.',
                  'Expand the random draw pool to include shared questions from teachers in your Faculty.'
                )}
              </span>
            </span>
          </label>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/25 p-3">
              <label className="block text-xs font-bold text-emerald-800 dark:text-emerald-300 mb-1.5">
                {tr('Số câu Dễ', 'Easy')}
              </label>
              <input
                type="number"
                min="0"
                max="200"
                value={easyCount}
                onChange={(e) => setEasyCount(e.target.value)}
                className="input text-center font-bold"
              />
            </div>
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/25 p-3">
              <label className="block text-xs font-bold text-amber-800 dark:text-amber-300 mb-1.5">
                {tr('Số câu TB', 'Medium')}
              </label>
              <input
                type="number"
                min="0"
                max="200"
                value={mediumCount}
                onChange={(e) => setMediumCount(e.target.value)}
                className="input text-center font-bold"
              />
            </div>
            <div className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50/50 dark:bg-rose-950/25 p-3">
              <label className="block text-xs font-bold text-rose-800 dark:text-rose-300 mb-1.5">
                {tr('Số câu Khó', 'Hard')}
              </label>
              <input
                type="number"
                min="0"
                max="200"
                value={hardCount}
                onChange={(e) => setHardCount(e.target.value)}
                className="input text-center font-bold"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <span className="text-slate-600 dark:text-slate-300">{tr('Tổng số câu dự kiến rút thêm:', 'Total questions requested:')}</span>
            <strong className="text-sm text-[#0055B8] dark:text-[#56C8FF] tabular-nums">{totalRequested}</strong>
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {resultNotice && (
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-200">
              {resultNotice}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={onClose} disabled={submitting} className="btn-secondary">
              {tr('Hủy', 'Cancel')}
            </button>
            <button type="submit" disabled={submitting || totalRequested <= 0} className="btn-primary">
              {submitting ? <Spinner size="sm" /> : null} {tr(`Rút ${totalRequested} câu vào đề`, `Draw ${totalRequested} Questions`)}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
