import { useMemo } from 'react';
import { useLanguage } from '../contexts/useLanguage';
import { getQuestionTypeMeta, getVisibleOptionLabels, isOptionSelected, parseShortAnswerCandidates } from '../utils/questionParser';

const HISTOGRAM_BINS = [
  { key: '0-1', label: '0–1', min: 0, max: 1, barClass: 'bg-rose-500' },
  { key: '1-2', label: '1–2', min: 1, max: 2, barClass: 'bg-rose-500' },
  { key: '2-3', label: '2–3', min: 2, max: 3, barClass: 'bg-rose-400' },
  { key: '3-4', label: '3–4', min: 3, max: 4, barClass: 'bg-rose-400' },
  { key: '4-5', label: '4–5', min: 4, max: 5, barClass: 'bg-amber-400' },
  { key: '5-6', label: '5–6', min: 5, max: 6, barClass: 'bg-amber-500' },
  { key: '6-7', label: '6–7', min: 6, max: 7, barClass: 'bg-sky-500' },
  { key: '7-8', label: '7–8', min: 7, max: 8, barClass: 'bg-[#0072CE]' },
  { key: '8-9', label: '8–9', min: 8, max: 9, barClass: 'bg-emerald-500' },
  { key: '9-10', label: '9–10', min: 9, max: 10.001, barClass: 'bg-emerald-600' },
];

