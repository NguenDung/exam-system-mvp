import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { getServerNowMs } from '../../api/axios';
import { teacherAPI, classroomAPI, fetchAllPages } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { useToast } from '../../hooks/useToast';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { getExamLockState, useServerNow } from '../../utils/examTime';
import { downloadBlob, extractBlobError } from '../../utils/download';
import { buildExamScoreReportHtml } from '../../utils/printReport';
import ReportPreviewModal from '../../components/ReportPreviewModal';
import Spinner from '../../components/Spinner';
import ToastBanner from '../../components/ToastBanner';
import EditExamModal from '../../components/EditExamModal';
import EditScoreModal from '../../components/EditScoreModal';
import PaginationBar from '../../components/PaginationBar';
import ReuseQuestionsModal from '../../components/ReuseQuestionsModal';
import CreateExamModal from '../../components/CreateExamModal';
import BulkQuestionImportModal from '../../components/BulkQuestionImportModal';
import ExcelImportModal from '../../components/ExcelImportModal';
import RichQuestionText from '../../components/RichQuestionText';
import TeacherAttemptDetailModal from '../../components/TeacherAttemptDetailModal';
import QuestionMediaView from '../../components/QuestionMediaView';
import QuestionMediaUploader from '../../components/QuestionMediaUploader';
import QuestionAnalyticsPanel from '../../components/QuestionAnalyticsPanel';
import RandomDrawModal from '../../components/RandomDrawModal';
import PassageClusterModal from '../../components/PassageClusterModal';
import LiveProctoringPanel from '../../components/LiveProctoringPanel';
import PaperExamExportModal from '../../components/PaperExamExportModal';
import ShortAnswerGradingPanel from '../../components/ShortAnswerGradingPanel';
import ExamAppealsTab from './ExamAppealsTab';
import {
  formatQuestionsAsJSON,
  getDifficultyMeta,
  getDifficultyOptions,
  getQuestionTypeOptions,
  getQuestionTypeMeta,
  getVisibleOptionLabels,
  isOptionSelected,
  normalizeQuestionType,
  parseShortAnswerCandidates,
  toggleChoiceValue,
} from '../../utils/questionParser';

const VALID_TABS = new Set(['info', 'questions', 'live', 'scores', 'short_answers', 'appeals']);

const EMPTY_QUESTION = {
  question_type: 'single',
  difficulty: 'medium',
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
};

