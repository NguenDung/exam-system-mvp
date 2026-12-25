/**
 * Self-contained A4 Report HTML generator, Word (.doc) exporter, and Print-to-PDF helper
 * for official CMC University Exam Score Sheets and Class Gradebooks.
 * Uses table-based header/signature layout so both browser Print-to-PDF and Microsoft Word (.doc)
 * render crisp A4 alignment regardless of Dark Mode or seasonal themes.
 */

export function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateTime(iso, locale) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function normalizeScore10(score, maxPoints) {
  const denom = Number(maxPoints) > 0 ? Number(maxPoints) : 10;
  const val = (Number(score || 0) / denom) * 10;
  return Math.max(0, Math.min(10, Math.round(val * 100) / 100));
}

function classifyScore10(score, maxPoints, isEn = false) {
  const normalized = normalizeScore10(score, maxPoints);
  if (normalized >= 8.5) return isEn ? 'Excellent (A)' : 'Xuất sắc (A)';
  if (normalized >= 7.0) return isEn ? 'Good (B)' : 'Giỏi (B)';
  if (normalized >= 5.5) return isEn ? 'Fair (C)' : 'Khá (C)';
  if (normalized >= 4.0) return isEn ? 'Average (D)' : 'Trung bình (D)';
  return isEn ? 'Fail (F)' : 'Chưa đạt (F)';
}

function sanitizeFileSegment(val, fallback = 'report') {
  const cleaned = String(val || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

/**
 * Reliably prints a self-contained HTML document via a hidden iframe (never blocked by popup blockers)
 * and keeps the iframe alive until afterprint fires (or a generous 60s safety timeout).
 */
export function printHtmlViaIframe(htmlDoc) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 800);
  };

  const win = iframe.contentWindow;
  const doc = win?.document;
  if (!win || !doc) {
    cleanup();
    return false;
  }

  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      win.addEventListener('afterprint', cleanup, { once: true });
      win.focus();
      win.print();
    } catch {
      cleanup();
    }
    // Safety fallback in case browser doesn't fire afterprint
    setTimeout(cleanup, 60000);
  };

  iframe.onload = () => setTimeout(triggerPrint, 250);

  doc.open();
  doc.write(htmlDoc);
  doc.close();

  // Fallback if onload doesn't fire after doc.close()
  setTimeout(triggerPrint, 450);

  return true;
}

/**
 * Downloads an HTML-based A4 document as a Microsoft Word-compatible `.doc` file (with UTF-8 BOM).
 */
export function downloadWordReport(htmlDoc, filenameBase = 'bien-ban-a4') {
  const safeBase = sanitizeFileSegment(filenameBase, 'bien-ban-a4');
  const filename = safeBase.endsWith('.doc') ? safeBase : `${safeBase}.doc`;
  const blob = new Blob(['\ufeff', htmlDoc], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (link.parentNode) link.parentNode.removeChild(link);
    URL.revokeObjectURL(url);
  }, 500);
  return filename;
}

