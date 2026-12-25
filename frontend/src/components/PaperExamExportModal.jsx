import { useState, useMemo, useRef } from 'react';
import { useLanguage } from '../contexts/useLanguage';
import RichQuestionText from './RichQuestionText';
import { normalizeQuestionType, parseShortAnswerCandidates } from '../utils/questionParser';

// Deterministic Mulberry32 PRNG so each Exam Code (e.g. 101, 102, 103) always produces
// the exact same reproducible question & option shuffle order.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededShuffle(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const LETTERS = ['A', 'B', 'C', 'D'];

/**
 * Builds one paper exam variant for a given code, keeping passage clusters contiguous
 * while shuffling clusters/standalone questions and (optionally) choice options.
 */
function buildExamVariant(exam, questions, codeStr, { shuffleQuestions, shuffleOptions }) {
  const rng = mulberry32(hashSeed(`${exam?.exam_code || exam?.id || 'EXAM'}:${codeStr}`));

  // Group contiguous or matching group_key passage items together as indivisible blocks
  const blocks = [];
  const groupBlockMap = new Map();
  questions.forEach((q) => {
    const gk = String(q.group_key || '').trim();
    if (gk) {
      if (!groupBlockMap.has(gk)) {
        const blk = { groupKey: gk, passageText: q.passage_text || '', items: [] };
        groupBlockMap.set(gk, blk);
        blocks.push(blk);
      }
      const blk = groupBlockMap.get(gk);
      if (!blk.passageText && q.passage_text) blk.passageText = q.passage_text;
      blk.items.push(q);
    } else {
      blocks.push({ groupKey: '', passageText: '', items: [q] });
    }
  });

  const orderedBlocks = shuffleQuestions ? seededShuffle(blocks, rng) : blocks;

  const renderedQuestions = [];
  let seq = 1;
  orderedBlocks.forEach((blk) => {
    blk.items.forEach((q, idxInBlock) => {
      const qType = normalizeQuestionType(q.question_type);
      const isShort = qType === 'short_answer';
      const isTF = qType === 'true_false';

      let options = [];
      let mappedCorrect = q.correct_option || '';

      if (!isShort) {
        const rawOpts = isTF
          ? [
              { orig: 'A', text: q.option_a || 'Đúng' },
              { orig: 'B', text: q.option_b || 'Sai' },
            ]
          : [
              { orig: 'A', text: q.option_a || '' },
              { orig: 'B', text: q.option_b || '' },
              { orig: 'C', text: q.option_c || '' },
              { orig: 'D', text: q.option_d || '' },
            ];

        const shouldShuffleOpts = shuffleOptions && !isTF;
        const orderedOpts = shouldShuffleOpts ? seededShuffle(rawOpts, rng) : rawOpts;

        const origToDisplay = {};
        options = orderedOpts.map((opt, idx) => {
          const displayLabel = LETTERS[idx];
          origToDisplay[opt.orig] = displayLabel;
          return { label: displayLabel, orig: opt.orig, text: opt.text };
        });

        const correctSet = String(q.correct_option || '')
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean);
        mappedCorrect = correctSet
          .map((orig) => origToDisplay[orig] || orig)
          .sort()
          .join(', ');
      } else {
        mappedCorrect = parseShortAnswerCandidates(q.correct_option).join(' / ');
      }

      renderedQuestions.push({
        number: seq,
        id: q.id,
        questionType: qType,
        points: Number(q.points || 1),
        prompt: q.prompt,
        mediaUrl: q.media_url,
        mediaType: q.media_type,
        groupKey: blk.groupKey,
        passageText: idxInBlock === 0 ? blk.passageText : '',
        passageSpan: idxInBlock === 0 && blk.items.length > 1 ? [seq, seq + blk.items.length - 1] : null,
        options,
        mappedCorrect,
      });
      seq += 1;
    });
  });

  return { code: codeStr, questions: renderedQuestions };
}