function QuestionForm({ onSave, onCancel, saving }) {
  const { lang, tr } = useLanguage();
  const questionTypeOptions = getQuestionTypeOptions(lang);
  const difficultyOptions = getDifficultyOptions(lang);
  const [q, setQ] = useState(EMPTY_QUESTION);
  const [showPassageFields, setShowPassageFields] = useState(false);
  const set = (k) => (e) => setQ((p) => ({ ...p, [k]: e.target.value }));

  const handleTypeChange = (nextType) => {
    setQ((prev) => {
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
    setQ((prev) => {
      const nextVal = toggleChoiceValue(prev.correct_option, opt, prev.question_type);
      return { ...prev, correct_option: nextVal || opt };
    });
  };

  const visibleOpts = getVisibleOptionLabels(q.question_type);
  const isShortAnswer = q.question_type === 'short_answer';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const ok = await onSave({
      ...q,
      difficulty: q.difficulty || 'medium',
      group_key: q.group_key.trim(),
      passage_text: q.passage_text.trim(),
      correct_option: q.correct_option.trim(),
      explanation: q.explanation.trim(),
      points: parseFloat(q.points) || 1,
    });
    if (ok) {
      setQ(EMPTY_QUESTION);
      setShowPassageFields(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-slate-50 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-700 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h4 className="font-semibold text-slate-900 dark:text-slate-100">{tr('Thêm câu hỏi mới', 'Add New Question')}</h4>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={q.difficulty}
            onChange={set('difficulty')}
            className="input text-xs py-1.5 w-36"
            aria-label={tr('Độ khó', 'Difficulty')}
          >
            {difficultyOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <select
            value={q.question_type}
            onChange={(e) => handleTypeChange(e.target.value)}
            className="input text-xs py-1.5 w-52"
            aria-label={tr('Loại câu hỏi', 'Question Type')}
          >
            {questionTypeOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <button
          type="button"
          onClick={() => setShowPassageFields((v) => !v)}
          className="text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline"
        >
          {showPassageFields
            ? tr('− Ẩn ngữ cảnh bài đọc chung (nếu không phải câu chùm)', '− Hide shared passage fields')
            : tr('+ Gắn vào nhóm bài đọc hiểu / ngữ cảnh chung (tùy chọn)', '+ Attach shared reading passage / group (optional)')}
        </button>
        {showPassageFields && (
          <div className="mt-2 p-3 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/50 dark:bg-indigo-950/30 space-y-2">
            <div>
              <label className="text-[11px] font-semibold text-indigo-900 dark:text-indigo-200 block mb-1">
                {tr('Mã nhóm câu hỏi (cùng mã sẽ giữ liền nhau khi đảo câu)', 'Group Key (same key stays clustered when shuffling)')}
              </label>
              <input
                value={q.group_key}
                onChange={set('group_key')}
                className="input text-xs font-mono"
                maxLength={64}
                placeholder="PASSAGE-1"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-indigo-900 dark:text-indigo-200 block mb-1">
                {tr('Đoạn văn / tình huống chung', 'Shared Passage / Scenario')}
              </label>
              <textarea
                value={q.passage_text}
                onChange={set('passage_text')}
                rows={3}
                className="input text-xs resize-y"
                placeholder={tr('Nhập đoạn đọc hiểu hoặc ngữ cảnh chung cho nhóm câu hỏi...', 'Enter shared passage or scenario...')}
              />
            </div>
          </div>
        )}
      </div>

      <div>
        <label className="label">{tr('Nội dung câu hỏi *', 'Question Prompt *')}</label>
        <textarea
          value={q.prompt}
          onChange={set('prompt')}
          className="input resize-none"
          rows={3}
          placeholder={tr('Nhập nội dung câu hỏi...', 'Enter question prompt...')}
          required
        />
      </div>

      <QuestionMediaUploader
        mediaUrl={q.media_url}
        mediaType={q.media_type}
        onChange={({ media_url, media_type }) => setQ((p) => ({ ...p, media_url, media_type }))}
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
                  value={q[key]}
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

      <div className="flex gap-4 items-end flex-wrap">
        <div className={isShortAnswer ? 'flex-1 min-w-[260px]' : ''}>
          <label className="label">
            {isShortAnswer
              ? tr('Đáp án đúng chấp nhận * (ngăn cách nhiều đáp án bằng dấu |)', 'Accepted Correct Answers * (separate variants with |)')
              : q.question_type === 'multiple'
                ? tr('Các đáp án đúng * (chọn 1+)', 'Correct Answers * (select 1+)')
                : tr('Đáp án đúng *', 'Correct Answer *')}
          </label>
          {isShortAnswer ? (
            <input
              value={q.correct_option}
              onChange={set('correct_option')}
              className="input font-mono text-sm"
              maxLength={500}
              placeholder={tr('VD: PostgreSQL | Postgres | Pg', 'e.g. PostgreSQL | Postgres | Pg')}
              required
            />
          ) : (
            <div className="flex gap-2">
              {visibleOpts.map((opt) => {
                const selected = isOptionSelected(q.correct_option, opt);
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleToggleCorrect(opt)}
                    className={`flex items-center gap-1.5 cursor-pointer px-3 py-1.5 rounded border text-sm font-semibold transition-all ${
                      selected
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-500'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    {q.question_type === 'multiple' && <span className="text-xs">{selected ? '☑' : '☐'}</span>}
                    {opt}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="w-28">
          <label className="label">{tr('Điểm số', 'Points')}</label>
          <input
            type="number"
            step="0.5"
            min="0.5"
            value={q.points}
            onChange={set('points')}
            className="input"
          />
        </div>
        <div className="flex gap-2 ml-auto">
          <button type="button" onClick={onCancel} className="btn-secondary">
            {tr('Hủy', 'Cancel')}
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? <Spinner size="sm" /> : null} {tr('Lưu câu hỏi', 'Save Question')}
          </button>
        </div>
      </div>

      <div>
        <label className="label">{tr('Giải thích đáp án (tùy chọn — chỉ hiện sau khi kết thúc kỳ thi)', 'Answer Explanation (optional — shown only after exam closes)')}</label>
        <textarea
          value={q.explanation}
          onChange={set('explanation')}
          className="input resize-none"
          rows={2}
          placeholder={tr('Giải thích ngắn gọn giúp sinh viên ôn tập sau khi kết thúc ca thi...', 'Brief explanation to help students review after the exam closes...')}
        />
      </div>
    </form>
  );
}

function EditQuestionModal({ question, onSave, onCancel, saving }) {
  const { lang, tr } = useLanguage();
  const questionTypeOptions = getQuestionTypeOptions(lang);
  const difficultyOptions = getDifficultyOptions(lang);
  const [form, setForm] = useState({
    question_type: normalizeQuestionType(question.question_type),
    difficulty: question.difficulty || 'medium',
    group_key: question.group_key || '',
    passage_text: question.passage_text || '',
    prompt: question.prompt || '',
    option_a: question.option_a || '',
    option_b: question.option_b || '',
    option_c: question.option_c || '',
    option_d: question.option_d || '',
    correct_option: question.correct_option || 'A',
    explanation: question.explanation || '',
    media_url: question.media_url || '',
    media_type: question.media_type || '',
    points: question.points || 1,
  });

  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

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

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave(question.id, {
      ...form,
      difficulty: form.difficulty || 'medium',
      group_key: form.group_key.trim(),
      passage_text: form.passage_text.trim(),
      correct_option: form.correct_option.trim(),
      explanation: form.explanation.trim(),
      points: parseFloat(form.points) || 1,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {tr(`Chỉnh sửa câu hỏi #${question.id}`, `Edit Question #${question.id}`)}
          </h3>
          <button type="button" onClick={onCancel} className="text-slate-400 hover:text-slate-600 text-xl leading-none">&times;</button>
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
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">{tr('Độ khó', 'Difficulty')}</label>
              <select value={form.difficulty} onChange={set('difficulty')} className="input">
                {difficultyOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">{tr('Điểm số', 'Points')}</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                value={form.points}
                onChange={set('points')}
                className="input"
                required
              />
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                {tr('Mã nhóm bài đọc (tùy chọn)', 'Passage Group Key (optional)')}
              </label>
              <input value={form.group_key} onChange={set('group_key')} className="input text-xs font-mono" maxLength={64} placeholder="PASSAGE-1" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                {tr('Đoạn văn / tình huống chung (tùy chọn)', 'Shared Passage Text (optional)')}
              </label>
              <textarea value={form.passage_text} onChange={set('passage_text')} rows={2} className="input text-xs resize-y" />
            </div>
          </div>

          <div>
            <label className="label">{tr('Nội dung câu hỏi *', 'Question Prompt *')}</label>
            <textarea
              value={form.prompt}
              onChange={set('prompt')}
              className="input resize-none"
              rows={3}
              required
            />
          </div>

          <QuestionMediaUploader
            mediaUrl={form.media_url}
            mediaType={form.media_type}
            onChange={({ media_url, media_type }) => setForm((p) => ({ ...p, media_url, media_type }))}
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
                      required
                    />
                  </div>
                );
              })}
            </div>
          )}

          <div>
            <label className="label">
              {isShortAnswer
                ? tr('Đáp án đúng chấp nhận * (ngăn cách bằng |)', 'Accepted Answers * (separate with |)')
                : form.question_type === 'multiple'
                  ? tr('Các đáp án đúng * (chọn 1+)', 'Correct Answers * (select 1+)')
                  : tr('Đáp án đúng *', 'Correct Answer *')}
            </label>
            {isShortAnswer ? (
              <input
                value={form.correct_option}
                onChange={set('correct_option')}
                className="input font-mono"
                maxLength={500}
                required
              />
            ) : (
              <div className="flex gap-2">
                {visibleOpts.map((opt) => {
                  const selected = isOptionSelected(form.correct_option, opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => handleToggleCorrect(opt)}
                      className={`flex items-center gap-1.5 cursor-pointer px-3 py-1.5 rounded border text-sm font-semibold transition-all ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-500'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                      }`}
                    >
                      {form.question_type === 'multiple' && <span className="text-xs">{selected ? '☑' : '☐'}</span>}
                      {opt}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="label">{tr('Giải thích đáp án (tùy chọn)', 'Answer Explanation (optional)')}</label>
            <textarea
              value={form.explanation}
              onChange={set('explanation')}
              className="input resize-none"
              rows={2}
              placeholder={tr('Giải thích đáp án sau khi kết thúc kỳ thi...', 'Answer explanation shown after exam closes...')}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={onCancel} className="btn-secondary">
              {tr('Hủy', 'Cancel')}
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? <Spinner size="sm" /> : null} {tr('Lưu thay đổi', 'Save Changes')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function QuestionCard({ q, index, isDraft, onEdit, onDelete, onSaveToBank, savingToBank }) {
  const { lang, tr } = useLanguage();
  const [confirming, setConfirming] = useState(false);
  const typeMeta = getQuestionTypeMeta(q.question_type, lang);
  const diffMeta = getDifficultyMeta(q.difficulty, lang);
  const visibleOpts = getVisibleOptionLabels(q);
  const isShortAnswer = q.question_type === 'short_answer';

  return (
    <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 p-5">
      <div className="flex items-start gap-3 flex-wrap sm:flex-nowrap">
        <span className="flex-shrink-0 w-7 h-7 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold text-xs flex items-center justify-center">
          {index + 1}
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-2">
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${typeMeta.badgeClass}`}>
              {typeMeta.label}
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${diffMeta.badgeClass}`}>
              {diffMeta.label}
            </span>
            {q.group_key && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold font-mono bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800">
                {tr('Nhóm:', 'Group:')} {q.group_key}
              </span>
            )}
            {q.media_url && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800">
                {q.media_type === 'audio' ? tr('Có âm thanh', 'Has Audio') : tr('Có hình ảnh', 'Has Image')}
              </span>
            )}
          </div>
          {q.passage_text && (
            <div className="mb-3 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/60 dark:bg-indigo-950/30 p-3 text-xs text-slate-800 dark:text-slate-200">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 mb-1">
                {tr('Đoạn văn / Ngữ cảnh chung', 'Shared Reading Passage')}
              </div>
              <RichQuestionText text={q.passage_text} />
            </div>
          )}
          <div className="font-medium text-slate-900 dark:text-slate-100 mb-3">
            <RichQuestionText text={q.prompt} />
          </div>
          {q.media_url && (
            <div className="mb-3">
              <QuestionMediaView mediaUrl={q.media_url} mediaType={q.media_type} compact />
            </div>
          )}
          {isShortAnswer ? (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/80 text-xs">
              <span className="font-semibold text-teal-800 dark:text-teal-300">
                {tr('Đáp án chấp nhận:', 'Accepted answers:')}
              </span>
              {parseShortAnswerCandidates(q.correct_option).map((ans) => (
                <span
                  key={ans}
                  className="px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-700 font-mono font-bold text-teal-800 dark:text-teal-200"
                >
                  {ans}
                </span>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {visibleOpts.map((opt) => {
                const isCorrect = isOptionSelected(q.correct_option, opt);
                return (
                  <div
                    key={opt}
                    className={`flex items-center gap-2 px-3 py-2 rounded border text-xs sm:text-sm ${
                      isCorrect
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                        : 'bg-slate-50 border-slate-200 text-slate-700 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded flex items-center justify-center text-xs font-bold flex-shrink-0 ${
                        isCorrect ? 'bg-emerald-600 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {opt}
                    </span>
                    <span className="break-words flex-1">
                      <RichQuestionText text={q[`option_${opt.toLowerCase()}`]} inline />
                    </span>
                    {isCorrect && (
                      <span className="ml-auto text-xs text-emerald-700 dark:text-emerald-300 font-medium flex-shrink-0">
                        {tr('Đáp án đúng', 'Correct')}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {q.explanation && (
            <div className="mt-2.5 px-3 py-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200">
              <strong className="mr-1">{tr('Giải thích đáp án:', 'Explanation:')}</strong>
              <RichQuestionText text={q.explanation} inline />
            </div>
          )}
          <div className="flex items-center gap-4 mt-3 text-xs text-slate-500">
            <span>{tr('Trọng số:', 'Weight:')} <strong>{tr(`${q.points} điểm`, `${q.points} pts`)}</strong></span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
          {onSaveToBank && (
            <button
              type="button"
              onClick={() => onSaveToBank(q.id)}
              disabled={savingToBank}
              title={tr('Lưu câu hỏi này vào Kho câu hỏi để dùng lại cho đề khác', 'Save this question to the Question Bank for reuse')}
              className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 disabled:opacity-50"
            >
              {savingToBank ? tr('Đang lưu...', 'Saving...') : tr('Lưu vào Kho', 'Save to Bank')}
            </button>
          )}
          {isDraft && (
            <>
              <button
                type="button"
                onClick={() => onEdit(q)}
                className="btn-secondary btn-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100"
              >
                {tr('Sửa', 'Edit')}
              </button>
              {confirming ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => onDelete(q.id)} className="btn-danger btn-sm">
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
                  className="btn-secondary btn-sm text-red-600 hover:bg-red-50 hover:border-red-200"
                >
                  {tr('Xóa', 'Delete')}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function AuditLogModal({ onClose }) {
  const { locale, tr } = useLanguage();
  const [logs, setLogs] = useState([]);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, page_size: 20, total: 0, total_pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const { data } = await teacherAPI.getAuditLogs({ page, page_size: 20 });
        if (!active) return;
        const list = data.logs || [];
        setLogs(list);
        setPagination(data.pagination || { page, page_size: 20, total: list.length, total_pages: 1 });
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.error || tr('Không thể tải nhật ký thao tác', 'Unable to load audit logs'));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [page, tr]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-3xl w-full p-6 space-y-4 max-h-[85vh] flex flex-col border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr('Nhật ký can thiệp điểm số và lượt thi (Audit Log)', 'Score & Attempt Audit Log')}
            </h3>
            <p className="text-xs text-slate-500">
              {tr('Lưu vết minh bạch các hành vi sửa điểm hoặc cho phép thi lại', 'Transparent record of score edits, attempt resets, and key exam actions')}
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">&times;</button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex justify-center py-12"><Spinner size="md" /></div>
          ) : error ? (
            <p className="text-xs text-red-600 p-3 bg-red-50 rounded border border-red-200">{error}</p>
          ) : logs.length === 0 ? (
            <p className="text-center py-10 text-slate-500 text-sm">
              {tr('Chưa có hành vi can thiệp nào được ghi lại.', 'No audit log entries recorded yet.')}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
                    <th className="py-2.5 px-3">{tr('Thời gian', 'Timestamp')}</th>
                    <th className="py-2.5 px-3">{tr('Người thực hiện', 'Actor')}</th>
                    <th className="py-2.5 px-3">{tr('Hành động', 'Action')}</th>
                    <th className="py-2.5 px-3">{tr('Đối tượng', 'Target')}</th>
                    <th className="py-2.5 px-3">{tr('Nội dung chi tiết', 'Details')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((log) => {
                    const actionMap = {
                      UPDATE_SCORE: { label: tr('Sửa điểm', 'Edit Score'), cls: 'bg-blue-100 text-blue-800' },
                      RESET_ATTEMPT: { label: tr('Cho thi lại', 'Reset Attempt'), cls: 'bg-amber-100 text-amber-800' },
                      CLONE_EXAM: { label: tr('Sao chép đề', 'Clone Exam'), cls: 'bg-indigo-100 text-indigo-800' },
                      COPY_QUESTIONS: { label: tr('Chép câu hỏi', 'Copy Questions'), cls: 'bg-cyan-100 text-cyan-800' },
                      RANDOM_DRAW_QUESTIONS: { label: tr('Rút ngẫu nhiên', 'Random Draw'), cls: 'bg-violet-100 text-violet-800' },
                      DELETE_EXAM: { label: tr('Xóa đề thi', 'Delete Exam'), cls: 'bg-rose-100 text-rose-800' },
                      STUDENT_SUBMIT_EXAM: { label: tr('SV nộp bài', 'Student Submit'), cls: 'bg-emerald-100 text-emerald-800' },
                      EXAM_VIOLATION: { label: tr('Vi phạm phòng thi', 'Exam Violation'), cls: 'bg-amber-100 text-amber-800' },
                      CHEATING_VIOLATION_AUTO_SUBMIT: { label: tr('Thu bài vi phạm', 'Violation Submit'), cls: 'bg-red-100 text-red-800' },
                      RESOLVE_APPEAL: { label: tr('Chấp thuận phúc khảo', 'Appeal Approved'), cls: 'bg-emerald-100 text-emerald-800' },
                    };
                    const badge = actionMap[log.action] || { label: log.action, cls: 'bg-slate-100 text-slate-800' };
                    return (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString(locale)}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">
                        {log.actor?.full_name || tr('Giảng viên', 'Instructor')}
                        {log.actor?.email && <span className="block text-[11px] text-slate-400 font-normal">{log.actor.email}</span>}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded font-semibold text-[11px] whitespace-nowrap ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">#{log.target_id}</td>
                      <td className="py-2.5 px-3 text-slate-700 max-w-xs">{log.details}</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <PaginationBar pagination={pagination} onPageChange={setPage} itemLabel={tr('nhật ký', 'logs')} loading={loading} />

        <div className="flex justify-end pt-3 border-t border-slate-100">
          <button type="button" onClick={onClose} className="btn-secondary btn-sm">
            {tr('Đóng', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function TeacherExamDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang, isEn, locale, tr } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab = tabParam && VALID_TABS.has(tabParam) ? tabParam : 'info';
  const [exam, setExam] = useState(null);
  const [classes, setClasses] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const { toast, showToast } = useToast(3000);
  const [scoreData, setScoreData] = useState(null);
  const [scoreLoading, setScoreLoading] = useState(false);
  const [scoreError, setScoreError] = useState('');
  const [scoreSearch, setScoreSearch] = useState('');
  const [scoreStatusFilter, setScoreStatusFilter] = useState('all'); // 'all' | 'completed' | 'in_progress' | 'violated'

  // New states for CRUD features
  const [showEditExamModal, setShowEditExamModal] = useState(false);
  const [showCloneExamModal, setShowCloneExamModal] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [editingQuestionSaving, setEditingQuestionSaving] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [showPassageModal, setShowPassageModal] = useState(false);
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [showPaperExportModal, setShowPaperExportModal] = useState(false);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [showReuseModal, setShowReuseModal] = useState(false);
  const [showRandomDrawModal, setShowRandomDrawModal] = useState(false);
  const [savingToBankId, setSavingToBankId] = useState(null);
  const [editingAttempt, setEditingAttempt] = useState(null);
  const [viewingAttemptId, setViewingAttemptId] = useState(null);
  const [resettingAttempt, setResettingAttempt] = useState(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');
  const [showDeleteExamModal, setShowDeleteExamModal] = useState(false);
  const [deleteExamLoading, setDeleteExamLoading] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showQuestionToolsMenu, setShowQuestionToolsMenu] = useState(false);
  const [togglingShare, setTogglingShare] = useState(false);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showReportPreview, setShowReportPreview] = useState(false);
  const [exportingCSV, setExportingCSV] = useState(false);
  const [exportingXLSX, setExportingXLSX] = useState(false);
  const [nowMs, setNowMs] = useServerNow(5000);

  useEffect(() => {
    if (!showQuestionToolsMenu) return undefined;
    const handleOutside = () => setShowQuestionToolsMenu(false);
    document.addEventListener('click', handleOutside);
    return () => document.removeEventListener('click', handleOutside);
  }, [showQuestionToolsMenu]);

  const fetchData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoadError('');
    try {
      const [{ data }, classList] = await Promise.all([
        teacherAPI.getExam(id),
        fetchAllPages(classroomAPI.list, 'classes').catch(() => []),
      ]);
      setNowMs(getServerNowMs());
      setExam(data.exam);
      setQuestions(data.exam.questions || []);
      setClasses(classList || []);
      if (silent) setLoadError('');
    } catch (err) {
      if (!silent) {
        setLoadError(err.response?.data?.error || tr('Không thể tải chi tiết đề thi.', 'Unable to load exam details.'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id, setNowMs, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchData();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchData]);

  const fetchScores = useCallback(({ silent = false } = {}) => {
    if (!silent) {
      setScoreLoading(true);
      setScoreError('');
    }
    teacherAPI
      .getResults(id)
      .then(({ data }) => {
        setScoreData(data);
        if (silent) setScoreError('');
      })
      .catch((err) => {
        if (!silent) {
          setScoreError(err.response?.data?.error || tr('Không thể tải bảng điểm.', 'Unable to load scoreboard.'));
        }
      })
      .finally(() => {
        if (!silent) setScoreLoading(false);
      });
  }, [id, tr]);

  useEffect(() => {
    if (activeTab === 'scores') {
      let active = true;
      Promise.resolve().then(() => {
        if (active) {
          fetchScores();
        }
      });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [activeTab, fetchScores]);

  useLiveRefresh(
    () => {
      fetchData({ silent: true });
      if (activeTab === 'scores') {
        fetchScores({ silent: true });
      }
    },
    { enabled: !showForm && !editingQuestion }
  );

  const handleAddQuestion = async (questionData) => {
    setSaving(true);
    try {
      const { data } = await teacherAPI.addQuestions(id, { questions: [questionData] });
      setQuestions((q) => [...q, ...(data.questions || [])]);
      setShowForm(false);
      showToast(tr('Đã thêm câu hỏi thành công', 'Question added successfully'));
      return true;
    } catch (err) {
      showToast(err.response?.data?.error || tr('Thêm câu hỏi không thành công', 'Failed to add question'), 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateQuestion = async (qId, updatePayload) => {
    setEditingQuestionSaving(true);
    try {
      const { data } = await teacherAPI.updateQuestion(qId, updatePayload);
      setQuestions((prev) => prev.map((q) => (q.id === qId ? data.question : q)));
      setEditingQuestion(null);
      showToast(tr('Đã cập nhật câu hỏi', 'Question updated'));
    } catch (err) {
      showToast(err.response?.data?.error || tr('Cập nhật câu hỏi không thành công', 'Failed to update question'), 'error');
    } finally {
      setEditingQuestionSaving(false);
    }
  };

  const handleBulkImport = async (parsedQuestions) => {
    setBulkImporting(true);
    try {
      const { data } = await teacherAPI.bulkAddQuestions(id, { questions: parsedQuestions });
      setQuestions((prev) => [...prev, ...(data.questions || [])]);
      setShowBulkModal(false);
      setShowPassageModal(false);
      const count = data.count || parsedQuestions.length;
      showToast(tr(`Đã thêm thành công ${count} câu hỏi`, `Successfully added ${count} question(s)`));
    } catch (err) {
      showToast(err.response?.data?.error || tr('Nhập câu hỏi hàng loạt thất bại', 'Bulk question import failed'), 'error');
    } finally {
      setBulkImporting(false);
    }
  };

  const handleSaveToBank = async (questionIds = []) => {
    const key = questionIds.length === 1 ? questionIds[0] : 'all';
    setSavingToBankId(key);
    try {
      const payload = questionIds.length > 0 ? { question_ids: questionIds } : {};
      const { data } = await teacherAPI.saveExamQuestionsToBank(id, payload);
      const count = data.count || questionIds.length || questions.length;
      showToast(tr(`Đã lưu ${count} câu hỏi vào Ngân hàng câu hỏi.`, `Saved ${count} question(s) to the Question Bank.`));
    } catch (err) {
      showToast(err.response?.data?.error || tr('Lưu câu hỏi vào ngân hàng thất bại', 'Failed to save questions to bank'), 'error');
    } finally {
      setSavingToBankId(null);
    }
  };

  const handleCopyQuestionsJSON = async () => {
    if (questions.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatQuestionsAsJSON(questions));
      showToast(tr(`Đã sao chép JSON của ${questions.length} câu hỏi.`, `Copied JSON for ${questions.length} question(s).`));
    } catch {
      showToast(tr('Trình duyệt không cho phép truy cập Clipboard.', 'Browser clipboard access was denied.'), 'error');
    }
  };

  const handleDelete = async (qId) => {
    try {
      await teacherAPI.deleteQuestion(qId);
      setQuestions((qs) => qs.filter((q) => q.id !== qId));
      showToast(tr('Đã xóa câu hỏi', 'Question deleted'));
    } catch (err) {
      showToast(err.response?.data?.error || tr('Xóa câu hỏi không thành công', 'Failed to delete question'), 'error');
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const { data } = await teacherAPI.publishExam(id);
      setShowPublishModal(false);
      showToast(
        data?.message ||
          tr(
            'Xuất bản đề thi thành công — các câu hỏi mới đã tự động lưu vào Kho câu hỏi',
            'Exam published — new questions were automatically saved to your Question Bank'
          )
      );
      fetchData();
    } catch (err) {
      showToast(err.response?.data?.error || tr('Xuất bản không thành công', 'Failed to publish exam'), 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleToggleExamShare = async () => {
    if (!exam || togglingShare) return;
    setTogglingShare(true);
    try {
      const { data } = await teacherAPI.setExamShared(exam.id, !exam.is_shared);
      setExam((prev) => (prev ? { ...prev, is_shared: data.exam.is_shared } : prev));
      showToast(
        data?.message ||
          (data.exam.is_shared
            ? tr('Đã bật chia sẻ mẫu đề cho giảng viên cùng Khoa', 'Exam template shared with Faculty colleagues')
            : tr('Đã tắt chia sẻ mẫu đề', 'Exam sharing disabled'))
      );
    } catch (err) {
      showToast(err.response?.data?.error || tr('Không thể cập nhật trạng thái chia sẻ', 'Unable to update sharing status'), 'error');
    } finally {
      setTogglingShare(false);
    }
  };

  const handleDeleteExam = async () => {
    setDeleteExamLoading(true);
    try {
      await teacherAPI.deleteExam(id);
      navigate('/teacher');
    } catch (err) {
      showToast(err.response?.data?.error || tr('Lỗi khi xóa bài thi', 'Failed to delete exam'), 'error');
      setDeleteExamLoading(false);
    }
  };

  const handleResetAttempt = async () => {
    if (!resettingAttempt) return;
    setResetLoading(true);
    setResetError('');
    try {
      await teacherAPI.resetAttempt(resettingAttempt.attempt_id);
      showToast(
        tr(
          `Đã xóa lượt thi của thí sinh ${resettingAttempt.full_name}. Sinh viên có thể thi lại.`,
          `Reset attempt for ${resettingAttempt.full_name}. The student can now retake the exam.`
        )
      );
      setResettingAttempt(null);
      fetchScores();
      fetchData();
    } catch (err) {
      const msg = err.response?.data?.error || tr('Không thể xóa lượt thi', 'Unable to reset attempt');
      setResetError(msg);
      showToast(msg, 'error');
    } finally {
      setResetLoading(false);
    }
  };

  const handleExportCSV = async () => {
    setExportingCSV(true);
    try {
      const response = await teacherAPI.exportResultsCSV(id);
      downloadBlob(response.data, `${isEn ? 'results' : 'bang-diem'}-${exam.exam_code || id}.csv`, 'text/csv;charset=utf-8;');
      showToast(tr('Đã tải xuống bảng điểm CSV thành công', 'Downloaded results CSV successfully'));
    } catch (err) {
      const message = await extractBlobError(err, tr('Lỗi khi xuất bảng điểm CSV', 'Failed to export results CSV'));
      showToast(message, 'error');
    } finally {
      setExportingCSV(false);
    }
  };

  const handleExportXLSX = async () => {
    setExportingXLSX(true);
    try {
      const response = await teacherAPI.exportResultsXLSX(id);
      downloadBlob(
        response.data,
        `${isEn ? 'results' : 'bang-diem'}-${exam.exam_code || id}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      showToast(tr('Đã tải xuống bảng điểm Excel (.xlsx) chuẩn CMC University', 'Downloaded formatted Excel (.xlsx) results'));
    } catch (err) {
      const message = await extractBlobError(err, tr('Lỗi khi xuất bảng điểm Excel (.xlsx)', 'Failed to export Excel (.xlsx) results'));
      showToast(message, 'error');
    } finally {
      setExportingXLSX(false);
    }
  };

  if (loading) return <div className="flex justify-center py-20"><Spinner size="lg" /></div>;
  if (loadError) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-red-200 dark:border-rose-900/60 p-8 max-w-md mx-auto text-center space-y-4">
        <p className="text-sm text-red-700 dark:text-rose-300">{loadError}</p>
        <div className="flex justify-center gap-2">
          <button onClick={() => navigate('/teacher')} className="btn-secondary btn-sm">{tr('Quay lại danh sách', 'Back to Exams')}</button>
          <button onClick={fetchData} className="btn-primary btn-sm">{tr('Thử lại', 'Retry')}</button>
        </div>
      </div>
    );
  }
  if (!exam) return null;

  const { isDraft, hasAttempts, isEnded, isLiveNow, isEditLocked, isDeleteLocked } = getExamLockState(exam, nowMs);
  const editLockTooltip = isEnded
    ? tr('Đề thi đã kết thúc, không thể chỉnh sửa. Hãy dùng Dùng lại đề này.', 'Exam has ended and cannot be edited. Use "Reuse this exam" instead.')
    : hasAttempts
      ? tr('Đề thi đã có sinh viên làm bài, không thể chỉnh sửa. Hãy dùng Dùng lại đề này.', 'Exam already has student attempts and cannot be edited. Use "Reuse this exam" instead.')
      : isLiveNow
        ? tr('Kỳ thi đang diễn ra, không thể chỉnh sửa thông tin đề thi.', 'Exam is currently live and cannot be edited.')
        : tr('Chỉnh sửa thông tin đề thi', 'Edit exam settings');
  const deleteLockTooltip = hasAttempts
    ? tr('Đề thi đã có sinh viên làm bài, không thể xóa.', 'Exam already has student attempts and cannot be deleted.')
    : isLiveNow
      ? tr('Kỳ thi đang diễn ra, không thể xóa.', 'Exam is currently live and cannot be deleted.')
      : tr('Xóa đề thi', 'Delete exam');
  const lockBannerText = isEnded
    ? tr(
        'Đề thi đã kết thúc: toàn bộ thông tin đề thi và câu hỏi đã bị khóa vĩnh viễn để bảo toàn kết quả và đáp án xem lại của sinh viên.',
        'This exam has ended: all exam settings and questions are permanently locked to preserve results and student review records.'
      )
    : hasAttempts
      ? tr(
          `Đề thi đã có ${exam.attempt_count} lượt sinh viên làm bài: toàn bộ thông tin đề thi (kể cả tiêu đề, mô tả, khung giờ, lớp học) và câu hỏi đã bị khóa hoàn toàn để đảm bảo công bằng.`,
          `This exam already has ${exam.attempt_count} student attempt(s): all settings (title, description, schedule, class) and questions are completely locked for fairness.`
        )
      : isLiveNow
        ? tr(
            'Kỳ thi đang diễn ra: toàn bộ thông tin đề thi và câu hỏi đã bị khóa hoàn toàn. Không thể sửa hay xóa trong lúc ca thi đang mở.',
            'This exam is currently live: all settings and questions are locked and cannot be edited or deleted while the session is open.'
          )
        : '';
  const totalExamPoints =
    scoreData?.total_points !== undefined
      ? Number(scoreData.total_points)
      : questions.reduce((sum, question) => sum + Number(question.points || 0), 0);
  const assignedClass = exam.classroom_id ? classes.find((c) => c.id === exam.classroom_id) : null;
  const shortAnswerCount = questions.filter((q) => normalizeQuestionType(q.question_type) === 'short_answer').length;
  const tabs = [
    { id: 'info', label: tr('Thông tin chung', 'Overview') },
    { id: 'questions', label: tr('Câu hỏi & Đáp án', 'Questions & Answers') },
    ...(!isDraft
      ? [
          {
            id: 'live',
            label: isLiveNow
              ? tr('● Giám sát trực tiếp', '● Live Proctoring')
              : tr('Giám sát ca thi', 'Proctoring'),
          },
        ]
      : []),
    { id: 'scores', label: tr('Bảng điểm', 'Scoreboard') },
    ...(!isDraft && shortAnswerCount > 0
      ? [{ id: 'short_answers', label: tr(`Duyệt điền ngắn (${shortAnswerCount})`, `Short Answers (${shortAnswerCount})`) }]
      : []),
    { id: 'appeals', label: tr('Phúc khảo', 'Appeals') },
  ];

  return (
    <div>
      <ToastBanner toast={toast} />

      {/* Top Breadcrumb + Full-Width CMC Exam Header Card */}
      <div className="mb-3">
        <button
          type="button"
          onClick={() => navigate('/teacher')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
        >
          <span>&larr;</span>
          <span>{tr('Quay lại danh sách đề', 'Back to exams')}</span>
        </button>
      </div>

      <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-[#0B1628] border border-slate-200/90 dark:border-[#182A46] p-5 sm:p-6 mb-6 shadow-sm space-y-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[3px] bg-gradient-to-r from-[#0055B8] via-[#00C6FF] to-[#0055B8] animate-cmc-gradient"
        />
        <div className="flex flex-col gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-50 leading-snug">
                {exam.title}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                  isDraft
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                }`}
              >
                {isDraft ? tr('Bản nháp', 'Draft') : tr('Đã xuất bản', 'Published')}
              </span>
              {isEnded && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                  {tr('Đã kết thúc', 'Ended')}
                </span>
              )}
              {isLiveNow && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap bg-[#EBF5FF] text-[#0055B8] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF]">
                  {tr('Đang diễn ra', 'Live')}
                </span>
              )}
              {exam.exam_mode === 'practice' && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                  {tr('Chế độ Luyện tập', 'Practice Mode')}
                </span>
              )}
              {exam.requires_password && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                  {tr('Có mật khẩu phòng thi', 'Password Protected')}
                </span>
              )}
            </div>
            {exam.description && (
              <p className="text-slate-600 dark:text-slate-400 text-sm leading-relaxed max-w-3xl">
                {exam.description}
              </p>
            )}
            <div className="flex items-center gap-x-5 gap-y-1.5 pt-0.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
              <span>
                {tr('Mã đề:', 'Code:')}{' '}
                <code className="bg-[#EBF5FF] dark:bg-[#13284A] text-[#0055B8] dark:text-[#7CC9FF] px-2 py-0.5 rounded-md font-mono font-bold">
                  {exam.exam_code}
                </code>
              </span>
              <span>
                {tr('Thời lượng:', 'Duration:')}{' '}
                <strong className="text-slate-800 dark:text-slate-200">{tr(`${exam.duration} phút`, `${exam.duration} min`)}</strong>
              </span>
              <span>{tr('Bắt đầu:', 'Starts:')} {new Date(exam.start_time).toLocaleString(locale)}</span>
              <span>{tr('Kết thúc:', 'Ends:')} {new Date(exam.end_time).toLocaleString(locale)}</span>
            </div>
          </div>

          <div className="flex gap-2 flex-wrap items-center pt-3 border-t border-slate-100 dark:border-slate-800/80">
            {questions.length > 0 && (
              <button
                type="button"
                onClick={() => setShowPaperExportModal(true)}
                className="btn-secondary btn-sm text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80"
                title={tr('Sinh bộ đề giấy trộn nhiều mã đề (101, 102...) kèm phiếu đáp án để in PDF hoặc tải Word', 'Generate shuffled multi-code paper exam variants with Answer Key for PDF/Word')}
              >
                {tr('Xuất đề giấy / Mã đề', 'Paper Exam Codes')}
              </button>
            )}
            <button
              onClick={() => setShowCloneExamModal(true)}
              className="btn-secondary btn-sm text-[#0055B8] dark:text-[#56C8FF]"
              title={tr('Chép toàn bộ câu hỏi sang một bản nháp mới cho lớp hoặc ca thi khác', 'Copy all questions into a new draft for another class or session')}
            >
              {tr('Dùng lại đề này', 'Reuse Exam')}
            </button>
            <button
              type="button"
              onClick={handleToggleExamShare}
              disabled={togglingShare}
              title={
                exam.is_shared
                  ? tr('Đang chia sẻ mẫu đề này cho giảng viên cùng Khoa — bấm để tắt', 'Shared with Faculty colleagues — click to disable')
                  : tr('Chia sẻ mẫu đề này cho giảng viên cùng Khoa tham khảo & nhân bản', 'Share template with colleagues in your Faculty')
              }
              className={`btn-sm rounded-lg border font-semibold transition-colors disabled:opacity-60 ${
                exam.is_shared
                  ? 'border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100 dark:border-teal-700 dark:bg-teal-950/50 dark:text-teal-300'
                  : 'btn-secondary'
              }`}
            >
              {exam.is_shared ? tr('Đang chia sẻ Khoa', 'Shared w/ Faculty') : tr('Chia sẻ cùng Khoa', 'Share w/ Faculty')}
            </button>
            <span title={editLockTooltip} className="inline-flex">
              <button
                onClick={() => setShowEditExamModal(true)}
                disabled={isEditLocked}
                className="btn-secondary btn-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isEditLocked ? tr('Đã khóa sửa', 'Edit Locked') : tr('Sửa đề thi', 'Edit Exam')}
              </button>
            </span>
            <span title={deleteLockTooltip} className="inline-flex">
              <button
                onClick={() => setShowDeleteExamModal(true)}
                disabled={isDeleteLocked}
                className="btn-danger-outline btn-sm disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {tr('Xóa đề thi', 'Delete Exam')}
              </button>
            </span>
            {!isDraft && (
              <Link to={`/teacher/exams/${id}/results`} className="btn-primary btn-sm">
                {tr('Thống kê chi tiết', 'Detailed Analytics')}
              </Link>
            )}
            {isDraft && (
              <span
                title={
                  questions.length === 0
                    ? tr('Cần thêm ít nhất 1 câu hỏi trước khi xuất bản', 'Add at least 1 question before publishing')
                    : tr('Mở đề thi cho sinh viên', 'Publish exam for students')
                }
                className="inline-flex"
              >
                <button
                  onClick={() => setShowPublishModal(true)}
                  disabled={publishing || questions.length === 0}
                  className="btn-primary btn-sm"
                >
                  {publishing ? <Spinner size="sm" /> : null} {tr('Xuất bản đề', 'Publish Exam')}
                </button>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3-Step Guiding Stepper for Draft Exams */}
      {isDraft && (
        <div className="mb-5 rounded-2xl border border-[#CBE6FF] dark:border-[#1B355B] bg-white dark:bg-[#0B1628] p-4 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => {
                setSearchParams({});
              }}
              className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                activeTab === 'info'
                  ? 'border-[#009FE3] bg-[#EBF5FF]/80 dark:bg-[#0055B8]/25 dark:border-[#36B3FF]'
                  : 'border-slate-200 dark:border-[#182A46] hover:bg-[#F4FAFF] dark:hover:bg-[#102038]'
              }`}
            >
              <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                ✓
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{tr('Bước 1 · Thiết lập đề', 'Step 1 · Exam Setup')}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {tr(`${exam.duration}p`, `${exam.duration}m`)} · {assignedClass ? assignedClass.name : tr('Công khai', 'Public')}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setSearchParams({ tab: 'questions' });
              }}
              className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                activeTab === 'questions'
                  ? 'border-[#009FE3] bg-[#EBF5FF]/80 dark:bg-[#0055B8]/25 dark:border-[#36B3FF]'
                  : 'border-slate-200 dark:border-[#182A46] hover:bg-[#F4FAFF] dark:hover:bg-[#102038]'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center flex-shrink-0 ${
                  questions.length > 0
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#0055B8] text-white'
                }`}
              >
                {questions.length > 0 ? '✓' : '2'}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{tr('Bước 2 · Soạn câu hỏi', 'Step 2 · Add Questions')}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {questions.length > 0
                    ? tr(`Đã có ${questions.length} câu hỏi`, `${questions.length} question(s) added`)
                    : tr('Cần thêm ít nhất 1 câu hỏi', 'Add at least 1 question')}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                if (questions.length > 0) {
                  setShowPublishModal(true);
                } else {
                  setSearchParams({ tab: 'questions' });
                  showToast(tr('Hãy thêm ít nhất 1 câu hỏi trước khi xuất bản đề thi.', 'Please add at least 1 question before publishing.'), 'error');
                }
              }}
              className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                questions.length > 0
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50'
                  : 'border-slate-200 dark:border-slate-800 opacity-75 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center flex-shrink-0 ${
                  questions.length > 0
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                3
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{tr('Bước 3 · Xuất bản đề', 'Step 3 · Publish Exam')}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {questions.length > 0 ? tr('Sẵn sàng mở cho sinh viên →', 'Ready to publish →') : tr('Chờ hoàn tất bước 2', 'Waiting for Step 2')}
                </div>
              </div>
            </button>
          </div>
        </div>
      )}

      {isEditLocked && (
        <div className="mb-5 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/40 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs sm:text-sm text-rose-900 dark:text-rose-200 leading-relaxed flex-1 min-w-[240px]">
            <strong>{tr('Đang khóa chỉnh sửa:', 'Editing locked:')}</strong> {lockBannerText}
          </p>
          <button
            type="button"
            onClick={() => setShowCloneExamModal(true)}
            className="btn-primary btn-sm flex-shrink-0"
          >
            {tr('Dùng lại đề này cho ca thi mới', 'Reuse for a new session')}
          </button>
        </div>
      )}

      <nav className="mb-6 flex gap-2 overflow-x-auto no-scrollbar border-b border-slate-200 dark:border-[#182A46]" aria-label={tr('Mục chi tiết đề thi', 'Exam detail sections')}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => {
              setSearchParams(tab.id === 'info' ? {} : { tab: tab.id });
            }}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === tab.id
                ? 'border-[#0055B8] text-[#0055B8] dark:border-[#36B3FF] dark:text-[#36B3FF]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === 'info' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            { label: tr('Số lượng câu hỏi', 'Total Questions'), value: questions.length },
            { label: tr('Tổng điểm đề thi', 'Total Points'), value: questions.reduce((sum, question) => sum + (question.points || 1), 0).toFixed(1) },
            { label: tr('Trạng thái phát hành', 'Publication Status'), value: isDraft ? tr('Bản nháp (Đang soạn)', 'Draft (Editing)') : tr('Đã xuất bản chính thức', 'Published') },
          ].map((stat) => (
            <div key={stat.label} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-center shadow-sm">
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{stat.value}</div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 uppercase tracking-wide">{stat.label}</div>
            </div>
          ))}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 sm:col-span-3 shadow-sm">
            <h2 className="font-semibold text-slate-900 dark:text-slate-100 text-sm uppercase tracking-wide">{tr('Chi tiết thiết lập kỳ thi', 'Exam Configuration Details')}</h2>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-slate-500">{tr('Mã kỳ thi', 'Exam Code')}</dt><dd className="font-mono font-semibold text-slate-900">{exam.exam_code}</dd></div>
              <div><dt className="text-slate-500">{tr('Thời lượng làm bài', 'Duration')}</dt><dd className="font-medium">{tr(`${exam.duration} phút`, `${exam.duration} min`)}</dd></div>
              <div>
                <dt className="text-slate-500">{tr('Phạm vi / Lớp học', 'Scope / Class')}</dt>
                <dd className="font-medium">
                  {assignedClass
                    ? `${assignedClass.name} (${assignedClass.code})`
                    : exam.classroom_id
                    ? tr(`Lớp #${exam.classroom_id}`, `Class #${exam.classroom_id}`)
                    : tr('Công khai cho tất cả sinh viên', 'Public for all students')}
                </dd>
              </div>
              <div><dt className="text-slate-500">{tr('Thời điểm mở đề', 'Opens At')}</dt><dd>{new Date(exam.start_time).toLocaleString(locale)}</dd></div>
              <div><dt className="text-slate-500">{tr('Thời điểm đóng đề', 'Closes At')}</dt><dd>{new Date(exam.end_time).toLocaleString(locale)}</dd></div>
              <div>
                <dt className="text-slate-500">{tr('Mật khẩu phòng thi', 'Exam Room Password')}</dt>
                <dd className="mt-0.5 flex items-center gap-2 flex-wrap">
                  {exam.requires_password && exam.access_password ? (
                    <>
                      <code className="font-mono font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded">
                        {exam.access_password}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(exam.access_password).then(
                            () => showToast(tr('Đã sao chép mật khẩu phòng thi.', 'Room password copied.')),
                            () => showToast(tr('Không thể truy cập Clipboard.', 'Clipboard access denied.'), 'error')
                          );
                        }}
                        className="text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
                      >
                        {tr('Sao chép', 'Copy')}
                      </button>
                    </>
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">{tr('Không yêu cầu mật khẩu', 'No password required')}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">{tr('Trộn thứ tự câu hỏi', 'Question Shuffling')}</dt>
                <dd className="font-medium">
                  {exam.shuffle_questions !== false
                    ? tr('Bật (mỗi thí sinh nhận thứ tự câu khác nhau)', 'Enabled (per-student shuffled order)')
                    : tr('Tắt (giữ nguyên thứ tự câu như khi soạn)', 'Disabled (fixed question order)')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">{tr('Chế độ thi & Xáo trộn đáp án', 'Exam Mode & Option Shuffling')}</dt>
                <dd className="font-medium">
                  {exam.exam_mode === 'practice'
                    ? tr(
                        `Luyện tập (${exam.max_attempts > 0 ? `tối đa ${exam.max_attempts} lượt` : 'không giới hạn lượt'})`,
                        `Practice (${exam.max_attempts > 0 ? `max ${exam.max_attempts} tries` : 'unlimited tries'})`
                      )
                    : tr('Thi chính thức (1 lượt)', 'Official Exam (1 attempt)')}
                  {' · '}
                  {exam.shuffle_options
                    ? tr('Đảo đáp án A/B/C/D', 'Shuffled A/B/C/D')
                    : tr('Giữ thứ tự A/B/C/D', 'Fixed A/B/C/D')}
                  {exam.partial_credit
                    ? ` · ${tr('Chấm từng phần câu nhiều ĐA', 'Partial credit ON')}`
                    : ''}
                  {(exam.dynamic_easy_count || 0) + (exam.dynamic_medium_count || 0) + (exam.dynamic_hard_count || 0) > 0
                    ? ` · ${tr(
                        `Ma trận độ khó (${exam.dynamic_easy_count || 0} Dễ / ${exam.dynamic_medium_count || 0} TB / ${exam.dynamic_hard_count || 0} Khó)`,
                        `Difficulty Matrix (${exam.dynamic_easy_count || 0}E/${exam.dynamic_medium_count || 0}M/${exam.dynamic_hard_count || 0}H)`
                      )}`
                    : exam.dynamic_question_count > 0
                      ? ` · ${tr(`Rút ${exam.dynamic_question_count} câu/thí sinh`, `Pool ${exam.dynamic_question_count} Qs/student`)}`
                      : ''}
                </dd>
              </div>
              {exam.description && (
                <div className="sm:col-span-2"><dt className="text-slate-500">{tr('Mô tả kỳ thi', 'Exam Description')}</dt><dd className="text-slate-800 whitespace-pre-wrap">{exam.description}</dd></div>
              )}
              {exam.published_at && (
                <div><dt className="text-slate-500">{tr('Thời điểm xuất bản', 'Published At')}</dt><dd>{new Date(exam.published_at).toLocaleString(locale)}</dd></div>
              )}
            </dl>
          </div>
        </div>
      )}

      {activeTab === 'questions' && (
        <>
          {!isDraft && (
            <div className="mb-4 rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3 flex-wrap">
              <span>
                {isEn ? (
                  <>
                    This exam is <strong>Published</strong>, so questions cannot be added, edited, or deleted directly.
                    {!isEditLocked
                      ? ' If the session has not started yet, click "Edit Exam" and uncheck Publish to return to Draft mode.'
                      : ' You can still save questions to your Question Bank or click "Reuse Exam" for a new session.'}
                  </>
                ) : (
                  <>
                    Đề thi đang ở trạng thái <strong>Đã xuất bản</strong> nên không thể thêm, sửa hoặc xóa câu hỏi trực tiếp.
                    {!isEditLocked
                      ? ' Nếu ca thi chưa bắt đầu, bạn có thể bấm "Sửa đề thi" và bỏ tích Xuất bản để quay về bản nháp.'
                      : ' Bạn vẫn có thể lưu câu hỏi vào Ngân hàng câu hỏi hoặc Dùng lại đề này để tạo ca thi mới.'}
                  </>
                )}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
              {tr(`Danh sách câu hỏi (${questions.length})`, `Questions (${questions.length})`)}
            </h3>
            <div className="flex gap-2 flex-wrap items-center">
              {isDraft && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowForm(!showForm)}
                    className="btn-primary btn-sm"
                  >
                    {showForm ? tr('Đóng khung nhập câu hỏi', 'Close Question Form') : tr('+ Thêm câu hỏi', '+ Add Question')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPassageModal(true)}
                    className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                  >
                    {tr('+ Bài đọc hiểu', '+ Reading Passage')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReuseModal(true)}
                    className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                  >
                    {tr('Lấy từ Kho / Đề cũ', 'From Bank / Past Exams')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRandomDrawModal(true)}
                    className="btn-secondary btn-sm text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800 hover:bg-violet-50 dark:hover:bg-violet-950/40"
                  >
                    {tr('Rút ngẫu nhiên từ Kho', 'Random Draw')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBulkModal(true)}
                    className="btn-secondary btn-sm"
                  >
                    {tr('Dán nhanh nhiều câu', 'Bulk Paste')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowExcelModal(true)}
                    className="btn-secondary btn-sm text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                  >
                    {tr('Import Excel / CSV', 'Import Excel / CSV')}
                  </button>
                </>
              )}

              {!isDraft && questions.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleSaveToBank([])}
                  disabled={savingToBankId === 'all'}
                  className="btn-secondary btn-sm text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                >
                  {savingToBankId === 'all' ? tr('Đang lưu...', 'Saving...') : tr('Lưu tất cả vào Kho', 'Save All to Bank')}
                </button>
              )}

              {questions.length > 0 && (
                <div className="relative" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setShowQuestionToolsMenu((prev) => !prev)}
                    className="btn-secondary btn-sm px-2.5"
                    aria-label={tr('Công cụ khác', 'More tools')}
                    title={tr('Công cụ khác', 'More tools')}
                  >
                    ⋯
                  </button>
                  {showQuestionToolsMenu && (
                    <div className="absolute right-0 mt-1.5 w-56 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl py-1.5 z-50 text-xs">
                      {isDraft && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowQuestionToolsMenu(false);
                            handleSaveToBank([]);
                          }}
                          disabled={savingToBankId === 'all'}
                          className="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-indigo-700 dark:text-indigo-300 font-medium"
                        >
                          {savingToBankId === 'all' ? tr('Đang lưu vào Kho...', 'Saving to Bank...') : tr('Lưu tất cả vào Kho câu hỏi', 'Save all to Question Bank')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setShowQuestionToolsMenu(false);
                          handleCopyQuestionsJSON();
                        }}
                        className="w-full text-left px-3.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium"
                      >
                        {tr('Sao chép dữ liệu JSON (nâng cao)', 'Copy JSON data (advanced)')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Inline Add Question Form placed at TOP so it's immediately visible */}
          {isDraft && showForm && (
            <div className="mb-4">
              <QuestionForm onSave={handleAddQuestion} onCancel={() => setShowForm(false)} saving={saving} />
            </div>
          )}

          <div className="mb-4 space-y-3">
            {questions.length === 0 && !showForm && (
              isDraft ? (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 sm:p-8 text-center space-y-5">
                  <div>
                    <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {tr('Đề thi chưa có câu hỏi nào — chọn 1 trong 3 cách để bắt đầu', 'No questions yet — choose 1 of 3 ways to start')}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {tr(
                        'Bạn cần thêm ít nhất 1 câu hỏi trước khi bấm "Xuất bản đề" cho sinh viên vào thi.',
                        'Add at least 1 question before clicking "Publish Exam" to open it for students.'
                      )}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-left max-w-3xl mx-auto">
                    <button
                      type="button"
                      onClick={() => setShowReuseModal(true)}
                      className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 p-4 hover:border-indigo-400 dark:hover:border-indigo-600 transition-all space-y-1.5"
                    >
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-600 text-white uppercase">
                        {tr('Nhanh nhất', 'Fastest')}
                      </span>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{tr('Lấy từ Kho / Đề cũ', 'From Bank / Past Exams')}</div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {tr('Tích chọn câu hỏi có sẵn trong Kho câu hỏi hoặc các đề thi trước đây.', 'Pick existing questions from your Question Bank or previous exams.')}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowForm(true)}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 hover:border-blue-400 dark:hover:border-blue-600 transition-all space-y-1.5"
                    >
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 uppercase">
                        {tr('Trực quan', 'Visual')}
                      </span>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{tr('Tự nhập từng câu', 'Enter Manually')}</div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {tr('Điền nội dung câu hỏi, 4 đáp án A–D và chọn đáp án đúng ngay trên màn hình.', 'Fill in the prompt, options A–D, and mark the correct answer inline.')}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBulkModal(true)}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 hover:border-slate-400 dark:hover:border-slate-500 transition-all space-y-1.5"
                    >
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 uppercase">
                        {tr('Hàng loạt', 'Bulk')}
                      </span>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{tr('Dán nhanh nhiều câu', 'Bulk Paste')}</div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {tr('Dán danh sách câu hỏi soạn sẵn từ Word/Text theo mẫu để nhập cùng lúc.', 'Paste a formatted list from Word/Text or JSON to import multiple at once.')}
                      </p>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-12 text-center">
                  <p className="text-slate-500">{tr('Đề thi chưa có câu hỏi nào.', 'This exam does not have any questions yet.')}</p>
                </div>
              )
            )}
            {questions.map((question, index) => (
              <QuestionCard
                key={question.id}
                q={question}
                index={index}
                isDraft={isDraft}
                onEdit={(q) => setEditingQuestion(q)}
                onDelete={handleDelete}
                onSaveToBank={(qId) => handleSaveToBank([qId])}
                savingToBank={savingToBankId === question.id}
              />
            ))}
          </div>
        </>
      )}

      {activeTab === 'scores' && (() => {
        const allResults = scoreData?.results || [];
        const completedResults = allResults.filter((r) => r.status === 'completed');
        const inProgressCount = allResults.length - completedResults.length;
        const statsObj = scoreData?.statistics || {};
        const totalStudents = statsObj.total_students ?? allResults.length;
        const avgScoreVal = completedResults.length > 0 && typeof statsObj.avg_score === 'number' ? statsObj.avg_score.toFixed(2) : '—';
        const maxScoreVal = completedResults.length > 0 && typeof statsObj.max_score === 'number' ? statsObj.max_score.toFixed(2) : '—';
        const minScoreVal = completedResults.length > 0 && typeof statsObj.min_score === 'number' ? statsObj.min_score.toFixed(2) : '—';

        const qScore = scoreSearch.trim().toLowerCase();
        const filteredResults = allResults.filter((r) => {
          if (scoreStatusFilter === 'completed' && r.status !== 'completed') return false;
          if (scoreStatusFilter === 'in_progress' && r.status === 'completed') return false;
          if (scoreStatusFilter === 'violated' && Number(r.violation_count || 0) <= 0) return false;
          if (qScore) {
            const matchName = (r.full_name || '').toLowerCase().includes(qScore);
            const matchEmail = (r.email || '').toLowerCase().includes(qScore);
            if (!matchName && !matchEmail) return false;
          }
          return true;
        });

        return (
          <div className="space-y-4">
            {/* Inline Summary Stats Strip */}
            {!scoreLoading && !scoreError && scoreData && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {tr('Lượt tham gia', 'Total Attempts')}
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {totalStudents}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {tr(`${completedResults.length} đã nộp`, `${completedResults.length} submitted`)}
                    {inProgressCount > 0 ? tr(` · ${inProgressCount} đang làm`, ` · ${inProgressCount} in progress`) : ''}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {tr('Điểm trung bình', 'Average Score')}
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                    {avgScoreVal}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {tr(`Thang tối đa ${totalExamPoints.toFixed(1)} điểm`, `Out of ${totalExamPoints.toFixed(1)} pts`)}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    {tr('Điểm cao nhất', 'Highest Score')}
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {maxScoreVal}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {tr('Trong các bài đã nộp', 'Among submitted attempts')}
                  </div>
                </div>
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    {tr('Điểm thấp nhất', 'Lowest Score')}
                  </div>
                  <div className="mt-1.5 text-2xl font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                    {minScoreVal}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {tr('Trong các bài đã nộp', 'Among submitted attempts')}
                  </div>
                </div>
              </div>
            )}

            <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr('Bảng điểm thi sinh viên', 'Student Scoreboard')}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tr(
                      'Xem chi tiết bài làm, hiệu chỉnh điểm số hoặc cho phép sinh viên thi lại nếu gặp sự cố.',
                      'Inspect student submissions, adjust scores, or reset attempts in case of technical issues.'
                    )}
                  </p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowReportPreview(true)}
                    disabled={allResults.length === 0}
                    className="btn-primary btn-sm"
                  >
                    {tr('Xem & Xuất biên bản A4', 'Preview & Export A4 Report')}
                  </button>
                  <button
                    onClick={handleExportXLSX}
                    disabled={exportingXLSX || allResults.length === 0}
                    className="btn-secondary btn-sm text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                  >
                    {exportingXLSX ? tr('Đang xuất .xlsx...', 'Exporting .xlsx...') : tr('Xuất Excel (.xlsx)', 'Export Excel (.xlsx)')}
                  </button>
                  <button
                    onClick={handleExportCSV}
                    disabled={exportingCSV || allResults.length === 0}
                    className="btn-secondary btn-sm"
                  >
                    {exportingCSV ? tr('Đang xuất CSV...', 'Exporting CSV...') : tr('Xuất bảng điểm (CSV)', 'Export CSV')}
                  </button>
                  <button
                    onClick={() => setShowAuditModal(true)}
                    className="btn-secondary btn-sm"
                  >
                    {tr('Nhật ký can thiệp', 'Audit Log')}
                  </button>
                  <button onClick={fetchScores} className="btn-secondary btn-sm">{tr('Làm mới', 'Refresh')}</button>
                </div>
              </div>

              {allResults.length > 0 && (
                <div className="mb-4 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[
                      { id: 'all', label: tr(`Tất cả (${allResults.length})`, `All (${allResults.length})`) },
                      { id: 'completed', label: tr(`Đã nộp (${completedResults.length})`, `Submitted (${completedResults.length})`) },
                      { id: 'in_progress', label: tr(`Đang làm (${inProgressCount})`, `In progress (${inProgressCount})`) },
                      {
                        id: 'violated',
                        label: tr(
                          `Có vi phạm (${allResults.filter((r) => Number(r.violation_count || 0) > 0).length})`,
                          `Violations (${allResults.filter((r) => Number(r.violation_count || 0) > 0).length})`
                        ),
                      },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setScoreStatusFilter(opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          scoreStatusFilter === opt.id
                            ? 'bg-[#0055B8] text-white shadow-sm'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-[#EBF5FF] hover:text-[#0055B8] dark:hover:bg-[#182F52]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative sm:w-64">
                    <svg
                      className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                    </svg>
                    <input
                      type="text"
                      value={scoreSearch}
                      onChange={(e) => setScoreSearch(e.target.value)}
                      placeholder={tr('Tìm theo tên hoặc email SV...', 'Search by student name or email...')}
                      className="input pl-8 py-1.5 text-xs"
                    />
                  </div>
                </div>
              )}

              {scoreLoading ? (
                <div className="flex justify-center py-10"><Spinner size="lg" /></div>
              ) : scoreError ? (
                <p role="alert" className="text-sm text-red-600">{scoreError}</p>
              ) : !allResults.length ? (
                <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {tr('Chưa có sinh viên nào tham gia làm bài thi này.', 'No students have attempted this exam yet.')}
                </p>
              ) : filteredResults.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {tr('Không tìm thấy sinh viên nào khớp bộ lọc hiện tại.', 'No students match the current filter.')}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 px-3 whitespace-nowrap">{tr('Thí sinh', 'Student')}</th>
                        <th className="py-2.5 px-2.5 text-center whitespace-nowrap">{tr('Điểm', 'Score')}</th>
                        <th className="py-2.5 px-2.5 text-center whitespace-nowrap">{tr('Trạng thái', 'Status')}</th>
                        <th className="py-2.5 px-2.5 text-center whitespace-nowrap">{tr('Vi phạm', 'Violations')}</th>
                        <th className="py-2.5 px-2.5 whitespace-nowrap">{tr('Nộp lúc', 'Submitted')}</th>
                        <th className="py-2.5 px-2.5 whitespace-nowrap">{tr('Ghi chú', 'Notes')}</th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">{tr('Thao tác', 'Actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredResults.map((result) => (
                        <tr key={result.attempt_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                          <td className="py-3 px-3 min-w-[155px]">
                            <p className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">{result.full_name}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">{result.email}</p>
                          </td>
                          <td className="py-3 px-2.5 text-center font-bold text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                            {result.status === 'completed' ? Number(result.score).toFixed(2) : '—'}
                          </td>
                          <td className="py-3 px-2.5 text-center whitespace-nowrap">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${
                              result.status === 'completed'
                                ? 'bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50'
                                : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                            }`}>
                              {result.status === 'completed' ? tr('Đã nộp', 'Submitted') : tr('Đang làm', 'In progress')}
                            </span>
                          </td>
                          <td className="py-3 px-2.5 text-center whitespace-nowrap">
                            {result.violation_count >= 3 ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 whitespace-nowrap">
                                {tr(`${result.violation_count} (Đình chỉ)`, `${result.violation_count} (Suspended)`)}
                              </span>
                            ) : result.violation_count > 0 ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap">
                                {result.violation_count}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-xs">0</span>
                            )}
                          </td>
                          <td className="py-3 px-2.5 text-slate-500 dark:text-slate-400 text-xs tabular-nums whitespace-nowrap">
                            {result.submitted_at ? new Date(result.submitted_at).toLocaleString(locale) : '—'}
                          </td>
                          <td className="py-3 px-2.5 text-xs text-slate-500 dark:text-slate-400 max-w-[140px] truncate" title={result.teacher_note || ''}>
                            {result.teacher_note || '—'}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => setViewingAttemptId(result.attempt_id)}
                                className="btn-secondary btn-sm text-xs py-1 px-2 text-[#0055B8] dark:text-[#56C8FF]"
                              >
                                {tr('Xem bài', 'View')}
                              </button>
                              {result.status === 'completed' && (
                                <button
                                  onClick={() => setEditingAttempt(result)}
                                  className="btn-secondary btn-sm text-xs py-1 px-2"
                                >
                                  {tr('Sửa điểm', 'Edit Score')}
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setResetError('');
                                  setResettingAttempt(result);
                                }}
                                disabled={isEnded}
                                title={
                                  isEnded
                                    ? tr('Kỳ thi đã kết thúc, không thể xóa lượt thi', 'Exam has ended; attempts cannot be reset')
                                    : tr('Xóa lượt thi để cho sinh viên thi lại', 'Reset attempt so the student can retake the exam')
                                }
                                className="btn-danger-outline btn-sm text-xs py-1 px-2 disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                {tr('Cho thi lại', 'Reset')}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Score Distribution Histogram & Item Analysis */}
            {!scoreLoading && !scoreError && (scoreData?.question_analytics?.length > 0 || completedResults.length > 0) && (
              <QuestionAnalyticsPanel
                analytics={scoreData?.question_analytics || []}
                completedCount={completedResults.length}
                completedResults={completedResults}
                totalPoints={totalExamPoints}
              />
            )}
          </div>
        );
      })()}

      {activeTab === 'live' && !isDraft && (
        <LiveProctoringPanel
          examId={id}
          onInspectAttempt={(attemptId) => setViewingAttemptId(attemptId)}
          showToast={showToast}
          onMutated={() => {
            fetchScores();
          }}
        />
      )}

      {activeTab === 'short_answers' && !isDraft && (
        <ShortAnswerGradingPanel
          examId={id}
          showToast={showToast}
          onMutated={() => {
            fetchScores();
            fetchData();
          }}
        />
      )}

      {activeTab === 'appeals' && <ExamAppealsTab examId={id} />}

      {/* Modal: Clone / Reuse Exam */}
      {showCloneExamModal && (
        <CreateExamModal
          initialSourceExam={exam}
          classes={classes}
          onClose={() => setShowCloneExamModal(false)}
          onCreated={(cloned) => {
            setShowCloneExamModal(false);
            navigate(`/teacher/exams/${cloned.id}?tab=questions`);
          }}
        />
      )}

      {/* Modal: Publish Confirmation */}
      {showPublishModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr('Xác nhận xuất bản đề thi', 'Confirm Publish Exam')}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {tr('Kiểm tra nhanh thông tin trước khi mở đề cho sinh viên:', 'Review the summary before publishing this exam for students:')}
            </p>
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Tên đề:', 'Title:')}</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">{exam.title}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Mã đề:', 'Code:')}</span>
                <code className="font-mono font-bold text-indigo-700 dark:text-indigo-300">{exam.exam_code}</code>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Số câu / Tổng điểm:', 'Questions / Total Points:')}</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {tr(
                    `${questions.length} câu (${totalExamPoints.toFixed(1)} điểm)`,
                    `${questions.length} Qs (${totalExamPoints.toFixed(1)} pts)`
                  )}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Đối tượng:', 'Audience:')}</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {assignedClass ? `${assignedClass.name} (${assignedClass.code})` : tr('Công khai tất cả sinh viên', 'Public for all students')}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Thời lượng:', 'Duration:')}</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{tr(`${exam.duration} phút`, `${exam.duration} min`)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">{tr('Khung giờ mở:', 'Open Window:')}</span>
                <span className="text-slate-800 dark:text-slate-200 text-right">
                  {new Date(exam.start_time).toLocaleString(locale)} &rarr; {new Date(exam.end_time).toLocaleString(locale)}
                </span>
              </div>
            </div>
            <p className="text-xs text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded p-2.5">
              {tr(
                'Tự động lưu Kho: Toàn bộ câu hỏi mới trong đề này sẽ tự động được lưu vào Kho câu hỏi cá nhân ngay khi xuất bản để tái sử dụng cho các kỳ thi sau.',
                'Auto-save to Bank: All new questions in this exam will automatically be saved to your personal Question Bank when published.'
              )}
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded p-2.5">
              {tr(
                'Lưu ý: Sau khi xuất bản, câu hỏi sẽ được khóa cố định để đảm bảo công bằng. Nếu sau này muốn sửa đổi cho ca khác, bạn chỉ cần bấm "Dùng lại đề này".',
                'Note: Once published, questions are locked to ensure fairness. To make edits for another session later, simply click "Reuse Exam".'
              )}
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowPublishModal(false)}
                disabled={publishing}
                className="btn-secondary"
              >
                {tr('Để sau', 'Not Now')}
              </button>
              <button
                type="button"
                onClick={handlePublish}
                disabled={publishing}
                className="btn-primary"
              >
                {publishing ? <Spinner size="sm" /> : null} {tr('Xác nhận xuất bản', 'Confirm Publish')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Exam */}
      {showEditExamModal && (
        <EditExamModal
          exam={exam}
          classes={classes}
          onClose={() => setShowEditExamModal(false)}
          onUpdated={(updated) => {
            setShowEditExamModal(false);
            setExam(updated);
            showToast(tr('Đã cập nhật thông tin đề thi', 'Exam details updated'));
          }}
          onRequestClone={() => {
            setShowEditExamModal(false);
            setShowCloneExamModal(true);
          }}
        />
      )}

      {/* Modal: Delete Exam */}
      {showDeleteExamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-lg font-bold text-red-600">{tr('Xác nhận xóa đề thi', 'Confirm Delete Exam')}</h3>
            <p className="text-sm text-slate-600">
              {isEn ? (
                <>
                  Are you sure you want to permanently delete exam{' '}
                  <span className="font-semibold text-slate-900">{exam.title}</span> (Code: {exam.exam_code})?
                </>
              ) : (
                <>
                  Bạn có chắc chắn muốn xóa vĩnh viễn đề thi{' '}
                  <span className="font-semibold text-slate-900">{exam.title}</span> (Mã: {exam.exam_code})?
                </>
              )}
            </p>
            <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded border border-red-200">
              {tr(
                'Cảnh báo: Hành động này sẽ xóa toàn bộ câu hỏi, kết quả làm bài và đơn phúc khảo của đề thi này.',
                'Warning: This will permanently delete all questions, attempt results, and grade appeals for this exam.'
              )}
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDeleteExamModal(false)}
                disabled={deleteExamLoading}
                className="btn-secondary"
              >
                {tr('Hủy bỏ', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleDeleteExam}
                disabled={deleteExamLoading}
                className="btn-danger"
              >
                {deleteExamLoading ? tr('Đang xóa...', 'Deleting...') : tr('Xóa vĩnh viễn', 'Delete Permanently')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Question */}
      {editingQuestion && (
        <EditQuestionModal
          question={editingQuestion}
          onSave={handleUpdateQuestion}
          onCancel={() => setEditingQuestion(null)}
          saving={editingQuestionSaving}
        />
      )}

      {/* Modal: Bulk Import Questions with Live Preview */}
      {showBulkModal && (
        <BulkQuestionImportModal
          title={tr('Dán nhanh nhiều câu hỏi vào đề thi', 'Bulk Paste Questions into Exam')}
          submitLabel={tr('Thêm vào đề', 'Add to Exam')}
          onImport={handleBulkImport}
          onClose={() => setShowBulkModal(false)}
          importing={bulkImporting}
        />
      )}

      {/* Modal: Add Reading Passage Cluster */}
      {showPassageModal && (
        <PassageClusterModal
          onImport={handleBulkImport}
          onClose={() => setShowPassageModal(false)}
          importing={bulkImporting}
        />
      )}

      {/* Modal: Random Draw from Question Bank */}
      {showRandomDrawModal && (
        <RandomDrawModal
          examId={id}
          onClose={() => setShowRandomDrawModal(false)}
          onDrawn={(addedQuestions, shortageText) => {
            setQuestions((prev) => [...prev, ...addedQuestions]);
            setShowRandomDrawModal(false);
            showToast(
              tr(
                `Đã rút ngẫu nhiên ${addedQuestions.length} câu hỏi từ Kho vào đề${shortageText}.`,
                `Randomly drew ${addedQuestions.length} question(s) from Bank${shortageText}.`
              )
            );
          }}
        />
      )}

      {/* Drawer: Reuse Questions from Bank or Other Exams */}
      {showReuseModal && (
        <ReuseQuestionsModal
          examId={id}
          existingPrompts={questions.map((q) => q.prompt)}
          onClose={() => setShowReuseModal(false)}
          onCopied={(copiedList, opts) => {
            setQuestions((prev) => [...prev, ...copiedList]);
            if (!opts?.keepOpen) {
              setShowReuseModal(false);
            }
            showToast(tr(`Đã thêm ${copiedList.length} câu hỏi vào đề thi.`, `Added ${copiedList.length} question(s) to the exam.`));
          }}
        />
      )}

      {/* Modal: View Student Attempt Detail */}
      {viewingAttemptId && (
        <TeacherAttemptDetailModal
          attemptId={viewingAttemptId}
          onClose={() => setViewingAttemptId(null)}
        />
      )}

      {/* Modal: Edit Score */}
      {editingAttempt && (
        <EditScoreModal
          attempt={editingAttempt}
          maxPoints={totalExamPoints}
          onClose={() => setEditingAttempt(null)}
          onUpdated={() => {
            showToast(tr('Đã cập nhật điểm thi thành công', 'Score updated successfully'));
            fetchScores();
          }}
        />
      )}

      {/* Modal: Reset Attempt */}
      {resettingAttempt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-md w-full p-6 space-y-4 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h3 className="text-base font-bold text-red-600">{tr('Xác nhận cho thi lại (Xóa lượt thi)', 'Confirm Attempt Reset')}</h3>
            <p className="text-sm text-slate-600">
              {isEn ? (
                <>
                  Are you sure you want to delete all answers and results for{' '}
                  <span className="font-semibold text-slate-900">{resettingAttempt.full_name}</span>?
                </>
              ) : (
                <>
                  Bạn có chắc chắn muốn xóa toàn bộ câu trả lời và kết quả lượt thi của thí sinh{' '}
                  <span className="font-semibold text-slate-900">{resettingAttempt.full_name}</span>?
                </>
              )}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded border border-slate-200 dark:border-slate-700">
              {tr(
                'Sau khi xóa, sinh viên sẽ được làm lại bài thi từ đầu như một lượt thi hoàn toàn mới.',
                'After resetting, the student can retake the exam from scratch as a fresh attempt.'
              )}
            </p>
            {resetError && (
              <div className="rounded bg-red-50 dark:bg-rose-950/40 p-3 text-xs text-red-700 dark:text-rose-300 border border-red-200 dark:border-rose-800">
                {resetError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setResettingAttempt(null)}
                disabled={resetLoading}
                className="btn-secondary"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleResetAttempt}
                disabled={resetLoading}
                className="btn-danger"
              >
                {resetLoading ? tr('Đang xử lý...', 'Processing...') : tr('Xác nhận xóa lượt thi', 'Confirm Reset')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Audit Log */}
      {showAuditModal && (
        <AuditLogModal onClose={() => setShowAuditModal(false)} />
      )}

      {/* Modal: A4 Report Preview & Word/PDF Export */}
      <ReportPreviewModal
        isOpen={showReportPreview}
        onClose={() => setShowReportPreview(false)}
        title={tr(
          `Biên bản tổng hợp kết quả thi · ${exam?.exam_code || ''}`,
          `Exam Score Sheet · ${exam?.exam_code || ''}`
        )}
        filenameBase={`bien-ban-diem-${exam?.exam_code || exam?.id || 'exam'}`}
        landscape
        initialDepartment={user?.department || ''}
        buildHtml={({ department, proctorName, note }) =>
          buildExamScoreReportHtml({
            exam,
            results: scoreData?.results || [],
            totalPoints: totalExamPoints,
            questionCount: questions.length,
            classNameLabel: assignedClass ? `${assignedClass.name} (${assignedClass.code})` : '',
            teacherName: user?.full_name || '',
            department,
            proctorName,
            note,
            lang,
          })
        }
        onDownloadSuccess={(savedFile) =>
          showToast(
            tr(`Đã lưu biên bản về máy: ${savedFile}`, `Saved report to disk: ${savedFile}`),
            'success'
          )
        }
      />

      {showPaperExportModal && (
        <PaperExamExportModal
          exam={exam}
          questions={questions}
          classNameLabel={assignedClass ? `${assignedClass.name} (${assignedClass.code})` : ''}
          semesterLabel={assignedClass?.semester_name || ''}
          teacherName={user?.full_name || ''}
          initialDepartment={user?.department || ''}
          onClose={() => setShowPaperExportModal(false)}
        />
      )}

      <ExcelImportModal
        isOpen={showExcelModal}
        onClose={() => setShowExcelModal(false)}
        mode="exam_questions"
        targetId={id}
        title={tr(`Import câu hỏi vào đề ${exam?.exam_code || ''}`, `Import Questions to Exam ${exam?.exam_code || ''}`)}
        onImported={() => fetchData()}
      />
    </div>
  );
}