export default function QuestionAnalyticsPanel({
  analytics = [],
  completedCount = 0,
  completedResults = [],
  totalPoints = 10,
}) {
  const { lang, tr } = useLanguage();

  const distribution = useMemo(() => {
    const denom = Number(totalPoints) > 0 ? Number(totalPoints) : 10;
    const normalizedScores = (completedResults || [])
      .map((r) => Math.max(0, Math.min(10, (Number(r.score || 0) / denom) * 10)))
      .sort((a, b) => a - b);

    const n = normalizedScores.length;
    const bins = HISTOGRAM_BINS.map((b) => ({ ...b, count: 0 }));
    const grades = { A: 0, B: 0, C: 0, D: 0, F: 0 };

    normalizedScores.forEach((s) => {
      const idx = Math.min(9, Math.max(0, Math.floor(s)));
      bins[idx].count += 1;
      if (s >= 8.5) grades.A += 1;
      else if (s >= 7.0) grades.B += 1;
      else if (s >= 5.5) grades.C += 1;
      else if (s >= 4.0) grades.D += 1;
      else grades.F += 1;
    });

    const maxBinCount = Math.max(1, ...bins.map((b) => b.count));
    const mean = n > 0 ? normalizedScores.reduce((acc, v) => acc + v, 0) / n : 0;
    const median =
      n === 0
        ? 0
        : n % 2 === 1
          ? normalizedScores[(n - 1) / 2]
          : (normalizedScores[n / 2 - 1] + normalizedScores[n / 2]) / 2;
    const variance =
      n > 1
        ? normalizedScores.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n
        : 0;
    const stdDev = Math.sqrt(variance);
    const passed = normalizedScores.filter((s) => s >= 4.0).length;
    const passRate = n > 0 ? (passed / n) * 100 : 0;

    return { n, bins, maxBinCount, mean, median, stdDev, passRate, grades };
  }, [completedResults, totalPoints]);

  const hasAnalytics = Array.isArray(analytics) && analytics.length > 0;
  if (!hasAnalytics && distribution.n === 0) {
    return null;
  }

  const veryHardCount = analytics.filter((item) => completedCount > 0 && Number(item.correct_rate || 0) < 20).length;
  const reviewCount = analytics.filter(
    (item) => completedCount > 0 && Number(item.correct_rate || 0) >= 20 && item.needs_review
  ).length;
  const tooEasyCount = analytics.filter(
    (item) => completedCount >= 3 && Number(item.correct_rate || 0) > 95
  ).length;
  const avgCorrectRate =
    completedCount > 0 && hasAnalytics
      ? (analytics.reduce((sum, item) => sum + Number(item.correct_rate || 0), 0) / analytics.length).toFixed(1)
      : null;

  return (
    <div className="space-y-4">
      {/* Score Distribution Histogram (0 - 10 scale) */}
      {distribution.n > 0 && (
        <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr('Phổ điểm lớp thi (Histogram · Quy đổi thang 10)', 'Exam Score Distribution (0–10 Histogram)')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  `Phân bổ điểm của ${distribution.n} bài đã nộp để đánh giá độ phân hóa của đề thi.`,
                  `Distribution across ${distribution.n} submitted attempts to inspect exam score spread.`
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className="px-2.5 py-1 rounded-full font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800 tabular-nums">
                {tr(`Trung vị: ${distribution.median.toFixed(2)}`, `Median: ${distribution.median.toFixed(2)}`)}
              </span>
              <span className="px-2.5 py-1 rounded-full font-semibold bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 tabular-nums">
                {tr(`Độ lệch chuẩn: ±${distribution.stdDev.toFixed(2)}`, `Std Dev: ±${distribution.stdDev.toFixed(2)}`)}
              </span>
              <span className="px-2.5 py-1 rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800 tabular-nums">
                {tr(`Đạt (≥4.0): ${distribution.passRate.toFixed(1)}%`, `Pass (≥4.0): ${distribution.passRate.toFixed(1)}%`)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-10 gap-1.5 sm:gap-2.5 items-end h-44 pt-6 pb-1 px-2 sm:px-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
            {distribution.bins.map((bin) => {
              const pctOfTotal = distribution.n > 0 ? ((bin.count / distribution.n) * 100).toFixed(0) : '0';
              const heightPct = bin.count > 0 ? Math.max(10, Math.round((bin.count / distribution.maxBinCount) * 100)) : 0;
              return (
                <div
                  key={bin.key}
                  className="flex flex-col items-center justify-end h-full group"
                  title={tr(
                    `Mức ${bin.label} điểm: ${bin.count} thí sinh (${pctOfTotal}%)`,
                    `Score ${bin.label}: ${bin.count} students (${pctOfTotal}%)`
                  )}
                >
                  <span
                    className={`text-[11px] font-bold tabular-nums mb-1 transition-opacity ${
                      bin.count > 0 ? 'text-slate-700 dark:text-slate-200' : 'text-slate-300 dark:text-slate-700'
                    }`}
                  >
                    {bin.count}
                  </span>
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className={`w-full max-w-[34px] rounded-t-md transition-all duration-300 ${
                        bin.count > 0 ? `${bin.barClass} group-hover:opacity-85 shadow-sm` : 'bg-slate-200/70 dark:bg-slate-800 h-[3px]'
                      }`}
                      style={bin.count > 0 ? { height: `${heightPct}%` } : undefined}
                    />
                  </div>
                  <span className="mt-1.5 text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                    {bin.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Letter-grade breakdown strip */}
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {tr('Phân loại chữ:', 'Grade Breakdown:')}
            </span>
            {[
              { code: 'A', label: 'A (≥8.5)', val: distribution.grades.A, cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800' },
              { code: 'B', label: 'B (7.0–8.4)', val: distribution.grades.B, cls: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800' },
              { code: 'C', label: 'C (5.5–6.9)', val: distribution.grades.C, cls: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800' },
              { code: 'D', label: 'D (4.0–5.4)', val: distribution.grades.D, cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800' },
              { code: 'F', label: 'F (<4.0)', val: distribution.grades.F, cls: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800' },
            ].map((g) => (
              <span key={g.code} className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums ${g.cls}`}>
                {g.label}: <strong>{g.val}</strong>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Per-Question Item Analysis */}
      {hasAnalytics && (
        <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {tr('Phân tích chất lượng câu hỏi (Item Analysis)', 'Question Item Analysis')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {tr(
                  'Tự động cảnh báo câu quá khó / nghi sai đáp án (<20%), câu cần rà soát (<30%) và câu quá dễ (>95%).',
                  'Automatically flags very hard / potential key issues (<20%), review candidates (<30%), and overly easy questions (>95%).'
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {avgCorrectRate !== null && (
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50">
                  {tr(`Độ đúng TB: ${avgCorrectRate}%`, `Avg accuracy: ${avgCorrectRate}%`)}
                </span>
              )}
              {veryHardCount > 0 && (
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 border border-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-800">
                  {tr(`${veryHardCount} câu nghi sai đáp án / quá khó (<20%)`, `${veryHardCount} very hard / check key (<20%)`)}
                </span>
              )}
              {reviewCount > 0 && (
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                  {tr(`${reviewCount} câu cần rà soát (20–30%)`, `${reviewCount} need review (20–30%)`)}
                </span>
              )}
              {tooEasyCount > 0 && (
                <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800">
                  {tr(`${tooEasyCount} câu quá dễ (>95%)`, `${tooEasyCount} too easy (>95%)`)}
                </span>
              )}
            </div>
          </div>

          {completedCount === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {tr(
                'Chưa có bài thi nào hoàn thành để phân tích tỷ lệ đúng/sai theo từng câu hỏi.',
                'No completed submissions yet to compute per-question accuracy analytics.'
              )}
            </p>
          ) : (
            <div className="space-y-3">
              {analytics.map((item, idx) => {
                const rate = Number(item.correct_rate || 0);
                const isVeryHard = rate < 20;
                const isTooEasy = completedCount >= 3 && rate > 95;
                const barColor = isVeryHard || item.needs_review
                  ? 'bg-rose-500'
                  : isTooEasy
                    ? 'bg-teal-500'
                    : rate >= 70
                      ? 'bg-emerald-500'
                      : 'bg-amber-500';
                const rateTextColor = isVeryHard || item.needs_review
                  ? 'text-rose-600 dark:text-rose-400'
                  : isTooEasy
                    ? 'text-teal-700 dark:text-teal-300'
                    : rate >= 70
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400';
                const typeMeta = getQuestionTypeMeta(item.question_type, lang);
                const optLabels = getVisibleOptionLabels(item.question_type);
                const optCounts = item.option_counts || {};

                return (
                  <div
                    key={item.question_id}
                    className={`rounded-xl border p-4 transition-colors ${
                      isVeryHard
                        ? 'border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/25'
                        : item.needs_review
                          ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/40 dark:bg-rose-950/15'
                          : isTooEasy
                            ? 'border-teal-200 dark:border-teal-900/70 bg-teal-50/35 dark:bg-teal-950/15'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold">
                            {tr(`Câu ${idx + 1}`, `Q${idx + 1}`)}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${typeMeta.badgeClass}`}>
                            {typeMeta.shortLabel}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tr('Đáp án:', 'Key:')} <strong className="text-emerald-700 dark:text-emerald-400">{item.correct_option}</strong>
                          </span>
                          {isVeryHard ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-600 text-white">
                              {tr('Quá khó / Nghi sai đáp án (<20%)', 'Very Hard / Check Key (<20%)')}
                            </span>
                          ) : item.needs_review ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800">
                              {tr('Cần rà soát (<30%)', 'Needs Review (<30%)')}
                            </span>
                          ) : isTooEasy ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-100 text-teal-800 border border-teal-200 dark:bg-teal-950/70 dark:text-teal-300 dark:border-teal-800">
                              {tr('Quá dễ (>95%)', 'Too Easy (>95%)')}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                          {item.prompt}
                        </p>
                      </div>

                      <div className="text-right flex-shrink-0">
                        <div className={`text-lg font-extrabold tabular-nums ${rateTextColor}`}>
                          {rate.toFixed(1)}%
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {tr(
                            `${item.correct_count} đúng · ${item.wrong_count} sai${item.unanswered_count > 0 ? ` · ${item.unanswered_count} bỏ trống` : ''}`,
                            `${item.correct_count} correct · ${item.wrong_count} wrong${item.unanswered_count > 0 ? ` · ${item.unanswered_count} blank` : ''}`
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="mt-2.5 h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700/80 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${Math.min(100, Math.max(0, rate))}%` }}
                      />
                    </div>

                    {/* Option distribution (or top submitted text answers for short_answer) */}
                    {item.question_type === 'short_answer' ? (
                      <div className="mt-2.5 flex items-center gap-2 flex-wrap text-xs">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {tr('Câu trả lời phổ biến:', 'Top responses:')}
                        </span>
                        {Object.keys(optCounts).length === 0 ? (
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                            {tr('Chưa có câu trả lời nào', 'No responses yet')}
                          </span>
                        ) : (
                          Object.entries(optCounts)
                            .sort((a, b) => Number(b[1]) - Number(a[1]))
                            .slice(0, 6)
                            .map(([ansText, count]) => {
                              const acceptedSet = parseShortAnswerCandidates(item.correct_option).map((k) => k.toLowerCase());
                              const isKey = acceptedSet.includes(String(ansText).trim().replace(/\s+/g, ' ').toLowerCase());
                              return (
                                <span
                                  key={ansText}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold font-mono ${
                                    isKey
                                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  <span className="truncate max-w-[160px]">{ansText}</span>
                                  <span className="opacity-70">×{count}</span>
                                </span>
                              );
                            })
                        )}
                      </div>
                    ) : (
                      <div className="mt-2.5 flex items-center gap-2 flex-wrap text-xs">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {tr('Phân bố chọn:', 'Selections:')}
                        </span>
                        {optLabels.map((opt) => {
                          const count = Number(optCounts[opt] || 0);
                          const isKey = isOptionSelected(item.correct_option, opt);
                          return (
                            <span
                              key={opt}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums ${
                                isKey
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/50 dark:border-emerald-800 dark:text-emerald-300'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <span>{opt}:</span>
                              <span>{count}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
