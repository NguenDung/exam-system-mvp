import { useState, useMemo, useRef } from 'react';
import { useLanguage } from '../contexts/useLanguage';
import Spinner from './Spinner';
import QuestionMediaView from './QuestionMediaView';
import {
  getDifficultyOptions,
  getDifficultyMeta,
  getQuestionTypeMeta,
  getVisibleOptionLabels,
  isOptionSelected,
  parseShortAnswerCandidates,
  previewBulkQuestionsText,
} from '../utils/questionParser';

const EXAM_SAMPLE_VI = `Câu: Cổng mặc định của giao thức HTTPS là bao nhiêu?
A. 21
B. 80
C. 443
D. 8080
Đáp án: C
Giải thích: HTTPS chạy HTTP trên lớp mã hóa TLS/SSL tại cổng mặc định TCP 443.
Điểm: 1

---

Câu: Những phương thức HTTP nào có tính chất lũy đẳng (Idempotent)? (Chọn nhiều đáp án)
Loại: Nhiều đáp án
A. GET
B. POST
C. PUT
D. DELETE
Đáp án: A, C, D
Giải thích: GET, PUT và DELETE gọi lặp lại nhiều lần đều cho cùng trạng thái tài nguyên; riêng POST tạo tài nguyên mới mỗi lần gọi.
Điểm: 1.5

---

Câu: Đúng hay Sai — JWT (JSON Web Token) có thể bị đọc nội dung Payload bằng Base64URL nếu không mã hóa thêm (JWE).
Loại: Đúng/Sai
A. Đúng
B. Sai
Đáp án: A
Giải thích: JWT chỉ ký số để chống giả mạo (JWS), phần Payload chỉ mã hóa Base64URL nên không nên lưu mật khẩu hay dữ liệu nhạy cảm bên trong.
Điểm: 1

---

Câu: Quan sát sơ đồ mô hình OSI bên dưới, giao thức TCP và UDP hoạt động ở tầng nào?
Ảnh: /brand/q-osi-diagram.png
A. Tầng 2 — Data Link
B. Tầng 3 — Network
C. Tầng 4 — Transport
D. Tầng 7 — Application
Đáp án: C
Giải thích: Theo sơ đồ OSI, Tầng 4 (Transport) đảm nhiệm truyền tải đầu-cuối thông qua TCP và UDP.
Điểm: 1

---

Câu: [Listening] Nghe đoạn âm thanh tín hiệu mẫu và cho biết giai điệu gồm bao nhiêu nốt nhạc liên tiếp?
Âm thanh: /brand/q-listening-sample.wav
A. 2 nốt
B. 3 nốt
C. 4 nốt (hợp âm C-E-G-C)
D. 6 nốt
Đáp án: C
Giải thích: Đoạn âm thanh mẫu phát tuần tự 4 nốt hợp âm Đô trưởng (C5 - E5 - G5 - C6).
Điểm: 1

---

Nhóm: RAG-DOC-1
Đoạn văn: Hệ thống tìm kiếm hybrid tách tài liệu PDF thành các đoạn 512 tokens và lưu vector trên PostgreSQL pgvector (HNSW).
Câu: [Điền ngắn] Chỉ mục vector được sử dụng trong đoạn văn trên tên viết tắt là gì?
Loại: short_answer
Đáp án: HNSW | Hierarchical Navigable Small World
Giải thích: Hỗ trợ khớp không phân biệt hoa thường giữa các đáp án phân tách bằng dấu |.
Điểm: 1.5`;

