import { useState } from 'react';
import { useLanguage } from '../contexts/useLanguage';
import {
  getDifficultyOptions,
  getQuestionTypeOptions,
  getVisibleOptionLabels,
  isOptionSelected,
  toggleChoiceValue,
} from '../utils/questionParser';
import Spinner from './Spinner';

function makeEmptySubQuestion() {
  return {
    question_type: 'single',
    difficulty: 'medium',
    prompt: '',
    option_a: '',
    option_b: '',
    option_c: '',
    option_d: '',
    correct_option: 'A',
    explanation: '',
    points: 1,
  };
}

export default function PassageClusterModal({ onImport, onClose, importing = false }) {
  const { lang, tr } = useLanguage();
  const questionTypeOptions = getQuestionTypeOptions(lang);
  const difficultyOptions = getDifficultyOptions(lang);

  const [groupKey, setGroupKey] = useState(
    () => `PASSAGE-${Math.floor(1000 + Math.random() * 9000)}`
  );
  const [passageText, setPassageText] = useState('');
  const [subQuestions, setSubQuestions] = useState(() => [
    makeEmptySubQuestion(),
    makeEmptySubQuestion(),
  ]);
  const [error, setError] = useState('');

  const updateSub = (idx, patch) => {
    setSubQuestions((prev) =>
      prev.map((q, i) => (i === idx ? { ...q, ...patch } : q))
    );
  };

  const handleTypeChange = (idx, nextType) => {
    setSubQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== idx) return q;
        const next = { ...q, question_type: nextType };
        if (nextType === 'short_answer') {
          next.option_a = '';
          next.option_b = '';
          next.option_c = '';
          next.option_d = '';
          if (/^[A-D](?:,[A-D])*$/i.test(String(q.correct_option || '').trim())) {
            next.correct_option = '';
          }
        } else if (nextType === 'true_false') {
          if (!q.option_a.trim()) next.option_a = tr('Đúng', 'True');
          if (!q.option_b.trim()) next.option_b = tr('Sai', 'False');
          next.option_c = '';
          next.option_d = '';
          const first = q.correct_option?.split(',')[0]?.trim();
          next.correct_option = first === 'B' ? 'B' : 'A';
        } else {
          const first = q.correct_option?.split(',')[0]?.trim();
          next.correct_option = ['A', 'B', 'C', 'D'].includes(first) ? first : 'A';
        }
        return next;
      })
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const gKey = groupKey.trim();
    const pText = passageText.trim();
    if (!gKey || !pText) {
      setError(
        tr(
          'Vui lòng nhập Mã nhóm và Nội dung đoạn văn chung cho chùm câu hỏi.',
          'Please enter both a Group Key and the shared Passage Text.'
        )
      );
      return;
    }
    const payload = subQuestions.map((q) => ({
      ...q,
      group_key: gKey,
      passage_text: pText,
      prompt: q.prompt.trim(),
      correct_option: q.correct_option.trim(),
      explanation: q.explanation.trim(),
      points: parseFloat(q.points) || 1,
    }));
    setError('');
    await onImport(payload);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur z-10">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {tr('Soạn Bài đọc hiểu / Chùm câu hỏi chung ngữ cảnh', 'Add Reading Passage / Clustered Questions')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {tr(
                'Các câu hỏi cùng Mã nhóm luôn đi liền nhau theo đúng thứ tự ngay cả khi bật xáo trộn đề.',
                'Questions with the same Group Key stay clustered in order even when question shuffling is enabled.'
              )}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/50 dark:bg-indigo-950/30">
            <div>
              <label className="label text-xs">{tr('Mã nhóm bài đọc *', 'Passage Group Key *')}</label>
              <input
                value={groupKey}
                onChange={(e) => setGroupKey(e.target.value)}
                className="input font-mono text-xs"
                maxLength={64}
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label text-xs">{tr('Đoạn văn / Case Study chung *', 'Shared Passage / Case Study *')}</label>
              <textarea
                value={passageText}
                onChange={(e) => setPassageText(e.target.value)}
                rows={4}
                className="input text-xs resize-y"
                placeholder={tr('Nhập đoạn văn đọc hiểu, đề bài tình huống hoặc đoạn mã nguồn chung...', 'Enter shared reading passage, case study, or code snippet...')}
                required
              />
            </div>
          </div>

          <div className="space-y-4">
            {subQuestions.map((sq, idx) => {
              const visibleOpts = getVisibleOptionLabels(sq.question_type);
              const isShort = sq.question_type === 'short_answer';
              return (
                <div key={idx} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/60 dark:bg-slate-800/30">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300">
                      {tr(`Câu con #${idx + 1}`, `Sub-question #${idx + 1}`)}
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <select
                        value={sq.difficulty}
                        onChange={(e) => updateSub(idx, { difficulty: e.target.value })}
                        className="input text-xs py-1 w-28"
                      >
                        {difficultyOptions.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                      <select
                        value={sq.question_type}
                        onChange={(e) => handleTypeChange(idx, e.target.value)}
                        className="input text-xs py-1 w-44"
                      >
                        {questionTypeOptions.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        value={sq.points}
                        onChange={(e) => updateSub(idx, { points: e.target.value })}
                        className="input text-xs py-1 w-20"
                        title={tr('Điểm', 'Points')}
                      />
                      {subQuestions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setSubQuestions((p) => p.filter((_, i) => i !== idx))}
                          className="text-xs text-rose-600 hover:underline font-medium"
                        >
                          {tr('Xóa', 'Remove')}
                        </button>
                      )}
                    </div>
                  </div>

                  <textarea
                    value={sq.prompt}
                    onChange={(e) => updateSub(idx, { prompt: e.target.value })}
                    rows={2}
                    className="input text-xs resize-none"
                    placeholder={tr(`Nội dung câu hỏi #${idx + 1}...`, `Question #${idx + 1} prompt...`)}
                    required
                  />

                  {isShort ? (
                    <input
                      value={sq.correct_option}
                      onChange={(e) => updateSub(idx, { correct_option: e.target.value })}
                      className="input text-xs font-mono"
                      maxLength={500}
                      placeholder={tr('Đáp án chấp nhận (dùng | để tách nhiều đáp án)...', 'Accepted answers (separate with |)...')}
                      required
                    />
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {visibleOpts.map((opt) => {
                          const key = `option_${opt.toLowerCase()}`;
                          return (
                            <input
                              key={opt}
                              value={sq[key]}
                              onChange={(e) => updateSub(idx, { [key]: e.target.value })}
                              className="input text-xs"
                              placeholder={`${opt}. ...`}
                              required
                            />
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                          {tr('Đáp án đúng:', 'Correct:')}
                        </span>
                        {visibleOpts.map((opt) => {
                          const selected = isOptionSelected(sq.correct_option, opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                updateSub(idx, {
                                  correct_option: toggleChoiceValue(sq.correct_option, opt, sq.question_type) || opt,
                                })
                              }
                              className={`px-2.5 py-1 rounded text-xs font-bold border ${
                                selected
                                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {subQuestions.length < 6 && (
            <button
              type="button"
              onClick={() => setSubQuestions((p) => [...p, makeEmptySubQuestion()])}
              className="btn-secondary btn-sm w-full"
            >
              {tr('+ Thêm câu con vào bài đọc hiểu', '+ Add another sub-question')}
            </button>
          )}

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={onClose} className="btn-secondary">
              {tr('Hủy', 'Cancel')}
            </button>
            <button type="submit" disabled={importing} className="btn-primary">
              {importing ? <Spinner size="sm" /> : null}{' '}
              {tr(`Thêm ${subQuestions.length} câu bài đọc`, `Add ${subQuestions.length} passage questions`)}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
