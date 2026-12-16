/**
 * Role-aware, bilingual (VI/EN), typo-tolerant (Damerau-Levenshtein fuzzy),
 * teencode/abbreviation-expanding local Smart Helpdesk engine (v2)
 * for CUni Exam — CMC University Online Examination Portal.
 */

const VI_DIACRITIC_REGEX =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

// Common Vietnamese chat abbreviations, teencode & shorthand expanded before intent matching
const ABBREVIATION_MAP = {
  ttin: 'thong tin',
  tt: 'thong tin',
  hs: 'hoc sinh',
  hsinh: 'hoc sinh',
  hocsinh: 'hoc sinh',
  sv: 'sinh vien',
  svien: 'sinh vien',
  sinhvien: 'sinh vien',
  gv: 'giang vien',
  gvien: 'giang vien',
  giaovien: 'giang vien',
  giangvien: 'giang vien',
  gvcn: 'giang vien',
  ko: 'khong',
  k: 'khong',
  kh: 'khong',
  khg: 'khong',
  hok: 'khong',
  hong: 'khong',
  dc: 'duoc',
  dk: 'duoc',
  duoc: 'duoc',
  mk: 'mat khau',
  mkhau: 'mat khau',
  pw: 'password',
  pass: 'mat khau',
  sdt: 'so dien thoai',
  dthoai: 'dien thoai',
  dt: 'dien thoai',
  dchi: 'dia chi',
  diachi: 'dia chi',
  ktra: 'kiem tra',
  kt: 'kiem tra',
  ava: 'avatar',
  avt: 'avatar',
  pkhao: 'phuc khao',
  pk: 'phuc khao',
  lsu: 'lich su',
  tkhoan: 'tai khoan',
  tk: 'tai khoan',
  acc: 'tai khoan',
  ctsv: 'cong tac sinh vien',
  tbao: 'thong bao',
  tb: 'thong bao',
  ngdung: 'nguoi dung',
  sdung: 'su dung',
  lsao: 'lam sao',
  ntn: 'nhu the nao',
  bnh: 'bao nhieu',
  bn: 'bao nhieu',
  tg: 'thoi gian',
  tgian: 'thoi gian',
  bthi: 'bai thi',
  dthi: 'de thi',
  mde: 'ma de',
  mlop: 'ma lop',
  qly: 'quan ly',
  tkiem: 'tim kiem',
  rs: 'reset',
  retake: 'thi lai',
  fs: 'toan man hinh',
  full: 'toan man hinh',
  f11: 'toan man hinh',
  esc: 'toan man hinh',
  alttab: 'chuyen tab',
  xmas: 'noel',
  christmass: 'noel',
  docx: 'word',
  doc: 'word',
  yt: 'youtube',
  ytb: 'youtube',
  vid: 'video',
  pic: 'anh',
  img: 'anh',
  mp3: 'audio',
  wav: 'audio',
  tks: 'cam on',
  thks: 'cam on',
  thx: 'cam on',
  ty: 'cam on',
  tysm: 'cam on',
  oke: 'ok',
  okie: 'ok',
  uk: 'ok',
  uhm: 'ok',
  plz: 'giup',
  pls: 'giup',
  bro: 'ban',
  ad: 'admin',
  sp: 'ho tro',
  supp: 'ho tro',
  url: 'link',
  qr: 'donate',
};

const STOP_WORDS = new Set([
  'la', 'gi', 'sao', 'the', 'nao', 'nhu', 'cho', 'minh', 'toi', 'em', 'anh', 'chi', 'ban', 'oi',
  'a', 'ak', 'ah', 'nhi', 'nha', 'nhe', 'ne', 'voi', 've', 'cua', 'cac', 'nhung', 'mot', 'co',
  'duoc', 'khong', 'hay', 'va', 'thi', 'ma', 'bi', 'o', 'dau', 'tai', 'vi', 'sao', 'can', 'muon',
  'hoi', 'xem', 'lam', 'cach', 'de', 'vao', 'ra', 'len', 'xuong', 'het', 'roi', 'chua', 'nay',
  'kia', 'day', 'do', 'nay', 'xin', 'vui', 'long', 'the', 'is', 'are', 'to', 'of', 'in', 'on',
  'for', 'a', 'an', 'i', 'my', 'me', 'can', 'do', 'does', 'how', 'what', 'where', 'when', 'why',
  'please', 'want', 'need',
]);

function collapseRepeatedChars(str = '') {
  // Collapse 3+ identical consecutive chars (e.g. "thiii" -> "thi", "hiiiii" -> "hi", "quaaa" -> "qua")
  // and common Vietnamese double-vowel typing slips at word end ("laii" -> "lai", "nhuu" -> "nhu")
  return str
    .replace(/([a-z])\1{2,}/g, '$1')
    .replace(/([aeiouy])\1\b/g, '$1');
}

