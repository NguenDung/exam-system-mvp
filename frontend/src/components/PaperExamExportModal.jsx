import { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import katex from 'katex';
import api, { resolveMediaUrl } from '../api/axios';
import { useLanguage } from '../contexts/useLanguage';
import { downloadWordReport, escapeHtml, printHtmlViaIframe } from '../utils/printReport';
import { normalizeQuestionType, parseShortAnswerCandidates } from '../utils/questionParser';

function normalizeDifficulty(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'easy' || s === 'hard') return s;
  return 'medium';
}

// Deterministic Mulberry32 PRNG so each Exam Code (101, 102, 103...) produces a
// reproducible question selection, question order, and option order.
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

function getDynamicMatrixSpec(exam) {
  const easy = Number(exam?.dynamic_easy_count || 0);
  const medium = Number(exam?.dynamic_medium_count || 0);
  const hard = Number(exam?.dynamic_hard_count || 0);
  const matrixSum = easy + medium + hard;
  const totalCount = Number(exam?.dynamic_question_count || 0);
  return {
    hasMatrix: matrixSum > 0,
    hasDynamicTotal: matrixSum > 0 || totalCount > 0,
    easy,
    medium,
    hard,
    total: matrixSum > 0 ? matrixSum : totalCount,
  };
}

/**
 * Selects a deterministic seeded subset honoring the exam's difficulty matrix
 * (or dynamic_question_count) when enabled.
 */
function selectQuestionsForVariant(exam, allQuestions, rng, applyDynamicMatrix) {
  if (!applyDynamicMatrix) return allQuestions;
  const spec = getDynamicMatrixSpec(exam);
  if (!spec.hasDynamicTotal || spec.total >= allQuestions.length) {
    return allQuestions;
  }

  if (spec.hasMatrix) {
    const buckets = { easy: [], medium: [], hard: [] };
    allQuestions.forEach((q) => {
      const diff = normalizeDifficulty(q.difficulty);
      buckets[diff].push(q);
    });
    const picked = [];
    const pickedIds = new Set();
    const takeFrom = (list, count) => {
      const shuffled = seededShuffle(list, rng);
      for (let i = 0; i < Math.min(count, shuffled.length); i += 1) {
        picked.push(shuffled[i]);
        pickedIds.add(shuffled[i].id);
      }
    };
    takeFrom(buckets.easy, spec.easy);
    takeFrom(buckets.medium, spec.medium);
    takeFrom(buckets.hard, spec.hard);

    // Top up if any difficulty bucket had a shortage
    if (picked.length < spec.total) {
      const remaining = seededShuffle(
        allQuestions.filter((q) => !pickedIds.has(q.id)),
        rng
      );
      for (const q of remaining) {
        if (picked.length >= spec.total) break;
        picked.push(q);
      }
    }
    return picked;
  }

  return seededShuffle(allQuestions, rng).slice(0, spec.total);
}

/**
 * Builds one paper exam variant for a given code, keeping passage clusters contiguous
 * while shuffling clusters/standalone questions and (optionally) choice options.
 */
function buildExamVariant(exam, allQuestions, codeStr, { shuffleQuestions, shuffleOptions, applyDynamicMatrix }) {
  const rng = mulberry32(hashSeed(`${exam?.exam_code || exam?.id || 'EXAM'}:${codeStr}`));
  const selectedQuestions = selectQuestionsForVariant(exam, allQuestions, rng, applyDynamicMatrix);

  const blocks = [];
  const groupBlockMap = new Map();
  selectedQuestions.forEach((q) => {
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
  let variantTotalPoints = 0;

  orderedBlocks.forEach((blk) => {
    blk.items.forEach((q, idxInBlock) => {
      const qType = normalizeQuestionType(q.question_type);
      const isShort = qType === 'short_answer';
      const isTF = qType === 'true_false';
      const pts = Number(q.points || 1);
      variantTotalPoints += pts;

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
        difficulty: normalizeDifficulty(q.difficulty),
        points: pts,
        prompt: q.prompt,
        explanation: q.explanation || '',
        mediaUrl: q.media_url || '',
        mediaType: q.media_type || '',
        groupKey: blk.groupKey,
        passageText: idxInBlock === 0 ? blk.passageText : '',
        passageSpan: idxInBlock === 0 && blk.items.length > 1 ? [seq, seq + blk.items.length - 1] : null,
        options,
        mappedCorrect,
      });
      seq += 1;
    });
  });

  return {
    code: codeStr,
    questions: renderedQuestions,
    totalPoints: Math.round(variantTotalPoints * 100) / 100,
  };
}

/**
 * Renders plain text + inline/display LaTeX ($...$, $$...$$, \(...\), \[...\]) + code blocks
 * into clean, self-contained HTML safe for Print-to-PDF and Word (.doc).
 */
