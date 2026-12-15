import { useState, useMemo, useRef } from 'react';
import Spinner from './Spinner';
import {
  OPTION_LABELS,
  DIFFICULTY_OPTIONS,
  getDifficultyMeta,
  previewBulkQuestionsText,
} from '../utils/questionParser';

const EXAM_SAMPLE = `Câu: Thủ đô của Việt Nam là gì?
A. Hà Nội
B. TP. Hồ Chí Minh
C. Đà Nẵng
D. Cần Thơ
Đáp án: A
Điểm: 1

---

Câu: Giao thức mạng nào dùng để truyền tải trang web an toàn (mã hóa)?
A. FTP
B. HTTPS
C. SMTP
D. Telnet
Đáp án: B
Điểm: 1`;

const BANK_SAMPLE = `Câu: Cổng mặc định của giao thức SSH là bao nhiêu?
A. 21
B. 22
C. 23
D. 25
Đáp án: B
Điểm: 1
Chủ đề: Mạng máy tính
Độ khó: Dễ

---

Câu: Cấu trúc dữ liệu nào hoạt động theo nguyên tắc LIFO?
A. Queue
B. Stack
C. Heap
D. Hash Table
Đáp án: B
Điểm: 1
Chủ đề: Cấu trúc dữ liệu
Độ khó: Trung bình`;