function buildBaseStyles(landscape = false) {
  return `
    @page {
      size: A4 ${landscape ? 'landscape' : 'portrait'};
      margin: 12mm 13mm;
    }
    @page WordSection1 {
      size: ${landscape ? '29.7cm 21.0cm' : '21.0cm 29.7cm'};
      mso-page-orientation: ${landscape ? 'landscape' : 'portrait'};
      margin: 1.2cm 1.3cm 1.2cm 1.3cm;
    }
    div.WordSection1 { page: WordSection1; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 18px 22px;
      color: #0f172a;
      background: #ffffff;
      font-family: "Times New Roman", Times, Georgia, serif;
      font-size: 11pt;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    @media print {
      body { padding: 0; }
    }
    table.layout-table {
      width: 100%;
      border-collapse: collapse;
      border: none;
      margin-bottom: 10px;
    }
    table.layout-table td {
      border: none;
      padding: 2px 6px;
      vertical-align: top;
    }
    .header-col {
      text-align: center;
      width: 50%;
    }
    .header-upper {
      font-weight: 700;
      font-size: 10.5pt;
      text-transform: uppercase;
      letter-spacing: 0.2px;
    }
    .header-sub {
      font-weight: 700;
      font-size: 10.5pt;
      margin-top: 2px;
    }
    .header-rule {
      width: 130px;
      height: 1px;
      background: #0f172a;
      margin: 4px auto 0;
    }
    .doc-title {
      text-align: center;
      font-size: 14.5pt;
      font-weight: 700;
      text-transform: uppercase;
      margin: 10px 0 3px;
      letter-spacing: 0.4px;
    }
    .doc-subtitle {
      text-align: center;
      font-size: 11pt;
      font-style: italic;
      color: #334155;
      margin-bottom: 12px;
    }
    table.meta-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
      background: #f8fafc;
      border: 1px solid #94a3b8;
      font-size: 10pt;
    }
    table.meta-table td {
      border: 1px solid #e2e8f0;
      padding: 5px 10px;
      width: 50%;
      vertical-align: top;
    }
    table.kpi-table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 6px 0;
      margin: 0 -6px 12px -6px;
    }
    table.kpi-table td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: center;
      width: 25%;
      background: #ffffff;
    }
    .kpi-label { font-size: 8.5pt; text-transform: uppercase; color: #475569; }
    .kpi-val { font-size: 12.5pt; font-weight: 700; margin-top: 2px; color: #0f172a; }
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: ${landscape ? '9.2pt' : '9.8pt'};
    }
    table.data-table th, table.data-table td {
      border: 1px solid #334155;
      padding: 4.5px 6px;
      vertical-align: middle;
    }
    table.data-table th {
      background: #dbeafe;
      color: #0f172a;
      font-weight: 700;
      text-align: center;
    }
    table.data-table tbody tr:nth-child(even) td {
      background: #f8fafc;
    }
    td.center { text-align: center; }
    td.right { text-align: right; font-variant-numeric: tabular-nums; }
    td.mono { font-family: "Courier New", Courier, monospace; font-size: 9pt; }
    tr { page-break-inside: avoid; }
    .warn { color: #b91c1c; font-weight: 700; }
    .muted { color: #64748b; }
    .general-note {
      margin-top: 10px;
      padding: 8px 12px;
      border: 1px dashed #94a3b8;
      background: #f8fafc;
      font-size: 10pt;
    }
    .sig-col {
      width: 50%;
      text-align: center;
      padding-top: 16px !important;
    }
    .sig-date { font-style: italic; margin-bottom: 4px; font-size: 10pt; }
    .sig-role { font-weight: 700; text-transform: uppercase; font-size: 10pt; }
    .sig-note { font-style: italic; font-size: 9pt; color: #475569; margin-top: 2px; }
    .sig-space { height: 56px; }
    .sig-name { font-weight: 700; font-size: 10.5pt; }
    .footer-note {
      margin-top: 12px;
      border-top: 1px dashed #cbd5e1;
      padding-top: 6px;
      font-size: 8.5pt;
      color: #64748b;
    }
  `;
}

/**
 * Builds the complete HTML document for an official A4 Landscape Exam Score Sheet.
 */