function renderRichTextToHtml(raw, { forWord = false } = {}) {
  const text = String(raw ?? '');
  if (!text) return '';

  const renderMath = (expr, displayMode) => {
    try {
      return katex.renderToString(expr.trim(), {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
        output: forWord ? 'mathml' : 'htmlAndMathml',
      });
    } catch {
      return escapeHtml(expr);
    }
  };

  const renderInline = (segment) => {
    const inlineRe = /(\$(?!\s)([^$\n]+?)(?<!\s)\$|\\\(([^)\n]+?)\\\)|`([^`\n]+?)`)/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = inlineRe.exec(segment)) !== null) {
      if (m.index > last) {
        out += escapeHtml(segment.slice(last, m.index)).replace(/\n/g, '<br/>');
      }
      const mathExpr = m[2] ?? m[3];
      const codeExpr = m[4];
      if (mathExpr !== undefined) {
        out += `<span class="math-inline">${renderMath(mathExpr, false)}</span>`;
      } else if (codeExpr !== undefined) {
        out += `<code class="inline-code">${escapeHtml(codeExpr)}</code>`;
      }
      last = inlineRe.lastIndex;
    }
    if (last < segment.length) {
      out += escapeHtml(segment.slice(last)).replace(/\n/g, '<br/>');
    }
    return out;
  };

  const blockRe = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g;
  let result = '';
  let lastIdx = 0;
  let match;
  while ((match = blockRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      result += renderInline(text.slice(lastIdx, match.index));
    }
    if (match[2] !== undefined) {
      result += `<pre class="code-block"><code>${escapeHtml(match[2].replace(/\n$/, ''))}</code></pre>`;
    } else {
      const displayExpr = match[3] ?? match[4] ?? '';
      result += `<div class="math-block">${renderMath(displayExpr, true)}</div>`;
    }
    lastIdx = blockRe.lastIndex;
  }
  if (lastIdx < text.length) {
    result += renderInline(text.slice(lastIdx));
  }
  return result;
}

/**
 * Extracts KaTeX CSS rules from the active document stylesheets so iframe printing
 * renders LaTeX formulas identically to the main app without loading Tailwind dark mode.
 */
function extractKatexCss() {
  let css = '';
  try {
    for (const sheet of Array.from(document.styleSheets || [])) {
      try {
        const rules = sheet.cssRules || [];
        for (const rule of Array.from(rules)) {
          const text = rule.cssText || '';
          if (text.includes('.katex') || (text.startsWith('@font-face') && text.includes('KaTeX'))) {
            css += `${text}\n`;
          }
        }
      } catch {
        // Skip cross-origin stylesheet
      }
    }
  } catch {
    // Fallback gracefully
  }
  return css;
}

function buildPaperExamDocumentHtml({
  exam,
  variants,
  renderMode, // 'single' | 'key' | 'all'
  selectedVariantIdx = 0,
  includeAnswerKey = true,
  includeExplanations = false,
  includeStudentBox = true,
  department = '',
  semester = '',
  examDate = '',
  classNameLabel = '',
  teacherName = '',
  examRuleNote = '',
  imageDataMap = {},
  lang = 'vi',
  forWord = false,
}) {
  const isEn = lang === 'en';
  const katexCss = forWord ? '' : extractKatexCss();

  const targetVariants =
    renderMode === 'single'
      ? [variants[selectedVariantIdx] || variants[0]].filter(Boolean)
      : renderMode === 'key'
        ? []
        : variants;
  const showKey = renderMode === 'key' || (renderMode === 'all' && includeAnswerKey);

  const renderVariantSheet = (variant, isLastSheet) => {
    const qBlocksHtml = variant.questions
      .map((q) => {
        const passageHtml = q.passageText
          ? `<div class="passage-box">
              <div class="passage-title">${
                q.passageSpan
                  ? isEn
                    ? `Read the passage below and answer Questions ${q.passageSpan[0]}–${q.passageSpan[1]}:`
                    : `Đọc đoạn ngữ cảnh sau và trả lời từ Câu ${q.passageSpan[0]} đến Câu ${q.passageSpan[1]}:`
                  : isEn
                    ? 'Shared Context / Passage:'
                    : 'Đoạn ngữ cảnh chung:'
              }</div>
              <div class="passage-body">${renderRichTextToHtml(q.passageText, { forWord })}</div>
            </div>`
          : '';

        const typeHint =
          q.questionType === 'multiple'
            ? ` <span class="q-hint">(${isEn ? 'Select all that apply' : 'Chọn nhiều đáp án đúng'})</span>`
            : q.questionType === 'short_answer'
              ? ` <span class="q-hint">(${isEn ? 'Short answer' : 'Điền đáp án ngắn'})</span>`
              : q.questionType === 'true_false'
                ? ` <span class="q-hint">(${isEn ? 'True / False' : 'Đúng / Sai'})</span>`
                : '';

        let mediaHtml = '';
        if (q.mediaUrl && q.mediaType === 'image') {
          const resolved = imageDataMap[q.mediaUrl] || resolveMediaUrl(q.mediaUrl);
          mediaHtml = `<div class="q-media"><img src="${escapeHtml(resolved)}" alt="Q${q.number}" /></div>`;
        } else if (q.mediaUrl && q.mediaType === 'audio') {
          mediaHtml = `<div class="q-audio-note">[${isEn ? 'Listening Question — Audio track played by exam proctor' : 'Câu hỏi nghe hiểu — Phát tệp âm thanh tại phòng thi'}]</div>`;
        }

        let bodyHtml = '';
        if (q.questionType === 'short_answer') {
          bodyHtml = `<div class="short-answer-lines">
            <div><strong>${isEn ? 'Answer:' : 'Trả lời:'}</strong> ........................................................................................................................</div>
            <div style="margin-top:4px;">.......................................................................................................................................</div>
          </div>`;
        } else {
          // Use 2-column table when options are short, 1-column table when any option is long (>55 chars)
          const longOption = q.options.some((o) => String(o.text || '').length > 55 || String(o.text || '').includes('\n'));
          if (longOption || q.options.length <= 2) {
            bodyHtml = `<table class="opts-table">
              ${q.options
                .map(
                  (o) =>
                    `<tr><td class="opt-cell"><strong>${o.label}.</strong> ${renderRichTextToHtml(o.text, { forWord })}</td></tr>`
                )
                .join('')}
            </table>`;
          } else {
            const rows = [];
            for (let i = 0; i < q.options.length; i += 2) {
              const left = q.options[i];
              const right = q.options[i + 1];
              rows.push(`<tr>
                <td class="opt-cell half"><strong>${left.label}.</strong> ${renderRichTextToHtml(left.text, { forWord })}</td>
                <td class="opt-cell half">${right ? `<strong>${right.label}.</strong> ${renderRichTextToHtml(right.text, { forWord })}` : ''}</td>
              </tr>`);
            }
            bodyHtml = `<table class="opts-table">${rows.join('')}</table>`;
          }
        }

        return `<div class="paper-question">
          ${passageHtml}
          <div class="q-prompt">
            <strong>${isEn ? `Question ${q.number}` : `Câu ${q.number}`}</strong>
            <span class="q-pts">(${q.points.toFixed(1)}${isEn ? ' pts' : 'đ'})</span>:
            ${renderRichTextToHtml(q.prompt, { forWord })}${typeHint}
          </div>
          ${mediaHtml}
          ${bodyHtml}
        </div>`;
      })
      .join('');

    const studentBoxHtml = includeStudentBox
      ? `<table class="student-box">
          <tr>
            <td style="width:42%;"><strong>${isEn ? 'Full Name:' : 'Họ và tên:'}</strong> ...............................................</td>
            <td style="width:29%;"><strong>${isEn ? 'Student ID:' : 'Mã SV:'}</strong> .........................</td>
            <td style="width:29%;"><strong>${isEn ? 'Room / Seat:' : 'Phòng / SBD:'}</strong> .................</td>
          </tr>
          <tr>
            <td><strong>${isEn ? 'Class:' : 'Lớp hành chính:'}</strong> .....................................</td>
            <td><strong>${isEn ? 'Date of Birth:' : 'Ngày sinh:'}</strong> ....................</td>
            <td><strong>${isEn ? 'Proctor Sign:' : 'Chữ ký CBCT:'}</strong> ...............</td>
          </tr>
        </table>`
      : '';

    return `<div class="paper-sheet${isLastSheet ? ' last-sheet' : ''}">
      <table class="header-table">
        <tr>
          <td class="header-left">
            <div class="upper">TRƯỜNG ĐẠI HỌC CMC</div>
            <div class="sub">${escapeHtml(department || (isEn ? 'OFFICE OF TESTING & QUALITY ASSURANCE' : 'PHÒNG KHẢO THÍ & ĐẢM BẢO CHẤT LƯỢNG'))}</div>
            <div class="rule"></div>
          </td>
          <td class="header-right">
            <div class="upper">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div class="sub">Độc lập - Tự do - Hạnh phúc</div>
            <div class="rule"></div>
          </td>
        </tr>
      </table>

      <div class="exam-title">${isEn ? 'ACADEMIC EXAMINATION PAPER' : 'ĐỀ THI KẾT THÚC / ĐÁNH GIÁ HỌC PHẦN'}</div>
      ${semester ? `<div class="exam-semester">${escapeHtml(semester)}</div>` : ''}

      <table class="meta-box">
        <tr>
          <td style="width:72%;">
            <div><strong>${isEn ? 'Course / Exam:' : 'Môn thi / Tên đề:'}</strong> ${escapeHtml(exam?.title || '')}</div>
            ${classNameLabel ? `<div><strong>${isEn ? 'Class:' : 'Lớp học phần:'}</strong> ${escapeHtml(classNameLabel)}</div>` : ''}
            <div>
              <strong>${isEn ? 'Duration:' : 'Thời gian làm bài:'}</strong> ${escapeHtml(exam?.duration || 0)} ${isEn ? 'minutes' : 'phút'}
              &nbsp;&nbsp;|&nbsp;&nbsp;
              <strong>${isEn ? 'Questions / Scale:' : 'Số câu / Thang điểm:'}</strong> ${variant.questions.length} ${isEn ? 'Qs' : 'câu'} · ${variant.totalPoints.toFixed(1)}${isEn ? ' pts' : ' điểm'}
            </div>
            <div>
              <strong>${isEn ? 'Exam Date:' : 'Ngày thi:'}</strong> ${escapeHtml(examDate || '....../....../202....')}
              &nbsp;&nbsp;|&nbsp;&nbsp;
              <strong>${isEn ? 'Original Code:' : 'Mã ngân hàng:'}</strong> ${escapeHtml(exam?.exam_code || '—')}
            </div>
            ${examRuleNote ? `<div class="rule-note"><em>${escapeHtml(examRuleNote)}</em></div>` : ''}
          </td>
          <td class="code-box-cell">
            <div class="code-box">
              <div class="code-label">${isEn ? 'EXAM CODE' : 'MÃ ĐỀ THI'}</div>
              <div class="code-value">${escapeHtml(variant.code)}</div>
            </div>
          </td>
        </tr>
      </table>

      ${studentBoxHtml}

      <div class="questions-wrap">${qBlocksHtml}</div>

      <div class="end-marker">
        --- ${isEn ? `END OF EXAM (CODE ${escapeHtml(variant.code)})` : `HẾT (MÃ ĐỀ ${escapeHtml(variant.code)})`} ---
      </div>
      <div class="end-note">
        ${isEn ? '(Candidates must return the question paper if required by the proctor)' : '(Cán bộ coi thi không giải thích gì thêm)'}
      </div>

      <table class="sig-table">
        <tr>
          <td class="sig-col">
            <div class="sig-role">${isEn ? 'DEPARTMENT APPROVAL' : 'DUYỆT KHOA / BỘ MÔN'}</div>
            <div class="sig-note">${isEn ? '(Signature & Full Name)' : '(Ký và ghi rõ họ tên)'}</div>
            <div class="sig-space"></div>
          </td>
          <td class="sig-col">
            <div class="sig-role">${isEn ? 'EXAMINER / LECTURER' : 'GIẢNG VIÊN RA ĐỀ'}</div>
            <div class="sig-note">${isEn ? '(Signature & Full Name)' : '(Ký và ghi rõ họ tên)'}</div>
            <div class="sig-space"></div>
            ${teacherName ? `<div class="sig-name">${escapeHtml(teacherName)}</div>` : ''}
          </td>
        </tr>
      </table>
    </div>`;
  };

  const renderAnswerKeyHtml = () => {
    const maxRows = Math.max(0, ...variants.map((v) => v.questions.length));
    const headerCells = variants
      .map(
        (v) =>
          `<th>${isEn ? 'Code' : 'Mã đề'} ${escapeHtml(v.code)}<br/><span style="font-weight:400;font-size:8pt;">(${v.questions.length} ${isEn ? 'Qs' : 'câu'} / ${v.totalPoints.toFixed(1)}đ)</span></th>`
      )
      .join('');

    const bodyRows = Array.from({ length: maxRows }, (_, idx) => {
      const cells = variants
        .map((v) => {
          const q = v.questions[idx];
          if (!q) return `<td class="center muted">—</td>`;
          return `<td class="center ans-cell"><strong>${escapeHtml(q.mappedCorrect || '—')}</strong><br/><span class="pts-sub">(${q.points.toFixed(1)}đ)</span></td>`;
        })
        .join('');
      return `<tr><td class="center"><strong>${isEn ? `Q${idx + 1}` : `Câu ${idx + 1}`}</strong></td>${cells}</tr>`;
    }).join('');

    let explanationsHtml = '';
    if (includeExplanations && variants[0]) {
      const expItems = variants[0].questions
        .map(
          (q) =>
            `<div class="exp-item">
              <strong>${isEn ? `Q${q.number}` : `Câu ${q.number}`} (${isEn ? 'Code' : 'Mã'} ${escapeHtml(variants[0].code)}) — ${isEn ? 'Key' : 'Đáp án'}: ${escapeHtml(q.mappedCorrect)}:</strong>
              ${q.explanation ? renderRichTextToHtml(q.explanation, { forWord }) : `<em>${isEn ? 'No explanation provided.' : 'Chưa có giải thích chi tiết.'}</em>`}
            </div>`
        )
        .join('');
      explanationsHtml = `<div class="exp-section">
        <div class="exp-heading">${isEn ? `Detailed Explanations (Reference Code ${escapeHtml(variants[0].code)})` : `Hướng dẫn chấm & Giải thích chi tiết (Đối chiếu Mã đề ${escapeHtml(variants[0].code)})`}</div>
        ${expItems}
      </div>`;
    }

    return `<div class="paper-sheet last-sheet">
      <table class="header-table">
        <tr>
          <td class="header-left">
            <div class="upper">TRƯỜNG ĐẠI HỌC CMC</div>
            <div class="sub">${escapeHtml(department || (isEn ? 'OFFICE OF TESTING & QUALITY ASSURANCE' : 'PHÒNG KHẢO THÍ & ĐẢM BẢO CHẤT LƯỢNG'))}</div>
            <div class="rule"></div>
          </td>
          <td class="header-right">
            <div class="upper">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div class="sub">Độc lập - Tự do - Hạnh phúc</div>
            <div class="rule"></div>
          </td>
        </tr>
      </table>

      <div class="exam-title">${isEn ? 'OFFICIAL MASTER ANSWER KEY' : 'PHIẾU ĐÁP ÁN & HƯỚNG DẪN CHẤM THI'}</div>
      <div class="exam-semester">${escapeHtml(exam?.title || '')} (${escapeHtml(exam?.exam_code || '')})</div>
      <div class="key-meta">
        ${isEn ? 'Exam Codes' : 'Danh sách mã đề'}: <strong>${variants.map((v) => escapeHtml(v.code)).join(', ')}</strong>
        ${classNameLabel ? ` &nbsp;|&nbsp; ${isEn ? 'Class' : 'Lớp HP'}: <strong>${escapeHtml(classNameLabel)}</strong>` : ''}
        ${examDate ? ` &nbsp;|&nbsp; ${isEn ? 'Date' : 'Ngày thi'}: <strong>${escapeHtml(examDate)}</strong>` : ''}
      </div>

      <table class="key-table">
        <thead>
          <tr>
            <th style="width:68px;">${isEn ? 'Q#' : 'Câu'}</th>
            ${headerCells}
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
      </table>

      ${explanationsHtml}

      <table class="sig-table">
        <tr>
          <td class="sig-col">
            <div class="sig-role">${isEn ? 'DEPARTMENT APPROVAL' : 'DUYỆT KHOA / BỘ MÔN'}</div>
            <div class="sig-note">${isEn ? '(Signature & Full Name)' : '(Ký và ghi rõ họ tên)'}</div>
            <div class="sig-space"></div>
          </td>
          <td class="sig-col">
            <div class="sig-role">${isEn ? 'EXAMINER / LECTURER' : 'GIẢNG VIÊN RA ĐỀ'}</div>
            <div class="sig-note">${isEn ? '(Signature & Full Name)' : '(Ký và ghi rõ họ tên)'}</div>
            <div class="sig-space"></div>
            ${teacherName ? `<div class="sig-name">${escapeHtml(teacherName)}</div>` : ''}
          </td>
        </tr>
      </table>
    </div>`;
  };

  const sheetsHtml = [
    ...targetVariants.map((v, idx) => renderVariantSheet(v, !showKey && idx === targetVariants.length - 1)),
    ...(showKey ? [renderAnswerKeyHtml()] : []),
  ].join('\n');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="${isEn ? 'en' : 'vi'}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(exam?.exam_code || 'EXAM')} - ${isEn ? 'Paper Exam Variants' : 'Đề thi giấy nhiều mã đề'}</title>
  <style>
    ${katexCss}
    @page { size: A4 portrait; margin: 13mm 14mm; }
    @page WordSection1 { size: 21.0cm 29.7cm; margin: 1.3cm 1.4cm 1.3cm 1.4cm; }
    div.WordSection1 { page: WordSection1; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px 20px;
      background: #ffffff;
      color: #0f172a;
      font-family: "Times New Roman", Times, Georgia, serif;
      font-size: 11.5pt;
      line-height: 1.42;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    @media print {
      body { padding: 0; }
    }
    .paper-sheet {
      page-break-after: always;
      break-after: page;
      padding-bottom: 18px;
      margin-bottom: 24px;
      border-bottom: 1px dashed #cbd5e1;
    }
    .paper-sheet.last-sheet {
      page-break-after: auto;
      break-after: auto;
      border-bottom: none;
      margin-bottom: 0;
      padding-bottom: 0;
    }
    @media print {
      .paper-sheet { border-bottom: none; margin-bottom: 0; padding-bottom: 0; }
    }
    table.header-table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    table.header-table td { border: none; padding: 2px 4px; vertical-align: top; text-align: center; width: 50%; }
    .upper { font-weight: 700; font-size: 10.5pt; text-transform: uppercase; }
    .sub { font-weight: 700; font-size: 10.5pt; margin-top: 2px; }
    .rule { width: 125px; height: 1px; background: #0f172a; margin: 4px auto 0; }
    .exam-title { text-align: center; font-size: 13.5pt; font-weight: 700; text-transform: uppercase; margin: 8px 0 2px; }
    .exam-semester { text-align: center; font-size: 10.5pt; font-style: italic; color: #334155; margin-bottom: 8px; }
    .key-meta { text-align: center; font-size: 10pt; margin-bottom: 10px; color: #1e293b; }
    table.meta-box { width: 100%; border-collapse: collapse; border: 1px solid #334155; margin-bottom: 8px; font-size: 10.5pt; }
    table.meta-box td { padding: 6px 10px; vertical-align: middle; }
    .code-box-cell { width: 28%; text-align: center; border-left: 1px solid #334155; background: #f8fafc; }
    .code-box { display: inline-block; border: 2px solid #0f172a; padding: 4px 14px; background: #ffffff; }
    .code-label { font-size: 8.5pt; font-weight: 700; letter-spacing: 0.6px; }
    .code-value { font-size: 16pt; font-weight: 700; font-family: "Courier New", Courier, monospace; line-height: 1.15; }
    .rule-note { margin-top: 3px; font-size: 9.5pt; color: #334155; }
    table.student-box { width: 100%; border-collapse: collapse; border: 1px solid #64748b; margin-bottom: 12px; font-size: 10pt; background: #f8fafc; }
    table.student-box td { border: none; padding: 4px 8px; }
    .paper-question { margin-bottom: 10px; page-break-inside: avoid; break-inside: avoid; }
    .passage-box { border: 1px solid #64748b; background: #f8fafc; padding: 7px 10px; margin: 8px 0 6px; font-size: 10.5pt; }
    .passage-title { font-weight: 700; margin-bottom: 4px; }
    .q-prompt { margin-bottom: 4px; }
    .q-pts { font-size: 9.5pt; color: #475569; font-weight: 400; }
    .q-hint { font-style: italic; font-size: 9.5pt; color: #475569; }
    .q-media { margin: 5px 0 6px 14px; }
    .q-media img { max-width: 90%; max-height: 210px; border: 1px solid #cbd5e1; object-fit: contain; }
    .q-audio-note { margin: 3px 0 5px 14px; font-style: italic; font-size: 9.5pt; color: #1d4ed8; }
    table.opts-table { width: 100%; border-collapse: collapse; margin: 2px 0 4px 12px; font-size: 11pt; }
    table.opts-table td.opt-cell { border: none; padding: 2px 10px 2px 0; vertical-align: top; }
    table.opts-table td.opt-cell.half { width: 50%; }
    .short-answer-lines { margin: 5px 0 8px 14px; font-size: 10.5pt; color: #334155; }
    .inline-code { font-family: "Courier New", Courier, monospace; font-size: 9.5pt; background: #f1f5f9; padding: 1px 4px; border: 1px solid #cbd5e1; }
    pre.code-block { font-family: "Courier New", Courier, monospace; font-size: 9pt; background: #f8fafc; border: 1px solid #cbd5e1; padding: 6px 8px; margin: 4px 0; white-space: pre-wrap; }
    .math-block { text-align: center; margin: 6px 0; }
    .end-marker { text-align: center; font-weight: 700; margin-top: 14px; letter-spacing: 0.8px; }
    .end-note { text-align: center; font-style: italic; font-size: 9.5pt; color: #475569; margin-top: 2px; }
    table.sig-table { width: 100%; border-collapse: collapse; margin-top: 12px; page-break-inside: avoid; }
    table.sig-table td.sig-col { border: none; width: 50%; text-align: center; vertical-align: top; padding-top: 6px; }
    .sig-role { font-weight: 700; font-size: 10pt; text-transform: uppercase; }
    .sig-note { font-style: italic; font-size: 9pt; color: #475569; margin-top: 2px; }
    .sig-space { height: 50px; }
    .sig-name { font-weight: 700; font-size: 10.5pt; }
    table.key-table { width: 100%; border-collapse: collapse; font-size: 10pt; margin-top: 8px; }
    table.key-table th, table.key-table td { border: 1px solid #334155; padding: 5px 6px; vertical-align: middle; }
    table.key-table th { background: #dbeafe; font-weight: 700; text-align: center; }
    table.key-table tbody tr:nth-child(even) td { background: #f8fafc; }
    td.center { text-align: center; }
    td.ans-cell { color: #065f46; font-family: "Courier New", Courier, monospace; }
    .pts-sub { font-size: 8pt; color: #64748b; font-family: "Times New Roman", serif; }
    .muted { color: #64748b; }
    .exp-section { margin-top: 14px; border-top: 1px solid #94a3b8; padding-top: 10px; font-size: 10pt; }
    .exp-heading { font-weight: 700; margin-bottom: 6px; text-transform: uppercase; font-size: 10pt; }
    .exp-item { margin-bottom: 5px; line-height: 1.4; }
  </style>
</head>
<body>
  <div class="WordSection1">${sheetsHtml}</div>
</body>
</html>`;
}

