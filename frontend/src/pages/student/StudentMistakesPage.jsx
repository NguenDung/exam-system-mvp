import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { studentAPI } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import Spinner from '../../components/Spinner';
import RichQuestionText from '../../components/RichQuestionText';
import QuestionMediaView from '../../components/QuestionMediaView';
import { PageBannerHeader } from '../../components/CmcBrand';
import {
  getQuestionTypeMeta,
  getVisibleOptionLabels,
  isOptionSelected,
  normalizeQuestionType,
  parseShortAnswerCandidates,
  toggleChoiceValue,
} from '../../utils/questionParser';

function checkPracticeAnswer(mistake, answerValue) {
  const qType = normalizeQuestionType(mistake.question_type);
  const raw = String(answerValue || '').trim();
  if (!raw) return false;
  if (qType === 'short_answer') {
    const norm = raw.replace(/\s+/g, ' ').toLowerCase();
    const accepted = parseShortAnswerCandidates(mistake.correct_option).map((s) =>
      s.replace(/\s+/g, ' ').toLowerCase()
    );
    return accepted.includes(norm);
  }
  const normalizeTokens = (str) =>
    String(str || '')
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .sort()
      .join(',');
  return normalizeTokens(raw) === normalizeTokens(mistake.correct_option);
}

export default function StudentMistakesPage() {
  const { lang, locale, tr } = useLanguage();
  const [mistakes, setMistakes] = useState([]);
  const [exams, setExams] = useState([]);
  const [summary, setSummary] = useState({ total_mistakes: 0, unique_exams: 0, by_type: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters
  const [examFilter, setExamFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');

  // Interactive Practice Quiz Mode state
  const [practiceDeck, setPracticeDeck] = useState(null); // array of mistakes when practicing
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [currentAnswer, setCurrentAnswer] = useState('');
  const [checkedState, setCheckedState] = useState(null); // { isCorrect: bool }
  const [masteredIds, setMasteredIds] = useState(() => new Set());
  const [sessionRight, setSessionRight] = useState(0);

  const loadMistakes = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const params = {};
      if (examFilter) params.exam_id = examFilter;
      if (typeFilter) params.question_type = typeFilter;
      const { data } = await studentAPI.getMistakes(params);
      setMistakes(data.mistakes || []);
      setExams(data.exams || []);
      setSummary(data.summary || { total_mistakes: 0, unique_exams: 0, by_type: {} });
      if (silent) setError('');
    } catch (err) {
      if (!silent) {
        setError(
          err.response?.data?.error ||
            tr('Không thể tải Sổ tay câu sai.', 'Unable to load Mistake Notebook.')
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [examFilter, typeFilter, tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadMistakes();
    });
    return () => {
      active = false;
    };
  }, [loadMistakes]);

  useLiveRefresh(() => loadMistakes({ silent: true }), { enabled: !practiceDeck });

  const visibleMistakes = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q) return mistakes;
    return mistakes.filter(
      (m) =>
        String(m.prompt || '').toLowerCase().includes(q) ||
        String(m.exam_title || '').toLowerCase().includes(q) ||
        String(m.exam_code || '').toLowerCase().includes(q) ||
        String(m.explanation || '').toLowerCase().includes(q)
    );
  }, [mistakes, searchInput]);

  const startPractice = (deckItems) => {
    if (!deckItems || deckItems.length === 0) return;
    // Shuffle a fresh copy for active recall
    const shuffled = [...deckItems];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    setPracticeDeck(shuffled);
    setPracticeIdx(0);
    setCurrentAnswer('');
    setCheckedState(null);
    setSessionRight(0);
  };

  const exitPractice = () => {
    setPracticeDeck(null);
    setPracticeIdx(0);
    setCurrentAnswer('');
    setCheckedState(null);
  };

  const handleCheckPractice = () => {
    if (!practiceDeck || !practiceDeck[practiceIdx]) return;
    const item = practiceDeck[practiceIdx];
    const isCorrect = checkPracticeAnswer(item, currentAnswer);
    setCheckedState({ isCorrect });
    if (isCorrect) {
      setSessionRight((prev) => prev + 1);
      setMasteredIds((prev) => {
        const next = new Set(prev);
        next.add(item.question_id);
        return next;
      });
    }
  };

  const handleNextPractice = () => {
    if (!practiceDeck) return;
    setPracticeIdx((prev) => prev + 1);
    setCurrentAnswer('');
    setCheckedState(null);
  };

  // Render Interactive Practice Quiz Runner
  if (practiceDeck) {
    const isFinished = practiceIdx >= practiceDeck.length;
    const activeItem = !isFinished ? practiceDeck[practiceIdx] : null;
    const qType = activeItem ? normalizeQuestionType(activeItem.question_type) : 'single';
    const visibleOpts = activeItem ? getVisibleOptionLabels(qType) : [];

    return (
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <button
            type="button"
            onClick={exitPractice}
            className="text-xs font-semibold text-[#0055B8] dark:text-[#56C8FF] hover:underline"
          >
            &larr; {tr('Quay lại Sổ tay câu sai', 'Back to Mistake Notebook')}
          </button>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
            {tr('Chế độ Ôn tập nhanh · Không tính điểm GPA', 'Quick Practice · No GPA Impact')}
          </span>
        </div>

        {isFinished ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4 shadow-sm">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-2xl font-bold">
              ✓
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
              {tr('Hoàn thành phiên ôn tập!', 'Practice Session Complete!')}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {tr(
                `Bạn đã trả lời đúng ${sessionRight} / ${practiceDeck.length} câu hỏi trong lượt ôn này (${Math.round((sessionRight / practiceDeck.length) * 100)}%).`,
                `You answered ${sessionRight} / ${practiceDeck.length} questions correctly (${Math.round((sessionRight / practiceDeck.length) * 100)}%).`
              )}
            </p>
            <div className="flex items-center justify-center gap-2.5 pt-2 flex-wrap">
              <button type="button" onClick={() => startPractice(practiceDeck)} className="btn-primary btn-sm">
                {tr('Ôn lại bộ câu này', 'Practice Again')}
              </button>
              <button type="button" onClick={exitPractice} className="btn-secondary btn-sm">
                {tr('Về Sổ tay câu sai', 'Return to Notebook')}
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5">
            {/* Progress Header */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">
                  {tr(`Câu ${practiceIdx + 1} / ${practiceDeck.length}`, `Question ${practiceIdx + 1} of ${practiceDeck.length}`)}
                </span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                  {tr(`Đúng: ${sessionRight}`, `Correct: ${sessionRight}`)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#0055B8] to-[#009FE3] transition-all duration-300"
                  style={{ width: `${((practiceIdx + 1) / practiceDeck.length) * 100}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className="px-2 py-0.5 rounded bg-[#EBF5FF] dark:bg-[#13284A] text-[#0055B8] dark:text-[#7CC9FF] font-mono font-bold">
                {activeItem.exam_code}
              </span>
              <span className="text-slate-500 dark:text-slate-400 truncate">{activeItem.exam_title}</span>
              <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${getQuestionTypeMeta(qType, lang).cls}`}>
                {getQuestionTypeMeta(qType, lang).label}
              </span>
            </div>

            {activeItem.passage_text && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/50 dark:bg-indigo-950/30 p-3.5 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                <RichQuestionText text={activeItem.passage_text} />
              </div>
            )}

            <div className="text-base font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
              <RichQuestionText text={activeItem.prompt} />
            </div>

            {activeItem.media_url && (
              <QuestionMediaView mediaUrl={activeItem.media_url} mediaType={activeItem.media_type} />
            )}

            {qType === 'short_answer' ? (
              <div>
                <label className="label text-xs">{tr('Nhập đáp án của bạn:', 'Type your answer:')}</label>
                <input
                  type="text"
                  value={currentAnswer}
                  disabled={Boolean(checkedState)}
                  onChange={(e) => setCurrentAnswer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !checkedState && currentAnswer.trim()) {
                      handleCheckPractice();
                    }
                  }}
                  placeholder={tr('Gõ câu trả lời ngắn rồi bấm Kiểm tra...', 'Enter short answer then click Check...')}
                  className="input font-mono text-sm"
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleOpts.map((opt) => {
                  const text = activeItem[`option_${opt.toLowerCase()}`];
                  const selected = isOptionSelected(currentAnswer, opt);
                  const isCorrectOpt = isOptionSelected(activeItem.correct_option, opt);
                  let cardCls =
                    'border-slate-200 dark:border-slate-700 hover:border-[#009FE3] bg-white dark:bg-slate-900';
                  if (checkedState) {
                    if (isCorrectOpt) {
                      cardCls = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40';
                    } else if (selected && !isCorrectOpt) {
                      cardCls = 'border-rose-500 bg-rose-50 dark:bg-rose-950/40';
                    }
                  } else if (selected) {
                    cardCls = 'border-[#0055B8] bg-[#EBF5FF] dark:bg-[#102A4F] ring-1 ring-[#009FE3]/40';
                  }

                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={Boolean(checkedState)}
                      onClick={() => {
                        setCurrentAnswer((prev) => toggleChoiceValue(prev, opt, qType));
                      }}
                      className={`w-full text-left px-4 py-3 rounded-xl border transition-all flex items-start gap-3 ${cardCls}`}
                    >
                      <span
                        className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-extrabold flex-shrink-0 ${
                          selected
                            ? 'bg-[#0055B8] text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {opt}
                      </span>
                      <span className="text-sm text-slate-800 dark:text-slate-100 min-w-0 flex-1">
                        <RichQuestionText text={text} />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {checkedState && (
              <div
                className={`rounded-xl border p-4 text-xs space-y-1.5 ${
                  checkedState.isCorrect
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                    : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
                }`}
              >
                <div className="font-extrabold text-sm">
                  {checkedState.isCorrect
                    ? tr('✓ Chính xác! Bạn đã nắm chắc câu này.', '✓ Correct! You nailed this one.')
                    : tr(
                        `✗ Chưa đúng — Đáp án đúng là: ${activeItem.correct_option}`,
                        `✗ Not quite — Correct answer: ${activeItem.correct_option}`
                      )}
                </div>
                {activeItem.explanation && (
                  <p className="leading-relaxed opacity-90">
                    <strong>{tr('Giải thích:', 'Explanation:')}</strong> {activeItem.explanation}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
              <span className="text-[11px] text-slate-400">
                {tr(`Lần thi trước bạn chọn: ${activeItem.chosen_option || 'Bỏ trống'}`, `Previously answered: ${activeItem.chosen_option || 'Blank'}`)}
              </span>
              {!checkedState ? (
                <button
                  type="button"
                  disabled={!currentAnswer.trim()}
                  onClick={handleCheckPractice}
                  className="btn-primary btn-sm disabled:opacity-40"
                >
                  {tr('Kiểm tra đáp án', 'Check Answer')}
                </button>
              ) : (
                <button type="button" onClick={handleNextPractice} className="btn-primary btn-sm">
                  {practiceIdx + 1 >= practiceDeck.length
                    ? tr('Xem tổng kết →', 'Finish Session →')
                    : tr('Câu tiếp theo →', 'Next Question →')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageBannerHeader
        eyebrow={tr('CMC UNIVERSITY · ÔN TẬP THÔNG MINH', 'CMC UNIVERSITY · SMART REVIEW')}
        title={tr('Sổ tay câu từng làm sai', 'Mistake Notebook')}
        description={tr(
          'Tự động tổng hợp các câu hỏi bạn từng trả lời chưa chính xác từ những bài thi đã công bố đáp án để xem giải thích và ôn luyện lại không giới hạn.',
          'Automatically collects missed questions from published exams & practice runs so you can review explanations and drill weak spots.'
        )}
        actions={
          visibleMistakes.length > 0 && (
            <button
              type="button"
              onClick={() => startPractice(visibleMistakes)}
              className="btn-primary btn-sm whitespace-nowrap"
            >
              {tr(`▶ Ôn tập nhanh (${visibleMistakes.length} câu)`, `▶ Quick Practice (${visibleMistakes.length} Qs)`)}
            </button>
          )
        }
      />

      {/* Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            {tr('Câu cần ôn lại', 'Questions to Review')}
          </div>
          <div className="mt-1 text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {summary.total_mistakes}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr('Tự ẩn khi bạn làm đúng ở lần thi lại', 'Auto-clears once mastered on retry')}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0055B8] dark:text-[#56C8FF]">
            {tr('Số đề thi liên quan', 'Exams Covered')}
          </div>
          <div className="mt-1 text-3xl font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {summary.unique_exams}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr('Chỉ tính đề luyện tập & đề đã hết giờ', 'Practice & closed official exams only')}
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            {tr('Đã ôn thuộc phiên này', 'Mastered This Session')}
          </div>
          <div className="mt-1 text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {masteredIds.size}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr('Bấm "Ôn tập nhanh" để kiểm tra lại trí nhớ', 'Click "Quick Practice" to drill recall')}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm flex flex-col sm:flex-row gap-3">
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={tr('Tìm theo nội dung câu hỏi, mã đề hoặc giải thích...', 'Search prompt, exam code, or explanation...')}
          className="input flex-1 text-sm"
        />
        <select
          value={examFilter}
          onChange={(e) => setExamFilter(e.target.value)}
          className="input sm:w-56 text-sm"
        >
          <option value="">{tr('Tất cả đề thi', 'All exams')}</option>
          {exams.map((ex) => (
            <option key={ex.exam_id} value={ex.exam_id}>
              {ex.exam_code} — {ex.exam_title} ({ex.mistake_count})
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="input sm:w-44 text-sm"
        >
          <option value="">{tr('Mọi dạng câu', 'All types')}</option>
          <option value="single">{tr('1 đáp án', 'Single choice')}</option>
          <option value="multiple">{tr('Nhiều đáp án', 'Multi-select')}</option>
          <option value="true_false">{tr('Đúng / Sai', 'True / False')}</option>
          <option value="short_answer">{tr('Trả lời ngắn', 'Short answer')}</option>
        </select>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <Spinner size="lg" />
        </div>
      ) : visibleMistakes.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-12 text-center space-y-2">
          <p className="text-base font-bold text-slate-700 dark:text-slate-200">
            {summary.total_mistakes === 0
              ? tr('Tuyệt vời! Bạn chưa có câu hỏi nào cần ôn lại.', 'Awesome! You have no missed questions to review.')
              : tr('Không có câu sai nào khớp bộ lọc hiện tại.', 'No missed questions match your current filter.')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tr(
              'Các câu làm sai từ bài thi luyện tập hoặc bài thi chính thức đã kết thúc sẽ tự động xuất hiện tại đây.',
              'Missed items from practice exams or ended official exams automatically appear here.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleMistakes.map((m, idx) => {
            const qType = normalizeQuestionType(m.question_type);
            const typeMeta = getQuestionTypeMeta(qType, lang);
            const visibleOpts = getVisibleOptionLabels(qType);
            const isMastered = masteredIds.has(m.question_id);

            return (
              <article
                key={m.question_id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <span className="font-mono font-bold text-slate-400">#{idx + 1}</span>
                    <span className="px-2 py-0.5 rounded bg-[#EBF5FF] dark:bg-[#13284A] text-[#0055B8] dark:text-[#7CC9FF] font-mono font-bold">
                      {m.exam_code}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${typeMeta.cls}`}>
                      {typeMeta.label}
                    </span>
                    {m.wrong_count > 1 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                        {tr(`Sai ${m.wrong_count} lần`, `Missed ${m.wrong_count}×`)}
                      </span>
                    )}
                    {isMastered && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        ✓ {tr('Đã ôn thuộc', 'Practiced')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                    {m.submitted_at && <span>{new Date(m.submitted_at).toLocaleDateString(locale)}</span>}
                    <Link
                      to={`/student/history/${m.attempt_id}`}
                      className="text-[#0055B8] dark:text-[#56C8FF] font-semibold hover:underline"
                    >
                      {tr('Xem bài thi →', 'View attempt →')}
                    </Link>
                  </div>
                </div>

                {m.passage_text && (
                  <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-800/70 bg-indigo-50/40 dark:bg-indigo-950/25 p-3 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line">
                    <RichQuestionText text={m.passage_text} />
                  </div>
                )}

                <div className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-relaxed">
                  <RichQuestionText text={m.prompt} />
                </div>

                {m.media_url && <QuestionMediaView mediaUrl={m.media_url} mediaType={m.media_type} />}

                {qType === 'short_answer' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                        {tr('Bạn đã điền', 'Your Answer')}
                      </div>
                      <div className="mt-0.5 font-mono font-bold text-rose-900 dark:text-rose-200">
                        {m.chosen_option || tr('(Bỏ trống)', '(Blank)')}
                      </div>
                    </div>
                    <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        {tr('Đáp án chấp nhận', 'Accepted Answers')}
                      </div>
                      <div className="mt-0.5 font-mono font-bold text-emerald-900 dark:text-emerald-200">
                        {parseShortAnswerCandidates(m.correct_option).join(' | ')}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {visibleOpts.map((opt) => {
                      const optText = m[`option_${opt.toLowerCase()}`];
                      const chosen = isOptionSelected(m.chosen_option, opt);
                      const correct = isOptionSelected(m.correct_option, opt);
                      let cls = 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-slate-700 dark:text-slate-300';
                      if (correct) {
                        cls = 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold';
                      } else if (chosen) {
                        cls = 'border-rose-300 dark:border-rose-700 bg-rose-50/80 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200';
                      }
                      return (
                        <div key={opt} className={`rounded-xl border px-3 py-2 flex items-start gap-2 ${cls}`}>
                          <span className="font-bold flex-shrink-0">{opt}.</span>
                          <span className="min-w-0 flex-1">
                            <RichQuestionText text={optText} />
                          </span>
                          {correct && <span className="text-emerald-600 dark:text-emerald-400 font-bold flex-shrink-0">✓</span>}
                          {chosen && !correct && <span className="text-rose-600 dark:text-rose-400 font-bold flex-shrink-0">✗</span>}
                        </div>
                      );
                    })}
                  </div>
                )}

                {m.explanation && (
                  <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200/80 dark:border-sky-800/60 px-3.5 py-2.5 text-xs text-sky-950 dark:text-sky-200 leading-relaxed">
                    <strong>{tr('Giải thích:', 'Explanation:')}</strong> {m.explanation}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