function stripDiacritics(raw = '') {
  return String(raw)
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeText(raw = '') {
  const base = collapseRepeatedChars(stripDiacritics(raw));
  if (!base) return '';
  return base
    .split(' ')
    .map((word) => ABBREVIATION_MAP[word] || word)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Optimal String Alignment (Damerau-Levenshtein) distance with fast early exit.
 * Catches insertions, deletions, substitutions, AND adjacent character swaps
 * (e.g., "phsuc" <-> "phuc", "mta" <-> "mat", "biem" <-> "bien", "nhapoaj" <-> "nhap").
 */
function damerauDistance(a, b, maxDist = 2) {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp = Array.from({ length: la + 1 }, () => new Array(lb + 1).fill(0));
  for (let i = 0; i <= la; i += 1) dp[i][0] = i;
  for (let j = 0; j <= lb; j += 1) dp[0][j] = j;

  for (let i = 1; i <= la; i += 1) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + cost);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[la][lb];
}

function allowedEditDistance(wordLen) {
  if (wordLen <= 3) return 0;
  if (wordLen <= 5) return 1;
  return 2;
}

function tokenFuzzyEquals(queryToken, targetToken) {
  if (queryToken === targetToken) return 1.0;
  const minLen = Math.min(queryToken.length, targetToken.length);
  const maxLen = Math.max(queryToken.length, targetToken.length);
  if (minLen < 4) return 0;
  // Prefix match for longer stems (e.g., "proctor" vs "proctoring", "fullscreen" vs "fullscren")
  if (minLen >= 5 && (queryToken.startsWith(targetToken) || targetToken.startsWith(queryToken))) {
    return 0.85;
  }
  const maxDist = allowedEditDistance(maxLen);
  const dist = damerauDistance(queryToken, targetToken, maxDist);
  if (dist === 1) return 0.82;
  if (dist === 2 && maxLen >= 6) return 0.65;
  return 0;
}

/**
 * Checks whether a multi-word phrase matches anywhere in queryTokens (exact or typo-tolerant).
 * Returns a confidence factor in [0, 1].
 */
function phraseFuzzyMatch(queryTokens, phraseStr) {
  const pTokens = phraseStr.trim().split(' ').filter(Boolean);
  if (pTokens.length === 0 || queryTokens.length === 0) return 0;

  if (pTokens.length === 1) {
    let best = 0;
    for (const qt of queryTokens) {
      const sim = tokenFuzzyEquals(qt, pTokens[0]);
      if (sim > best) best = sim;
    }
    return best;
  }

  // Sliding window with +1 slack so an extra filler word between phrase words still matches
  const windowSize = Math.min(queryTokens.length, pTokens.length + 1);
  let bestWindow = 0;

  for (let start = 0; start <= queryTokens.length - pTokens.length; start += 1) {
    const slice = queryTokens.slice(start, start + windowSize);
    let sum = 0;
    let allMatched = true;
    for (const pt of pTokens) {
      let bestTok = 0;
      for (const qt of slice) {
        const sim = tokenFuzzyEquals(qt, pt);
        if (sim > bestTok) bestTok = sim;
      }
      if (bestTok === 0) {
        allMatched = false;
        break;
      }
      sum += bestTok;
    }
    if (allMatched) {
      const avg = sum / pTokens.length;
      if (avg > bestWindow) bestWindow = avg;
    }
  }
  return bestWindow;
}

const VI_UNACCENTED_HINTS = [
  'lam sao', 'o dau', 'la gi', 'nhu nao', 'the nao', 'cua truong', 'thong tin',
  'hoc sinh', 'sinh vien', 'giang vien', 'tra cuu', 'tim kiem', 'danh ba',
  'so dien thoai', 'dien thoai', 'dia chi', 'co so', 'ban do', 'phuc khao',
  'vao lop', 'ma lop', 'vao thi', 'ma de', 'lich thi', 'tao de', 'xuat ban',
  'xoa de', 'tai su dung', 'tan dung', 'dung lai', 'kho cau hoi', 'khong sua duoc',
  'bi khoa', 'mat mang', 'rot mang', 'mat khau', 'bang diem', 'anh bia',
  'chuyen tab', 'vi pham', 'thong bao', 'lich su', 'tai khoan', 'xin chao',
  'giup minh', 'huong dan', 'ngon ngu', 'tieng anh', 'tieng viet', 'thi lai',
  'cho thi lai', 'gia han', 'thu bai', 'giam sat', 'bien ban', 'so diem',
  'luu file', 'xem truoc', 'tai lieu', 'toan man hinh', 'le hoi', 'noel',
  'giang sinh', 'chia se', 'cam on', 'tam biet', 'ung ho',
  'luu', 'xuat', 'tai', 'xem', 'cho', 'minh', 'khong', 'duoc', 'vao', 'ban', 'de', 'lop', 'diem', 'cau', 'hoi', 'cua', 'nhu', 'sao',
];

const EN_HINTS = [
  'how', 'what', 'where', 'why', 'when', 'can i', 'campus', 'address', 'location',
  'phone', 'contact', 'appeal', 'regrade', 'reuse', 'duplicate', 'question bank',
  'join class', 'enroll', 'classroom', 'schedule', 'exam code', 'create exam',
  'publish', 'delete', 'directory', 'search', 'find', 'lookup', 'student',
  'lecturer', 'teacher', 'password', 'profile', 'cover', 'offline', 'disconnect',
  'violation', 'grades', 'transcript', 'export', 'notification', 'language',
  'english', 'theme', 'hello', 'help', 'library', 'locked', 'cannot edit',
  'retake', 'reset attempt', 'proctor', 'proctoring', 'extend time', 'force submit',
  'print', 'report', 'preview', 'fullscreen', 'seasonal', 'christmas',
  'tunnel', 'share', 'thanks', 'thank you', 'bye',
];

function detectReplyLanguage(rawQuery = '', fallbackLang = 'vi') {
  if (VI_DIACRITIC_REGEX.test(rawQuery)) return 'vi';
  const normalized = normalizeText(rawQuery);
  if (!normalized) return fallbackLang;
  const padded = ` ${normalized} `;

  let viScore = 0;
  for (const token of VI_UNACCENTED_HINTS) {
    if (padded.includes(` ${token} `)) {
      viScore += token.includes(' ') ? 3 : 2;
    }
  }

  let enScore = 0;
  for (const token of EN_HINTS) {
    if (padded.includes(` ${token} `)) {
      enScore += token.includes(' ') ? 3 : 2;
    }
  }

  if (enScore > viScore) return 'en';
  if (viScore > enScore) return 'vi';
  return fallbackLang;
}

export function getSupportQuickSuggestions(role, lang = 'vi') {
  const isEn = lang === 'en';
  if (role === 'teacher') {
    return isEn
      ? [
          'How to grant a retake?',
          'Live proctoring & extend time?',
          'Preview & save A4 Word report?',
          'CMC hotline & 5 campuses?',
        ]
      : [
          'Cho sinh viên thi lại thế nào?',
          'Giám sát trực tiếp & gia hạn giờ?',
          'Xem trước & lưu biên bản A4?',
          'SĐT & địa chỉ 5 cơ sở CMC?',
        ];
  }
  return isEn
    ? [
        'How to retake an exam?',
        'How to submit a score appeal?',
        'Fullscreen & anti-cheat rules?',
        'CMC hotline & 5 campuses?',
      ]
    : [
        'Được cho thi lại thì vào đâu?',
        'Làm sao gửi phúc khảo?',
        'Quy chế toàn màn hình & vi phạm?',
        'SĐT & địa chỉ 5 cơ sở CMC?',
      ];
}

const INTENTS = [
  {
    id: 'retake_reset_exam',
    titleVi: 'Cho thi lại / Reset lượt thi',
    titleEn: 'Grant Retake / Reset Attempt',
    sampleVi: 'Cho sinh viên thi lại thế nào?',
    sampleEn: 'How to grant a retake?',
    phrases: [
      'cho thi lai', 'thi lai', 'lam lai bai', 'cap quyen thi lai', 'xoa luot thi',
      'reset luot thi', 'reset bai thi', 'thiet lap lai luot thi', 'duoc phep thi lai',
      'khong thay de thi lai', 'mo lai luot thi', 'retake exam', 'retake',
      'reset attempt', 'allow retake', 'redo exam', 'try again',
    ],
    tokenGroups: [
      ['cho', 'cap', 'reset', 'xoa', 'mo', 'duoc', 'vao', 'khong', 'grant', 'allow', 'redo'],
      ['thi lai', 'luot thi', 'lam lai', 'retake', 'attempt'],
    ],
    keywords: ['retake', 'reset'],
    reply: ({ role, isEn }) => {
      if (role === 'teacher') {
        return {
          text: isEn
            ? 'How to grant an Exam Retake (Reset Attempt) for a student:'
            : 'Cách cấp quyền Cho thi lại (Reset lượt thi) cho sinh viên:',
          bullets: isEn
            ? [
                'Open "Exams & Results" → select the exam → switch to the "Scoreboard" tab.',
                'Click "Grant Retake / Reset" on the student’s submitted or auto-submitted attempt (the exam window must still be open and the attempt cannot still be actively in progress).',
                'The student immediately receives a bell notification linking straight to /student?retake=EXAM_CODE with a green "Start Retake Now" banner.',
              ]
            : [
                'Vào "Đề thi & Kết quả" → mở đề thi → chuyển sang tab "Bảng điểm".',
                'Bấm nút "Cho thi lại" ở dòng của sinh viên đã nộp / bị tự thu bài (lưu ý: ca thi phải còn hạn đóng đề và lượt thi không còn đang làm dở).',
                'Hệ thống tự gửi chuông thông báo cho sinh viên — bấm vào sẽ mở ngay banner xanh "Bắt đầu thi lại ngay" trên trang chủ SV.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'Exams & Results →' : 'Mở Đề thi & Kết quả →', target: '/teacher' },
          ],
        };
      }
      return {
        text: isEn
          ? 'How to start your exam again after your lecturer grants a Retake:'
          : 'Cách vào thi lại ngay sau khi được giảng viên cấp quyền:',
        bullets: isEn
          ? [
              'Click the "Retake Granted" bell notification in the top bar — it jumps straight to "My Exams" with a highlighted green banner and a 1-click "Start Retake Now" button.',
              'Alternatively, go to "My Exams" and enter the Exam Code directly in the "Join Exam by Code" bar.',
              'If you haven’t received retake permission yet (e.g., after a network drop or accidental violation), contact your lecturer to reset your attempt while the exam window is still open.',
            ]
          : [
              'Bấm vào thông báo "Được phép thi lại" trên hình chuông — hệ thống sẽ dẫn thẳng tới trang "Đề thi của tôi", tự làm mới danh sách và hiện banner xanh kèm nút "Bắt đầu thi lại ngay".',
              'Hoặc bạn có thể nhập trực tiếp Mã đề thi (VD: WEB-GK) vào ô "Vào thi bằng Mã đề" ngay đầu trang chủ.',
              'Nếu chưa được mở lại lượt (ví dụ lỡ thoát toàn màn hình hoặc rớt mạng), hãy nhắn giảng viên phụ trách bấm "Cho thi lại" trước khi hết giờ đóng ca.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Go to My Exams →' : 'Về Đề thi của tôi →', target: '/student' },
        ],
      };
    },
  },
  {
    id: 'live_proctoring_extend_force',
    titleVi: 'Giám sát trực tiếp, Gia hạn giờ & Thu bài',
    titleEn: 'Live Proctoring, Extend Time & Force Submit',
    sampleVi: 'Giám sát trực tiếp & gia hạn giờ thế nào?',
    sampleEn: 'How does live proctoring & extending time work?',
    phrases: [
      'giam sat truc tiep', 'giam sat phong thi', 'coi thi truc tiep', 'theo doi dang thi',
      'gia han gio', 'gia han thoi gian', 'cong them phut', 'them gio thi', 'them phut',
      'buoc thu bai', 'thu bai som', 'ket thuc luot thi', 'live proctoring', 'live monitor',
      'extend time', 'extra minutes', 'force submit', 'proctor',
    ],
    tokenGroups: [
      ['giam sat', 'coi thi', 'theo doi', 'gia han', 'cong them', 'buoc', 'ep', 'monitor', 'extend', 'force'],
      ['truc tiep', 'phong thi', 'thoi gian', 'gio', 'phut', 'thu bai', 'dang thi', 'live', 'time', 'submit'],
    ],
    keywords: ['proctoring', 'proctor', 'gia han'],
    roleBoost: 'teacher',
    reply: ({ role, isEn }) => {
      if (role === 'student') {
        return {
          text: isEn
            ? 'How Live Proctoring affects your active Exam Room:'
            : 'Cơ chế Giám sát trực tiếp hoạt động thế nào khi bạn đang thi?',
          bullets: isEn
            ? [
                'Your exam room syncs silently every 10 seconds with the server.',
                'If your lecturer extends your time (+5m, +10m...), your countdown timer automatically increases without refreshing.',
                'If your lecturer force-submits your attempt, all saved answers are graded immediately and you are redirected to your Result page.',
              ]
            : [
                'Phòng thi tự động đồng bộ trạng thái với máy chủ mỗi 10 giây.',
                'Nếu giảng viên gia hạn thêm phút (+5p, +10p...), đồng hồ đếm ngược của bạn sẽ tự cộng thêm giờ ngay lập tức mà không cần F5.',
                'Nếu giảng viên buộc thu bài, toàn bộ đáp án đã chọn sẽ được tự chấm và chuyển thẳng sang trang Kết quả.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'My Exams →' : 'Đề thi của tôi →', target: '/student' },
          ],
        };
      }
      return {
        text: isEn
          ? 'Using the Live Proctoring Console (v1.7):'
          : 'Hướng dẫn sử dụng Bảng Giám sát trực tiếp (Live Proctoring):',
        bullets: isEn
          ? [
              'Open any published exam → click the "● Live Proctoring" tab (auto-refreshes every 5 seconds).',
              'Monitor active candidates, answered progress (e.g., 14/20), live countdowns, and real-time violation badges.',
              'Click "+5m" or "Extend Time" to add up to +180 extra minutes for a student (syncs to their exam room automatically), or click "Force Submit" with a reason to close & grade immediately.',
            ]
          : [
              'Mở chi tiết đề thi đã xuất bản → chọn tab "● Giám sát trực tiếp" (tự cập nhật mỗi 5 giây).',
              'Theo dõi trực quan số SV đang làm bài, tiến độ số câu đã chọn, đồng hồ đếm ngược và cảnh báo vi phạm tức thì.',
              'Bấm nhanh "+5p" hoặc "Gia hạn giờ" (tối đa +180 phút) để cộng giờ cho thí sinh gặp sự cố, hoặc bấm "Buộc thu bài" kèm lý do để khóa & chấm ngay.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Exams & Results →' : 'Mở Đề thi & Kết quả →', target: '/teacher' },
        ],
      };
    },
  },
  {
    id: 'report_a4_word_pdf',
    titleVi: 'Xem trước & Xuất Biên bản A4 (Word / PDF)',
    titleEn: 'Preview & Export A4 Report (Word / PDF)',
    sampleVi: 'Xem trước và lưu biên bản A4 ở đâu?',
    sampleEn: 'How to preview and save A4 Word/PDF reports?',
    phrases: [
      'bien ban', 'bien ban a4', 'in bien ban', 'xuat bien ban', 'tai bien ban', 'luu bien ban',
      'in so diem', 'xuat so diem', 'xem truoc bien ban', 'tao don', 'file word', 'luu word',
      'xuat word', 'in pdf', 'luu pdf', 'xuat pdf', 'print report', 'a4 report', 'save word',
      'export word', 'export pdf', 'gradebook report', 'score sheet',
    ],
    tokenGroups: [
      ['in', 'xuat', 'tai', 'luu', 'xem truoc', 'tao', 'print', 'export', 'save', 'download', 'preview'],
      ['bien ban', 'a4', 'word', 'pdf', 'so diem', 'don', 'report', 'sheet'],
    ],
    keywords: ['bien ban', 'a4', 'word', 'pdf'],
    roleBoost: 'teacher',
    reply: ({ role, isEn }) => {
      if (role === 'student') {
        return {
          text: isEn
            ? 'Official A4 Exam Score Sheets & Class Gradebooks are generated by Lecturers.'
            : 'Tính năng xuất Biên bản kết quả thi A4 & Sổ điểm lớp dành cho Giảng viên.',
          bullets: isEn
            ? ['As a student, you can inspect your full academic transcript & 4.0 CPA under "Grades & GPA".']
            : ['Ở vai trò sinh viên, bạn có thể theo dõi đầy đủ bảng điểm & CPA thang 4 tại mục "Bảng điểm & GPA".'],
          actions: [
            { type: 'route', label: isEn ? 'Grades & GPA →' : 'Mở Bảng điểm & GPA →', target: '/student/grades' },
          ],
        };
      }
      return {
        text: isEn
          ? 'Previewing, customizing & exporting official A4 Reports (Word .doc or PDF):'
          : 'Cách xem trước, chỉnh thông tin và lưu Biên bản A4 (file Word .doc hoặc In/PDF):',
        bullets: isEn
          ? [
              'Exam Score Sheet: Open an exam → "Scoreboard" tab → click "Preview & Export A4 Report".',
              'Class Gradebook: Open a class → "Gradebook" tab → click "Preview & Export A4 Gradebook" (auto-switches to Landscape when there are 4+ exams).',
              'Inside the Preview Modal, click "Edit Header" to customize Department, Proctor name, or General Remarks live, then choose "Save as Word (.doc)" to download directly or "Print / Save PDF".',
            ]
          : [
              'Biên bản điểm từng đề: Mở đề thi → tab "Bảng điểm" → bấm "Xem & Xuất biên bản A4".',
              'Sổ điểm lớp học phần: Mở lớp → tab "Sổ điểm lớp" → bấm "Xem & Xuất sổ điểm A4" (tự xoay khổ A4 ngang nếu có từ 4 bài thi trở lên).',
              'Trong cửa sổ Xem trước, bạn có thể bấm "Chỉnh thông tin đơn" để điền Khoa, Cán bộ coi thi, Ghi chú chung, rồi chọn "Lưu về máy (.doc Word)" hoặc "In / Lưu PDF".',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Exams & Results →' : 'Đề thi & Kết quả →', target: '/teacher' },
          { type: 'route', label: isEn ? 'Course Classes →' : 'Lớp học phần →', target: '/classes' },
        ],
      };
    },
  },
  {
    id: 'reset_student_password',
    titleVi: 'Quên mật khẩu & Cấp mật khẩu tạm 1 chạm',
    titleEn: 'Forgot Password & 1-Click Password Reset',
    sampleVi: 'Quên mật khẩu hoặc đặt lại mật khẩu SV thế nào?',
    sampleEn: 'How to reset a forgotten password?',
    phrases: [
      'quen mat khau', 'dat lai mat khau', 'cap lai mat khau', 'reset mat khau',
      'mat khau tam', 'cmc xxxxxx', 'khong dang nhap duoc', 'sai mat khau',
      'forgot password', 'reset password', 'temporary password', 'cant login',
    ],
    tokenGroups: [
      ['quen', 'dat lai', 'cap lai', 'reset', 'khoi phuc', 'forgot', 'recover'],
      ['mat khau', 'password', 'dang nhap', 'login', 'tai khoan'],
    ],
    reply: ({ role, isEn }) => {
      if (role === 'teacher') {
        return {
          text: isEn
            ? '1-Click Student Password Reset (with instant session revocation):'
            : 'Cách cấp lại mật khẩu sinh viên trong 1 chạm (kèm thu hồi phiên cũ):',
          bullets: isEn
            ? [
                'Go to "Student Accounts" (/teacher/students) → find the student → click "Reset Password".',
                'The system generates a secure one-time temporary password (format CMC-XXXXXX) and immediately revokes all active sessions on other devices.',
                'Copy the temporary password and send it to the student; they can change it anytime in Profile → Account Security.',
              ]
            : [
                'Vào mục "Tài khoản sinh viên" (/teacher/students) → tìm sinh viên cần hỗ trợ → bấm nút "Đặt lại MK".',
                'Hệ thống tự sinh mật khẩu tạm bảo mật (dạng CMC-XXXXXX) và lập tức đăng xuất mọi phiên đăng nhập cũ của tài khoản đó.',
                'Sao chép mật khẩu tạm gửi sinh viên đăng nhập lại, sau đó sinh viên có thể tự đổi mật khẩu mới trong Hồ sơ → Bảo mật.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'Student Accounts →' : 'Mở Tài khoản sinh viên →', target: '/teacher/students' },
          ],
        };
      }
      return {
        text: isEn
          ? 'Forgot your password or unable to sign in?'
          : 'Quên mật khẩu hoặc cần cấp lại mật khẩu đăng nhập?',
        bullets: isEn
          ? [
              'If you are signed in and want to change your password: go to My Profile → Account Security.',
              'If you forgot your password: ask your lecturer to click "Reset Password" in Student Accounts to receive a 1-time CMC-XXXXXX temporary password, or email Student Affairs at osa@cmcu.edu.vn.',
            ]
          : [
              'Nếu đang đăng nhập và muốn tự đổi mật khẩu: vào "Hồ sơ cá nhân" → tab "Bảo mật tài khoản".',
              'Nếu quên hẳn mật khẩu: hãy báo giảng viên phụ trách bấm "Đặt lại MK" để nhận ngay mật khẩu tạm dạng CMC-XXXXXX, hoặc liên hệ Phòng CTSV qua osa@cmcu.edu.vn.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Account Security →' : 'Mở Tab Bảo mật →', target: '/profile?tab=security' },
          { type: 'mailto', label: 'Email osa@cmcu.edu.vn', target: 'osa@cmcu.edu.vn' },
        ],
      };
    },
  },
  {
    id: 'question_types_media',
    titleVi: 'Các dạng câu hỏi (Đa đáp án, Đúng/Sai, Ảnh, Audio)',
    titleEn: 'Question Types (Multi-Choice, True/False, Image, Audio)',
    sampleVi: 'Hệ thống hỗ trợ những dạng câu hỏi nào?',
    sampleEn: 'What question types and media are supported?',
    phrases: [
      'nhieu dap an', 'da dap an', 'chon nhieu', 'dung sai', 'true false',
      'chen anh', 'hinh anh', 'file am thanh', 'am thanh', 'audio', 'nghe',
      'listening', 'dang cau hoi', 'loai cau hoi', 'khong dao cau', 'thu tu co dinh',
      'multiple choice', 'single choice', 'question type', 'upload image', 'upload audio',
    ],
    tokenGroups: [
      ['loai', 'dang', 'chen', 'tai len', 'them', 'up', 'co', 'type', 'attach', 'upload'],
      ['cau hoi', 'anh', 'hinh', 'audio', 'am thanh', 'nhieu dap an', 'dung sai', 'media', 'image'],
    ],
    keywords: ['audio', 'listening', 'multi', 'true_false'],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'CUni Exam supports 3 question types + Image & Audio attachments:'
        : 'CUni Exam hỗ trợ đầy đủ 3 dạng câu hỏi trắc nghiệm kèm Ảnh & Âm thanh:',
      bullets: isEn
        ? [
            'Single Choice (1 correct answer), Multiple Choice (choose multiple — all-or-nothing scoring), and True / False.',
            'Rich Media: Lecturers can upload diagram images (PNG/JPG/WebP) or audio tracks (MP3/WAV/OGG) for listening tests.',
            'Shuffle Control: Lecturers can enable or disable question/option randomization per exam (e.g., fixed order for Listening sections).',
            role === 'teacher'
              ? 'Auto-Save to Bank: Publishing an exam automatically saves its questions into your Question Bank for future reuse.'
              : 'During an exam, multiple-choice questions show checkboxes and a clear "Select all that apply" hint.',
          ]
        : [
            '3 dạng câu hỏi: 1 đáp án đúng (Single Choice), Nhiều đáp án đúng (Multiple Choice — chấm đúng đủ toàn phần), và Đúng / Sai (True/False).',
            'Đính kèm đa phương tiện: Hỗ trợ ảnh sơ đồ/minh họa (PNG/JPG/WebP) và file âm thanh nghe hiểu (MP3/WAV/OGG).',
            'Tùy chọn đảo đề: Giảng viên có thể bật hoặc tắt trộn thứ tự câu hỏi (ví dụ giữ cố định thứ tự cho bài thi Nghe tiếng Anh).',
            role === 'teacher'
              ? 'Tự động lưu Kho: Khi xuất bản đề thi, hệ thống tự động lưu các câu hỏi mới vào Kho câu hỏi để tái sử dụng về sau.'
              : 'Trong phòng thi, câu nhiều đáp án sẽ dùng ô tích vuông kèm nhãn nhắc rõ ràng để bạn không bị nhầm.',
          ],
      actions:
        role === 'teacher'
          ? [{ type: 'route', label: isEn ? 'Open Question Bank →' : 'Mở Kho câu hỏi →', target: '/teacher/question-bank' }]
          : [],
    }),
  },
  {
    id: 'shared_faculty_bank',
    titleVi: 'Kho đề & Kho câu hỏi dùng chung cùng Khoa',
    titleEn: 'Same-Faculty Shared Exams & Question Bank',
    sampleVi: 'Giảng viên dùng chung kho đề cùng Khoa thế nào?',
    sampleEn: 'How do lecturers share exams and questions within a faculty?',
    phrases: [
      'dung chung', 'kho chung', 'cung khoa', 'muon de', 'chia se de', 'chia se cau hoi',
      'dong nghiep', 'kho de chung', 'shared bank', 'shared exam', 'same faculty',
      'same department', 'colleague',
    ],
    tokenGroups: [
      ['dung chung', 'chia se', 'muon', 'share', 'shared'],
      ['kho', 'de', 'cau hoi', 'khoa', 'dong nghiep', 'faculty', 'department', 'bank'],
    ],
    roleBoost: 'teacher',
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'Sharing Exams & Question Bank across colleagues in the same Faculty:'
        : 'Cơ chế dùng chung Kho câu hỏi & Kho đề thi giữa giảng viên cùng Khoa:',
      bullets:
        role === 'teacher'
          ? isEn
            ? [
                'Faculty Isolation: Lecturers in the same Department (e.g., Faculty of IT) can view and clone each other’s shared exams & question bank items; other faculties remain strictly isolated.',
                'Share an exam: Inside "Exams & Results" or Exam Detail, toggle "Share with Faculty" on a published exam so colleagues see it in the "Faculty Shared Exams" tab.',
                'Share questions: In "Question Bank", toggle sharing on individual items or filter by "Shared in Faculty" when drawing questions into a draft.',
              ]
            : [
                'Phân tách theo Khoa: Chỉ các giảng viên thuộc cùng một Khoa (VD: Khoa Công nghệ thông tin) mới thấy và mượn được kho đề/câu hỏi chung của nhau; khác Khoa được tách biệt hoàn toàn.',
                'Chia sẻ đề thi: Bật nút "Chia sẻ cùng Khoa" trên đề đã xuất bản — đồng nghiệp cùng Khoa sẽ thấy ở tab "Kho đề chung cùng Khoa" và có thể bấm Dùng lại (Clone).',
                'Dùng chung câu hỏi: Trong "Kho câu hỏi" hoặc khi bấm "Chọn từ Kho", bạn có thể lọc nguồn "Kho chung cùng Khoa" để rút nhanh vào đề nháp.',
              ]
          : isEn
            ? ['Faculty exam & question sharing is an internal authoring workflow for Lecturers.']
            : ['Kho đề & câu hỏi dùng chung theo Khoa là công cụ soạn đề nội bộ dành cho Giảng viên.'],
      actions:
        role === 'teacher'
          ? [
              { type: 'route', label: isEn ? 'Exams & Results →' : 'Đề thi & Kết quả →', target: '/teacher' },
              { type: 'route', label: isEn ? 'Question Bank →' : 'Kho câu hỏi →', target: '/teacher/question-bank' },
            ]
          : [],
    }),
  },
  {
    id: 'class_announcements_materials',
    titleVi: 'Thông báo lớp, Tài liệu học tập & Xem trước PDF/Word/Excel',
    titleEn: 'Class Announcements, Study Materials & Document Preview',
    sampleVi: 'Đăng hoặc xem trước tài liệu PDF/Word/Excel ở đâu?',
    sampleEn: 'Where to upload or preview class PDF/Word/Excel materials?',
    phrases: [
      'tai lieu', 'file dinh kem', 'dinh kem file', 'xem truoc tai lieu', 'xem pdf',
      'xem word', 'xem excel', 'bang tin lop', 'thong bao lop', 'dang thong bao',
      'ghim bai', 'video youtube', 'link youtube', 'link drive', 'giao bai',
      'study material', 'attachment', 'document preview', 'preview file', 'announcement',
    ],
    tokenGroups: [
      ['tai lieu', 'file', 'pdf', 'word', 'excel', 'video', 'youtube', 'thong bao lop', 'bang tin', 'material', 'document'],
      ['xem', 'xem truoc', 'tai', 'up', 'dang', 'dinh kem', 'gui', 'preview', 'upload', 'download', 'attach'],
    ],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'Class Announcements, Study Materials & Built-in Document Preview:'
        : 'Bảng tin Lớp học phần, Đính kèm tài liệu & Xem trước trực tuyến:',
      bullets:
        role === 'teacher'
          ? isEn
            ? [
                'Open any class → "Announcements" tab → click "Post Announcement" to share one-way notices, pin important posts, paste YouTube/Google Drive links, or attach files up to 20 MB (PDF, Word, Excel, PowerPoint, ZIP, Images).',
                'Students can preview PDF, Word (.docx), Excel (.xlsx), Images, and Text directly inside the browser without leaving the app (ZIP files download directly).',
              ]
            : [
                'Mở bất kỳ lớp học phần nào → tab "Thông báo lớp" → bấm "Đăng thông báo mới" để gửi tin 1 chiều, ghim bài quan trọng, chèn link YouTube (tự hiện trình phát) / Google Drive hoặc đính kèm file tối đa 20 MB (PDF, Word, Excel, PowerPoint, ZIP, Ảnh).',
                'Sinh viên có thể bấm "Xem trước" để đọc trực tiếp PDF, Word (.docx), Excel (.xlsx), Ảnh và TXT ngay trên web không cần tải về.',
              ]
          : isEn
            ? [
                'Open "Course Classes" → select your class → view the "Announcements" tab for study guides, lecture slides, and YouTube videos.',
                'Click "Preview" on attached PDF, Word (.docx), Excel (.xlsx), or Image files to view them online immediately, or click "Download" to save locally.',
              ]
            : [
                'Vào "Lớp học phần" → chọn lớp của bạn → tab "Thông báo lớp" để xem tài liệu ôn tập, slide bài giảng và video YouTube nhúng sẵn.',
                'Bấm "Xem trước" trên các file PDF, Word (.docx), Excel (.xlsx), Ảnh hoặc TXT để đọc trực tiếp ngay trên web (file .zip nén sẽ tải về máy).',
              ],
      actions: [
        { type: 'route', label: isEn ? 'Open Course Classes →' : 'Mở Lớp học phần →', target: '/classes' },
      ],
    }),
  },
  {
    id: 'seasonal_festive_themes',
    titleVi: 'Giao diện Lễ hội (Noel, Tết, Trung thu, Halloween...)',
    titleEn: 'Seasonal Festive Themes (Christmas, Tet, Halloween...)',
    sampleVi: 'Đổi giao diện Noel / Tết / lễ hội ở đâu?',
    sampleEn: 'How to switch seasonal themes (Christmas, Tet, Halloween)?',
    phrases: [
      'giao dien le hoi', 'noel', 'giang sinh', 'tet', 'tet nguyen dan', 'trung thu',
      'halloween', 'valentine', 'tot nghiep', 'hieu ung tuyet', 'tuyet roi', 'doi theme le hoi',
      'seasonal theme', 'festive theme', 'christmas', 'lunar new year', 'mid autumn', 'graduation',
    ],
    keywords: ['noel', 'halloween', 'valentine', 'trung thu', 'giang sinh', 'festive', 'seasonal'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Switching Seasonal Campaign Skins (6 festive themes + Default):'
        : 'Cách bật / đổi 6 Giao diện Lễ hội đặc biệt trong năm:',
      bullets: isEn
        ? [
            'Click the Seasonal Theme switcher pill right on the top navigation bar (next to the Light/Dark toggle).',
            'Choose from 7 skins: Default CMC, Christmas (Noel), Lunar New Year (Tet), Mid-Autumn, Halloween, Valentine, or Graduation Gala — complete with animated snowfall/petals, hero artwork & holiday palette!',
            'Note: Inside the live Exam Room and A4 Reports, decorative effects automatically pause so exams and printed documents stay 100% distraction-free.',
          ]
        : [
            'Bấm vào nút chọn chủ đề Lễ hội ngay trên thanh tiêu đề phía trên (cạnh nút Sáng/Tối).',
            'Có sẵn 7 chế độ: Mặc định CMC, Giáng sinh (Noel), Tết Nguyên Đán, Trung thu, Halloween, Valentine và Lễ Tốt nghiệp — kèm hiệu ứng rơi nền động và banner nghệ thuật riêng.',
            'Yên tâm: Khi vào Phòng thi thật hoặc xuất Biên bản A4, hiệu ứng trang trí tự động ẩn để đảm bảo tập trung tuyệt đối.',
          ],
      actions: [],
    }),
  },
  {
    id: 'share_public_tunnel',
    titleVi: 'Mở web trên điện thoại / máy khác (Public HTTPS Link)',
    titleEn: 'Share Live App to Other PCs & Smartphones (Public HTTPS)',
    sampleVi: 'Làm sao mở web này trên điện thoại hoặc máy người khác?',
    sampleEn: 'How to share this app to another PC or phone?',
    phrases: [
      'mo tren dien thoai', 'chay tren dien thoai', 'chia se link', 'gui link cho ban',
      'may khac truy cap', 'public link', 'public url', 'tunnel', 'cloudflare', 'trycloudflare',
      'share online', 'khong can pull code', 'khong can cai docker', 'link cong khai',
      'open on phone', 'share app', 'remote access', 'lan ip',
    ],
    tokenGroups: [
      ['chia se', 'mo', 'chay', 'gui', 'truy cap', 'share', 'open', 'access'],
      ['dien thoai', 'may khac', 'link', 'tunnel', 'cong khai', 'phone', 'public', 'remote'],
    ],
    keywords: ['tunnel', 'trycloudflare', 'cloudflare'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Expose CUni Exam to any smartphone or remote PC in 1 command (zero setup for guests):'
        : 'Cách chia sẻ hệ thống sang điện thoại / máy tính khác không cần tải code:',
      bullets: isEn
        ? [
            'Windows PowerShell: run `.\\scripts\\share-online.ps1` from the project folder.',
            'macOS / Linux: run `./scripts/share-online.sh`.',
            'Within seconds you receive a free public HTTPS link (`https://...trycloudflare.com`) auto-copied to clipboard + your local WiFi LAN IP. Anyone can open it on 4G/5G/WiFi immediately.',
            'To turn off public sharing when done: run `.\\scripts\\share-online.ps1 -Stop`.',
          ]
        : [
            'Trên Windows (PowerShell): chạy lệnh `.\\scripts\\share-online.ps1` tại thư mục dự án.',
            'Trên macOS / Linux: chạy `./scripts/share-online.sh`.',
            'Script sẽ tự tạo 1 đường link HTTPS công khai miễn phí (`https://...trycloudflare.com`, tự copy vào clipboard) + link WiFi nội bộ — người khác chỉ cần bấm link trên điện thoại/máy tính là dùng ngay!',
            'Khi test xong muốn tắt chia sẻ công khai, chạy: `.\\scripts\\share-online.ps1 -Stop`.',
          ],
      actions: [],
    }),
  },
  {
    id: 'demo_accounts_login',
    titleVi: 'Tài khoản demo mẫu & Đăng nhập thử',
    titleEn: 'Demo Accounts & Quick Test Login',
    sampleVi: 'Tài khoản demo để đăng nhập thử là gì?',
    sampleEn: 'What are the demo accounts to log in?',
    phrases: [
      'tai khoan demo', 'tai khoan test', 'tai khoan mau', 'dang nhap thu', 'mat khau demo',
      'acc test', 'acc demo', 'nick test', 'reset data mau', 'du lieu mau',
      'demo account', 'test account', 'login demo', 'sample account',
    ],
    keywords: ['demo'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Built-in Demo Accounts (all use password `123456`):'
        : 'Danh sách Tài khoản Demo có sẵn để kiểm thử (mật khẩu chung: `123456`):',
      bullets: isEn
        ? [
            'Admin Lecturer (Faculty of IT): `teacher@test.com` (Nguyễn Minh Tuấn)',
            'Other Lecturers (5 total): `teacher2@test.com` → `teacher5@test.com`',
            'Students (15+ total): `student@test.com`, `student2@test.com`, `student3@test.com` ... (covering ongoing, live in-progress, upcoming, ended, and appeal workflows).',
            'Tip: Whenever Docker restarts with `RESET_DEMO_DATA_ON_START=true`, the entire pristine demo dataset automatically restores itself.',
          ]
        : [
            'Giảng viên Admin (Khoa CNTT): `teacher@test.com` (Nguyễn Minh Tuấn)',
            'Giảng viên khác (5 tài khoản): `teacher2@test.com` → `teacher5@test.com`',
            'Sinh viên (15+ tài khoản): `student@test.com`, `student2@test.com`, `student3@test.com`... (đủ dữ liệu ca đang mở, đang làm dở live, sắp mở, đã kết thúc, phúc khảo).',
            'Mẹo: Mỗi khi khởi động lại hệ thống, bộ dữ liệu mẫu gốc tự động phục hồi nguyên vẹn nên bạn test tạo/xóa thoải mái.',
          ],
      actions: [
        { type: 'route', label: isEn ? 'Campus Directory →' : 'Xem Danh bạ trường →', target: '/directory' },
      ],
    }),
  },
  {
    id: 'lookup_directory_student',
    titleVi: 'Tra cứu Danh bạ & Thông tin SV/GV',
    titleEn: 'Campus Directory & Student/Lecturer Lookup',
    sampleVi: 'Tra cứu thông tin sinh viên ở đâu?',
    sampleEn: 'How to look up student info?',
    phrases: [
      'tra cuu thong tin', 'tra cuu sinh vien', 'tra cuu hoc sinh', 'tra cuu giang vien',
      'thong tin sinh vien', 'thong tin hoc sinh', 'thong tin giang vien', 'tim sinh vien',
      'tim hoc sinh', 'tim giang vien', 'danh ba truong', 'danh ba', 'danh sach sinh vien',
      'danh sach hoc sinh', 'ma sinh vien', 'xem ho so nguoi khac', 'soi profile',
      'search student', 'find student', 'student info', 'student directory', 'lookup student',
      'campus directory', 'find lecturer', 'view profile',
    ],
    tokenGroups: [
      ['tra cuu', 'tim', 'tim kiem', 'xem', 'danh sach', 'search', 'find', 'lookup', 'directory'],
      ['sinh vien', 'hoc sinh', 'giang vien', 'nguoi dung', 'thanh vien', 'student', 'teacher', 'lecturer', 'user', 'thong tin'],
    ],
    keywords: ['danh ba', 'directory'],
    reply: ({ role, isEn }) => {
      if (role === 'teacher') {
        return {
          text: isEn
            ? 'As a Lecturer, you can look up student and faculty information in 3 places:'
            : 'Ở vai trò Giảng viên, bạn có thể tra cứu thông tin học sinh / sinh viên ở 3 nơi:',
          bullets: isEn
            ? [
                'Student Accounts (/teacher/students): Search students under your scope by name, email, or student ID; view attempt counts, edit details, or reset passwords.',
                'Campus Directory (/directory): Search all students & lecturers across CMC University, click any person to view their public profile card (Admin lecturers can also switch roles here).',
                'Course Classes (/classes): Open any class to see enrolled members and the full class gradebook.',
              ]
            : [
                'Tài khoản sinh viên (/teacher/students): Tra cứu danh sách sinh viên bạn phụ trách theo tên, email hoặc mã SV; xem số lượt thi, sửa thông tin hoặc đặt lại mật khẩu.',
                'Danh bạ trường (/directory): Tra cứu toàn bộ giảng viên & sinh viên toàn trường, bấm trực tiếp vào từng người để xem hồ sơ công khai (GV Admin có thể phân quyền tại đây).',
                'Lớp học phần (/classes): Mở từng lớp để xem danh sách thành viên trong lớp và sổ điểm tổng hợp.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'Student Accounts →' : 'Tài khoản sinh viên →', target: '/teacher/students' },
            { type: 'route', label: isEn ? 'Campus Directory →' : 'Danh bạ trường →', target: '/directory' },
            { type: 'route', label: isEn ? 'Course Classes →' : 'Lớp học phần →', target: '/classes' },
          ],
        };
      }
      return {
        text: isEn
          ? 'You can look up students and lecturers in Campus Directory:'
          : 'Bạn có thể tra cứu thông tin sinh viên & giảng viên tại mục Danh bạ trường:',
        bullets: isEn
          ? [
              'Open "Campus Directory" on the left sidebar.',
              'Search by full name, email, student/lecturer code, major, or department, and click any member to view their profile.',
            ]
          : [
              'Vào mục "Danh bạ trường" trên thanh menu bên trái.',
              'Gõ tên, email, mã số SV/GV, ngành hoặc khoa/bộ môn — bấm vào từng người để xem hồ sơ chi tiết.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Open Campus Directory →' : 'Mở Danh bạ trường →', target: '/directory' },
        ],
      };
    },
  },
  {
    id: 'create_publish_exam',
    titleVi: 'Tạo, Soạn & Xuất bản đề thi',
    titleEn: 'Create, Author & Publish Exams',
    sampleVi: 'Cách tạo và xuất bản đề thi mới?',
    sampleEn: 'How to create and publish a new exam?',
    phrases: [
      'tao de thi', 'tao de moi', 'tao de kiem tra', 'tao bai kiem tra', 'tao bai thi',
      'soan de', 'them cau hoi', 'xuat ban de', 'mo ca thi', 'cai dat gio thi',
      'dat mat khau phong thi', 'rut ngau nhien', 'create exam', 'new exam', 'publish exam',
      'add question', 'random draw',
    ],
    tokenGroups: [
      ['tao', 'soan', 'them', 'xuat ban', 'mo', 'create', 'publish', 'add', 'build'],
      ['de thi', 'bai thi', 'kiem tra', 'bai kiem tra', 'ca thi', 'cau hoi', 'exam', 'test', 'quiz', 'question'],
    ],
    roleBoost: 'teacher',
    reply: ({ role, isEn }) => {
      if (role === 'student') {
        return {
          text: isEn
            ? 'Creating and publishing exams is available to Lecturer accounts.'
            : 'Chức năng tạo và xuất bản đề thi dành cho tài khoản Giảng viên.',
          bullets: isEn
            ? ['As a student, check "My Exams" or "Exam Schedule" to join open exams.']
            : ['Ở vai trò sinh viên, bạn hãy vào "Đề thi của tôi" hoặc "Lịch thi" để tham gia các ca thi đang mở.'],
          actions: [
            { type: 'route', label: isEn ? 'My Exams →' : 'Đề thi của tôi →', target: '/student' },
          ],
        };
      }
      return {
        text: isEn
          ? 'How to create, author, and publish a new exam in 3 steps:'
          : 'Quy trình tạo, soạn câu hỏi và xuất bản đề thi trong 3 bước:',
        bullets: isEn
          ? [
              'Step 1: Go to "Exams & Results" → click "Create New Exam", set title, duration, start/end time, optional room password, shuffle toggle, and target class (or public).',
              'Step 2: Inside the Draft exam, add questions (Single/Multi/True-False + Image/Audio), use "Bulk Import", "Pick from Bank", or "Random Draw by Difficulty Matrix".',
              'Step 3: Click "Publish Exam" (requires ≥ 1 question & future end time) — all questions also auto-save to your Question Bank!',
            ]
          : [
              'Bước 1: Tại "Đề thi & Kết quả", bấm "Tạo đề thi mới", đặt tên đề, thời lượng, giờ mở–đóng, mật khẩu phòng thi (nếu cần), bật/tắt đảo câu và chọn lớp học phần (hoặc công khai).',
              'Bước 2: Trong trang chi tiết đề nháp, thêm câu hỏi (1 đáp án / nhiều đáp án / Đúng-Sai + Ảnh/Audio), dùng "Dán nhanh hàng loạt", "Chọn từ Kho" hoặc "Rút ngẫu nhiên theo ma trận Dễ/TB/Khó".',
              'Bước 3: Bấm "Xuất bản đề thi" (cần ≥ 1 câu hỏi và giờ đóng ở tương lai) — câu hỏi cũng tự lưu luôn vào Kho câu hỏi!',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Exams & Results →' : 'Mở Đề thi & Kết quả →', target: '/teacher' },
        ],
      };
    },
  },
  {
    id: 'phone_contact',
    titleVi: 'Hotline, SĐT & Email Trường ĐH CMC',
    titleEn: 'CMC University Hotline & Support Emails',
    sampleVi: 'Số điện thoại tổng đài & email Trường CMC?',
    sampleEn: 'What are CMC University hotline and emails?',
    phrases: [
      'so dien thoai', 'dien thoai', 'hotline', 'tong dai', 'lien he', 'email truong',
      'phong cong tac sinh vien', 'cong tac sinh vien', 'tuyen sinh', 'sdt truong',
      'phone number', 'phone', 'contact', 'support email', 'call',
    ],
    keywords: ['hotline', 'tong dai', 'lien he'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Official CMC University contact channels:'
        : 'Các đầu mối liên hệ chính thức của Trường Đại học CMC:',
      bullets: isEn
        ? [
            'Main Hotline: 024 7101 9999 · Email: oga@cmcu.edu.vn',
            'Student Affairs (OSA): 0976 373 596 / 0976 497 490 · osa@cmcu.edu.vn',
            'Admissions: 024 7102 9999 (Hanoi) · 028 7103 9999 (HCMC) · tuyensinh@cmcu.edu.vn',
          ]
        : [
            'Tổng đài Trường: 024 7101 9999 · Email: oga@cmcu.edu.vn',
            'Phòng Công tác SV (CTSV): 0976 373 596 / 0976 497 490 · osa@cmcu.edu.vn',
            'Tuyển sinh: 024 7102 9999 (HN) · 028 7103 9999 (TP.HCM) · tuyensinh@cmcu.edu.vn',
          ],
      actions: [
        { type: 'tel', label: isEn ? 'Call 024 7101 9999' : 'Gọi 024 7101 9999', target: '02471019999' },
        { type: 'route', label: isEn ? 'Open Directory →' : 'Mở Danh bạ trường →', target: '/directory' },
      ],
    }),
  },
  {
    id: 'campus_address',
    titleVi: 'Địa chỉ & Bản đồ 5 cơ sở ĐH CMC',
    titleEn: '5 CMC University Campuses & Map',
    sampleVi: 'Địa chỉ 5 cơ sở Trường ĐH CMC ở đâu?',
    sampleEn: 'Where are the 5 CMC University campuses?',
    phrases: [
      'dia chi', 'co so', 'ban do', 'truong o dau', 'co so o dau', 'duy tan',
      'van phuc', 'xuan phuong', 'tan thuan', 'campus', 'address', 'location',
      'map', 'where is',
    ],
    keywords: ['duy tan', 'van phuc', 'xuan phuong', 'tan thuan', 'campus', 'ban do'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'CMC University operates 5 campuses across Hanoi & Ho Chi Minh City:'
        : 'Trường Đại học CMC hiện có 5 cơ sở tại Hà Nội và TP. Hồ Chí Minh:',
      bullets: isEn
        ? [
            'HQ – Duy Tan: CMC Tower, 11 Duy Tan St., Cau Giay, Hanoi',
            'Van Phuc 1: 84C Nguyen Thanh Binh St., Ha Dong, Hanoi',
            'Van Phuc 2: Van Phuc Building, To Huu St., Ha Dong, Hanoi',
            'Xuan Phuong: Tay Mo, Xuan Phuong, Nam Tu Liem, Hanoi',
            'HCMC – Tan Thuan: CMC Creative Space, Street 19, Tan Thuan EPZ, HCMC',
          ]
        : [
            'Trụ sở chính – Duy Tân: CMC Tower, số 11 Duy Tân, Cầu Giấy, HN',
            'Cơ sở Vạn Phúc 1: Số 84C Nguyễn Thanh Bình, Hà Đông, HN',
            'Cơ sở Vạn Phúc 2: Vạn Phúc Building, Đường Tố Hữu, Hà Đông, HN',
            'Cơ sở Xuân Phương: Tây Mỗ, Xuân Phương, Nam Từ Liêm, HN',
            'Cơ sở TP.HCM – Tân Thuận: CMC Creative Space, Đường 19, KCX Tân Thuận, TP.HCM',
          ],
      actions: [
        { type: 'map', label: isEn ? 'Open Interactive 5-Campus Map' : 'Mở Bản đồ 5 cơ sở tương tác', target: 'map' },
      ],
    }),
  },
  {
    id: 'reuse_exam_questions',
    titleVi: 'Tái sử dụng đề (Clone) & Kho câu hỏi',
    titleEn: 'Reuse Exams (Clone) & Question Bank',
    sampleVi: 'Cách tái sử dụng đề & câu hỏi cũ?',
    sampleEn: 'How to reuse exams & questions?',
    phrases: [
      'tai su dung', 'tan dung', 'dung lai', 'nhan ban', 'clone', 'copy cau hoi',
      'sao chep de', 'kho cau hoi', 'ngan hang cau hoi', 'ghep de', 'de mau',
      'reuse', 'duplicate', 'question bank', 'template',
    ],
    keywords: ['clone', 'nhan ban'],
    roleBoost: 'teacher',
    reply: ({ role, isEn }) => {
      if (role === 'student') {
        return {
          text: isEn
            ? 'Exam reuse & Question Bank features are reserved for Lecturers.'
            : 'Tính năng tái sử dụng đề thi & Kho câu hỏi dành riêng cho tài khoản Giảng viên.',
          bullets: isEn
            ? ['As a student, you can view your assigned exams under "My Exams" or check "Exam Schedule".']
            : ['Ở vai trò sinh viên, bạn có thể vào mục "Đề thi của tôi" hoặc "Lịch thi" để tham gia các ca thi đang mở.'],
          actions: [
            { type: 'route', label: isEn ? 'My Exams →' : 'Về Đề thi của tôi →', target: '/student' },
          ],
        };
      }
      return {
        text: isEn
          ? 'You can reuse both full exams and individual questions in 2 fast ways:'
          : 'Giảng viên có thể tái sử dụng cả đề thi lẫn từng câu hỏi theo 2 cách cực nhanh:',
        bullets: isEn
          ? [
              'Reuse a full exam (Clone): Open "Exams & Results" → click "Reuse this exam / Clone" on any exam (even ended ones or Faculty-shared exams) to create a fresh Draft with a new code & schedule.',
              'Reuse individual questions: Published exams auto-save to "Question Bank" (tagged by topic & difficulty). Inside any Draft, click "Pick from Bank / Past Exams" or "Random Draw".',
            ]
          : [
              'Tái sử dụng nguyên đề (Clone): Ở "Đề thi & Kết quả" (hoặc tab "Kho đề chung cùng Khoa"), bấm "Dùng lại đề này" trên bất kỳ đề nào để tạo bản nháp mới giữ nguyên câu hỏi.',
              'Tái sử dụng từng câu hỏi: Câu hỏi sau khi xuất bản tự động lưu vào "Kho câu hỏi". Khi soạn đề nháp, bấm "Chọn từ Kho / Đề cũ" hoặc "Rút ngẫu nhiên" để ghép vào đề trong 1 chạm.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Exams & Results →' : 'Mở Đề thi & Kết quả →', target: '/teacher' },
          { type: 'route', label: isEn ? 'Question Bank →' : 'Mở Kho câu hỏi →', target: '/teacher/question-bank' },
        ],
      };
    },
  },
  {
    id: 'exam_locked_edit',
    titleVi: 'Vì sao đề thi bị khóa không sửa được?',
    titleEn: 'Why Is an Exam Locked from Editing?',
    sampleVi: 'Vì sao đề thi bị khóa không cho sửa?',
    sampleEn: 'Why is my exam locked from editing?',
    phrases: [
      'khong sua duoc', 'khong cho sua', 'bi khoa', 'khoa de', 'sua de dang thi',
      'sua cau hoi', 'chinh sua de', 'locked', 'cannot edit', 'edit exam', '409',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Why is an exam locked from editing (Rule 1A)?'
        : 'Vì sao đề thi bị khóa không cho sửa nội dung / câu hỏi?',
      bullets: isEn
        ? [
            'To guarantee fairness and preserve grading integrity, the system automatically locks all edits once an exam is Live, already has Student Attempts, or has Ended.',
            'Need a corrected or new session? Click "Reuse this exam (Clone)" to spawn an editable Draft copy with a new schedule — original student attempts stay intact.',
          ]
        : [
            'Để đảm bảo công bằng và bảo toàn lịch sử bài làm, hệ thống tự động khóa toàn bộ chỉnh sửa khi đề: đang diễn ra, đã có sinh viên vào thi, hoặc đã kết thúc.',
            'Nếu cần sửa hoặc mở ca thi mới: hãy bấm "Dùng lại đề này / Tạo bản sao" để tạo ngay một bản nháp chỉnh sửa tự do mà không ảnh hưởng dữ liệu cũ.',
          ],
      actions: [
        { type: 'route', label: isEn ? 'Go to Exams →' : 'Về Đề thi & Kết quả →', target: '/teacher' },
      ],
    }),
  },
  {
    id: 'delete_exam_class',
    titleVi: 'Quy định xóa Đề thi, Lớp & Tài khoản SV',
    titleEn: 'Rules for Deleting Exams, Classes & Students',
    sampleVi: 'Quy định xóa đề thi hoặc lớp học phần?',
    sampleEn: 'How to delete an exam or class safely?',
    phrases: [
      'xoa de', 'xoa lop', 'xoa bai thi', 'xoa sinh vien', 'khong xoa duoc',
      'delete exam', 'delete class', 'remove student',
    ],
    tokenGroups: [
      ['xoa', 'go', 'huy', 'delete', 'remove'],
      ['de thi', 'bai thi', 'kiem tra', 'lop', 'cau hoi', 'sinh vien', 'hoc sinh', 'tai khoan', 'exam', 'class', 'student'],
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Rules for deleting exams, classes, or students safely:'
        : 'Quy định xóa đề thi, lớp học phần và tài khoản sinh viên an toàn:',
      bullets: isEn
        ? [
            'Exams: Draft or un-attempted upcoming exams can be deleted. Live exams or exams with existing attempts are protected from deletion (409).',
            'Classes: Cannot be deleted while still linked to published or attempted exams (Rule 6A).',
            'Students: Soft-deleted accounts have sessions revoked immediately while historical grades and appeals remain intact.',
          ]
        : [
            'Đề thi: Xóa được khi còn là bản nháp hoặc chưa có lượt thi; đề đang diễn ra hoặc đã có sinh viên làm bài sẽ bị khóa xóa để bảo toàn dữ liệu.',
            'Lớp học phần: Không thể xóa nếu lớp vẫn đang gắn với đề đã xuất bản hoặc đã có bài nộp.',
            'Tài khoản sinh viên: Thực hiện xóa mềm — thu hồi đăng nhập ngay nhưng vẫn giữ nguyên lịch sử điểm số & phúc khảo.',
          ],
      actions: [
        { type: 'route', label: isEn ? 'Exams & Results →' : 'Đề thi & Kết quả →', target: '/teacher' },
        { type: 'route', label: isEn ? 'Course Classes →' : 'Lớp học phần →', target: '/classes' },
      ],
    }),
  },
  {
    id: 'appeal_guide',
    titleVi: 'Gửi & Xử lý đơn Phúc khảo điểm',
    titleEn: 'Submitting & Resolving Score Appeals',
    sampleVi: 'Làm sao gửi hoặc duyệt đơn phúc khảo?',
    sampleEn: 'How to submit or review a score appeal?',
    phrases: [
      'phuc khao', 'khieu nai', 'xem lai diem', 'sua diem', 'gui don',
      'appeal', 'regrade', 'grade review', 'dispute',
    ],
    keywords: ['phuc khao', 'appeal', 'regrade'],
    reply: ({ role, isEn }) => {
      if (role === 'teacher') {
        return {
          text: isEn
            ? 'How to review & resolve student appeals as a Lecturer:'
            : 'Hướng dẫn Giảng viên xử lý đơn phúc khảo của sinh viên:',
          bullets: isEn
            ? [
                'Open "Exams & Results" → select the exam → switch to the "Appeals" tab.',
                'Click any PENDING appeal to inspect the student’s detailed answers, reply, adjust the score if needed (with a teacher note), and mark RESOLVED or REJECTED.',
                'The student automatically receives a deep-link notification.',
              ]
            : [
                'Vào "Đề thi & Kết quả" → mở chi tiết đề thi → chuyển sang tab "Phúc khảo".',
                'Bấm xem đơn trạng thái Chờ xử lý để đối chiếu chi tiết bài làm, nhập phản hồi, điều chỉnh điểm (nếu cần) và chốt Chấp nhận / Từ chối.',
                'Sinh viên sẽ nhận ngay thông báo có đường dẫn tới kết quả phúc khảo.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'Exams & Results →' : 'Mở Đề thi & Kết quả →', target: '/teacher' },
          ],
        };
      }
      return {
        text: isEn
          ? 'How to submit a score appeal as a Student:'
          : 'Hướng dẫn Sinh viên gửi đơn phúc khảo bài thi:',
        bullets: isEn
          ? [
              'Go to "History & Appeals" in the left menu and find your submitted exam.',
              'Click "Submit Appeal" (available only after the exam session end time, within 14 days, max 1 appeal per exam).',
              'Enter a clear reason and submit — you will receive a notification once your lecturer replies.',
            ]
          : [
              'Vào mục "Lịch sử & Phúc khảo" trên thanh menu trái và chọn bài thi đã nộp.',
              'Bấm nút "Gửi phúc khảo" (chỉ mở sau khi ca thi đã kết thúc, trong vòng 14 ngày, tối đa 1 đơn/bài thi).',
              'Nhập rõ lý do cần xem lại điểm và gửi — hệ thống sẽ báo qua chuông thông báo ngay khi giảng viên phản hồi.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Open History & Appeals →' : 'Mở Lịch sử & Phúc khảo →', target: '/student/history' },
        ],
      };
    },
  },
  {
    id: 'join_class',
    titleVi: 'Tham gia & Quản lý Lớp học phần',
    titleEn: 'Join & Manage Course Classes',
    sampleVi: 'Cách vào lớp học phần bằng mã lớp?',
    sampleEn: 'How to join or manage a class?',
    phrases: [
      'vao lop', 'tham gia lop', 'ma lop', 'ghi danh', 'lop hoc phan', 'tao lop',
      'them sinh vien vao lop', 'them hoc sinh vao lop', 'duyet vao lop', 'khoa so lop',
      'link moi vao lop', 'join class', 'class code', 'enroll', 'classroom',
    ],
    tokenGroups: [
      ['vao', 'tham gia', 'tao', 'ghi danh', 'duyet', 'khoa', 'join', 'create', 'approve'],
      ['lop', 'ma lop', 'lop hoc', 'class', 'classroom'],
    ],
    reply: ({ role, isEn }) => {
      if (role === 'teacher') {
        return {
          text: isEn
            ? 'How to create a Course Class and manage enrollments:'
            : 'Hướng dẫn Giảng viên tạo Lớp học phần và quản lý ghi danh:',
          bullets: isEn
            ? [
                'Open "Course Classes" → click "Create Class" (supports General A/B/C classes & Major courses) to get an auto-generated class code & invite link.',
                'Control enrollment anytime: require approval before joining, lock/unlock enrollment, rotate class code, or manually add students from the Campus Directory.',
              ]
            : [
                'Vào "Lớp học phần" → bấm "Tạo lớp học mới" (hỗ trợ cả lớp đại cương lẫn lớp chuyên ngành) để nhận mã lớp & link mời tự động.',
                'Chủ động kiểm soát sĩ số: bật duyệt yêu cầu vào lớp, khóa/mở sổ lớp, đổi mã lớp mới hoặc thêm trực tiếp sinh viên từ Danh bạ.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'Open Course Classes →' : 'Mở Lớp học phần →', target: '/classes' },
          ],
        };
      }
      return {
        text: isEn
          ? 'How to join a Course Class using a class code or invite link:'
          : 'Hướng dẫn Sinh viên tham gia Lớp học phần bằng mã lớp hoặc link mời:',
        bullets: isEn
          ? [
              'Open "Course Classes" (or use the "Join Class" tab right on "My Exams").',
              'Enter the class code given by your lecturer (e.g., WEB2026, DB2026) and confirm (if approval is enabled, you will be notified as soon as your lecturer approves).',
              'Once approved, all exams and announcements for that class appear automatically.',
            ]
          : [
              'Vào mục "Lớp học phần" (hoặc chọn tab "Tham gia lớp" ngay trên trang "Đề thi của tôi").',
              'Nhập mã lớp do giảng viên cung cấp (VD: WEB2026, DB2026) rồi bấm Tham gia (nếu lớp bật chế độ chờ duyệt, bạn sẽ nhận chuông báo ngay khi thầy/cô duyệt).',
              'Sau khi vào lớp, toàn bộ đề thi, tài liệu và thông báo của lớp sẽ tự hiển thị.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Open Course Classes →' : 'Mở Lớp học phần →', target: '/classes' },
        ],
      };
    },
  },
  {
    id: 'take_exam_code',
    titleVi: 'Vào phòng thi, Mã đề & Lịch thi',
    titleEn: 'Enter Exam Room, Exam Code & Schedule',
    sampleVi: 'Cách vào phòng thi bằng mã đề & xem lịch thi?',
    sampleEn: 'How to enter an exam room & view schedule?',
    phrases: [
      'vao thi', 'phong thi', 'ma de', 'lich thi', 'bat dau thi', 'lam bai',
      'mat khau phong thi', 'cam co', 'danh dau cau', 'take exam', 'exam code',
      'schedule', 'start exam', 'flag question',
    ],
    tokenGroups: [
      ['vao', 'bat dau', 'lam', 'xem', 'nhap', 'start', 'enter', 'take'],
      ['thi', 'phong thi', 'ma de', 'lich thi', 'bai thi', 'exam', 'schedule'],
    ],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'How to check your Exam Schedule & enter an exam room:'
        : 'Hướng dẫn xem Lịch thi và vào phòng thi trực tuyến:',
      bullets:
        role === 'teacher'
          ? isEn
            ? [
                'Open "Exam Schedule" to track ongoing, upcoming, and finished sessions with live countdowns.',
                'Share the exam code (e.g., IT2026) — and room password if set — with enrolled students.',
              ]
            : [
                'Vào mục "Lịch thi" để theo dõi trực tiếp các ca thi đang mở, sắp diễn ra và đã kết thúc.',
                'Sao chép mã đề (VD: IT2026) — kèm mật khẩu phòng thi nếu có đặt — gửi cho sinh viên vào thi.',
              ]
          : isEn
            ? [
                'Go to "My Exams" or "Exam Schedule" to see open exams with live countdowns, or enter the Exam Code in the quick lookup bar.',
                'Enter the room password if required, confirm to enter Fullscreen mode, and use the Question Palette to flag unanswered or uncertain questions before submitting.',
              ]
            : [
                'Vào "Đề thi của tôi" hoặc "Lịch thi" để xem ca thi đang mở, hoặc nhập trực tiếp Mã đề (VD: IT2026) vào ô tra cứu nhanh.',
                'Nhập mật khẩu phòng thi nếu thầy/cô có đặt, xác nhận vào chế độ Toàn màn hình, và dùng bảng câu hỏi bên phải để cắm cờ câu chưa chắc chắn trước khi nộp bài.',
              ],
      actions: [
        { type: 'route', label: isEn ? 'Open Exam Schedule →' : 'Mở Lịch thi →', target: '/schedule' },
        {
          type: 'route',
          label: role === 'teacher' ? (isEn ? 'Exams & Results →' : 'Đề thi & Kết quả →') : (isEn ? 'My Exams →' : 'Đề thi của tôi →'),
          target: role === 'teacher' ? '/teacher' : '/student',
        },
      ],
    }),
  },
  {
    id: 'notifications_history',
    titleVi: 'Lịch sử thi, Đáp án đúng & Thông báo',
    titleEn: 'Exam History, Answer Keys & Notifications',
    sampleVi: 'Xem lại lịch sử thi và đáp án đúng ở đâu?',
    sampleEn: 'Where to view exam history and answer keys?',
    phrases: [
      'lich su thi', 'lich su lam bai', 'xem dap an', 'dap an dung', 'thong bao',
      'chuong thong bao', 'exam history', 'correct answer', 'answer key', 'notification',
    ],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'Viewing exam history, answer keys & notifications:'
        : 'Xem lịch sử bài làm, đáp án đúng & thông báo hệ thống:',
      bullets: isEn
        ? [
            'Notifications: Click the bell icon in the top bar — clicking any notice jumps directly to the relevant exam, retake banner, appeal, or class.',
            role === 'teacher'
              ? 'Lecturer history: Open any exam → "Scoreboard" tab → click "Inspect" to view a student’s question-by-question choices.'
              : 'Student history & answer key: Open "History & Appeals" → click a submitted attempt. Correct answers & explanations automatically unlock once the exam end time passes.',
          ]
        : [
            'Thông báo: Bấm vào biểu tượng chuông trên thanh tiêu đề — bấm vào từng thông báo để nhảy thẳng tới đề thi lại, đơn phúc khảo, kết quả hoặc lớp tương ứng.',
            role === 'teacher'
              ? 'Lịch sử chấm bài (GV): Mở đề thi → tab "Bảng điểm" → bấm xem chi tiết từng bài làm của sinh viên.'
              : 'Lịch sử & đáp án (SV): Vào "Lịch sử & Phúc khảo" → chọn bài đã nộp. Đáp án đúng & lời giải sẽ tự mở sau khi hết giờ đóng ca thi.',
          ],
      actions:
        role === 'teacher'
          ? [{ type: 'route', label: isEn ? 'Exams & Results →' : 'Đề thi & Kết quả →', target: '/teacher' }]
          : [{ type: 'route', label: isEn ? 'History & Appeals →' : 'Lịch sử & Phúc khảo →', target: '/student/history' }],
    }),
  },
  {
    id: 'anti_cheat_shuffle',
    titleVi: 'Chế độ Toàn màn hình & Chống gian lận (3 lần vi phạm)',
    titleEn: 'Fullscreen Mode & Anti-Cheat (3-Strike Policy)',
    sampleVi: 'Quy chế toàn màn hình & chống gian lận ra sao?',
    sampleEn: 'How do fullscreen and anti-cheat rules work?',
    phrases: [
      'toan man hinh', 'fullscreen', 'vi pham', 'chuyen tab', 'gian lan',
      'tron de', 'dao cau', 'dao dap an', 'dinh chi', 'tu thu bai', '3 lan',
      'ba lan', 'thoat man hinh', 'violation', 'tab switch', 'cheat', 'anti cheat', 'shuffle',
    ],
    keywords: ['fullscreen', 'gian lan', 'vi pham', 'chuyen tab'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Exam Room Fullscreen Lock, Randomization & 3-Strike Anti-Cheat Policy:'
        : 'Quy chế Toàn màn hình, Đảo đề & Chống gian lận (3 lần tự thu bài):',
      bullets: isEn
        ? [
            'Mandatory Fullscreen: Candidates must remain in Fullscreen mode throughout the exam (pressing ESC or Alt+Tab triggers a violation warning and a re-entry lock screen).',
            '3-Strike Auto-Submit: Leaving the tab, switching windows, or exiting fullscreen increments your violation counter — hitting 3/3 automatically grades and locks the submission.',
            'Deterministic Shuffle: Question order & A/B/C/D options shuffle uniquely per attempt (unless fixed-order is set), and correct answers remain hidden until the session closes.',
          ]
        : [
            'Bắt buộc Toàn màn hình: Thí sinh phải duy trì chế độ Fullscreen suốt ca thi (nhấn ESC, Alt+Tab hoặc chuyển cửa sổ sẽ hiện màn hình cảnh báo bắt quay lại toàn màn hình).',
            'Chạm mốc 3 lần tự thu bài: Chuyển tab, thu nhỏ trình duyệt hoặc thoát toàn màn hình đều ghi nhận vi phạm — đủ 3/3 hệ thống lập tức khóa và nộp bài.',
            'Đảo đề chống chép bài: Thứ tự câu và đáp án A/B/C/D đảo riêng theo từng sinh viên (trừ đề cố định thứ tự), và đáp án chỉ mở sau khi kết thúc giờ đóng ca.',
          ],
      actions: [],
    }),
  },
  {
    id: 'offline_network',
    titleVi: 'Xử lý khi rớt mạng, F5 hoặc tự động lưu bài',
    titleEn: 'Internet Drops, F5 Refresh & Auto-Save',
    sampleVi: 'Đang thi bị mất mạng hoặc lỡ F5 có mất bài không?',
    sampleEn: 'What happens if internet drops or I refresh during an exam?',
    phrases: [
      'mat mang', 'rot mang', 'offline', 'f5', 'tai lai trang', 'luu bai',
      'tu dong luu', 'dong bo', 'lag', 'network', 'disconnect', 'autosave', 'sync',
    ],
    keywords: ['offline', 'autosave', 'f5'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'What happens if your internet drops or you refresh (F5) during an exam?'
        : 'Xử lý thế nào nếu bị rớt mạng hoặc lỡ F5 trong lúc đang làm bài?',
      bullets: isEn
        ? [
            'Every selected option is auto-saved to the server and immediately backed up locally in your browser (localStorage).',
            'If connection drops, an amber banner shows how many answers are cached locally; once reconnected, answers sync automatically (or click "Sync Now").',
            'If a technical issue interrupts your session, contact your lecturer to request an Extension (+minutes) or Attempt Reset.',
          ]
        : [
            'Mỗi lần chọn đáp án đều được tự động lưu lên máy chủ đồng thời sao lưu tức thì trong trình duyệt (localStorage).',
            'Khi mất mạng, banner cảnh báo sẽ hiện rõ số đáp án đang lưu tạm; ngay khi có mạng lại hệ thống tự đồng bộ (hoặc bấm "Đồng bộ ngay").',
            'Nếu gặp sự cố nghiêm trọng, hãy báo giảng viên gia hạn thêm phút ngay trong lúc thi hoặc bấm "Cho thi lại".',
          ],
      actions: [],
    }),
  },
  {
    id: 'bulk_import',
    titleVi: 'Dán nhanh & Nhập hàng loạt câu hỏi (Bulk Import)',
    titleEn: 'Bulk Question Import (Paste / TXT / JSON)',
    sampleVi: 'Cách dán nhanh nhiều câu hỏi cùng lúc?',
    sampleEn: 'How to bulk-import multiple questions?',
    phrases: [
      'nhap hang loat', 'nhap nhanh', 'import', 'file txt', 'json',
      'dan cau hoi', 'dan nhanh', 'bulk', 'paste questions',
    ],
    keywords: ['import', 'bulk', 'json'],
    roleBoost: 'teacher',
    reply: ({ isEn }) => ({
      text: isEn
        ? 'How to bulk-import multiple questions at once:'
        : 'Hướng dẫn dán nhanh / nhập hàng loạt nhiều câu hỏi cùng lúc (Bulk Import):',
      bullets: isEn
        ? [
            'Inside any Draft exam or the Question Bank, click "Bulk Import".',
            'Paste questions separated by "---" (supports Vietnamese & English headers like Câu:/Question:, A./B./C./D., Đáp án:/Answer:, Điểm:/Points:, multiple answers like A,C), upload a .txt file, or paste a JSON array.',
            'A live preview validates every question before saving.',
          ]
        : [
            'Trong bất kỳ đề nháp nào hoặc tại "Kho câu hỏi", bấm nút "Dán nhanh nhiều câu hỏi".',
            'Dán danh sách câu hỏi phân cách bằng dấu "---" (hỗ trợ cả đáp án đơn lẫn nhiều đáp án như `Đáp án: A, C`, tải file .txt mẫu hoặc dán mảng JSON).',
            'Hệ thống hiển thị bản xem trước và báo lỗi từng dòng trước khi lưu hàng loạt.',
          ],
      actions: [
        { type: 'route', label: isEn ? 'Open Question Bank →' : 'Mở Kho câu hỏi →', target: '/teacher/question-bank' },
      ],
    }),
  },
  {
    id: 'grades_export_reset',
    titleVi: 'Xem Bảng điểm, CPA/GPA & Xuất Excel CSV',
    titleEn: 'Grades, CPA/GPA Simulator & CSV Export',
    sampleVi: 'Xem bảng điểm, tính GPA và xuất Excel CSV ở đâu?',
    sampleEn: 'Where to view grades, GPA, and export CSV?',
    phrases: [
      'bang diem', 'xem diem', 'diem thi', 'ket qua thi', 'tinh gpa', 'gpa', 'cpa',
      'hoc luc', 'canh bao hoc vu', 'xuat excel', 'xuat csv', 'csv', 'excel',
      'so diem', 'grades', 'my score', 'view score', 'transcript', 'export csv',
    ],
    keywords: ['gpa', 'cpa', 'csv', 'excel'],
    reply: ({ role, isEn }) => {
      if (role === 'teacher') {
        return {
          text: isEn
            ? 'Viewing scoreboards, exporting Excel CSV & official A4 Reports:'
            : 'Xem bảng điểm, xuất Excel (CSV) và Biên bản A4 cho Giảng viên:',
          bullets: isEn
            ? [
                'Per-exam scoreboard: Open an exam → "Scoreboard" tab to inspect answers, adjust scores, grant retakes, export CSV, or preview/download an A4 Word/PDF Score Sheet.',
                'Full class gradebook: Open a class → "Gradebook" tab to see averages, at-risk warnings, export CSV, or preview/download the A4 Class Gradebook.',
              ]
            : [
                'Bảng điểm từng đề: Mở đề → tab "Bảng điểm" để xem chi tiết bài làm, sửa điểm, cho thi lại, tải Excel CSV hoặc xem trước/lưu Biên bản A4 (.doc Word / PDF).',
                'Sổ điểm tổng hợp lớp: Mở lớp → tab "Sổ điểm lớp" để thống kê điểm TB lớp, cảnh báo < 4.0, tải CSV hoặc xem trước/lưu Sổ điểm A4.',
              ],
          actions: [
            { type: 'route', label: isEn ? 'Exams & Results →' : 'Đề thi & Kết quả →', target: '/teacher' },
            { type: 'route', label: isEn ? 'Course Classes →' : 'Lớp học phần →', target: '/classes' },
          ],
        };
      }
      return {
        text: isEn
          ? 'Track your Transcript, CPA & GPA Simulator:'
          : 'Xem Bảng điểm, CPA thang 4 và Cảnh báo học vụ:',
        bullets: isEn
          ? [
              'Open "Grades & GPA" to see your 10-point average, 4.0 CPA, letter grade distribution, and academic standing.',
              'Use the built-in GPA Simulator to estimate target grades for upcoming courses.',
            ]
          : [
              'Vào mục "Bảng điểm & GPA" để xem điểm thang 10, CPA thang 4, biểu đồ phân bổ điểm chữ và cảnh báo học vụ.',
              'Có sẵn công cụ Giả lập mục tiêu GPA giúp bạn tính số điểm cần đạt ở các học phần tiếp theo.',
            ],
        actions: [
          { type: 'route', label: isEn ? 'Open Grades & GPA →' : 'Mở Bảng điểm & GPA →', target: '/student/grades' },
        ],
      };
    },
  },
  {
    id: 'profile_cover_password',
    titleVi: 'Hồ sơ cá nhân, Đổi Avatar/Ảnh bìa & Bảo mật phiên',
    titleEn: 'Profile, Avatar/Cover Photo & Session Security',
    sampleVi: 'Cách đổi ảnh đại diện, ảnh bìa và mật khẩu?',
    sampleEn: 'How to change my avatar, cover photo, or password?',
    phrases: [
      'doi mat khau', 'anh bia', 'avatar', 'anh dai dien', 'ho so', 'ca nhan',
      'co chu', 'co chu phong thi', 'chinh co chu', 'dang xuat thiet bi',
      'thu hoi phien', 'cai dat', 'cover', 'profile', 'font size', 'sign out all', 'settings',
    ],
    keywords: ['avatar', 'profile', 'anh bia'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Updating your Profile, Exam Text Size & Account Security:'
        : 'Hướng dẫn cập nhật Hồ sơ, Cỡ chữ phòng thi & Bảo mật tài khoản:',
      bullets: isEn
        ? [
            'Photos: Click the camera badge on your avatar or "Change Cover" to upload directly from your computer (auto-compressed) or pick a CMC cover preset.',
            'Account Security tab: Change password (verifies current password) or click "Revoke All Sessions" to immediately sign out from campus lab PCs.',
            'In Exam Room: Use the quick A / A+ / A++ toggle at the top of the question card to resize exam text comfortably.',
          ]
        : [
            'Đổi ảnh: Bấm nút camera ngay trên avatar hoặc "Đổi ảnh bìa" để chọn ảnh trực tiếp từ máy tính (tự động nén & lưu ngay) hoặc chọn mẫu bìa CMC.',
            'Tab Bảo mật tài khoản: Đổi mật khẩu (xác thực mật khẩu hiện tại) hoặc bấm "Thu hồi toàn bộ phiên" để đăng xuất sạch khỏi máy phòng lab.',
            'Chỉnh cỡ chữ khi thi: Bấm ngay nút A / A+ / A++ ở góc trên thẻ câu hỏi ngay trong phòng thi.',
          ],
      actions: [
        { type: 'route', label: isEn ? 'Open My Profile →' : 'Mở Hồ sơ cá nhân →', target: '/profile' },
        { type: 'route', label: isEn ? 'Account Security →' : 'Tab Bảo mật →', target: '/profile?tab=security' },
      ],
    }),
  },
  {
    id: 'language_theme',
    titleVi: 'Chuyển ngôn ngữ VI/EN & Chế độ Sáng/Tối',
    titleEn: 'Language (VI/EN) & Light/Dark Mode',
    sampleVi: 'Đổi tiếng Việt / tiếng Anh và Sáng / Tối ở đâu?',
    sampleEn: 'How to switch VI/EN language and Dark Mode?',
    phrases: [
      'ngon ngu', 'tieng anh', 'tieng viet', 'en vi', 'sang toi',
      'dark mode', 'light mode', 'che do toi', 'language', 'english', 'theme',
    ],
    keywords: ['dark', 'light', 'language'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Switching Language (VI / EN), Light/Dark Mode & Seasonal Skins:'
        : 'Cách chuyển ngôn ngữ VI / EN, Sáng / Tối và giao diện lễ hội:',
      bullets: isEn
        ? [
            'Language: Click the "VI | EN" toggle at the top-right of the blue CMC utility bar (also available on Login & inside the Exam Room).',
            'Theme: Click the Sun/Moon icon in the top header to toggle Light / Dark mode, or pick a holiday skin from the Seasonal Theme button right beside it.',
          ]
        : [
            'Đổi ngôn ngữ: Bấm nút "VI | EN" ở góc trên cùng bên phải thanh tiện ích màu xanh (có cả ở trang Đăng nhập và trong Phòng thi) — đổi đồng bộ cả giao diện lẫn thông báo từ máy chủ.',
            'Đổi Sáng / Tối: Bấm biểu tượng Mặt trời / Mặt trăng trên thanh tiêu đề, hoặc bấm nút Lễ hội kế bên để chọn chủ đề Noel/Tết/Halloween...',
          ],
      actions: [],
    }),
  },
  {
    id: 'student_accounts_admin',
    titleVi: 'Quản lý Tài khoản SV, Phân quyền & Thu hồi phiên',
    titleEn: 'Student Accounts, Role Switching & Session Control',
    sampleVi: 'Quản lý tài khoản SV và nâng/hạ quyền ở đâu?',
    sampleEn: 'How to manage student accounts & change user roles?',
    phrases: [
      'tai khoan sinh vien', 'tai khoan hoc sinh', 'tao sinh vien', 'tao hoc sinh',
      'phan quyen', 'doi vai tro', 'nang quyen', 'ha quyen', 'admin',
      'dang nhap 2 may', 'bi dang xuat', 'student account', 'role', 'promote', 'demote',
    ],
    keywords: ['admin', 'phan quyen'],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'Managing Student Accounts, Role Changes & Instant Session Revocation:'
        : 'Quản lý Tài khoản sinh viên, Nâng/Hạ quyền & Kiểm soát phiên đăng nhập:',
      bullets:
        role === 'teacher'
          ? isEn
            ? [
                'Student Accounts (/teacher/students): Create, edit, 1-click Reset Password (`CMC-XXXXXX`), or soft-delete students under your scope.',
                'Admin Role Switching (/directory): Admin lecturers can promote/demote roles (Lecturer ↔ Student) — the system immediately revokes that user’s old token so they are signed out and log back in with their new role.',
              ]
            : [
                'Tài khoản sinh viên (/teacher/students): Tạo mới, sửa thông tin, Đặt lại mật khẩu 1 chạm (`CMC-XXXXXX`) hoặc xóa mềm tài khoản SV do bạn phụ trách.',
                'Nâng/Hạ quyền (Admin): Trong "Danh bạ trường", giảng viên Admin có thể chuyển đổi vai trò Giảng viên ↔ Sinh viên — hệ thống lập tức thu hồi phiên cũ để tài khoản đăng nhập lại đúng giao diện vai trò mới.',
              ]
          : isEn
            ? ['If your role changed or you were signed out unexpectedly, simply log in again to load your updated permissions, or contact Student Affairs at osa@cmcu.edu.vn.']
            : ['Nếu tài khoản vừa được đổi quyền hoặc đặt lại mật khẩu, phiên cũ sẽ tự động đăng xuất để bảo mật — bạn chỉ cần đăng nhập lại hoặc liên hệ CTSV qua osa@cmcu.edu.vn.'],
      actions:
        role === 'teacher'
          ? [
              { type: 'route', label: isEn ? 'Student Accounts →' : 'Mở Tài khoản sinh viên →', target: '/teacher/students' },
              { type: 'route', label: isEn ? 'Directory →' : 'Mở Danh bạ trường →', target: '/directory' },
            ]
          : [{ type: 'mailto', label: 'Email osa@cmcu.edu.vn', target: 'osa@cmcu.edu.vn' }],
    }),
  },
  {
    id: 'ecosystem_iu_library',
    titleVi: 'Hệ sinh thái CMCU (Cổng IU, Thư viện I-Library)',
    titleEn: 'CMC Ecosystem (IU Portal & I-Library)',
    sampleVi: 'Link Cổng đào tạo IU và Thư viện I-Library?',
    sampleEn: 'Links to IU Portal and I-Library?',
    phrases: [
      'cong iu', 'dao tao iu', 'thu vien', 'i library', 'ilib', 'website truong',
      'cmcu edu', 'student intranet', 'library',
    ],
    keywords: ['ilib', 'library', 'intranet'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'Official CMC University digital portals:'
        : 'Các cổng thông tin chính thức trong hệ sinh thái Trường Đại học CMC:',
      bullets: isEn
        ? [
            'Main Website: cmcu.edu.vn',
            'IU Academic Portal: iu.cmcu.edu.vn',
            'Digital Library (I-Library): ilib.cmcu.edu.vn',
          ]
        : [
            'Website Trường ĐH CMC: cmcu.edu.vn',
            'Cổng Đào tạo IU: iu.cmcu.edu.vn',
            'Thư viện số I-Library: ilib.cmcu.edu.vn',
          ],
      actions: [
        { type: 'external', label: isEn ? 'IU Portal ↗' : 'Mở Cổng IU ↗', target: 'https://iu.cmcu.edu.vn/sinhvien/login/sinhvien' },
        { type: 'external', label: 'I-Library ↗', target: 'https://ilib.cmcu.edu.vn/' },
      ],
    }),
  },
  {
    id: 'donate_author_about',
    titleVi: 'Giới thiệu CUni Exam & Ủng hộ tác giả',
    titleEn: 'About CUni Exam & Support the Author',
    sampleVi: 'Hệ thống CUni Exam này là gì / Ủng hộ tác giả?',
    sampleEn: 'About CUni Exam & supporting the author?',
    phrases: [
      'ung ho tac gia', 'donate', 'qr chuyen khoan', 'moi ca phe', 'gioi thieu',
      'he thong nay la gi', 'cuni exam la gi', 'ai tao ra', 'ban la ai', 'tac gia',
      'about', 'who are you', 'who made', 'coffee',
    ],
    keywords: ['donate'],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'About CUni Exam & the Helpdesk Assistant:'
        : 'Giới thiệu Hệ thống CUni Exam — Trường Đại học CMC:',
      bullets: isEn
        ? [
            'CUni Exam is CMC University’s digital examination & course assessment portal featuring live proctoring, fullscreen anti-cheat, official A4 Word/PDF score sheets, faculty-shared question banks, and bilingual VI/EN support.',
            'I am your built-in offline CUni Helpdesk Assistant — ready 24/7 with zero delay.',
            'Want to buy the author a coffee? Click the "Support Author" button in the sidebar or footer to view the VietQR card!',
          ]
        : [
            'CUni Exam là cổng khảo thí & quản lý lớp học phần trực tuyến theo hệ sinh thái Trường Đại học CMC — hỗ trợ giám sát phòng thi trực tiếp, toàn màn hình chống gian lận, xuất biên bản A4 (Word/PDF), kho đề chung cùng Khoa và song ngữ VI/EN.',
            'Mình là Trợ lý CUni tích hợp sẵn, hoạt động 24/7 hoàn toàn miễn phí ngay trong trình duyệt.',
            'Muốn mời tác giả ly cà phê? Bấm ngay nút "Ủng hộ tác giả" ở góc dưới menu trái hoặc chân trang nhé!',
          ],
      actions: [
        { type: 'ask', label: isEn ? 'View All Topics' : 'Xem toàn bộ tính năng', target: isEn ? 'show all topics' : 'xem tat ca chu de' },
      ],
    }),
  },
  {
    id: 'topics_menu',
    titleVi: 'Toàn bộ danh mục hỗ trợ',
    titleEn: 'All Helpdesk Topics',
    sampleVi: 'Xem tất cả chủ đề hỗ trợ',
    sampleEn: 'Show all support topics',
    phrases: [
      'tat ca chu de', 'danh muc', 'menu', 'ban lam duoc gi', 'co tinh nang gi',
      'hoi duoc gi', 'all topics', 'show topics', 'what can you do', 'features',
    ],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'Here is everything I can guide you through — tap any topic below:'
        : 'Mình có thể hướng dẫn nhanh toàn bộ nghiệp vụ CUni Exam — bạn bấm chọn chủ đề bên dưới nhé:',
      bullets:
        role === 'teacher'
          ? isEn
            ? [
                'Exam Operations: Create/publish, Clone/reuse, Question types (Multi/Image/Audio), Bulk Import, Faculty Shared Bank.',
                'Proctoring & Grading: Live Proctoring (+Extend time / Force Submit), Grant Retakes, Appeals, A4 Word/PDF Score Sheets & Class Gradebooks.',
                'Admin & Access: Course Classes & Materials, 1-Click Student Password Reset, Directory & Role Switching, Public HTTPS Tunnel.',
              ]
            : [
                'Soạn & Quản lý đề: Tạo/xuất bản, Dùng lại đề (Clone), 3 dạng câu + Ảnh/Audio, Dán nhanh hàng loạt, Kho chung cùng Khoa.',
                'Coi thi & Chấm điểm: Giám sát trực tiếp (Gia hạn/Thu bài), Cho thi lại, Phúc khảo, Xem trước & lưu Biên bản A4 (Word/PDF).',
                'Lớp & Tài khoản: Lớp học phần & tài liệu PDF/Word, Đặt lại MK SV 1 chạm, Phân quyền Danh bạ, Chia sẻ link công khai.',
              ]
          : isEn
            ? [
                'Taking Exams: Join Class & Exam Code, Retake Granted banner, Fullscreen & 3-Strike Anti-Cheat, Network Drops & Auto-Save.',
                'Results & Study: Grades & 4.0 GPA Simulator, History & Answer Keys, Score Appeals, Preview Class PDF/Word/Excel Materials.',
                'CMC Info & Personal: 5-Campus Map & Hotline, IU Portal & I-Library, Profile/Password, VI/EN & Seasonal Themes.',
              ]
            : [
                'Thi cử: Vào lớp & nhập mã đề, Vào thi lại khi được cấp quyền, Toàn màn hình & 3 lần vi phạm, Mất mạng/F5 tự lưu bài.',
                'Điểm & Tài liệu: Bảng điểm & GPA thang 4, Lịch sử & đáp án, Gửi đơn phúc khảo, Xem trước tài liệu PDF/Word/Excel trên lớp.',
                'Tiện ích & CMC: SĐT tổng đài & Bản đồ 5 cơ sở, Cổng IU/I-Library, Đổi avatar/ảnh bìa/MK, Song ngữ VI/EN & Giao diện lễ hội.',
              ],
      actions:
        role === 'teacher'
          ? [
              { type: 'ask', label: isEn ? 'Grant Retake' : 'Cho thi lại', target: isEn ? 'How to grant a retake?' : 'Cho sinh viên thi lại thế nào?' },
              { type: 'ask', label: isEn ? 'Live Proctoring' : 'Giám sát trực tiếp', target: isEn ? 'Live proctoring & extend time?' : 'Giám sát trực tiếp & gia hạn giờ?' },
              { type: 'ask', label: isEn ? 'A4 Word/PDF' : 'Biên bản A4', target: isEn ? 'Preview & save A4 Word report?' : 'Xem trước & lưu biên bản A4?' },
              { type: 'ask', label: isEn ? 'Reset Student PW' : 'Đặt lại MK SV', target: isEn ? 'How to reset a student password?' : 'Đặt lại mật khẩu sinh viên thế nào?' },
            ]
          : [
              { type: 'ask', label: isEn ? 'Exam Retake' : 'Vào thi lại', target: isEn ? 'How to retake an exam?' : 'Được cho thi lại thì vào đâu?' },
              { type: 'ask', label: isEn ? 'Score Appeal' : 'Gửi phúc khảo', target: isEn ? 'How to submit a score appeal?' : 'Làm sao gửi phúc khảo?' },
              { type: 'ask', label: isEn ? 'Fullscreen Rules' : 'Toàn màn hình', target: isEn ? 'Fullscreen & anti-cheat rules?' : 'Quy chế toàn màn hình & vi phạm?' },
              { type: 'ask', label: isEn ? '5 Campuses' : '5 cơ sở CMC', target: isEn ? 'Where are the 5 CMC campuses?' : 'Địa chỉ 5 cơ sở Trường CMC?' },
            ],
    }),
  },
  {
    id: 'smalltalk_thanks_bye',
    titleVi: 'Cảm ơn & Chào tạm biệt',
    titleEn: 'Thanks & Goodbye',
    sampleVi: 'Cảm ơn trợ lý',
    sampleEn: 'Thank you',
    phrases: [
      'cam on', 'thank', 'thanks', 'thank you', 'tam biet', 'bye', 'goodbye',
      'ok cam on', 'tot qua', 'tuyet voi', 'hay qua', 'good job', 'awesome', 'nice',
    ],
    reply: ({ isEn }) => ({
      text: isEn
        ? 'You’re very welcome! Glad I could help — feel free to message me anytime you need guidance on CUni Exam.'
        : 'Không có chi ạ! Rất vui được hỗ trợ bạn — khi nào cần hỏi thêm về thi cử, lớp học hay thông tin Trường ĐH CMC cứ nhắn mình nhé!',
      bullets: [],
      actions: [
        { type: 'ask', label: isEn ? 'Browse All Topics' : 'Xem danh mục hỗ trợ', target: isEn ? 'show all topics' : 'xem tat ca chu de' },
      ],
    }),
  },
  {
    id: 'greeting',
    titleVi: 'Lời chào & Bắt đầu',
    titleEn: 'Greeting & Getting Started',
    sampleVi: 'Xin chào, hướng dẫn mình dùng web',
    sampleEn: 'Hello, help me get started',
    phrases: [
      'xin chao', 'chao ban', 'chao bot', 'chao', 'hello', 'hi', 'hey', 'alo',
      'help', 'giup minh', 'huong dan', 'test', '123',
    ],
    reply: ({ role, isEn }) => ({
      text: isEn
        ? 'Hello! I am the CUni Exam Support Assistant. Ask me anything (even with typos or shorthand!) about CMC University or this portal:'
        : 'Xin chào! Mình là Trợ lý Hỗ trợ CUni Exam — Trường Đại học CMC. Bạn cứ gõ tự nhiên (kể cả viết tắt / không dấu), mình hỗ trợ được ngay:',
      bullets:
        role === 'teacher'
          ? isEn
            ? [
                'Live Proctoring (extend time / force submit), Granting Retakes & 1-Click Student Password Reset',
                'Previewing & downloading A4 Word (.doc) / PDF Score Sheets & Class Gradebooks',
                'Creating/cloning exams, Faculty Shared Bank, Bulk Import, Public HTTPS sharing & CMC contacts',
              ]
            : [
                'Giám sát phòng thi trực tiếp (gia hạn giờ / buộc thu bài), Cho thi lại & Đặt lại mật khẩu SV 1 chạm',
                'Xem trước & lưu Biên bản điểm A4 / Sổ điểm lớp (file Word .doc hoặc PDF)',
                'Soạn/Clone đề, Kho chung cùng Khoa, Dán nhanh câu hỏi, Chia sẻ link công khai & SĐT 5 cơ sở CMC',
              ]
          : isEn
            ? [
                'Entering classes & exam rooms, Retake Granted flow, Fullscreen & 3-strike anti-cheat rules',
                'Submitting score appeals, viewing GPA, previewing PDF/Word/Excel class materials, network drops',
                'Campus Directory, 5-Campus Map, CMC hotline, Profile/Password & Seasonal Themes',
              ]
            : [
                'Vào lớp học phần, nhập mã phòng thi, bắt đầu thi lại khi được cấp quyền & quy chế Toàn màn hình',
                'Gửi đơn phúc khảo, xem Bảng điểm & GPA, xem trước tài liệu PDF/Word/Excel, xử lý mất mạng/F5',
                'Danh bạ trường, Bản đồ 5 cơ sở, SĐT tổng đài, đổi avatar/mật khẩu & 6 giao diện lễ hội',
              ],
      actions: [
        { type: 'ask', label: isEn ? 'View All Topics' : 'Xem toàn bộ chủ đề', target: isEn ? 'show all topics' : 'xem tat ca chu de' },
      ],
    }),
  },
];