export default function BulkQuestionImportModal({
  title = 'Dán nhanh nhiều câu hỏi',
  submitLabel = 'Nhập câu hỏi',
  showBankMeta = false,
  categories = [],
  onImport,
  onClose,
  importing = false,
}) {
  const [content, setContent] = useState('');
  const [defaultCategory, setDefaultCategory] = useState('');
  const [defaultDifficulty, setDefaultDifficulty] = useState('medium');
  const [submitError, setSubmitError] = useState('');
  const fileInputRef = useRef(null);

  const sampleText = showBankMeta ? BANK_SAMPLE : EXAM_SAMPLE;

  const preview = useMemo(
    () =>
      previewBulkQuestionsText(content, {
        category: defaultCategory,
        difficulty: defaultDifficulty,
      }),
    [content, defaultCategory, defaultDifficulty]
  );

  const validCount = preview.validQuestions.length;
  const invalidCount = preview.items.filter((it) => !it.ok).length;
  const hasErrors = Boolean(preview.fatalError) || invalidCount > 0;
  const canSubmit = !importing && validCount > 0 && !hasErrors;

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubmitError('');
    if (file.size > 1024 * 1024) {
      setSubmitError('Tệp tải lên không được vượt quá 1 MB.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setContent(String(reader.result || ''));
    };
    reader.onerror = () => {
      setSubmitError('Không thể đọc nội dung tệp đã chọn.');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitError('');
    try {
      await onImport(preview.validQuestions);
    } catch (err) {
      setSubmitError(err.response?.data?.error || err.message || 'Nhập câu hỏi không thành công');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-3 sm:p-4 animate-fade-in">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col border border-slate-200/90 dark:border-slate-800 text-slate-900 dark:text-slate-100 animate-scale-in">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Dán văn bản ở khung bên trái hoặc tải tệp <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">.txt</code> — hệ thống tự động nhận diện và hiển thị xem trước ngay bên phải.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Đóng"
          >
            &times;
          </button>
        </div>

        {/* Optional Bank Defaults Bar */}
        {showBankMeta && (
          <div className="px-6 py-3 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 flex-shrink-0">
            <div>
              <label className="label mb-1">Chủ đề mặc định (nếu câu chưa ghi)</label>
              <input
                list="live-bulk-bank-categories"
                value={defaultCategory}
                onChange={(e) => setDefaultCategory(e.target.value)}
                className="input py-1.5 text-xs"
                placeholder="VD: Mạng máy tính, Lập trình Web..."
              />
              <datalist id="live-bulk-bank-categories">
                {categories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="label mb-1">Độ khó mặc định</label>
              <select
                value={defaultDifficulty}
                onChange={(e) => setDefaultDifficulty(e.target.value)}
                className="input py-1.5 text-xs"
              >
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Main 2-Column Workspace */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
            {/* Left Pane: Input */}
            <div className="p-5 flex flex-col min-h-[260px] lg:min-h-0 overflow-hidden">
              <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  1. Nhập / Dán nội dung
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.json,text/plain,application/json"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:border-indigo-300 transition-colors"
                  >
                    Tải file .txt
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContent(sampleText);
                      setSubmitError('');
                    }}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline px-1.5 py-1"
                  >
                    Điền mẫu sẵn
                  </button>
                  {content && (
                    <button
                      type="button"
                      onClick={() => {
                        setContent('');
                        setSubmitError('');
                      }}
                      className="text-xs text-slate-400 hover:text-rose-600 px-1 py-1"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>

              <textarea
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  setSubmitError('');
                }}
                className="input flex-1 font-mono text-xs leading-relaxed resize-none min-h-[220px] lg:min-h-[360px]"
                placeholder={sampleText}
              />

              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-2">
                Mẹo: Ngăn cách các câu bằng dòng trống hoặc <code className="px-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">---</code>. Hỗ trợ cả văn bản từ Word lẫn dữ liệu JSON.
              </p>
            </div>

            {/* Right Pane: Live Preview */}
            <div className="p-5 flex flex-col min-h-[240px] lg:min-h-0 bg-slate-50/50 dark:bg-slate-950/30 overflow-hidden">
              <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  2. Xem trước trực tiếp
                </span>
                <div className="flex items-center gap-1.5">
                  {validCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                      ✓ {validCount} câu hợp lệ
                    </span>
                  )}
                  {(invalidCount > 0 || preview.fatalError) && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
                      ! {preview.fatalError ? 'Lỗi cú pháp' : `${invalidCount} câu cần sửa`}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 max-h-[380px] lg:max-h-none">
                {!content.trim() ? (
                  <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center p-5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/50 space-y-3">
                    <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                      <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                        Chưa có nội dung để xem trước
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                        Dán câu hỏi vào ô bên trái hoặc bấm <strong>&ldquo;Điền mẫu sẵn&rdquo;</strong> để xem cách hệ thống tách câu tự động.
                      </p>
                    </div>
                    <div className="text-left text-[11px] font-mono bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 rounded-lg p-3 border border-slate-200 dark:border-slate-700 w-full max-w-xs leading-relaxed">
                      <div>Câu: Nội dung câu hỏi...</div>
                      <div>A. Đáp án 1</div>
                      <div>B. Đáp án 2</div>
                      <div>C. Đáp án 3</div>
                      <div>D. Đáp án 4</div>
                      <div className="text-emerald-700 dark:text-emerald-400 font-semibold">Đáp án: A</div>
                    </div>
                  </div>
                ) : preview.fatalError ? (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                    <div className="font-bold">Không thể đọc dữ liệu</div>
                    <p>{preview.fatalError}</p>
                  </div>
                ) : (
                  preview.items.map((item) => {
                    if (!item.ok) {
                      return (
                        <div
                          key={`err-${item.index}`}
                          className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50/90 dark:bg-rose-950/40 p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-5 h-5 rounded bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0">
                              !
                            </span>
                            <span className="text-xs font-bold text-rose-800 dark:text-rose-200">
                              {item.error}
                            </span>
                          </div>
                          <pre className="text-[11px] text-rose-700/90 dark:text-rose-300/90 font-mono whitespace-pre-wrap bg-white/60 dark:bg-slate-900/60 rounded p-2 border border-rose-200/70 dark:border-rose-900/60 max-h-24 overflow-y-auto">
                            {item.raw}
                          </pre>
                        </div>
                      );
                    }

                    const q = item.question;
                    const diffMeta = getDifficultyMeta(q.difficulty);
                    return (
                      <div
                        key={`ok-${item.index}`}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm space-y-2"
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded bg-emerald-600 text-white text-[11px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
                            {item.index}
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap mb-1">
                              {showBankMeta && q.category && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                  {q.category}
                                </span>
                              )}
                              {showBankMeta && (
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${diffMeta.badgeClass}`}>
                                  {diffMeta.label}
                                </span>
                              )}
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {q.points} điểm
                              </span>
                            </div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-snug">
                              {q.prompt}
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 pl-7">
                          {OPTION_LABELS.map((opt) => {
                            const isCorrect = q.correct_option === opt;
                            return (
                              <div
                                key={opt}
                                className={`px-2 py-1 rounded text-[11px] truncate border ${
                                  isCorrect
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
                                    : 'bg-slate-50 border-slate-200/80 text-slate-600 dark:bg-slate-800/60 dark:border-slate-700 dark:text-slate-300'
                                }`}
                              >
                                <strong>{opt}.</strong> {q[`option_${opt.toLowerCase()}`]}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 rounded-b-2xl flex items-center justify-between gap-3 flex-wrap flex-shrink-0">
            <div className="text-xs">
              {submitError ? (
                <span className="text-rose-600 dark:text-rose-400 font-medium">{submitError}</span>
              ) : hasErrors ? (
                <span className="text-amber-700 dark:text-amber-300 font-medium">
                  Vui lòng chỉnh sửa {preview.fatalError ? 'lỗi cú pháp' : `${invalidCount} câu báo đỏ`} trước khi nhập.
                </span>
              ) : validCount > 0 ? (
                <span className="text-emerald-700 dark:text-emerald-300 font-medium">
                  Sẵn sàng nhập <strong>{validCount} câu hỏi</strong> hợp lệ.
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  Dán nội dung câu hỏi để kích hoạt nút nhập.
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} disabled={importing} className="btn-secondary btn-sm">
                Hủy
              </button>
              <button type="submit" disabled={!canSubmit} className="btn-primary btn-sm">
                {importing ? <Spinner size="sm" /> : null}
                {validCount > 0 ? `${submitLabel} (${validCount} câu)` : submitLabel}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