export default function PaperExamExportModal({
  exam,
  questions = [],
  classNameLabel = '',
  semesterLabel = '',
  teacherName = '',
  initialDepartment = '',
  onClose,
}) {
  const { lang, tr } = useLanguage();
  const iframeRef = useRef(null);

  const matrixSpec = useMemo(() => getDynamicMatrixSpec(exam), [exam]);

  const [variantCount, setVariantCount] = useState(4);
  const [startCode, setStartCode] = useState(101);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [applyDynamicMatrix, setApplyDynamicMatrix] = useState(() => matrixSpec.hasDynamicTotal);
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);
  const [includeExplanations, setIncludeExplanations] = useState(false);
  const [includeStudentBox, setIncludeStudentBox] = useState(true);
  const [showHeaderEdit, setShowHeaderEdit] = useState(false);

  const [department, setDepartment] = useState(initialDepartment || '');
  const [semester, setSemester] = useState(semesterLabel || tr('Học kỳ 1 · Năm học 2026–2027', 'Semester 1 · 2026–2027'));
  const [examDate, setExamDate] = useState(() => {
    const src = exam?.start_time ? new Date(exam.start_time) : new Date();
    if (Number.isNaN(src.getTime())) return new Date().toLocaleDateString('vi-VN');
    return src.toLocaleDateString('vi-VN');
  });
  const [examRuleNote, setExamRuleNote] = useState(
    tr('Quy chế: Sinh viên không được sử dụng tài liệu và thiết bị điện tử.', 'Rule: Closed-book examination. Electronic devices are prohibited.')
  );

  const [activeTab, setActiveTab] = useState('0'); // '0'..N-1 | 'key' | 'all'
  const [iframeHeight, setIframeHeight] = useState(1060);
  const [imageDataMap, setImageDataMap] = useState({});

  // Preload authenticated question images as inline base64 data URLs so images
  // render reliably inside the isolated preview iframe, PDF printouts, AND Word (.doc) downloads!
  useEffect(() => {
    let active = true;
    const imageUrls = Array.from(
      new Set(
        questions
          .filter((q) => q.media_url && q.media_type === 'image')
          .map((q) => q.media_url)
      )
    );
    if (imageUrls.length === 0) return undefined;

    (async () => {
      const nextMap = {};
      await Promise.all(
        imageUrls.map(async (url) => {
          try {
            const path = url.startsWith('/api/') ? url.slice(4) : url;
            const res = await api.get(path, { responseType: 'blob' });
            const dataUrl = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(res.data);
            });
            if (typeof dataUrl === 'string') {
              nextMap[url] = dataUrl;
            }
          } catch {
            // Keep fallback URL if fetch fails
          }
        })
      );
      if (active && Object.keys(nextMap).length > 0) {
        setImageDataMap(nextMap);
      }
    })();

    return () => {
      active = false;
    };
  }, [questions]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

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
          applyDynamicMatrix,
        })
      );
    }
    return out;
  }, [exam, questions, safeVariantCount, safeStartCode, shuffleQuestions, shuffleOptions, applyDynamicMatrix]);

  const resolvedTab =
    activeTab === 'key' || activeTab === 'all'
      ? activeTab
      : Number(activeTab) < variants.length
        ? activeTab
        : '0';

  const commonDocOptions = useMemo(
    () => ({
      exam,
      variants,
      includeAnswerKey,
      includeExplanations,
      includeStudentBox,
      department,
      semester,
      examDate,
      classNameLabel,
      teacherName,
      examRuleNote,
      imageDataMap,
      lang,
    }),
    [
      exam,
      variants,
      includeAnswerKey,
      includeExplanations,
      includeStudentBox,
      department,
      semester,
      examDate,
      classNameLabel,
      teacherName,
      examRuleNote,
      imageDataMap,
      lang,
    ]
  );

  const previewHtml = useMemo(() => {
    if (questions.length === 0) return '';
    const renderMode = resolvedTab === 'key' ? 'key' : resolvedTab === 'all' ? 'all' : 'single';
    const selectedVariantIdx = renderMode === 'single' ? Number(resolvedTab) || 0 : 0;
    return buildPaperExamDocumentHtml({
      ...commonDocOptions,
      renderMode,
      selectedVariantIdx,
      forWord: false,
    });
  }, [questions.length, resolvedTab, commonDocOptions]);

  const syncIframeHeight = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (!doc?.body) return;
      const contentH = Math.max(doc.body.scrollHeight, doc.documentElement?.scrollHeight || 0);
      if (contentH > 200) {
        setIframeHeight(Math.max(contentH + 40, 960));
      }
    } catch {
      // Ignore detached iframe
    }
  };

  const handlePrintAll = () => {
    if (questions.length === 0) return;
    const fullPrintHtml = buildPaperExamDocumentHtml({
      ...commonDocOptions,
      renderMode: 'all',
      forWord: false,
    });
    printHtmlViaIframe(fullPrintHtml);
  };

  const handleDownloadWord = () => {
    if (questions.length === 0) return;
    const wordHtml = buildPaperExamDocumentHtml({
      ...commonDocOptions,
      renderMode: 'all',
      forWord: true,
    });
    downloadWordReport(
      wordHtml,
      `de-thi-giay-${exam?.exam_code || exam?.id || 'exam'}-${safeVariantCount}-ma-de`
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl w-full max-w-6xl h-[93vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {tr('Xuất Đề thi giấy chuẩn ĐH CMC (Nhiều Mã đề & Phiếu đáp án)', 'CMC University Multi-Code Paper Exam Generator')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                'Bản xem trước A4 bên dưới chính xác 100% với bản In PDF & Word (.doc) — hỗ trợ đầy đủ quốc hiệu, công thức Toán KaTeX, hình ảnh và ngắt trang từng mã đề.',
                'WYSIWYG A4 preview matching PDF Print & Word (.doc) — includes official header, KaTeX math, embedded images, and per-code page breaks.'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowHeaderEdit((v) => !v)}
              className={`btn-secondary btn-sm text-xs ${showHeaderEdit ? 'ring-2 ring-blue-500/40 border-blue-400' : ''}`}
            >
              {tr('Chỉnh tiêu đề / Học kỳ', 'Edit Paper Header')}
            </button>
            <button
              type="button"
              onClick={handleDownloadWord}
              disabled={questions.length === 0}
              className="btn-primary btn-sm text-xs bg-emerald-600 hover:bg-emerald-700 whitespace-nowrap"
            >
              {tr('Lưu Word (.doc)', 'Download Word (.doc)')}
            </button>
            <button
              type="button"
              onClick={handlePrintAll}
              disabled={questions.length === 0}
              className="btn-primary btn-sm text-xs whitespace-nowrap"
            >
              {tr(`In / Lưu PDF (${variants.length} mã đề)`, `Print / PDF (${variants.length} codes)`)}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Đóng', 'Close')}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xl leading-none"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Config Bar */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-600 dark:text-slate-300">{tr('Số mã đề:', 'Codes:')}</span>
            <select
              value={safeVariantCount}
              onChange={(e) => setVariantCount(Number(e.target.value))}
              className="input py-1 text-xs w-24"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {tr(`${n} mã đề`, `${n} code(s)`)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-600 dark:text-slate-300">{tr('Bắt đầu:', 'Start:')}</span>
            <input
              type="number"
              min={1}
              max={999}
              value={startCode}
              onChange={(e) => setStartCode(e.target.value)}
              className="input py-1 text-xs font-mono w-20"
            />
          </div>

          {matrixSpec.hasDynamicTotal && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 font-semibold">
              <input
                type="checkbox"
                checked={applyDynamicMatrix}
                onChange={(e) => setApplyDynamicMatrix(e.target.checked)}
                className="rounded border-indigo-300 text-indigo-600"
              />
              <span>
                {matrixSpec.hasMatrix
                  ? tr(
                      `Rút theo ma trận (${matrixSpec.easy} Dễ · ${matrixSpec.medium} TB · ${matrixSpec.hard} Khó = ${matrixSpec.total} câu/mã)`,
                      `Use matrix (${matrixSpec.easy}E · ${matrixSpec.medium}M · ${matrixSpec.hard}H = ${matrixSpec.total} Qs)`
                    )
                  : tr(`Rút động ${matrixSpec.total}/${questions.length} câu mỗi mã`, `Draw ${matrixSpec.total}/${questions.length} Qs per code`)}
              </span>
            </label>
          )}

          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={shuffleQuestions}
              onChange={(e) => setShuffleQuestions(e.target.checked)}
              className="rounded border-slate-300 text-[#0055B8]"
            />
            <span>{tr('Trộn câu hỏi', 'Shuffle Qs')}</span>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={shuffleOptions}
              onChange={(e) => setShuffleOptions(e.target.checked)}
              className="rounded border-slate-300 text-[#0055B8]"
            />
            <span>{tr('Trộn A/B/C/D', 'Shuffle A/B/C/D')}</span>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeStudentBox}
              onChange={(e) => setIncludeStudentBox(e.target.checked)}
              className="rounded border-slate-300 text-[#0055B8]"
            />
            <span>{tr('Khung Họ tên/MSSV', 'Student box')}</span>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeAnswerKey}
              onChange={(e) => setIncludeAnswerKey(e.target.checked)}
              className="rounded border-slate-300 text-[#0055B8]"
            />
            <span>{tr('Kèm Phiếu đáp án', 'Answer Key')}</span>
          </label>

          {includeAnswerKey && (
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeExplanations}
                onChange={(e) => setIncludeExplanations(e.target.checked)}
                className="rounded border-slate-300 text-[#0055B8]"
              />
              <span>{tr('Kèm lời giải', 'Explanations')}</span>
            </label>
          )}
        </div>

        {/* Optional Editable Header Fields */}
        {showHeaderEdit && (
          <div className="px-5 py-3 bg-blue-50/60 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('Khoa / Đơn vị chủ quản', 'Department / Unit')}
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder={tr('VD: Khoa Công nghệ thông tin', 'e.g. Faculty of IT')}
                className="input py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('Học kỳ / Năm học', 'Semester / Term')}
              </label>
              <input
                type="text"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="input py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('Ngày thi', 'Exam Date')}
              </label>
              <input
                type="text"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="input py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {tr('Ghi chú quy chế', 'Exam Rule Note')}
              </label>
              <input
                type="text"
                value={examRuleNote}
                onChange={(e) => setExamRuleNote(e.target.value)}
                className="input py-1.5 text-xs"
              />
            </div>
          </div>
        )}

        {/* Preview Code Tabs */}
        <div className="px-5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto bg-white dark:bg-slate-900">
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
              {tr(`Mã đề ${v.code}`, `Code ${v.code}`)} ({v.questions.length}c · {v.totalPoints.toFixed(1)}đ)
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
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
              resolvedTab === 'all'
                ? 'bg-slate-800 dark:bg-sky-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {tr(`Xem trọn bộ in (${variants.length} mã)`, `Preview Full Pack (${variants.length})`)}
          </button>
        </div>

        {/* Isolated WYSIWYG A4 Paper Preview Iframe */}
        <div className="flex-1 overflow-auto bg-slate-200/85 dark:bg-slate-950 p-3 sm:p-6">
          {questions.length === 0 ? (
            <div className="p-12 text-center text-sm text-slate-500">
              {tr('Đề thi chưa có câu hỏi nào để xuất đề giấy.', 'No questions available to export.')}
            </div>
          ) : (
            <div
              className="mx-auto cmc-btn-white bg-white shadow-xl border border-slate-300 rounded-sm overflow-hidden"
              style={{ width: 'min(100%, 820px)' }}
            >
              <iframe
                ref={iframeRef}
                title={tr('Xem trước Đề thi giấy A4', 'A4 Paper Exam Preview')}
                srcDoc={previewHtml}
                onLoad={syncIframeHeight}
                className="w-full border-0 cmc-btn-white bg-white block"
                style={{ height: `${iframeHeight}px`, backgroundColor: '#ffffff' }}
              />
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