const EXAM_SAMPLE_EN = `Question: What is the default port for HTTPS?
A. 21
B. 80
C. 443
D. 8080
Answer: C
Explanation: HTTPS runs HTTP over TLS/SSL on default TCP port 443.
Points: 1

---

Question: Which of the following HTTP methods are idempotent? (Select all that apply)
Type: multiple
A. GET
B. POST
C. PUT
D. DELETE
Answer: A, C, D
Explanation: Repeated GET, PUT, and DELETE requests yield the same resource state, whereas POST is not idempotent.
Points: 1.5

---

Question: True or False — A standard signed JWT payload can be decoded with Base64URL without knowing the signing secret.
Type: true_false
A. True
B. False
Answer: A
Explanation: Standard JWTs (JWS) are signed for integrity, not encrypted, so sensitive secrets must not be placed in claims.
Points: 1

---

Question: Based on the OSI diagram below, which layer do TCP and UDP operate at?
Image: /brand/q-osi-diagram.png
A. Layer 2 — Data Link
B. Layer 3 — Network
C. Layer 4 — Transport
D. Layer 7 — Application
Answer: C
Explanation: Layer 4 (Transport) handles end-to-end delivery via TCP and UDP.
Points: 1

---

Question: [Listening] Play the attached sample audio clip. How many ascending chime notes are heard?
Audio: /brand/q-listening-sample.wav
A. 2 notes
B. 3 notes
C. 4 notes (C-E-G-C arpeggio)
D. 6 notes
Answer: C
Explanation: The sample audio plays a 4-note C major ascending chime (C5-E5-G5-C6).
Points: 1

---

Group: RAG-DOC-1
Passage: Our hybrid retrieval pipeline splits PDF files into 512-token chunks and indexes embeddings in PostgreSQL pgvector (HNSW).
Question: [Short Answer] Which vector index type is used in the passage above?
Type: short_answer
Answer: HNSW | Hierarchical Navigable Small World
Explanation: Accepts any candidate separated by | (case- and extra-space-insensitive).
Points: 1.5`;

const BANK_SAMPLE_VI = `Câu: Cổng mặc định của giao thức SSH là bao nhiêu?
A. 21
B. 22
C. 23
D. 25
Đáp án: B
Giải thích: SSH sử dụng cổng TCP 22 mặc định để thiết lập phiên điều khiển từ xa có mã hóa.
Điểm: 1
Chủ đề: Mạng máy tính
Độ khó: Dễ

---

Câu: Những cấu trúc dữ liệu nào sau đây hỗ trợ truy cập/tra cứu trung bình O(1) theo khóa hoặc vị trí? (Chọn nhiều đáp án)
Loại: Nhiều đáp án
A. Mảng (Array) truy cập theo chỉ số
B. Danh sách liên kết đơn (Singly Linked List)
C. Bảng băm (Hash Table)
D. Cây tìm kiếm nhị phân chưa cân bằng
Đáp án: A, C
Giải thích: Mảng tính trực tiếp địa chỉ bộ nhớ O(1), còn Hash Table tra cứu trung bình O(1) nhờ hàm băm.
Điểm: 1.5
Chủ đề: Cấu trúc dữ liệu
Độ khó: Trung bình

---

Câu: Đúng hay Sai — Hàng đợi (Queue) hoạt động theo nguyên tắc FIFO (Vào trước, Ra trước).
Loại: Đúng/Sai
A. Đúng
B. Sai
Đáp án: A
Giải thích: Queue hoạt động theo FIFO (First-In, First-Out), ngược lại với Stack theo LIFO.
Điểm: 1
Chủ đề: Cấu trúc dữ liệu
Độ khó: Dễ

---

Câu: Dựa vào sơ đồ mô hình OSI dưới đây, Router định tuyến gói tin IP chủ yếu hoạt động ở tầng nào?
Ảnh: /brand/q-osi-diagram.png
A. Tầng 1 — Physical
B. Tầng 2 — Data Link
C. Tầng 3 — Network
D. Tầng 5 — Session
Đáp án: C
Giải thích: Router xử lý địa chỉ IP và định tuyến gói tin tại Tầng 3 (Network Layer).
Điểm: 1.5
Chủ đề: Mạng máy tính
Độ khó: Trung bình

---

Câu: [Listening] Nghe đoạn âm thanh tín hiệu mẫu dưới đây và chọn mô tả chính xác nhất:
Âm thanh: /brand/q-listening-sample.wav
A. Chỉ có 1 tiếng bíp kéo dài
B. Chuỗi 4 nốt chuông tăng dần (C-E-G-C)
C. Tiếng ồn trắng liên tục
D. Không có tín hiệu âm thanh
Đáp án: B
Giải thích: Tệp WAV mẫu phát chuỗi 4 nốt hợp âm Đô trưởng tăng dần để kiểm thử trình phát Listening.
Điểm: 2
Chủ đề: Mạng máy tính
Độ khó: Khó

---

Câu: [Điền ngắn] Từ khóa SQL dùng để sắp xếp kết quả theo thứ tự giảm dần là gì?
Loại: short_answer
Đáp án: DESC | DESCENDING
Giải thích: ORDER BY column DESC sắp xếp kết quả từ lớn đến nhỏ, không phân biệt hoa thường.
Điểm: 1.5
Chủ đề: Cơ sở dữ liệu
Độ khó: Dễ`;

