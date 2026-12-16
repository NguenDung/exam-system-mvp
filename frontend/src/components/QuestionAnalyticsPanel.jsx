import { useLanguage } from '../contexts/useLanguage';
import { getQuestionTypeMeta, getVisibleOptionLabels, isOptionSelected } from '../utils/questionParser';

export default function QuestionAnalyticsPanel({ analytics = [], completedCount = 0 }) {
  const { lang, tr } = useLanguage();

  if (!Array.isArray(analytics) || analytics.length === 0) {
    return null;
  }

  const flaggedCount = analytics.filter((item) => item.needs_review).length;
  const avgCorrectRate =
    completedCount > 0
      ? (analytics.reduce((sum, item) => sum + Number(item.correct_rate || 0), 0) / analytics.length).toFixed(1)
      : null;

  return (
    <section className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {tr('Phân tích chất lượng câu hỏi (Item Analysis)', 'Question Item Analysis')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {tr(
              'Thống kê tỷ lệ làm đúng và phân bố chọn phương án trên các bài đã nộp. Câu có tỷ lệ đúng dưới 30% sẽ được đánh dấu Cần rà soát.',
              'Accuracy rate and option selection distribution across submitted attempts. Questions below 30% accuracy are flagged for review.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {avgCorrectRate !== null && (
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50">
              {tr(`Độ đúng TB: ${avgCorrectRate}%`, `Avg accuracy: ${avgCorrectRate}%`)}
            </span>
          )}
          {flaggedCount > 0 && (
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
              {tr(`${flaggedCount} câu cần rà soát (<30%)`, `${flaggedCount} need review (<30%)`)}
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
            const barColor = item.needs_review
              ? 'bg-rose-500'
              : rate >= 70
                ? 'bg-emerald-500'
                : 'bg-amber-500';
            const rateTextColor = item.needs_review
              ? 'text-rose-600 dark:text-rose-400'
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
                  item.needs_review
                    ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/40 dark:bg-rose-950/15'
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
                      {item.needs_review && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800">
                          {tr('Cần rà soát (<30%)', 'Needs Review (<30%)')}
                        </span>
                      )}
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

                {/* Option distribution */}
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
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
