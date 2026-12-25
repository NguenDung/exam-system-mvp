import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { teacherAPI, fetchAllPages } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import { useToast } from '../../hooks/useToast';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import Spinner from '../../components/Spinner';
import ToastBanner from '../../components/ToastBanner';
import PaginationBar from '../../components/PaginationBar';
import CreateExamModal from '../../components/CreateExamModal';
import BulkQuestionImportModal from '../../components/BulkQuestionImportModal';
import ExcelImportModal from '../../components/ExcelImportModal';
import RichQuestionText from '../../components/RichQuestionText';
import { PageBannerHeader } from '../../components/CmcBrand';
import QuestionMediaView from '../../components/QuestionMediaView';
import QuestionMediaUploader from '../../components/QuestionMediaUploader';
import { downloadBlob, extractBlobError } from '../../utils/download';
import {
  getDifficultyOptions,
  getDifficultyMeta,
  getQuestionTypeOptions,
  getQuestionTypeMeta,
  getVisibleOptionLabels,
  isOptionSelected,
  normalizeQuestionType,
  parseShortAnswerCandidates,
  toggleChoiceValue,
  formatQuestionsAsJSON,
} from '../../utils/questionParser';

const EMPTY_ITEM = {
  category: '',
  difficulty: 'medium',
  question_type: 'single',
  group_key: '',
  passage_text: '',
  prompt: '',
  option_a: '',
  option_b: '',
  option_c: '',
  option_d: '',
  correct_option: 'A',
  explanation: '',
  media_url: '',
  media_type: '',
  points: 1,
  is_shared: false,
};