function scoreIntent(intent, normalized, padded, queryTokens, contentTokens, role) {
  let score = 0;

  // 1. Exact & fuzzy phrase matching
  if (Array.isArray(intent.phrases)) {
    let bestPhraseBonus = 0;
    for (const phrase of intent.phrases) {
      const p = phrase.trim();
      if (!p) continue;
      const wordCount = p.split(' ').length;
      if (padded.includes(` ${p} `)) {
        const pts = wordCount >= 3 ? 9 : wordCount === 2 ? 6.5 : 3.5;
        score += pts;
        if (pts > bestPhraseBonus) bestPhraseBonus = pts;
      } else if (normalized.includes(p) && p.length >= 5) {
        score += wordCount >= 2 ? 4.5 : 2.5;
      } else {
        const fuzzySim = phraseFuzzyMatch(queryTokens, p);
        if (fuzzySim >= 0.72) {
          const pts = (wordCount >= 2 ? 5.2 : 2.8) * fuzzySim;
          score += pts;
          if (pts > bestPhraseBonus) bestPhraseBonus = pts;
        }
      }
    }
  }

  // 2. Semantic tokenGroups (AND-style multi-concept matching with fuzzy tolerance)
  if (Array.isArray(intent.tokenGroups) && intent.tokenGroups.length > 0) {
    let matchedGroups = 0;
    let fuzzyQuality = 0;
    for (const group of intent.tokenGroups) {
      let bestHit = 0;
      for (const kw of group) {
        if (padded.includes(` ${kw} `)) {
          bestHit = 1.0;
          break;
        }
        const sim = phraseFuzzyMatch(queryTokens, kw);
        if (sim > bestHit) bestHit = sim;
      }
      if (bestHit >= 0.72) {
        matchedGroups += 1;
        fuzzyQuality += bestHit;
      }
    }
    if (matchedGroups === intent.tokenGroups.length) {
      score += 7.5 * (fuzzyQuality / intent.tokenGroups.length);
    } else if (matchedGroups > 0 && intent.tokenGroups.length >= 2) {
      score += 1.2 * matchedGroups;
    }
  }

  // 3. Domain keywords (fuzzy-aware bonus for single-word core concepts)
  if (Array.isArray(intent.keywords) && contentTokens.length > 0) {
    for (const kw of intent.keywords) {
      const sim = phraseFuzzyMatch(contentTokens, kw);
      if (sim >= 0.75) {
        score += 3.2 * sim;
      }
    }
  }

  // 4. Soft title overlap (helps surface close suggestions even on unusual phrasings)
  const titleTokens = normalizeText(`${intent.titleVi || ''} ${intent.titleEn || ''}`)
    .split(' ')
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  if (titleTokens.length > 0 && contentTokens.length > 0) {
    let overlap = 0;
    for (const ct of contentTokens) {
      for (const tt of titleTokens) {
        const sim = tokenFuzzyEquals(ct, tt);
        if (sim >= 0.75) {
          overlap += sim;
          break;
        }
      }
    }
    if (overlap > 0) {
      score += Math.min(2.6, overlap * 1.15);
    }
  }

  // 5. Role alignment boost when already somewhat relevant
  if (score >= 1.5 && intent.roleBoost && intent.roleBoost === role) {
    score += 1.2;
  }

  return score;
}