export function buildExamScoreReportHtml({
  exam,
  results = [],
  totalPoints = 10,
  questionCount = 0,
  classNameLabel = '',
  teacherName = '',
  department = '',
  proctorName = '',
  note = '',
  lang = 'vi',
}) {
  const isEn = lang === 'en';
  const locale = isEn ? 'en-US' : 'vi-VN';
  const now = new Date();
  const completed = results.filter((r) => r.status === 'completed');
  const maxPts = Number(totalPoints) > 0 ? Number(totalPoints) : 10;
  const passedCount = completed.filter((r) => normalizeScore10(r.score, maxPts) >= 4.0).length;
  const passRate = completed.length > 0 ? ((passedCount / completed.length) * 100).toFixed(1) : '0.0';
  const avgScore =
    completed.length > 0
      ? (completed.reduce((acc, r) => acc + Number(r.score || 0), 0) / completed.length).toFixed(2)
      : '—';
  const highest = completed.length > 0 ? Math.max(...completed.map((r) => Number(r.score || 0))).toFixed(2) : '—';
  const lowest = completed.length > 0 ? Math.min(...completed.map((r) => Number(r.score || 0))).toFixed(2) : '—';

  const modeLabel =
    exam?.exam_mode === 'practice'
      ? isEn
        ? 'Practice Mode'
        : 'Chế độ Luyện tập'
      : isEn
        ? 'Official Exam'
        : 'Thi chính thức';

  const matrixTotal =
    Number(exam?.dynamic_easy_count || 0) +
    Number(exam?.dynamic_medium_count || 0) +
    Number(exam?.dynamic_hard_count || 0);
  const questionSummary =
    matrixTotal > 0
      ? isEn
        ? `${matrixTotal} drawn / ${questionCount || exam?.question_count || 0} bank Qs`
        : `Rút ${matrixTotal} câu / Ngân hàng ${questionCount || exam?.question_count || 0} câu`
      : isEn
        ? `${questionCount || exam?.question_count || 0} questions`
        : `${questionCount || exam?.question_count || 0} câu hỏi`;

  const rowsHtml =
    results.length === 0
      ? `<tr><td colspan="11" class="center muted">${isEn ? 'No student attempts recorded yet' : 'Chưa có lượt sinh viên làm bài nào'}</td></tr>`
      : results
          .map((r, idx) => {
            const name = r.full_name || r.student_name || `SV #${r.student_id || r.user_id}`;
            const code = r.student_code || '—';
            const isDone = r.status === 'completed';
            const statusText = isDone
              ? isEn
                ? 'Submitted'
                : 'Đã nộp'
              : isEn
                ? 'In progress'
                : 'Đang làm';
            const scoreStr = isDone ? Number(r.score || 0).toFixed(2) : '—';
            const score10Val = isDone ? normalizeScore10(r.score, maxPts) : null;
            const score10Str = score10Val !== null ? score10Val.toFixed(2) : '—';
            const rankStr = isDone ? classifyScore10(r.score, maxPts, isEn) : '—';
            const isFail = score10Val !== null && score10Val < 4.0;
            const viol = Number(r.violation_count || 0);
            const submittedStr = formatDateTime(r.submitted_at, locale);
            const noteParts = [];
            if (Number(r.extra_minutes || 0) > 0) noteParts.push(`+${r.extra_minutes}p`);
            if (r.teacher_note) noteParts.push(r.teacher_note);
            return `
              <tr>
                <td class="center">${idx + 1}</td>
                <td class="center mono">${escapeHtml(code)}</td>
                <td><strong>${escapeHtml(name)}</strong><br/><span style="font-size:8pt;color:#475569;">${escapeHtml(r.email || r.student_email || '')}</span></td>
                <td class="center">${escapeHtml(statusText)}</td>
                <td class="center">${r.correct_count ?? 0}/${r.wrong_count ?? 0}</td>
                <td class="right"><strong>${escapeHtml(scoreStr)}</strong></td>
                <td class="right ${isFail ? 'warn' : ''}"><strong>${escapeHtml(score10Str)}</strong></td>
                <td class="center ${isFail ? 'warn' : ''}">${escapeHtml(rankStr)}</td>
                <td class="center ${viol > 0 ? 'warn' : ''}">${viol}</td>
                <td class="center" style="font-size:8.5pt;">${escapeHtml(submittedStr)}</td>
                <td>${escapeHtml(noteParts.join(' · ') || '—')}</td>
              </tr>
            `;
          })
          .join('');

  const dateLine = isEn
    ? `Hanoi, ${now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`
    : `Hà Nội, ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()}`;

  const trimmedNote = String(note || '').trim();
  const noteBlock = trimmedNote
    ? `<div class="general-note"><strong>${isEn ? 'General Remarks:' : 'Ghi chú / Nhận xét chung:'}</strong> ${escapeHtml(trimmedNote)}</div>`
    : '';

  return `<!DOCTYPE html>
  <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="${isEn ? 'en' : 'vi'}">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(exam?.exam_code || 'EXAM')} - ${isEn ? 'Exam Score Sheet' : 'Biên bản điểm thi'}</title>
    <style>${buildBaseStyles(true)}</style>
  </head>
  <body>
    <div class="WordSection1">
      <table class="layout-table">
        <tr>
          <td class="header-col">
            <div class="header-upper">TRƯỜNG ĐẠI HỌC CMC</div>
            <div class="header-sub">${escapeHtml(department || 'TRUNG TÂM KHẢO THÍ & ĐẢM BẢO CHẤT LƯỢNG')}</div>
            <div class="header-rule"></div>
          </td>
          <td class="header-col">
            <div class="header-upper">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div class="header-sub">Độc lập - Tự do - Hạnh phúc</div>
            <div class="header-rule"></div>
          </td>
        </tr>
      </table>

      <div class="doc-title">${isEn ? 'OFFICIAL EXAMINATION SCORE REPORT' : 'BIÊN BẢN TỔNG HỢP KẾT QUẢ THI'}</div>
      <div class="doc-subtitle">${escapeHtml(exam?.title || '')}</div>

      <table class="meta-table">
        <tr>
          <td><strong>${isEn ? 'Exam Code:' : 'Mã đề thi:'}</strong> ${escapeHtml(exam?.exam_code || '—')} &nbsp;|&nbsp; <strong>${isEn ? 'Mode:' : 'Hình thức:'}</strong> ${escapeHtml(modeLabel)}</td>
          <td><strong>${isEn ? 'Class / Scope:' : 'Lớp học phần:'}</strong> ${escapeHtml(classNameLabel || (isEn ? 'Public / All Students' : 'Công khai toàn trường'))}</td>
        </tr>
        <tr>
          <td><strong>${isEn ? 'Exam Window:' : 'Khung giờ mở:'}</strong> ${escapeHtml(formatDateTime(exam?.start_time, locale))} — ${escapeHtml(formatDateTime(exam?.end_time, locale))}</td>
          <td><strong>${isEn ? 'Duration & Scale:' : 'Thời lượng & Thang điểm:'}</strong> ${escapeHtml(exam?.duration || 0)} ${isEn ? 'min' : 'phút'} · ${escapeHtml(questionSummary)} · ${escapeHtml(maxPts.toFixed(2))}đ</td>
        </tr>
      </table>

      <table class="kpi-table">
        <tr>
          <td><div class="kpi-label">${isEn ? 'Attempts (Submitted)' : 'Lượt thi (Đã nộp)'}</div><div class="kpi-val">${results.length} (${completed.length})</div></td>
          <td><div class="kpi-label">${isEn ? 'Average Score' : 'Điểm trung bình'}</div><div class="kpi-val">${avgScore} / ${maxPts.toFixed(1)}</div></td>
          <td><div class="kpi-label">${isEn ? 'Highest / Lowest' : 'Cao nhất / Thấp nhất'}</div><div class="kpi-val">${highest} / ${lowest}</div></td>
          <td><div class="kpi-label">${isEn ? 'Pass Rate (>=4.0/10)' : 'Tỷ lệ đạt (≥4.0/10)'}</div><div class="kpi-val">${passedCount}/${completed.length} (${passRate}%)</div></td>
        </tr>
      </table>

      <table class="data-table">
        <thead>
          <tr>
            <th style="width:32px;">STT</th>
            <th style="width:80px;">${isEn ? 'Student ID' : 'Mã SV'}</th>
            <th>${isEn ? 'Full Name & Email' : 'Họ và tên thí sinh'}</th>
            <th style="width:66px;">${isEn ? 'Status' : 'Trạng thái'}</th>
            <th style="width:54px;">${isEn ? 'C/W' : 'Đúng/Sai'}</th>
            <th style="width:58px;">${isEn ? 'Raw' : 'Điểm gốc'}</th>
            <th style="width:58px;">${isEn ? 'Scale 10' : 'Hệ 10'}</th>
            <th style="width:90px;">${isEn ? 'Rank' : 'Xếp loại'}</th>
            <th style="width:46px;">${isEn ? 'Viol.' : 'Vi phạm'}</th>
            <th style="width:94px;">${isEn ? 'Submitted' : 'Thời gian nộp'}</th>
            <th style="width:110px;">${isEn ? 'Notes' : 'Ghi chú'}</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      ${noteBlock}

      <table class="layout-table">
        <tr>
          <td class="sig-col">
            <div class="sig-date">&nbsp;</div>
            <div class="sig-role">${isEn ? 'PROCTOR / EXAMINER' : 'CÁN BỘ COI THI / PHÒNG KHẢO THÍ'}</div>
            <div class="sig-note">${isEn ? '(Signature & Full Name)' : '(Ký và ghi rõ họ tên)'}</div>
            <div class="sig-space"></div>
            ${proctorName ? `<div class="sig-name">${escapeHtml(proctorName)}</div>` : ''}
          </td>
          <td class="sig-col">
            <div class="sig-date">${escapeHtml(dateLine)}</div>
            <div class="sig-role">${isEn ? 'COURSE INSTRUCTOR' : 'GIẢNG VIÊN PHỤ TRÁCH'}</div>
            <div class="sig-note">${isEn ? '(Signature & Full Name)' : '(Ký và ghi rõ họ tên)'}</div>
            <div class="sig-space"></div>
            <div class="sig-name">${escapeHtml(teacherName)}</div>
          </td>
        </tr>
      </table>

      <table class="layout-table footer-note">
        <tr>
          <td style="text-align:left;color:#64748b;font-size:8.5pt;">CUni Exam · CMC University Digital Examination Portal</td>
          <td style="text-align:right;color:#64748b;font-size:8.5pt;">${isEn ? 'Generated at' : 'Xuất bản lúc'}: ${escapeHtml(formatDateTime(now.toISOString(), locale))}</td>
        </tr>
      </table>
    </div>
  </body>
  </html>`;
}