function normalizePromptForSimilarity(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findSimilarBankItem(prompt, existingItems = [], excludeId = null) {
  const norm = normalizePromptForSimilarity(prompt);
  if (norm.length < 12) return null;
  const tokens = new Set(norm.split(' ').filter((w) => w.length > 2));
  let best = null;
  let bestScore = 0;

  for (const it of existingItems) {
    if (excludeId && it.id === excludeId) continue;
    const cand = normalizePromptForSimilarity(it.prompt);
    if (!cand) continue;
    if (cand === norm) {
      return { item: it, score: 1 };
    }
    if (tokens.size < 3) continue;
    const candTokens = new Set(cand.split(' ').filter((w) => w.length > 2));
    if (candTokens.size === 0) continue;
    let overlap = 0;
    tokens.forEach((t) => {
      if (candTokens.has(t)) overlap += 1;
    });
    const jaccard = overlap / (tokens.size + candTokens.size - overlap);
    if (jaccard >= 0.62 && jaccard > bestScore) {
      bestScore = jaccard;
      best = { item: it, score: jaccard };
    }
  }
  return best;
}

function BankItemModal({ item = null, categories = [], existingItems = [], onSave, onClose, saving }) {
  const { lang, tr } = useLanguage();
  const difficultyOptions = useMemo(() => getDifficultyOptions(lang), [lang]);
  const questionTypeOptions = useMemo(() => getQuestionTypeOptions(lang), [lang]);
  const [form, setForm] = useState(() =>
    item
      ? {
          category: item.category || '',
          difficulty: item.difficulty || 'medium',
          question_type: normalizeQuestionType(item.question_type),
          group_key: item.group_key || '',
          passage_text: item.passage_text || '',
          prompt: item.prompt || '',
          option_a: item.option_a || '',
          option_b: item.option_b || '',
          option_c: item.option_c || '',
          option_d: item.option_d || '',
          correct_option: item.correct_option || 'A',
          explanation: item.explanation || '',
          media_url: item.media_url || '',
          media_type: item.media_type || '',
          points: item.points || 1,
          is_shared: Boolean(item.is_shared),
        }
      : EMPTY_ITEM
  );
  const [error, setError] = useState('');

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const handleTypeChange = (nextType) => {
    setForm((prev) => {
      const next = { ...prev, question_type: nextType };
      if (nextType === 'short_answer') {
        next.option_a = '';
        next.option_b = '';
        next.option_c = '';
        next.option_d = '';
        if (/^[A-D](?:,[A-D])*$/i.test(String(prev.correct_option || '').trim())) {
          next.correct_option = '';
        }
      } else if (nextType === 'true_false') {
        if (!prev.option_a.trim()) next.option_a = tr('Đúng', 'True');
        if (!prev.option_b.trim()) next.option_b = tr('Sai', 'False');
        next.option_c = '';
        next.option_d = '';
        const first = prev.correct_option?.split(',')[0]?.trim();
        next.correct_option = first === 'B' ? 'B' : 'A';
      } else if (nextType === 'single') {
        const first = prev.correct_option?.split(',')[0]?.trim();
        next.correct_option = ['A', 'B', 'C', 'D'].includes(first) ? first : 'A';
      } else if (nextType === 'multiple') {
        const first = prev.correct_option?.split(',')[0]?.trim();
        if (!['A', 'B', 'C', 'D'].includes(first)) {
          next.correct_option = 'A';
        }
      }
      return next;
    });
  };

  const handleToggleCorrect = (opt) => {
    setForm((prev) => {
      const nextVal = toggleChoiceValue(prev.correct_option, opt, prev.question_type);
      return { ...prev, correct_option: nextVal || opt };
    });
  };

  const visibleOpts = getVisibleOptionLabels(form.question_type);
  const isShortAnswer = form.question_type === 'short_answer';
  const duplicateMatch = useMemo(
    () => findSimilarBankItem(form.prompt, existingItems, item?.id || null),
    [form.prompt, existingItems, item?.id]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!String(form.correct_option || '').trim()) {
      setError(tr('Vui lòng nhập hoặc chọn ít nhất một đáp án đúng.', 'Please enter or select at least one correct answer.'));
      return;
    }
    setError('');
    try {
      await onSave({
        ...form,
        category: form.category.trim(),
        group_key: String(form.group_key || '').trim(),
        passage_text: String(form.passage_text || '').trim(),
        correct_option: String(form.correct_option || '').trim(),
        explanation: form.explanation.trim(),
        points: parseFloat(form.points) || 1,
        is_shared: Boolean(form.is_shared),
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label">{tr('Loại câu hỏi', 'Question Type')}</label>
              <select
                value={form.question_type}
                onChange={(e) => handleTypeChange(e.target.value)}
                className="input"
              >
                {questionTypeOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">{tr('Môn học / Chủ đề', 'Subject / Category')}</label>
              <input
                list="question-bank-categories"
                value={form.category}
                onChange={set('category')}
                className="input"
                placeholder={tr('VD: Mạng máy tính, CSDL...', 'e.g. Networks, Databases...')}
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

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {tr('Bài đọc hiểu / Ngữ cảnh chung (tùy chọn — dùng cho câu chùm)', 'Shared Reading Passage / Group (optional)')}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <input
                  value={form.group_key}
                  onChange={set('group_key')}
                  className="input text-xs font-mono"
                  maxLength={64}
                  placeholder={tr('Mã nhóm (VD: PASSAGE-1)', 'Group Key (e.g. PASSAGE-1)')}
                />
              </div>
              <div className="sm:col-span-2">
                <textarea
                  value={form.passage_text}
                  onChange={set('passage_text')}
                  rows={2}
                  className="input text-xs resize-y"
                  placeholder={tr('Đoạn văn hoặc tình huống dùng chung (để trống nếu là câu đơn)...', 'Shared passage or scenario text (leave empty for standalone)...')}
                />
              </div>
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
            {duplicateMatch && (
              <div className="mt-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <span className="font-bold flex-shrink-0">⚠</span>
                <div className="min-w-0">
                  <span className="font-bold">
                    {duplicateMatch.score >= 0.99
                      ? tr(`Phát hiện câu hỏi trùng khớp 100% với câu #${duplicateMatch.item.id}:`, `Exact duplicate detected with Question #${duplicateMatch.item.id}:`)
                      : tr(
                          `Cảnh báo nội dung gần giống (${Math.round(duplicateMatch.score * 100)}%) câu #${duplicateMatch.item.id}:`,
                          `Similar question detected (${Math.round(duplicateMatch.score * 100)}% match) with #${duplicateMatch.item.id}:`
                        )}
                  </span>{' '}
                  <span className="italic line-clamp-1">&ldquo;{duplicateMatch.item.prompt}&rdquo;</span>
                </div>
              </div>
            )}
          </div>

          <QuestionMediaUploader
            mediaUrl={form.media_url}
            mediaType={form.media_type}
            onChange={({ media_url, media_type }) =>
              setForm((prev) => ({ ...prev, media_url, media_type }))
            }
            disabled={saving}
          />

          {!isShortAnswer && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visibleOpts.map((opt) => {
                const key = `option_${opt.toLowerCase()}`;
                return (
                  <div key={opt}>
                    <label className="label">{tr(`Đáp án ${opt} *`, `Option ${opt} *`)}</label>
                    <input
                      value={form[key]}
                      onChange={set(key)}
                      className="input"
                      placeholder={tr(`Nội dung đáp án ${opt}`, `Option ${opt} text`)}
                      required
                    />
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="label">
                {isShortAnswer
                  ? tr('Đáp án chấp nhận * (ngăn cách bằng |)', 'Accepted Answers * (separate with |)')
                  : form.question_type === 'multiple'
                    ? tr('Các đáp án đúng * (chọn 1 hoặc nhiều)', 'Correct Answers * (select 1+)')
                    : tr('Đáp án đúng *', 'Correct Answer *')}
              </label>
              {isShortAnswer ? (
                <input
                  value={form.correct_option}
                  onChange={set('correct_option')}
                  className="input font-mono text-sm"
                  maxLength={500}
                  placeholder={tr('VD: TRUNCATE | TRUNCATE TABLE', 'e.g. TRUNCATE | TRUNCATE TABLE')}
                  required
                />
              ) : (
                <>
                  <div className="flex gap-2">
                    {visibleOpts.map((opt) => {
                      const selected = isOptionSelected(form.correct_option, opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => handleToggleCorrect(opt)}
                          className={`flex items-center gap-1.5 cursor-pointer px-3 py-1.5 rounded-lg border text-sm font-semibold transition-all ${
                            selected
                              ? 'border-[#0055B8] bg-[#EBF5FF] text-[#0055B8] dark:bg-[#0055B8]/30 dark:text-[#56C8FF] dark:border-[#36B3FF]'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                          }`}
                        >
                          {form.question_type === 'multiple' && (
                            <span className="text-xs">{selected ? '☑' : '☐'}</span>
                          )}
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {form.question_type === 'multiple' && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {tr('Chấm đúng tuyệt đối (All-or-Nothing) hoặc từng phần tùy cài đặt đề thi.', 'Supports All-or-Nothing or Partial Credit depending on exam setting.')}
                    </p>
                  )}
                </>
              )}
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

          <div>
            <label className="label">
              {tr('Giải thích đáp án (tùy chọn)', 'Answer Explanation (optional)')}
            </label>
            <textarea
              value={form.explanation}
              onChange={set('explanation')}
              className="input resize-none"
              rows={2}
              placeholder={tr(
                'Giải thích vì sao đáp án đúng (chỉ hiển thị cho sinh viên sau khi kết thúc kỳ thi)...',
                'Explain why the answer is correct (only shown to students after the exam closes)...'
              )}
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.is_shared)}
              onChange={(e) => setForm((prev) => ({ ...prev, is_shared: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0055B8] focus:ring-[#009FE3]"
            />
            <span className="text-xs leading-relaxed">
              <strong className="block text-slate-900 dark:text-slate-100">
                {tr('Chia sẻ câu hỏi này cho giảng viên cùng Khoa', 'Share this question with Faculty colleagues')}
              </strong>
              <span className="text-slate-500 dark:text-slate-400">
                {tr(
                  'Đồng nghiệp cùng Khoa có thể tham khảo và chép sang đề nháp của họ (chỉ xem/sao chép, không thể sửa hay xóa câu gốc của bạn).',
                  'Colleagues in your Faculty can copy this question into their draft exams (read-only; only you can edit or delete it).'
                )}
              </span>
            </span>
          </label>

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

function BankQuestionCard({ item, index, checked, isDepartmentView, togglingShare, onToggleSelect, onToggleShare, onEdit, onDelete }) {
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
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${getQuestionTypeMeta(item.question_type, lang).badgeClass}`}>
              {getQuestionTypeMeta(item.question_type, lang).label}
            </span>
            {item.group_key && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold font-mono bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                {item.group_key}
              </span>
            )}
            {isDepartmentView && item.owner_name && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800">
                {tr(`GV: ${item.owner_name}`, `By: ${item.owner_name}`)}
              </span>
            )}
            {!isDepartmentView && item.is_shared && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-50 text-teal-700 border border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800">
                {tr('Chia sẻ Khoa', 'Shared w/ Faculty')}
              </span>
            )}
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {tr('Điểm mặc định:', 'Default points:')} <strong className="text-slate-700 dark:text-slate-200">{item.points}</strong>
            </span>
          </div>

          {item.passage_text && (
            <div className="mb-3 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/60 dark:bg-indigo-950/30 p-2.5 text-xs text-slate-700 dark:text-slate-200">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 mb-0.5">
                {tr('Đoạn văn chung', 'Shared Passage')}
              </div>
              <RichQuestionText text={item.passage_text} />
            </div>
          )}

          <div className="font-semibold text-slate-900 dark:text-slate-100 mb-3 leading-relaxed">
            <RichQuestionText text={item.prompt} />
          </div>

          {item.media_url && (
            <div className="mb-3" onClick={(e) => e.stopPropagation()}>
              <QuestionMediaView mediaUrl={item.media_url} mediaType={item.media_type} compact />
            </div>
          )}

          {item.question_type === 'short_answer' ? (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 rounded-xl bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 text-xs">
              <span className="font-semibold text-teal-800 dark:text-teal-300">
                {tr('Đáp án chấp nhận:', 'Accepted:')}
              </span>
              {parseShortAnswerCandidates(item.correct_option).map((ans) => (
                <span key={ans} className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-700 font-mono font-bold text-teal-800 dark:text-teal-200">
                  {ans}
                </span>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {getVisibleOptionLabels(item).map((opt) => {
                const isCorrect = isOptionSelected(item.correct_option, opt);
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
          )}
          {item.explanation && (
            <div className="mt-2.5 px-3 py-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
              <strong>{tr('Giải thích:', 'Explanation:')}</strong> {item.explanation}
            </div>
          )}
        </div>

        {!isDepartmentView && (
          <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
            <button
              type="button"
              disabled={togglingShare}
              onClick={() => onToggleShare(item)}
              title={
                item.is_shared
                  ? tr('Bấm để chuyển về riêng tư (chỉ mình bạn thấy)', 'Click to make private (only visible to you)')
                  : tr('Bấm để chia sẻ câu hỏi này cho giảng viên cùng Khoa', 'Click to share with Faculty colleagues')
              }
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-60 ${
                item.is_shared
                  ? 'border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
              }`}
            >
              {item.is_shared ? tr('Đang chia sẻ', 'Shared') : tr('Chia sẻ Khoa', 'Share')}
            </button>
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
        )}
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
  const [scope, setScope] = useState('mine'); // 'mine' | 'department'
  const [department, setDepartment] = useState('');
  const [togglingShareId, setTogglingShareId] = useState(null);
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
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState(false);

  // 2-way multi-select & bulk edit/export state
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [showAddToDraftModal, setShowAddToDraftModal] = useState(false);
  const [showCreateExamFromBankModal, setShowCreateExamFromBankModal] = useState(false);
  const [showBulkEditModal, setShowBulkEditModal] = useState(false);
  const [bulkEditForm, setBulkEditForm] = useState({
    applyCategory: false,
    category: '',
    applyDifficulty: false,
    difficulty: 'medium',
    applyShare: false,
    is_shared: false,
  });
  const [bulkActionBusy, setBulkActionBusy] = useState(false);
  const [exportingFormat, setExportingFormat] = useState('');

  const { toast, showToast } = useToast(3500);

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

  const fetchBank = useCallback(async (targetPage = page, targetScope = scope, { silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setFetchError('');
    }
    try {
      const params = { page: targetPage, page_size: 20, scope: targetScope };
      if (appliedQuery) params.q = appliedQuery;
      if (selectedCategory) params.category = selectedCategory;
      if (selectedDifficulty) params.difficulty = selectedDifficulty;
      const { data } = await teacherAPI.listQuestionBank(params);
      setItems(data.items || []);
      setCategories(data.categories || []);
      setDepartment(data.department || '');
      setPagination(data.pagination || { page: targetPage, page_size: 20, total: (data.items || []).length, total_pages: 1 });
      if (silent) setFetchError('');
    } catch (err) {
      if (!silent) {
        setFetchError(err.response?.data?.error || tr('Không thể tải Kho câu hỏi.', 'Unable to load the Question Bank.'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, scope, appliedQuery, selectedCategory, selectedDifficulty, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchBank(page, scope);
      }
    });
    return () => {
      active = false;
    };
  }, [fetchBank, page, scope]);

  useLiveRefresh(() => fetchBank(page, scope, { silent: true }), {
    enabled: !showCreateModal && !editingItem && !showBulkEditModal,
  });

  const handleSwitchScope = (nextScope) => {
    if (nextScope === scope) return;
    setScope(nextScope);
    setPage(1);
    setSelectedCategory('');
    setSelectedDifficulty('');
    setSearchInput('');
    setAppliedQuery('');
  };

  const handleToggleShare = async (item) => {
    setTogglingShareId(item.id);
    try {
      const { data } = await teacherAPI.setQuestionBankItemShared(item.id, !item.is_shared);
      const updated = data.item;
      setItems((prev) => prev.map((it) => (it.id === updated.id ? { ...it, is_shared: updated.is_shared } : it)));
      showToast(
        data.message ||
          (updated.is_shared
            ? tr('Đã bật chia sẻ câu hỏi cho giảng viên cùng Khoa.', 'Shared question with Faculty colleagues.')
            : tr('Đã chuyển câu hỏi về kho cá nhân.', 'Question set back to private.'))
      );
    } catch (err) {
      showToast(err.response?.data?.error || tr('Không thể cập nhật trạng thái chia sẻ.', 'Unable to update sharing status.'), 'error');
    } finally {
      setTogglingShareId(null);
    }
  };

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

  const handleExportBank = async (format) => {
    setExportingFormat(format);
    try {
      const params = { format, scope };
      if (appliedQuery) params.q = appliedQuery;
      if (selectedCategory) params.category = selectedCategory;
      if (selectedDifficulty) params.difficulty = selectedDifficulty;
      const res = await teacherAPI.exportQuestionBank(params);
      const stamp = new Date().toISOString().slice(0, 10);
      if (format === 'json') {
        downloadBlob(res.data, `kho-cau-hoi-${stamp}.json`, 'application/json;charset=utf-8');
        showToast(tr('Đã tải xuống file sao lưu Kho câu hỏi (.json).', 'Downloaded Question Bank backup (.json).'));
      } else {
        downloadBlob(
          res.data,
          `kho-cau-hoi-${stamp}.xlsx`,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        showToast(tr('Đã xuất Kho câu hỏi ra Excel (.xlsx) chuẩn mẫu import.', 'Exported Question Bank to Excel (.xlsx).'));
      }
    } catch (err) {
      const msg = await extractBlobError(err, tr('Xuất Kho câu hỏi thất bại.', 'Failed to export Question Bank.'));
      showToast(msg, 'error');
    } finally {
      setExportingFormat('');
    }
  };

  const handleBulkUpdateSubmit = async (e) => {
    e.preventDefault();
    const payload = { ids: Array.from(selectedIds) };
    if (bulkEditForm.applyCategory) payload.category = bulkEditForm.category.trim();
    if (bulkEditForm.applyDifficulty) payload.difficulty = bulkEditForm.difficulty;
    if (bulkEditForm.applyShare) payload.is_shared = Boolean(bulkEditForm.is_shared);
    if (!bulkEditForm.applyCategory && !bulkEditForm.applyDifficulty && !bulkEditForm.applyShare) {
      showToast(tr('Hãy chọn ít nhất 1 thuộc tính cần cập nhật.', 'Select at least one property to update.'), 'error');
      return;
    }
    setBulkActionBusy(true);
    try {
      const { data } = await teacherAPI.bulkUpdateQuestionBank(payload);
      setShowBulkEditModal(false);
      setSelectedIds(new Set());
      showToast(
        tr(
          `Đã cập nhật hàng loạt ${data.updated_count || 0} câu hỏi trong Kho.`,
          `Bulk updated ${data.updated_count || 0} question(s) in your bank.`
        )
      );
      fetchBank(page);
    } catch (err) {
      showToast(err.response?.data?.error || tr('Cập nhật hàng loạt thất bại.', 'Bulk update failed.'), 'error');
    } finally {
      setBulkActionBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (
      !window.confirm(
        tr(
          `Xóa vĩnh viễn ${ids.length} câu hỏi đã chọn khỏi Kho câu hỏi cá nhân? (Chỉ xóa các câu thuộc quyền sở hữu của bạn)`,
          `Permanently delete ${ids.length} selected question(s) from your personal Question Bank?`
        )
      )
    ) {
      return;
    }
    setBulkActionBusy(true);
    try {
      const { data } = await teacherAPI.bulkDeleteQuestionBank({ ids });
      setSelectedIds(new Set());
      showToast(
        tr(
          `Đã xóa ${data.deleted_count || 0} câu hỏi khỏi Kho.`,
          `Deleted ${data.deleted_count || 0} question(s) from bank.`
        )
      );
      fetchBank(1);
    } catch (err) {
      showToast(err.response?.data?.error || tr('Xóa hàng loạt thất bại.', 'Bulk delete failed.'), 'error');
    } finally {
      setBulkActionBusy(false);
    }
  };

  const pageOffset = (pagination.page - 1) * pagination.page_size;
  const selectedArray = Array.from(selectedIds);
  const allCurrentPageSelected = items.length > 0 && items.every((i) => selectedIds.has(i.id));
  const hasFilters = Boolean(searchInput || selectedCategory || selectedDifficulty);
  const isDepartmentScope = scope === 'department';

  return (
    <div className={selectedIds.size > 0 ? 'pb-24' : ''}>
      <ToastBanner toast={toast} />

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
              <button type="button" onClick={() => setShowExcelModal(true)} className="btn-secondary btn-sm">
                {tr('Import Excel / CSV', 'Import Excel / CSV')}
              </button>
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
                    <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-[#0B1628] border border-slate-200 dark:border-[#182A46] shadow-2xl py-1.5 z-50 text-xs">
                      <button
                        type="button"
                        disabled={Boolean(exportingFormat)}
                        onClick={() => {
                          setShowToolsMenu(false);
                          handleExportBank('xlsx');
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-[#F0F8FF] dark:hover:bg-[#102038] text-emerald-700 dark:text-emerald-300 font-semibold whitespace-nowrap disabled:opacity-50"
                      >
                        {exportingFormat === 'xlsx'
                          ? tr('Đang xuất Excel...', 'Exporting Excel...')
                          : tr('Xuất Kho câu hỏi ra Excel (.xlsx)', 'Export Question Bank (.xlsx)')}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(exportingFormat)}
                        onClick={() => {
                          setShowToolsMenu(false);
                          handleExportBank('json');
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-[#F0F8FF] dark:hover:bg-[#102038] text-slate-700 dark:text-slate-200 font-medium whitespace-nowrap disabled:opacity-50"
                      >
                        {exportingFormat === 'json'
                          ? tr('Đang xuất JSON...', 'Exporting JSON...')
                          : tr('Tải file sao lưu JSON (.json)', 'Download JSON backup (.json)')}
                      </button>
                      <div className="my-1 border-t border-slate-100 dark:border-[#182A46]" />
                      <button
                        type="button"
                        onClick={() => {
                          setShowToolsMenu(false);
                          handleCopyJSON();
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-[#F0F8FF] dark:hover:bg-[#102038] text-slate-600 dark:text-slate-300 font-medium whitespace-nowrap"
                      >
                        {tr('Sao chép JSON trang hiện tại', 'Copy current page JSON')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          }
        />
      </div>

      {/* Scope Switcher + Live Filters + Category Quick Chips */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 mb-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
            <button
              type="button"
              onClick={() => handleSwitchScope('mine')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                !isDepartmentScope
                  ? 'bg-white dark:bg-[#0055B8] text-[#0055B8] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tr('Kho cá nhân của tôi', 'My Personal Bank')}
            </button>
            <button
              type="button"
              onClick={() => handleSwitchScope('department')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                isDepartmentScope
                  ? 'bg-white dark:bg-[#0055B8] text-[#0055B8] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tr('Kho chung cùng Khoa', 'Faculty Shared Bank')}
            </button>
          </div>
          {department && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0E2444] dark:text-[#7CC9FF] dark:border-[#1E3B68]">
              {department}
            </span>
          )}
        </div>

        {isDepartmentScope && (
          <div className="rounded-xl bg-sky-50/70 dark:bg-[#0E203C] border border-sky-200/80 dark:border-[#1B355B] px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-200">
            {department
              ? tr(
                  `Câu hỏi được chia sẻ từ đồng nghiệp thuộc ${department}. Bạn có thể tích chọn nhiều câu để đưa vào đề nháp hoặc tạo đề mới (chế độ chỉ đọc — không ảnh hưởng bản gốc của đồng nghiệp).`,
                  `Questions shared by colleagues in ${department}. Select any items to insert into a draft or create a new exam (read-only borrowing).`
                )
              : tr(
                  'Bạn chưa thiết lập Khoa / Bộ môn trong Hồ sơ cá nhân nên chưa thể xem Kho chung cùng Khoa.',
                  'Set your Faculty / Department in your Profile to browse the Faculty Shared Bank.'
                )}
          </div>
        )}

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
              : isDepartmentScope
                ? department
                  ? tr(`Chưa có đồng nghiệp nào trong ${department} chia sẻ câu hỏi.`, `No colleagues in ${department} have shared questions yet.`)
                  : tr('Chưa thiết lập Khoa / Bộ môn trong hồ sơ.', 'Faculty not configured in your profile.')
                : tr('Kho câu hỏi của bạn chưa có câu hỏi nào.', 'Your Question Bank does not have any questions yet.')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {isDepartmentScope
              ? tr(
                  'Chỉ các câu hỏi được đồng nghiệp cùng Khoa chủ động bật "Chia sẻ Khoa" mới hiển thị ở đây.',
                  'Only questions explicitly shared by colleagues in your Faculty appear here.'
                )
              : tr(
                  'Bạn có thể thêm câu hỏi trực tiếp tại đây, dán nhanh nhiều câu, hoặc khi Xuất bản bất kỳ đề thi nào câu hỏi mới sẽ tự động được lưu vào Kho.',
                  'Add questions here, bulk paste them, or simply publish any exam — new questions are automatically saved to your bank.'
                )}
          </p>
          <div className="flex justify-center gap-2 pt-2">
            {isDepartmentScope ? (
              <button type="button" onClick={() => handleSwitchScope('mine')} className="btn-secondary btn-sm">
                {tr('Quay về Kho cá nhân', 'Back to Personal Bank')}
              </button>
            ) : (
              <>
                <button type="button" onClick={() => setShowBulkModal(true)} className="btn-secondary btn-sm">
                  {tr('Dán nhanh nhiều câu', 'Bulk Paste')}
                </button>
                <button type="button" onClick={() => setShowCreateModal(true)} className="btn-primary btn-sm">
                  {tr('+ Thêm câu hỏi đầu tiên', '+ Add First Question')}
                </button>
              </>
            )}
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
                isDepartmentView={isDepartmentScope}
                togglingShare={togglingShareId === item.id}
                onToggleSelect={toggleSelect}
                onToggleShare={handleToggleShare}
                onEdit={(target) => setEditingItem(target)}
                onDelete={handleDelete}
              />
            ))}
          </div>
          <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel={tr('câu hỏi', 'questions')} loading={loading} />
        </>
      )}

      {/* Floating Bottom Action Bar for 2-Way Reuse + Bulk Operations (Light & Dark Adaptive) */}
      {selectedIds.size > 0 && (
        <div className="fixed bottom-4 left-4 right-4 lg:left-[17rem] z-40">
          <div className="max-w-5xl mx-auto rounded-2xl bg-white/95 dark:bg-[#0B2245]/95 backdrop-blur-md text-slate-900 dark:text-white shadow-2xl shadow-[#0055B8]/15 dark:shadow-[#00163A]/50 border border-[#7CC9FF] dark:border-[#009FE3]/50 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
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
              {!isDepartmentScope && (
                <>
                  <button
                    type="button"
                    disabled={bulkActionBusy}
                    onClick={() =>
                      setShowBulkEditModal(true)
                    }
                    className="btn-secondary btn-sm"
                  >
                    {tr('Sửa hàng loạt (Chủ đề / Độ khó)', 'Bulk Edit')}
                  </button>
                  <button
                    type="button"
                    disabled={bulkActionBusy}
                    onClick={handleBulkDelete}
                    className="btn-danger-outline btn-sm"
                  >
                    {bulkActionBusy ? tr('Đang xử lý...', 'Working...') : tr('Xóa đã chọn', 'Delete Selected')}
                  </button>
                </>
              )}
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
                {tr(`+ Tạo đề mới (${selectedIds.size} câu)`, `+ New exam (${selectedIds.size} Qs)`)}
              </button>
            </div>
          </div>
        </div>
      )}

      {showBulkEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr(`Cập nhật hàng loạt (${selectedIds.size} câu hỏi)`, `Bulk Update (${selectedIds.size} questions)`)}
              </h3>
              <button
                type="button"
                onClick={() => setShowBulkEditModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleBulkUpdateSubmit} className="space-y-4 text-sm">
              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkEditForm.applyCategory}
                    onChange={(e) => setBulkEditForm((p) => ({ ...p, applyCategory: e.target.checked }))}
                    className="rounded border-slate-300 text-[#0055B8]"
                  />
                  <span>{tr('Đổi Chủ đề / Môn học', 'Change Subject / Category')}</span>
                </label>
                {bulkEditForm.applyCategory && (
                  <input
                    list="question-bank-bulk-categories"
                    value={bulkEditForm.category}
                    onChange={(e) => setBulkEditForm((p) => ({ ...p, category: e.target.value }))}
                    placeholder={tr('VD: Mạng máy tính, An toàn thông tin...', 'e.g. Networks, Cybersecurity...')}
                    className="input text-xs"
                  />
                )}
                <datalist id="question-bank-bulk-categories">
                  {categories.map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkEditForm.applyDifficulty}
                    onChange={(e) => setBulkEditForm((p) => ({ ...p, applyDifficulty: e.target.checked }))}
                    className="rounded border-slate-300 text-[#0055B8]"
                  />
                  <span>{tr('Đổi Mức độ khó', 'Change Difficulty')}</span>
                </label>
                {bulkEditForm.applyDifficulty && (
                  <select
                    value={bulkEditForm.difficulty}
                    onChange={(e) => setBulkEditForm((p) => ({ ...p, difficulty: e.target.value }))}
                    className="input text-xs"
                  >
                    {difficultyOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkEditForm.applyShare}
                    onChange={(e) => setBulkEditForm((p) => ({ ...p, applyShare: e.target.checked }))}
                    className="rounded border-slate-300 text-[#0055B8]"
                  />
                  <span>{tr('Đổi quyền Chia sẻ cùng Khoa', 'Change Faculty Sharing')}</span>
                </label>
                {bulkEditForm.applyShare && (
                  <select
                    value={bulkEditForm.is_shared ? 'true' : 'false'}
                    onChange={(e) => setBulkEditForm((p) => ({ ...p, is_shared: e.target.value === 'true' }))}
                    className="input text-xs"
                  >
                    <option value="true">{tr('Bật chia sẻ với giảng viên cùng Khoa', 'Share with Faculty colleagues')}</option>
                    <option value="false">{tr('Chuyển về riêng tư (Kho cá nhân)', 'Set private (Personal only)')}</option>
                  </select>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setShowBulkEditModal(false)} className="btn-secondary btn-sm">
                  {tr('Hủy', 'Cancel')}
                </button>
                <button type="submit" disabled={bulkActionBusy} className="btn-primary btn-sm">
                  {bulkActionBusy ? tr('Đang lưu...', 'Saving...') : tr('Áp dụng cập nhật', 'Apply Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showCreateModal && (
        <BankItemModal
          categories={categories}
          existingItems={items}
          onSave={handleCreate}
          onClose={() => setShowCreateModal(false)}
          saving={saving}
        />
      )}

      {editingItem && (
        <BankItemModal
          item={editingItem}
          categories={categories}
          existingItems={items}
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

      <ExcelImportModal
        isOpen={showExcelModal}
        onClose={() => setShowExcelModal(false)}
        mode="question_bank"
        title={tr('Import câu hỏi vào Kho từ Excel / CSV', 'Import Questions to Bank (Excel / CSV)')}
        onImported={() => fetchBank(1, scope)}
      />
    </div>
  );
}