const BANK_SAMPLE_EN = `Question: What is the default port for the SSH protocol?
A. 21
B. 22
C. 23
D. 25
Answer: B
Explanation: SSH listens on TCP port 22 by default for encrypted remote shell sessions.
Points: 1
Category: Computer Networks
Difficulty: Easy

---

Question: Which of the following data structures offer O(1) average lookup by index or key? (Select all that apply)
Type: multiple
A. Array (by index)
B. Singly Linked List
C. Hash Table (average case)
D. Unbalanced Binary Search Tree
Answer: A, C
Explanation: Arrays compute element addresses in O(1), and Hash Tables achieve O(1) average key lookups.
Points: 1.5
Category: Data Structures
Difficulty: Medium

---

Question: True or False — A Queue operates on the FIFO (First-In, First-Out) principle.
Type: true_false
A. True
B. False
Answer: A
Explanation: Queues follow FIFO, whereas Stacks follow LIFO.
Points: 1
Category: Data Structures
Difficulty: Easy

---

Question: Looking at the OSI diagram below, which layer does an IP Router primarily operate at?
Image: /brand/q-osi-diagram.png
A. Layer 1 — Physical
B. Layer 2 — Data Link
C. Layer 3 — Network
D. Layer 5 — Session
Answer: C
Explanation: Routers forward IP packets at Layer 3 (Network Layer).
Points: 1.5
Category: Computer Networks
Difficulty: Medium

---

Question: [Listening] Listen to the sample audio clip below and select the accurate description:
Audio: /brand/q-listening-sample.wav
A. A single flat beep
B. Four ascending chime notes (C-E-G-C)
C. Continuous white noise
D. Silent audio track
Answer: B
Explanation: The sample WAV plays a 4-note ascending C major chime to verify Listening audio playback.
Points: 2
Category: Computer Networks
Difficulty: Hard

---

Question: [Short Answer] Which SQL keyword sorts results in descending order?
Type: short_answer
Answer: DESC | DESCENDING
Explanation: ORDER BY column DESC sorts rows from highest to lowest.
Points: 1.5
Category: Databases
Difficulty: Easy`;