function escapeHtml(str) {
  return String(str || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export default function PaperExamExportModal({ exam, questions = [], classNameLabel = '', onClose }) {
  const { tr } = useLanguage();
  const [variantCount, setVariantCount] = useState(4);
  const [startCode, setStartCode] = useState(101);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [includeStudentBox, setIncludeStudentBox] = useState(true);
  const [activeTab, setActiveTab] = useState('0'); // '0'..N-1 or 'key'
  const printAreaRef = useRef(null);

  const safeVariantCount = Math.min(6, Math.max(1, Number(variantCount) || 1));
  const safeStartCode = Math.max(1, Number(startCode) || 101);

  const variants = useMemo(() => {
    const out = [];
    for (let i = 0; i < safeVariantCount; i += 1) {
      const codeStr = String(safeStartCode + i);
      out.push(
        buildExamVariant(exam, questions, codeStr, {
          shuffleQuestions,
          shuffleOptions,
        })
      );
    }
    return out;
  }, [exam, questions, safeVariantCount, safeStartCode, shuffleQuestions, shuffleOptions]);

  const totalPoints = useMemo(
    () => questions.reduce((sum, q) => sum + Number(q.points || 0), 0),
    [questions]
  );

  const resolvedTab =
    activeTab === 'key'
      ? 'key'
      : Number(activeTab) < variants.length
        ? activeTab
        : '0';

  const collectStylesHtml = () => {
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .map((el) => el.outerHTML)
      .join('\n');
    return links;
  };

  const handlePrintAll = () => {
    if (!printAreaRef.current) return;
    const win = window.open('', '_blank', 'width=1024,height=800');
    if (!win) {
      window.alert(tr('Trình duyệt đã chặn cửa sổ in. Hãy cho phép popup và thử lại.', 'Browser blocked the print popup. Please allow popups and try again.'));
      return;
    }
    const styles = collectStylesHtml();
    const content = printAreaRef.current.innerHTML;
    win.document.open();
    win.document.write(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(exam?.exam_code || 'EXAM')} - ${escapeHtml(exam?.title || 'De thi giay')}</title>
  ${styles}
  <style>
    @page { size: A4; margin: 15mm 14mm; }
    html, body { background: #fff !important; color: #0f172a !important; font-family: 'Times New Roman', Georgia, serif; }
    .paper-sheet { page-break-after: always; break-after: page; color: #0f172a !important; background: #fff !important; }
    .paper-sheet:last-child { page-break-after: auto; break-after: auto; }
    .paper-question { page-break-inside: avoid; break-inside: avoid; }
    img { max-height: 220px; object-fit: contain; }
  </style>
</head>
<body>
  ${content}
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () { window.print(); }, 350);
    });
  </script>
</body>
</html>`);
    win.document.close();
  };

  const handleDownloadWord = () => {
    const sections = variants
      .map((v) => {
        const qHtml = v.questions
          .map((q) => {
            const passageHtml = q.passageText
              ? `<div style="border:1px solid #94a3b8;background:#f8fafc;padding:8px 10px;margin:10px 0 6px;font-size:11pt;">
                  <strong>${q.passageSpan ? `Đọc đoạn văn sau và trả lời từ Câu ${q.passageSpan[0]} đến Câu ${q.passageSpan[1]}:` : 'Đoạn ngữ cảnh:'}</strong><br/>
                  ${escapeHtml(q.passageText).replaceAll('\n', '<br/>')}
                </div>`
              : '';
            const typeTag =
              q.questionType === 'multiple'
                ? ' <em>(Chọn nhiều đáp án)</em>'
                : q.questionType === 'short_answer'
                  ? ' <em>(Điền đáp án ngắn)</em>'
                  : '';
            const optsHtml =
              q.questionType === 'short_answer'
                ? `<p style="margin:6px 0 10px 18px;">Trả lời: ....................................................................................................</p>`
                : `<table style="width:100%;border-collapse:collapse;margin:4px 0 8px 14px;font-size:11pt;">
                    ${q.options
                      .map(
                        (o) =>
                          `<tr><td style="padding:2px 6px 2px 0;vertical-align:top;width:28px;"><strong>${o.label}.</strong></td><td style="padding:2px 0;">${escapeHtml(o.text)}</td></tr>`
                      )
                      .join('')}
                  </table>`;
            return `${passageHtml}<p style="margin:8px 0 3px;"><strong>Câu ${q.number} (${q.points.toFixed(1)}đ):</strong> ${escapeHtml(q.prompt)}${typeTag}</p>${optsHtml}`;
          })
          .join('');

        return `<div style="page-break-after:always;">
          <table style="width:100%;border-collapse:collapse;margin-bottom:10px;border-bottom:2px solid #000;">
            <tr>
              <td style="width:55%;vertical-align:top;padding-bottom:8px;">
                <div style="font-size:11pt;font-weight:bold;">TRƯỜNG ĐẠI HỌC CMC</div>
                <div style="font-size:10pt;">PHÒNG KHẢO THÍ & ĐẢM BẢO CHẤT LƯỢNG</div>
                ${classNameLabel ? `<div style="font-size:10pt;">Lớp HP: ${escapeHtml(classNameLabel)}</div>` : ''}
              </td>
              <td style="width:45%;text-align:center;vertical-align:top;padding-bottom:8px;">
                <div style="font-size:12pt;font-weight:bold;">ĐỀ KIỂM TRA / ĐÁNH GIÁ</div>
                <div style="font-size:11pt;"><strong>${escapeHtml(exam?.title || '')}</strong></div>
                <div style="font-size:10pt;">Thời gian làm bài: ${exam?.duration || 0} phút · Tổng điểm: ${totalPoints.toFixed(1)}</div>
                <div style="margin-top:4px;display:inline-block;border:1.5px solid #000;padding:2px 10px;font-weight:bold;">MÃ ĐỀ: ${escapeHtml(v.code)}</div>
              </td>
            </tr>
          </table>
          ${
            includeStudentBox
              ? `<p style="font-size:11pt;margin:6px 0 12px;border:1px solid #64748b;padding:6px 10px;">
                  Họ và tên: .................................................. &nbsp;&nbsp; MSSV: .............................. &nbsp;&nbsp; Phòng thi: ................
                </p>`
              : ''
          }
          ${qHtml}
          <p style="text-align:center;margin-top:16px;font-weight:bold;">--- HẾT (MÃ ĐỀ ${escapeHtml(v.code)}) ---</p>
        </div>`;
      })
      .join('');

    const keySection = includeAnswerKey
      ? `<div>
          <h2 style="text-align:center;font-size:13pt;">PHIẾU ĐÁP ÁN ĐỐI CHIẾU — ${escapeHtml(exam?.title || '')} (${escapeHtml(exam?.exam_code || '')})</h2>
          <table border="1" cellspacing="0" cellpadding="5" style="width:100%;border-collapse:collapse;font-size:10.5pt;text-align:center;">
            <thead>
              <tr style="background:#e2e8f0;">
                <th>Câu</th>
                ${variants.map((v) => `<th>Mã đề ${escapeHtml(v.code)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${Array.from({ length: questions.length }, (_, idx) => {
                const cells = variants
                  .map((v) => `<td>${escapeHtml(v.questions[idx]?.mappedCorrect || '—')}</td>`)
                  .join('');
                return `<tr><td><strong>Câu ${idx + 1}</strong></td>${cells}</tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`
      : '';

    const docHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${escapeHtml(exam?.exam_code || 'EXAM')}</title></head>
<body style="font-family:'Times New Roman',serif;font-size:11.5pt;line-height:1.45;">
${sections}
${keySection}
</body></html>`;

    const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `de-thi-giay-${exam?.exam_code || exam?.id || 'exam'}-${safeVariantCount}-ma-de.doc`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const renderPaperSheet = (variant) => (
    <div
      key={variant.code}
      style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
      className="paper-sheet cmc-btn-white bg-white text-slate-900 rounded-xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-5"
    >
      {/* University Official Paper Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b-2 border-slate-900">
        <div className="space-y-0.5">
          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
            {tr('TRƯỜNG ĐẠI HỌC CMC', 'CMC UNIVERSITY')}
          </div>
          <div className="text-[11px] font-semibold uppercase text-slate-700">
            {tr('PHÒNG KHẢO THÍ & ĐẢM BẢO CHẤT LƯỢNG', 'OFFICE OF TESTING & QUALITY ASSURANCE')}
          </div>
          {classNameLabel && (
            <div className="text-[11px] text-slate-600 pt-0.5">
              {tr('Lớp học phần:', 'Class:')} <span className="font-semibold">{classNameLabel}</span>
            </div>
          )}
        </div>
        <div className="sm:text-center space-y-1">
          <div className="text-sm font-extrabold uppercase text-slate-900">
            {tr('ĐỀ THI KẾT THÚC / ĐÁNH GIÁ HỌC PHẦN', 'ACADEMIC EXAMINATION PAPER')}
          </div>
          <div className="text-xs font-bold text-slate-800">{exam?.title}</div>
          <div className="text-[11px] text-slate-600">
            {tr(`Thời gian: ${exam?.duration || 0} phút · ${questions.length} câu · Tổng ${totalPoints.toFixed(1)} điểm`, `Duration: ${exam?.duration || 0} min · ${questions.length} Qs · ${totalPoints.toFixed(1)} pts`)}
          </div>
          <div className="inline-block mt-1 px-3 py-0.5 border-2 border-slate-900 rounded font-mono text-xs font-extrabold tracking-wider">
            {tr('MÃ ĐỀ:', 'CODE:')} {variant.code}
          </div>
        </div>
      </div>

      {/* Student Identification Box */}
      {includeStudentBox && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-lg border border-slate-400 text-xs text-slate-800">
          <div>{tr('Họ và tên:', 'Full name:')} ______________________</div>
          <div>{tr('MSSV:', 'Student ID:')} _________________</div>
          <div>{tr('Phòng thi / SBD:', 'Room / Seat:')} ___________</div>
        </div>
      )}

      {/* Questions */}
      <div className="space-y-4">
        {variant.questions.map((q) => (
          <div key={`${variant.code}-${q.id}`} className="paper-question space-y-1.5">
            {q.passageText && (
              <div className="rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 mb-2 text-xs text-slate-800 space-y-1">
                <div className="font-bold text-slate-900">
                  {q.passageSpan
                    ? tr(
                        `Đọc ngữ cảnh sau và trả lời từ Câu ${q.passageSpan[0]} đến Câu ${q.passageSpan[1]}:`,
                        `Read the passage below and answer Questions ${q.passageSpan[0]}–${q.passageSpan[1]}:`
                      )
                    : tr('Đoạn ngữ cảnh:', 'Shared Passage:')}
                </div>
                <div className="whitespace-pre-line leading-relaxed">
                  <RichQuestionText text={q.passageText} />
                </div>
              </div>
            )}

            <div className="text-sm text-slate-900 leading-relaxed">
              <span className="font-bold mr-1.5">
                {tr(`Câu ${q.number}`, `Q${q.number}`)}{' '}
                <span className="font-normal text-xs text-slate-600">({q.points.toFixed(1)}đ):</span>
              </span>
              <RichQuestionText text={q.prompt} className="inline" />
              {q.questionType === 'multiple' && (
                <span className="ml-1.5 text-[11px] italic text-slate-600">
                  ({tr('Chọn nhiều đáp án đúng', 'Select all that apply')})
                </span>
              )}
              {q.questionType === 'short_answer' && (
                <span className="ml-1.5 text-[11px] italic text-slate-600">
                  ({tr('Điền đáp án ngắn', 'Short answer')})
                </span>
              )}
            </div>

            {q.mediaUrl && q.mediaType === 'image' && (
              <div className="pl-4 py-1">
                <img src={q.mediaUrl} alt={`Q${q.number}`} className="max-h-48 rounded border border-slate-200 object-contain" />
              </div>
            )}

            {q.questionType === 'short_answer' ? (
              <div className="pl-4 pt-1 pb-2 text-xs text-slate-600">
                {tr('Trả lời:', 'Answer:')}{' '}
                <span className="inline-block w-72 border-b border-dotted border-slate-500">&nbsp;</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 pl-4 text-xs text-slate-800">
                {q.options.map((opt) => (
                  <div key={opt.label} className="flex items-start gap-1.5 py-0.5">
                    <span className="font-bold flex-shrink-0">{opt.label}.</span>
                    <RichQuestionText text={opt.text} className="min-w-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="pt-4 border-t border-slate-300 text-center text-xs font-bold tracking-widest uppercase text-slate-700">
        {tr(`--- HẾT (MÃ ĐỀ ${variant.code}) ---`, `--- END OF EXAM (CODE ${variant.code}) ---`)}
      </div>
    </div>
  );

  const renderAnswerKeySheet = () => (
    <div
      style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
      className="paper-sheet cmc-btn-white bg-white text-slate-900 rounded-xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-4"
    >
      <div className="text-center border-b-2 border-slate-900 pb-3 space-y-1">
        <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
          {tr('TRƯỜNG ĐẠI HỌC CMC · PHIẾU ĐÁP ÁN CHẤM THI', 'CMC UNIVERSITY · OFFICIAL ANSWER KEY')}
        </div>
        <h3 className="text-base font-extrabold text-slate-900">
          {exam?.title} ({exam?.exam_code})
        </h3>
        <div className="text-xs text-slate-600">
          {tr(
            `${variants.length} mã đề (${variants.map((v) => v.code).join(', ')}) · ${questions.length} câu hỏi · Tổng ${totalPoints.toFixed(1)} điểm`,
            `${variants.length} codes (${variants.map((v) => v.code).join(', ')}) · ${questions.length} questions · ${totalPoints.toFixed(1)} pts`
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse border border-slate-300">
          <thead>
            <tr className="bg-slate-100 text-slate-900">
              <th className="border border-slate-300 px-3 py-2 text-center w-20">{tr('Câu', 'Q#')}</th>
              {variants.map((v) => (
                <th key={v.code} className="border border-slate-300 px-3 py-2 text-center font-mono">
                  {tr('Mã đề', 'Code')} {v.code}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: questions.length }, (_, rowIdx) => (
              <tr
                key={rowIdx}
                style={{ backgroundColor: rowIdx % 2 === 1 ? '#f8fafc' : '#ffffff', color: '#0f172a' }}
              >
                <td className="border border-slate-300 px-3 py-1.5 text-center font-bold" style={{ color: '#0f172a' }}>
                  {tr(`Câu ${rowIdx + 1}`, `Q${rowIdx + 1}`)}
                </td>
                {variants.map((v) => {
                  const q = v.questions[rowIdx];
                  return (
                    <td key={v.code} className="border border-slate-300 px-3 py-1.5 text-center font-mono font-bold" style={{ color: '#065f46' }}>
                      {q?.mappedCorrect || '—'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-5">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {tr('Xuất Đề thi giấy trộn nhiều Mã đề & Phiếu đáp án', 'Multi-Code Paper Exam & Answer Key Generator')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                'Tự động sinh nhiều mã đề trộn câu + trộn đáp án (giữ nguyên chùm bài đọc hiểu) để in PDF hoặc mở chỉnh sửa trên Word.',
                'Generate multiple shuffled exam paper variants (keeping reading passages grouped) for PDF printing or Word editing.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-lg leading-none"
          >
            &times;
          </button>
        </div>

        {/* Config Bar */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                {tr('Số mã đề', 'Variants')}
              </label>
              <select
                value={safeVariantCount}
                onChange={(e) => setVariantCount(Number(e.target.value))}
                className="input py-1.5 text-xs w-28"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {tr(`${n} mã đề`, `${n} code(s)`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                {tr('Mã đề bắt đầu', 'Start code')}
              </label>
              <input
                type="number"
                min={1}
                max={999}
                value={startCode}
                onChange={(e) => setStartCode(e.target.value)}
                className="input py-1.5 text-xs font-mono w-24"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pb-1.5 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shuffleQuestions}
                  onChange={(e) => setShuffleQuestions(e.target.checked)}
                  className="rounded border-slate-300 text-[#0055B8] focus:ring-[#0055B8]"
                />
                <span>{tr('Trộn thứ tự câu', 'Shuffle questions')}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shuffleOptions}
                  onChange={(e) => setShuffleOptions(e.target.checked)}
                  className="rounded border-slate-300 text-[#0055B8] focus:ring-[#0055B8]"
                />
                <span>{tr('Trộn đáp án A/B/C/D', 'Shuffle options')}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeStudentBox}
                  onChange={(e) => setIncludeStudentBox(e.target.checked)}
                  className="rounded border-slate-300 text-[#0055B8] focus:ring-[#0055B8]"
                />
                <span>{tr('Khung Họ tên / MSSV', 'Student info box')}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAnswerKey}
                  onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                  className="rounded border-slate-300 text-[#0055B8] focus:ring-[#0055B8]"
                />
                <span>{tr('Kèm Phiếu đáp án', 'Include Answer Key')}</span>
              </label>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadWord}
              disabled={questions.length === 0}
              className="btn-secondary btn-sm whitespace-nowrap"
            >
              {tr('Tải Word (.doc)', 'Download Word (.doc)')}
            </button>
            <button
              type="button"
              onClick={handlePrintAll}
              disabled={questions.length === 0}
              className="btn-primary btn-sm whitespace-nowrap"
            >
              {tr(`In / Lưu PDF (${variants.length} mã đề)`, `Print / Save PDF (${variants.length} codes)`)}
            </button>
          </div>
        </div>

        {/* Preview Code Tabs */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto bg-white dark:bg-slate-900">
          {variants.map((v, idx) => (
            <button
              key={v.code}
              type="button"
              onClick={() => setActiveTab(String(idx))}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                resolvedTab === String(idx)
                  ? 'bg-[#0055B8] text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tr(`Mã đề ${v.code}`, `Code ${v.code}`)}
            </button>
          ))}
          {includeAnswerKey && (
            <button
              type="button"
              onClick={() => setActiveTab('key')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                resolvedTab === 'key'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
              }`}
            >
              {tr('Phiếu đáp án tổng hợp', 'Master Answer Key')}
            </button>
          )}
        </div>

        {/* Active Sheet Preview */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 dark:bg-slate-950">
          {questions.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              {tr('Đề thi chưa có câu hỏi nào để xuất đề giấy.', 'No questions available to export.')}
            </div>
          ) : resolvedTab === 'key' ? (
            renderAnswerKeySheet()
          ) : (
            renderPaperSheet(variants[Number(resolvedTab)] || variants[0])
          )}
        </div>

        {/* Hidden Full Print Container holding ALL variants + Answer Key for 1-click printing */}
        <div ref={printAreaRef} className="hidden" aria-hidden="true">
          {variants.map((v) => renderPaperSheet(v))}
          {includeAnswerKey && renderAnswerKeySheet()}
        </div>
      </div>
    </div>
  );
}