/**
 * Builds the complete HTML document for an official A4 Class Gradebook.
 * Correctly maps backend ClassGradebookResponse fields (max_points, exam_scores[examId], completed_count, academic_rank).
 */
export function buildClassGradebookReportHtml({
  classroom,
  gradebookData,
  teacherName = '',
  department = '',
  proctorName = '',
  note = '',
  lang = 'vi',
}) {
  const isEn = lang === 'en';
  const locale = isEn ? 'en-US' : 'vi-VN';
  const now = new Date();
  const exams = gradebookData?.exams || [];
  const students = gradebookData?.students || [];
  const summary = gradebookData?.summary || {};
  const useLandscape = exams.length >= 3;

  const examHeaders = exams
    .map((ex) => {
      const maxPts = Number(ex.max_points ?? ex.total_points ?? 10);
      return `<th>${escapeHtml(ex.exam_code || ex.title)}<br/><span style="font-weight:400;font-size:8pt;">(/${maxPts.toFixed(1)}đ)</span></th>`;
    })
    .join('');

  const rowsHtml =
    students.length === 0
      ? `<tr><td colspan="${6 + exams.length}" class="center muted">${isEn ? 'No students enrolled' : 'Chưa có sinh viên trong lớp'}</td></tr>`
      : students
          .map((st, idx) => {
            // Support both backend object map `st.exam_scores[examId]` and legacy array `st.scores`
            const scoresByExam = st.exam_scores || {};
            const legacyMap = {};
            if (Array.isArray(st.scores)) {
              st.scores.forEach((s) => {
                legacyMap[s.exam_id] = s;
              });
            }

            const scoreCells = exams
              .map((ex) => {
                const cell = scoresByExam[ex.id] ?? scoresByExam[String(ex.id)] ?? legacyMap[ex.id];
                if (!cell || cell.status === 'not_attempted') {
                  return `<td class="center muted">${isEn ? '—' : 'Chưa thi'}</td>`;
                }
                if (cell.status === 'in_progress') {
                  return `<td class="center muted">${isEn ? 'In prog.' : 'Đang thi'}</td>`;
                }
                if (cell.score === null || cell.score === undefined) {
                  return `<td class="center muted">—</td>`;
                }
                return `<td class="right"><strong>${Number(cell.score).toFixed(2)}</strong></td>`;
              })
              .join('');

            const completedCnt = Number(st.completed_count ?? st.completed_exams ?? 0);
            const avgVal = completedCnt > 0 ? Number(st.average_score || 0).toFixed(2) : '—';
            const isAtRisk = completedCnt > 0 && Number(st.average_score || 0) < 4.0;
            const rankText = st.academic_rank || st.classification || (completedCnt > 0 ? classifyScore10(st.average_score, 10, isEn) : '—');
            return `
              <tr>
                <td class="center">${idx + 1}</td>
                <td class="center mono">${escapeHtml(st.student_code || '—')}</td>
                <td><strong>${escapeHtml(st.full_name)}</strong>${st.email ? `<br/><span style="font-size:8pt;color:#475569;">${escapeHtml(st.email)}</span>` : ''}</td>
                ${scoreCells}
                <td class="center">${completedCnt}/${exams.length}</td>
                <td class="right ${isAtRisk ? 'warn' : ''}"><strong>${avgVal}</strong></td>
                <td class="center ${isAtRisk ? 'warn' : ''}">${escapeHtml(rankText)}</td>
              </tr>
            `;
          })
          .join('');

  const dateLine = isEn
    ? `Hanoi, ${now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`
    : `Hà Nội, ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()}`;

  const trimmedNote = String(note || '').trim();
  const noteBlock = trimmedNote
    ? `<div class="general-note"><strong>${isEn ? 'General Remarks:' : 'Ghi chú / Nhận xét chung:'}</strong> ${escapeHtml(trimmedNote)}</div>`
    : '';

  const semesterText = classroom?.semester_name
    ? `${classroom.semester_name}${classroom.semester_code ? ` (${classroom.semester_code})` : ''}`
    : isEn
      ? 'Current Academic Term'
      : 'Học kỳ hiện hành';

  return `<!DOCTYPE html>
  <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="${isEn ? 'en' : 'vi'}">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(classroom?.code || 'CLASS')} - ${isEn ? 'Class Gradebook' : 'Sổ điểm lớp học phần'}</title>
    <style>${buildBaseStyles(useLandscape)}</style>
  </head>
  <body>
    <div class="WordSection1">
      <table class="layout-table">
        <tr>
          <td class="header-col">
            <div class="header-upper">TRƯỜNG ĐẠI HỌC CMC</div>
            <div class="header-sub">${escapeHtml(department || 'PHÒNG ĐÀO TẠO & KHẢO THÍ')}</div>
            <div class="header-rule"></div>
          </td>
          <td class="header-col">
            <div class="header-upper">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div class="header-sub">Độc lập - Tự do - Hạnh phúc</div>
            <div class="header-rule"></div>
          </td>
        </tr>
      </table>

      <div class="doc-title">${isEn ? 'CLASS GRADEBOOK SUMMARY REPORT' : 'BẢNG TỔNG HỢP ĐIỂM LỚP HỌC PHẦN'}</div>
      <div class="doc-subtitle">${escapeHtml(classroom?.name || gradebookData?.class_name || '')} (${escapeHtml(classroom?.code || gradebookData?.class_code || '')})</div>

      <table class="meta-table">
        <tr>
          <td><strong>${isEn ? 'Class Code:' : 'Mã lớp học phần:'}</strong> ${escapeHtml(classroom?.code || gradebookData?.class_code || '—')}</td>
          <td><strong>${isEn ? 'Academic Term:' : 'Học kỳ:'}</strong> ${escapeHtml(semesterText)}</td>
        </tr>
        <tr>
          <td><strong>${isEn ? 'Lecturer:' : 'Giảng viên phụ trách:'}</strong> ${escapeHtml(teacherName || '—')}</td>
          <td><strong>${isEn ? 'Score Range:' : 'Biên độ điểm TB:'}</strong> ${isEn ? 'High' : 'Cao nhất'} ${Number(summary.highest_average || 0).toFixed(2)} · ${isEn ? 'Low' : 'Thấp nhất'} ${Number(summary.lowest_average || 0).toFixed(2)}</td>
        </tr>
      </table>

      <table class="kpi-table">
        <tr>
          <td><div class="kpi-label">${isEn ? 'Students' : 'Sĩ số lớp'}</div><div class="kpi-val">${summary.total_students ?? students.length}</div></td>
          <td><div class="kpi-label">${isEn ? 'Exams' : 'Số bài kiểm tra'}</div><div class="kpi-val">${summary.total_exams ?? exams.length}</div></td>
          <td><div class="kpi-label">${isEn ? 'Class Average (10)' : 'Điểm TB lớp (Hệ 10)'}</div><div class="kpi-val">${Number(summary.class_average || 0).toFixed(2)}</div></td>
          <td><div class="kpi-label">${isEn ? 'At Risk (<4.0)' : 'Cảnh báo (<4.0)'}</div><div class="kpi-val">${summary.at_risk_count ?? 0}</div></td>
        </tr>
      </table>

      <table class="data-table">
        <thead>
          <tr>
            <th style="width:32px;">STT</th>
            <th style="width:80px;">${isEn ? 'Student ID' : 'Mã SV'}</th>
            <th>${isEn ? 'Full Name & Email' : 'Họ và tên sinh viên'}</th>
            ${examHeaders}
            <th style="width:58px;">${isEn ? 'Done' : 'Hoàn thành'}</th>
            <th style="width:62px;">${isEn ? 'Avg (10)' : 'TB (10)'}</th>
            <th style="width:94px;">${isEn ? 'Rank' : 'Xếp loại'}</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      ${noteBlock}

      <table class="layout-table">
        <tr>
          <td class="sig-col">
            <div class="sig-date">&nbsp;</div>
            <div class="sig-role">${isEn ? 'ACADEMIC AFFAIRS' : 'XÁC NHẬN KHOA / BỘ MÔN'}</div>
            <div class="sig-note">${isEn ? '(Signature & Seal)' : '(Ký và ghi rõ họ tên)'}</div>
            <div class="sig-space"></div>
            ${proctorName ? `<div class="sig-name">${escapeHtml(proctorName)}</div>` : ''}
          </td>
          <td class="sig-col">
            <div class="sig-date">${escapeHtml(dateLine)}</div>
            <div class="sig-role">${isEn ? 'COURSE INSTRUCTOR' : 'GIẢNG VIÊN PHỤ TRÁCH'}</div>
            <div class="sig-note">${isEn ? '(Signature & Full Name)' : '(Ký và ghi rõ họ tên)'}</div>
            <div class="sig-space"></div>
            <div class="sig-name">${escapeHtml(teacherName)}</div>
          </td>
        </tr>
      </table>

      <table class="layout-table footer-note">
        <tr>
          <td style="text-align:left;color:#64748b;font-size:8.5pt;">CUni Exam · CMC University Digital Examination Portal</td>
          <td style="text-align:right;color:#64748b;font-size:8.5pt;">${isEn ? 'Generated at' : 'Xuất bản lúc'}: ${escapeHtml(formatDateTime(now.toISOString(), locale))}</td>
        </tr>
      </table>
    </div>
  </body>
  </html>`;
}

export function printExamScoreReport(params) {
  return printHtmlViaIframe(buildExamScoreReportHtml(params));
}

export function printClassGradebookReport(params) {
  return printHtmlViaIframe(buildClassGradebookReportHtml(params));
}