export default function BulkQuestionImportModal({
  title,
  submitLabel,
  showBankMeta = false,
  categories = [],
  onImport,
  onClose,
  importing = false,
}) {
  const { lang, isEn, tr } = useLanguage();
  const [content, setContent] = useState('');
  const [defaultCategory, setDefaultCategory] = useState('');
  const [defaultDifficulty, setDefaultDifficulty] = useState('medium');
  const [submitError, setSubmitError] = useState('');
  const fileInputRef = useRef(null);

  const modalTitle = title || tr('Dán nhanh nhiều câu hỏi', 'Bulk Import Questions');
  const resolvedSubmitLabel = submitLabel || tr('Nhập câu hỏi', 'Import Questions');
  const difficultyOptions = useMemo(() => getDifficultyOptions(lang), [lang]);
  const sampleText = showBankMeta
    ? isEn
      ? BANK_SAMPLE_EN
      : BANK_SAMPLE_VI
    : isEn
      ? EXAM_SAMPLE_EN
      : EXAM_SAMPLE_VI;

  const preview = useMemo(
    () =>
      previewBulkQuestionsText(
        content,
        {
          category: defaultCategory,
          difficulty: defaultDifficulty,
        },
        lang
      ),
    [content, defaultCategory, defaultDifficulty, lang]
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
      setSubmitError(tr('Tệp tải lên không được vượt quá 1 MB.', 'Uploaded file must not exceed 1 MB.'));
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setContent(String(reader.result || ''));
    };
    reader.onerror = () => {
      setSubmitError(tr('Không thể đọc nội dung tệp đã chọn.', 'Unable to read the selected file.'));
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
      setSubmitError(err.response?.data?.error || err.message || tr('Nhập câu hỏi không thành công', 'Failed to import questions'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-sm p-3 sm:p-4 animate-fade-in">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col border border-slate-200/90 dark:border-slate-800 text-slate-900 dark:text-slate-100 animate-scale-in">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{modalTitle}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isEn ? (
                <>
                  Paste text on the left or upload a <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">.txt</code> file — questions are automatically parsed and previewed on the right.
                </>
              ) : (
                <>
                  Dán văn bản ở khung bên trái hoặc tải tệp <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">.txt</code> — hệ thống tự động nhận diện và hiển thị xem trước ngay bên phải.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label={tr('Đóng', 'Close')}
          >
            &times;
          </button>
        </div>

        {/* Optional Bank Defaults Bar */}
        {showBankMeta && (
          <div className="px-6 py-3 bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3 flex-shrink-0">
            <div>
              <label className="label mb-1">{tr('Chủ đề mặc định (nếu câu chưa ghi)', 'Default category (if unspecified)')}</label>
              <input
                list="live-bulk-bank-categories"
                value={defaultCategory}
                onChange={(e) => setDefaultCategory(e.target.value)}
                className="input py-1.5 text-xs"
                placeholder={tr('VD: Mạng máy tính, Lập trình Web...', 'e.g. Computer Networks, Web Development...')}
              />
              <datalist id="live-bulk-bank-categories">
                {categories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="label mb-1">{tr('Độ khó mặc định', 'Default difficulty')}</label>
              <select
                value={defaultDifficulty}
                onChange={(e) => setDefaultDifficulty(e.target.value)}
                className="input py-1.5 text-xs"
              >
                {difficultyOptions.map((opt) => (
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
                  {tr('1. Nhập / Dán nội dung', '1. Enter / Paste Content')}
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
                    {tr('Tải file .txt', 'Upload .txt')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setContent(sampleText);
                      setSubmitError('');
                    }}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline px-1.5 py-1"
                  >
                    {tr('Điền mẫu sẵn', 'Load sample')}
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
                      {tr('Xóa', 'Clear')}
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
                {isEn ? (
                  <>
                    Tip: Separate questions with a blank line or <code className="px-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">---</code>. Supports plain text from Word as well as JSON.
                  </>
                ) : (
                  <>
                    Mẹo: Ngăn cách các câu bằng dòng trống hoặc <code className="px-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">---</code>. Hỗ trợ cả văn bản từ Word lẫn dữ liệu JSON.
                  </>
                )}
              </p>
            </div>

            {/* Right Pane: Live Preview */}
            <div className="p-5 flex flex-col min-h-[240px] lg:min-h-0 bg-slate-50/50 dark:bg-slate-950/30 overflow-hidden">
              <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  {tr('2. Xem trước trực tiếp', '2. Live Preview')}
                </span>
                <div className="flex items-center gap-1.5">
                  {validCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                      {tr(`✓ ${validCount} câu hợp lệ`, `✓ ${validCount} valid`)}
                    </span>
                  )}
                  {(invalidCount > 0 || preview.fatalError) && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
                      ! {preview.fatalError ? tr('Lỗi cú pháp', 'Syntax error') : tr(`${invalidCount} câu cần sửa`, `${invalidCount} need fixing`)}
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
                        {tr('Chưa có nội dung để xem trước', 'Nothing to preview yet')}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                        {isEn ? (
                          <>
                            Paste questions on the left or click <strong>&ldquo;Load sample&rdquo;</strong> to see automatic parsing in action.
                          </>
                        ) : (
                          <>
                            Dán câu hỏi vào ô bên trái hoặc bấm <strong>&ldquo;Điền mẫu sẵn&rdquo;</strong> để xem cách hệ thống tách câu tự động.
                          </>
                        )}
                      </p>
                    </div>
                    <div className="text-left text-[11px] font-mono bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 rounded-lg p-3 border border-slate-200 dark:border-slate-700 w-full max-w-xs leading-relaxed">
                      <div>{tr('Câu: Nội dung câu hỏi...', 'Question: Question prompt...')}</div>
                      <div>{tr('A. Đáp án 1', 'A. Option 1')}</div>
                      <div>{tr('B. Đáp án 2', 'B. Option 2')}</div>
                      <div>{tr('C. Đáp án 3', 'C. Option 3')}</div>
                      <div>{tr('D. Đáp án 4', 'D. Option 4')}</div>
                      <div className="text-emerald-700 dark:text-emerald-400 font-semibold">{tr('Đáp án: A (hoặc A, C cho nhiều ĐA)', 'Answer: A (or A, C for multi-select)')}</div>
                      <div className="text-sky-700 dark:text-sky-400">{tr('Giải thích: (tùy chọn)', 'Explanation: (optional)')}</div>
                    </div>
                  </div>
                ) : preview.fatalError ? (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                    <div className="font-bold">{tr('Không thể đọc dữ liệu', 'Unable to parse input')}</div>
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
                    const diffMeta = getDifficultyMeta(q.difficulty, lang);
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
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${getQuestionTypeMeta(q.question_type, lang).badgeClass}`}>
                                {getQuestionTypeMeta(q.question_type, lang).shortLabel}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {tr(`${q.points} điểm`, `${q.points} pts`)}
                              </span>
                            </div>
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-snug">
                              {q.prompt}
                            </p>
                          </div>
                        </div>

                        {(q.group_key || q.passage_text) && (
                          <div className="pl-7">
                            <div className="rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/30 px-2.5 py-1.5 text-[11px] text-indigo-900 dark:text-indigo-200 space-y-0.5">
                              {q.group_key && (
                                <div className="font-mono font-bold text-[10px] uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                                  {tr('Nhóm bài đọc:', 'Passage group:')} {q.group_key}
                                </div>
                              )}
                              {q.passage_text && (
                                <p className="line-clamp-2 text-slate-700 dark:text-slate-300">{q.passage_text}</p>
                              )}
                            </div>
                          </div>
                        )}

                        {q.media_url && (
                          <div className="pl-7">
                            <QuestionMediaView mediaUrl={q.media_url} mediaType={q.media_type} compact />
                          </div>
                        )}

                        {q.question_type === 'short_answer' ? (
                          <div className="pl-7 flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-teal-800 dark:text-teal-300">
                              {tr('Đáp án chấp nhận:', 'Accepted:')}
                            </span>
                            {parseShortAnswerCandidates(q.correct_option).map((ans) => (
                              <span
                                key={ans}
                                className="px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-[11px] font-semibold text-teal-800 dark:text-teal-200 font-mono"
                              >
                                {ans}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5 pl-7">
                            {getVisibleOptionLabels(q).map((opt) => {
                              const isCorrect = isOptionSelected(q.correct_option, opt);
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
                        )}
                        {q.explanation && (
                          <div className="pl-7 text-[11px] text-amber-800 dark:text-amber-300">
                            <strong>{tr('Giải thích:', 'Explanation:')}</strong> {q.explanation}
                          </div>
                        )}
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
                  {preview.fatalError
                    ? tr('Vui lòng chỉnh sửa lỗi cú pháp trước khi nhập.', 'Please fix the syntax error before importing.')
                    : tr(
                        `Vui lòng chỉnh sửa ${invalidCount} câu báo đỏ trước khi nhập.`,
                        `Please fix ${invalidCount} highlighted question(s) before importing.`
                      )}
                </span>
              ) : validCount > 0 ? (
                <span className="text-emerald-700 dark:text-emerald-300 font-medium">
                  {isEn ? (
                    <>
                      Ready to import <strong>{validCount}</strong> valid question(s).
                    </>
                  ) : (
                    <>
                      Sẵn sàng nhập <strong>{validCount} câu hỏi</strong> hợp lệ.
                    </>
                  )}
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  {tr('Dán nội dung câu hỏi để kích hoạt nút nhập.', 'Paste question content to enable import.')}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} disabled={importing} className="btn-secondary btn-sm">
                {tr('Hủy', 'Cancel')}
              </button>
              <button type="submit" disabled={!canSubmit} className="btn-primary btn-sm">
                {importing ? <Spinner size="sm" /> : null}
                {validCount > 0
                  ? tr(`${resolvedSubmitLabel} (${validCount} câu)`, `${resolvedSubmitLabel} (${validCount})`)
                  : resolvedSubmitLabel}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