export function resolveSupportReply(query, { role = 'student', lang = 'vi' } = {}) {
  const effectiveLang = detectReplyLanguage(query, lang);
  const isEn = effectiveLang === 'en';
  const normalized = normalizeText(query);

  if (!normalized) {
    return INTENTS.find((it) => it.id === 'greeting').reply({ role, isEn });
  }

  const padded = ` ${normalized} `;
  const queryTokens = normalized.split(' ').filter(Boolean);
  const contentTokens = queryTokens.filter((t) => !STOP_WORDS.has(t));

  // Rank all intents
  const ranked = INTENTS.map((intent) => ({
    intent,
    score: scoreIntent(intent, normalized, padded, queryTokens, contentTokens, role),
  })).sort((a, b) => b.score - a.score);

  const top = ranked[0];
  const runnersUp = ranked
    .slice(1)
    .filter(
      (r) =>
        r.score >= 1.2 &&
        r.intent.id !== 'greeting' &&
        r.intent.id !== 'smalltalk_thanks_bye' &&
        r.intent.id !== 'topics_menu' &&
        r.intent.sampleVi
    )
    .slice(0, 2);

  // Tier 1: High confidence direct match
  if (top && top.score >= 4.2) {
    return top.intent.reply({ role, isEn });
  }

  // Tier 2: Medium confidence (typo/partial phrase) -> answer best match + offer close alternatives
  if (top && top.score >= 2.2) {
    const baseReply = top.intent.reply({ role, isEn });
    const extraActions = runnersUp.map((r) => ({
      type: 'ask',
      label: isEn ? r.intent.titleEn : r.intent.titleVi,
      target: isEn ? r.intent.sampleEn : r.intent.sampleVi,
    }));
    return {
      ...baseReply,
      note: isEn
        ? 'Matched the closest topic to your question — if you meant something else, tap a suggestion below:'
        : 'Mình hiểu gần nhất là chủ đề này — nếu chưa đúng ý bạn, hãy bấm gợi ý liên quan bên dưới:',
      actions: [...(baseReply.actions || []), ...extraActions].slice(0, 4),
    };
  }

  // Tier 3: Unrecognized query -> dynamically pick top-3 closest topics instead of a dead end
  const closestTopics = ranked
    .filter(
      (r) =>
        r.score > 0 &&
        r.intent.id !== 'greeting' &&
        r.intent.id !== 'smalltalk_thanks_bye' &&
        r.intent.id !== 'topics_menu' &&
        r.intent.sampleVi
    )
    .slice(0, 3);

  const defaultFallbacks =
    role === 'teacher'
      ? ['retake_reset_exam', 'live_proctoring_extend_force', 'report_a4_word_pdf']
      : ['retake_reset_exam', 'appeal_guide', 'join_class'];

  const suggestedIntents =
    closestTopics.length > 0
      ? closestTopics.map((r) => r.intent)
      : defaultFallbacks.map((id) => INTENTS.find((it) => it.id === id)).filter(Boolean);

  return {
    text: isEn
      ? 'I didn’t catch that exact question yet — did you mean one of these topics?'
      : 'Mình chưa bắt chính xác ý câu hỏi này — có phải bạn đang cần tìm 1 trong các chủ đề gần nhất dưới đây không?',
    bullets: isEn
      ? [
          'Tip: Try short keywords like "retake", "A4 Word", "live proctoring", "appeal", "fullscreen", or "hotline".',
          'Direct CMC support: Hotline 024 7101 9999 · Student Affairs osa@cmcu.edu.vn',
        ]
      : [
          'Mẹo hỏi nhanh: gõ từ khóa ngắn như "thi lại", "biên bản A4", "gia hạn giờ", "phúc khảo", "toàn màn hình", "tài liệu", "noel" hoặc "SĐT".',
          'Hỗ trợ trực tiếp: Tổng đài 024 7101 9999 · Phòng CTSV osa@cmcu.edu.vn',
        ],
    actions: [
      ...suggestedIntents.map((intent) => ({
        type: 'ask',
        label: isEn ? intent.titleEn : intent.titleVi,
        target: isEn ? intent.sampleEn : intent.sampleVi,
      })),
      {
        type: 'ask',
        label: isEn ? 'All Topics →' : 'Tất cả chủ đề →',
        target: isEn ? 'show all topics' : 'xem tat ca chu de',
      },
    ],
  };
}
