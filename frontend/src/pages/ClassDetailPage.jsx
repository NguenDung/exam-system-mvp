import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { classroomAPI, directoryAPI, uploadAPI } from '../api/endpoints';
import { getServerNowMs } from '../api/axios';
import CreateExamModal from '../components/CreateExamModal';
import ExcelImportModal from '../components/ExcelImportModal';
import DocumentPreviewModal from '../components/DocumentPreviewModal';
import ReportPreviewModal from '../components/ReportPreviewModal';
import { CmcBannerPattern } from '../components/CmcBrand';
import { getClassBannerGradient } from '../utils/classTheme';
import { extractYouTubeId, formatFileSize } from '../utils/questionParser';
import { downloadBlob, extractBlobError, getDocumentPreviewMeta } from '../utils/download';
import { buildClassGradebookReportHtml } from '../utils/printReport';

const MAX_CLASS_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const CLASS_ATTACHMENT_ACCEPT = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.zip,.jpg,.jpeg,.png,.webp,.gif';
const EMPTY_ANN_FORM = {
  title: '',
  content: '',
  attachment_url: '',
  attachment_file_path: '',
  attachment_file_name: '',
  attachment_file_size: 0,
  has_existing_file: false,
  clear_attachment_file: false,
  is_pinned: false,
};

export default function ClassDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { lang, locale, tr } = useLanguage();
  const trRef = useRef(tr);
  useEffect(() => {
    trRef.current = tr;
  }, [tr]);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isTeacher = user?.role === 'teacher';

  const translateRank = (rank) => {
    switch (rank) {
      case 'Xuất sắc':
        return tr('Xuất sắc', 'Excellent');
      case 'Giỏi':
        return tr('Giỏi', 'Very Good');
      case 'Khá':
        return tr('Khá', 'Good');
      case 'Trung bình':
        return tr('Trung bình', 'Average');
      case 'Yếu / Cảnh báo':
        return tr('Yếu / Cảnh báo', 'Weak / At Risk');
      case 'Chưa có điểm':
        return tr('Chưa có điểm', 'Not Graded');
      default:
        return rank || tr('Chưa có điểm', 'Not Graded');
    }
  };

  const [classData, setClassData] = useState(null);
  const [teacher, setTeacher] = useState(null);
  const [members, setMembers] = useState([]);
  const [pendingMembers, setPendingMembers] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [exams, setExams] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const paramTab = searchParams.get('tab');
  const validTabSet = useMemo(
    () => new Set(isTeacher ? ['announcements', 'members', 'exams', 'gradebook'] : ['announcements', 'members', 'exams']),
    [isTeacher]
  );
  const activeTab = validTabSet.has(paramTab) ? paramTab : 'announcements';
  const setActiveTab = (nextTab) => {
    setSearchParams(nextTab === 'announcements' ? {} : { tab: nextTab }, { replace: true });
  };

  // Enrollment controls & approval state
  const [togglingSetting, setTogglingSetting] = useState(false);
  const [rotatingCode, setRotatingCode] = useState(false);
  const [approvingId, setApprovingId] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showExcelImportMembers, setShowExcelImportMembers] = useState(false);
  const [exportingGradebookXLSX, setExportingGradebookXLSX] = useState(false);

  // Announcements Composer / Edit state
  const [showAnnouncementForm, setShowAnnouncementForm] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState(null);
  const [annForm, setAnnForm] = useState(EMPTY_ANN_FORM);
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);
  const [uploadingAnnFile, setUploadingAnnFile] = useState(false);
  const [downloadingAnnId, setDownloadingAnnId] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [annError, setAnnError] = useState('');
  const annFileInputRef = useRef(null);
  const previewBlobUrlRef = useRef(null);
  const previewSeqRef = useRef(0);

  const closePreviewDoc = useCallback(() => {
    previewSeqRef.current += 1;
    if (previewBlobUrlRef.current) {
      URL.revokeObjectURL(previewBlobUrlRef.current);
      previewBlobUrlRef.current = null;
    }
    setPreviewDoc(null);
  }, []);

  useEffect(
    () => () => {
      if (previewBlobUrlRef.current) {
        URL.revokeObjectURL(previewBlobUrlRef.current);
        previewBlobUrlRef.current = null;
      }
    },
    []
  );

  // Gradebook State
  const [gradebookState, setGradebookState] = useState({ classId: null, data: null, error: '' });
  const [showGradebookPreview, setShowGradebookPreview] = useState(false);
  const [gradebookLoading, setGradebookLoading] = useState(false);
  const gradebookData = gradebookState.classId === id ? gradebookState.data : null;
  const gradebookError = gradebookState.classId === id ? gradebookState.error : '';
  const [gradebookSearch, setGradebookSearch] = useState('');
  const [gradebookRankFilter, setGradebookRankFilter] = useState('all');

  // Teacher Add Member Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addTab, setAddTab] = useState('pick'); // 'pick' | 'manual'
  const [addMode, setAddMode] = useState('email'); // 'email' | 'student_code'
  const [addInputValue, setAddInputValue] = useState('');
  const [adding, setAdding] = useState(false);
  const [modalError, setModalError] = useState('');
  const [modalSuccess, setModalSuccess] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [directoryStudents, setDirectoryStudents] = useState([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [addingStudentId, setAddingStudentId] = useState(null);

  // Copy code feedback & Exam Create/Reuse modal
  const [copiedCode, setCopiedCode] = useState(false);
  const [showCreateExamModal, setShowCreateExamModal] = useState(false);
  const [cloningExam, setCloningExam] = useState(null);
  const [nowMs, setNowMs] = useState(() => getServerNowMs());

  useEffect(() => {
    const timer = setInterval(() => setNowMs(getServerNowMs()), 5000);
    return () => clearInterval(timer);
  }, []);

  const fetchClassDetail = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) {
        setLoading(true);
        setError('');
      }
      const { data } = await classroomAPI.get(id);
      setNowMs(getServerNowMs());
      setClassData(data.class);
      setTeacher(data.teacher);
      setMembers(data.members || []);
      setPendingMembers(data.pending_members || []);
      setAnnouncements(data.announcements || []);
      setExams(data.exams || []);
      if (silent) setError('');
    } catch (err) {
      if (!silent) {
        setError(err.response?.data?.error || trRef.current('Không thể tải chi tiết lớp học', 'Failed to load class details'));
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        fetchClassDetail();
      }
    });
    return () => {
      active = false;
    };
  }, [fetchClassDetail]);

  const fetchGradebook = useCallback(async ({ silent = false } = {}) => {
    if (!isTeacher) return;
    try {
      if (!silent) {
        setGradebookLoading(true);
        setGradebookState((prev) =>
          prev.classId === id ? { ...prev, error: '' } : { classId: id, data: null, error: '' }
        );
      }
      const { data } = await classroomAPI.getGradebook(id);
      setGradebookState({ classId: id, data, error: '' });
    } catch (err) {
      if (!silent) {
        setGradebookState({
          classId: id,
          data: null,
          error: err.response?.data?.error || trRef.current('Không thể tải sổ điểm lớp học', 'Failed to load class gradebook'),
        });
      }
    } finally {
      if (!silent) setGradebookLoading(false);
    }
  }, [id, isTeacher]);

  useLiveRefresh(() => {
    fetchClassDetail({ silent: true });
    if (isTeacher && activeTab === 'gradebook') {
      fetchGradebook({ silent: true });
    }
  });

  useEffect(() => {
    if (activeTab === 'gradebook' && !gradebookData && !gradebookError) {
      let active = true;
      Promise.resolve().then(() => {
        if (active) {
          fetchGradebook();
        }
      });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [activeTab, gradebookData, gradebookError, fetchGradebook]);

  const handleExportGradebookCSV = () => {
    if (!gradebookData) return;
    const examsList = gradebookData.exams || [];
    const studentsList = gradebookData.students || [];
    const escapeCsvCell = (val) => {
      let str = String(val ?? '');
      // Neutralize CSV Formula Injection (OWASP): prefix leading =, +, -, @, tab, CR
      // (including after leading whitespace) with a single quote.
      if (/^[\t\r=+\-@]/.test(str) || /^\s+[=+\-@]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };

    let csvContent = '\uFEFF'; // UTF-8 BOM for Excel
    const headers = [
      tr('STT', 'No.'),
      tr('Mã SV', 'Student ID'),
      tr('Họ và tên', 'Full Name'),
      'Email',
      tr('Khoa / Bộ môn', 'Faculty / Department'),
    ];
      examsList.forEach((ex) => headers.push(escapeCsvCell(`${ex.title} (${ex.exam_code} / ${Number(ex.max_points ?? 10).toFixed(1)}đ)`)));
      headers.push(
        tr('Hoàn thành', 'Completed'),
        tr('Điểm trung bình (Hệ 10)', 'Average Score (10-pt)'),
        tr('Xếp loại', 'Classification')
      );
    csvContent += headers.join(',') + '\r\n';

    studentsList.forEach((st, idx) => {
      const row = [
        idx + 1,
        escapeCsvCell(st.student_code || ''),
        escapeCsvCell(st.full_name),
        escapeCsvCell(st.email),
        escapeCsvCell(st.department || ''),
      ];
      examsList.forEach((ex) => {
        const scoreEntry = st.exam_scores?.[ex.id] ?? st.exam_scores?.[String(ex.id)];
        if (scoreEntry && scoreEntry.status === 'completed' && scoreEntry.score !== null && scoreEntry.score !== undefined) {
          row.push(Number(scoreEntry.score).toFixed(2));
        } else if (scoreEntry && scoreEntry.status === 'in_progress') {
          row.push(tr('Đang thi', 'In Progress'));
        } else {
          row.push(tr('Chưa thi', 'Not Taken'));
        }
      });
      row.push(escapeCsvCell(`${st.completed_count || 0}/${examsList.length}`));
      row.push(st.completed_count > 0 ? Number(st.average_score).toFixed(2) : '—');
      row.push(escapeCsvCell(translateRank(st.academic_rank)));
      csvContent += row.join(',') + '\r\n';
    });

    downloadBlob(
      csvContent,
      `${tr('so-diem', 'gradebook')}-${gradebookData.class_code || tr('lop', 'class')}-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8;'
    );
  };

  const handleCopyCode = () => {
    if (!classData?.code) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(classData.code).catch(() => {});
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyInviteLink = () => {
    const token = classData?.invite_token || classData?.code;
    if (!token) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const link = `${origin}/classes?join=${encodeURIComponent(token)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).catch(() => {});
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleToggleClassSetting = async (field) => {
    if (!classData || togglingSetting) return;
    setTogglingSetting(true);
    setError('');
    setSuccess('');
    try {
      const nextVal = !classData[field];
      const { data } = await classroomAPI.update(id, { [field]: nextVal });
      setClassData((prev) => ({
        ...prev,
        is_enrollment_locked: data.class?.is_enrollment_locked ?? prev.is_enrollment_locked,
        require_approval: data.class?.require_approval ?? prev.require_approval,
      }));
      if (field === 'is_enrollment_locked') {
        setSuccess(
          nextVal
            ? tr('Đã khóa ghi danh lớp học — sinh viên mới không thể tự nhập mã vào lớp.', 'Enrollment locked — new students cannot self-join.')
            : tr('Đã mở lại ghi danh lớp học.', 'Enrollment reopened for new students.')
        );
      } else {
        setSuccess(
          nextVal
            ? tr('Đã bật chế độ duyệt thành viên mới trước khi vào lớp.', 'Instructor approval enabled for new join requests.')
            : tr('Đã tắt chế độ duyệt — sinh viên nhập mã sẽ vào thẳng lớp.', 'Instructor approval disabled — students can join directly.')
        );
      }
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể cập nhật thiết lập lớp học', 'Failed to update class settings'));
    } finally {
      setTogglingSetting(false);
    }
  };

  const handleRotateCode = async () => {
    if (!classData || rotatingCode) return;
    if (
      !window.confirm(
        tr(
          'Tạo mã lớp mới? Mã cũ và các link mời cũ sẽ ngay lập tức mất hiệu lực (sinh viên đã trong lớp không bị ảnh hưởng).',
          'Generate a new class code? The old code and old invite links will stop working immediately (enrolled students are unaffected).'
        )
      )
    ) {
      return;
    }
    setRotatingCode(true);
    setError('');
    setSuccess('');
    try {
      const { data } = await classroomAPI.rotateCode(id);
      if (data.class?.code) {
        setClassData((prev) => ({
          ...prev,
          code: data.class.code,
          invite_token: data.class.invite_token || prev.invite_token,
        }));
        setSuccess(
          tr(
            `Đã đổi sang mã lớp mới: ${data.class.code} (kèm UUID mời mới)`,
            `Rotated to new class code: ${data.class.code} (with new invite UUID)`
          )
        );
      }
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể đổi mã lớp học', 'Failed to rotate class code'));
    } finally {
      setRotatingCode(false);
    }
  };

  const handleApproveMember = async (member) => {
    setApprovingId(member.student_id);
    setError('');
    setSuccess('');
    try {
      await classroomAPI.approveMember(id, member.student_id);
      setSuccess(tr(`Đã duyệt sinh viên ${member.full_name} vào lớp.`, `Approved ${member.full_name} into the class.`));
      await fetchClassDetail();
      if (gradebookData) fetchGradebook();
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể duyệt yêu cầu này', 'Failed to approve request'));
    } finally {
      setApprovingId(null);
    }
  };

  const handleApproveAllMembers = async () => {
    if (pendingMembers.length === 0) return;
    setApprovingId('all');
    setError('');
    setSuccess('');
    try {
      const { data } = await classroomAPI.approveAllMembers(id);
      const count = data.approved_count ?? pendingMembers.length;
      setSuccess(tr(`Đã duyệt tất cả ${count} sinh viên chờ vào lớp.`, `Approved all ${count} pending student(s).`));
      await fetchClassDetail();
      if (gradebookData) fetchGradebook();
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể duyệt toàn bộ yêu cầu', 'Failed to approve all requests'));
    } finally {
      setApprovingId(null);
    }
  };

  const handleRejectMember = async (member) => {
    setApprovingId(member.student_id);
    setError('');
    setSuccess('');
    try {
      await classroomAPI.rejectMember(id, member.student_id);
      setSuccess(tr(`Đã từ chối yêu cầu tham gia của ${member.full_name}.`, `Rejected join request from ${member.full_name}.`));
      setPendingMembers((prev) => prev.filter((m) => m.student_id !== member.student_id));
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể từ chối yêu cầu này', 'Failed to reject request'));
    } finally {
      setApprovingId(null);
    }
  };

  const openNewAnnouncement = () => {
    setEditingAnnouncement(null);
    setAnnForm(EMPTY_ANN_FORM);
    setAnnError('');
    setShowAnnouncementForm(true);
  };

  const openEditAnnouncement = (ann) => {
    setEditingAnnouncement(ann);
    setAnnForm({
      title: ann.title || '',
      content: ann.content || '',
      attachment_url: ann.attachment_url || '',
      attachment_file_path: '',
      attachment_file_name: ann.has_attachment_file ? ann.attachment_file_name || '' : '',
      attachment_file_size: ann.has_attachment_file ? ann.attachment_file_size || 0 : 0,
      has_existing_file: Boolean(ann.has_attachment_file),
      clear_attachment_file: false,
      is_pinned: Boolean(ann.is_pinned),
    });
    setAnnError('');
    setShowAnnouncementForm(true);
  };

  const handleAnnFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (annFileInputRef.current) {
      annFileInputRef.current.value = '';
    }
    if (!file) return;
    if (file.size > MAX_CLASS_ATTACHMENT_BYTES) {
      setAnnError(
        tr(
          'Tệp đính kèm vượt quá giới hạn 20 MB. Với video dài hoặc tài liệu lớn, hãy dán link Google Drive / YouTube.',
          'File exceeds the 20 MB limit. For large videos or books, paste a Google Drive / YouTube link instead.'
        )
      );
      return;
    }
    setUploadingAnnFile(true);
    setAnnError('');
    try {
      const { data } = await uploadAPI.uploadFile(file, 'class_attachment');
      setAnnForm((prev) => ({
        ...prev,
        attachment_file_path: data.file_path || '',
        attachment_file_name: data.file_name || file.name,
        attachment_file_size: Number(data.file_size || file.size || 0),
        has_existing_file: false,
        clear_attachment_file: false,
      }));
    } catch (err) {
      setAnnError(
        err.response?.data?.error ||
          tr('Tải tệp đính kèm thất bại. Vui lòng kiểm tra định dạng hỗ trợ.', 'Failed to upload attachment. Please check the supported file types.')
      );
    } finally {
      setUploadingAnnFile(false);
    }
  };

  const handleRemoveAnnFile = () => {
    setAnnForm((prev) => ({
      ...prev,
      attachment_file_path: '',
      attachment_file_name: '',
      attachment_file_size: 0,
      has_existing_file: false,
      clear_attachment_file: Boolean(editingAnnouncement?.has_attachment_file),
    }));
  };

  const handleDownloadAnnouncementAttachment = async (ann) => {
    if (downloadingAnnId) return;
    setDownloadingAnnId(ann.id);
    setError('');
    try {
      const res = await classroomAPI.downloadAnnouncementAttachment(id, ann.id);
      downloadBlob(
        res.data,
        ann.attachment_file_name || `tai-lieu-lop-${ann.id}`,
        res.headers?.['content-type'] || 'application/octet-stream'
      );
    } catch (err) {
      setError(
        await extractBlobError(
          err,
          tr('Không thể tải xuống tài liệu đính kèm này.', 'Unable to download this attachment.')
        )
      );
    } finally {
      setDownloadingAnnId(null);
    }
  };

  const handlePreviewAnnouncementAttachment = async (ann) => {
    const meta = getDocumentPreviewMeta(ann.attachment_file_name);
    if (!meta) {
      handleDownloadAnnouncementAttachment(ann);
      return;
    }
    const seq = previewSeqRef.current + 1;
    previewSeqRef.current = seq;
    if (previewBlobUrlRef.current) {
      URL.revokeObjectURL(previewBlobUrlRef.current);
      previewBlobUrlRef.current = null;
    }
    setPreviewDoc({
      announcement: ann,
      fileName: ann.attachment_file_name || `tai-lieu-lop-${ann.id}`,
      fileSize: ann.attachment_file_size || 0,
      kind: meta.kind,
      label: meta.label,
      loading: true,
      error: '',
      blob: null,
      blobUrl: '',
      textContent: '',
    });

    try {
      const res = await classroomAPI.downloadAnnouncementAttachment(id, ann.id, { inline: true });
      if (previewSeqRef.current !== seq) return;
      const mimeType = meta.mime || res.headers?.['content-type'] || 'application/octet-stream';
      const blob = new Blob([res.data], { type: mimeType });
      if (meta.kind === 'text') {
        const textContent = await blob.text();
        if (previewSeqRef.current !== seq) return;
        setPreviewDoc((prev) =>
          prev ? { ...prev, loading: false, blob, textContent } : null
        );
      } else {
        const blobUrl = URL.createObjectURL(blob);
        previewBlobUrlRef.current = blobUrl;
        setPreviewDoc((prev) =>
          prev ? { ...prev, loading: false, blob, blobUrl } : null
        );
      }
    } catch (err) {
      if (previewSeqRef.current !== seq) return;
      const msg = await extractBlobError(
        err,
        tr('Không thể mở xem trước tài liệu này.', 'Unable to preview this document.')
      );
      setPreviewDoc((prev) => (prev ? { ...prev, loading: false, error: msg } : null));
    }
  };

  const handleSaveAnnouncement = async (e) => {
    e.preventDefault();
    if (!annForm.title.trim() || !annForm.content.trim()) {
      setAnnError(tr('Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo.', 'Please enter both title and content.'));
      return;
    }
    setSavingAnnouncement(true);
    setAnnError('');
    setError('');
    setSuccess('');
    try {
      const payload = {
        title: annForm.title.trim(),
        content: annForm.content.trim(),
        attachment_url: annForm.attachment_url.trim(),
        is_pinned: Boolean(annForm.is_pinned),
      };
      if (annForm.attachment_file_path) {
        payload.attachment_file_path = annForm.attachment_file_path;
        payload.attachment_file_name = annForm.attachment_file_name;
        payload.attachment_file_size = annForm.attachment_file_size;
      } else if (editingAnnouncement && annForm.clear_attachment_file) {
        payload.clear_attachment_file = true;
      }

      if (editingAnnouncement) {
        await classroomAPI.updateAnnouncement(id, editingAnnouncement.id, payload);
        setSuccess(tr('Đã cập nhật thông báo lớp học.', 'Class announcement updated.'));
      } else {
        await classroomAPI.createAnnouncement(id, payload);
        setSuccess(
          tr(
            'Đã đăng thông báo lớp học và gửi thông báo tới chuông của toàn bộ sinh viên trong lớp.',
            'Announcement posted and delivered to all enrolled students.'
          )
        );
      }
      setShowAnnouncementForm(false);
      setEditingAnnouncement(null);
      setAnnForm(EMPTY_ANN_FORM);
      await fetchClassDetail();
    } catch (err) {
      setAnnError(err.response?.data?.error || tr('Không thể lưu thông báo lớp học.', 'Failed to save class announcement.'));
    } finally {
      setSavingAnnouncement(false);
    }
  };

  const handleTogglePinAnnouncement = async (ann) => {
    try {
      await classroomAPI.updateAnnouncement(id, ann.id, { is_pinned: !ann.is_pinned });
      await fetchClassDetail();
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể ghim/bỏ ghim thông báo.', 'Failed to toggle pin.'));
    }
  };

  const handleDeleteAnnouncement = async (ann) => {
    if (!window.confirm(tr(`Xác nhận xóa thông báo "${ann.title}"?`, `Delete announcement "${ann.title}"?`))) return;
    try {
      await classroomAPI.deleteAnnouncement(id, ann.id);
      setAnnouncements((prev) => prev.filter((item) => item.id !== ann.id));
      setSuccess(tr('Đã xóa thông báo lớp học.', 'Announcement deleted.'));
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể xóa thông báo.', 'Failed to delete announcement.'));
    }
  };

  const memberIdSet = useMemo(() => new Set(members.map((m) => m.student_id)), [members]);
  const memberEmailSet = useMemo(
    () => new Set(members.map((m) => String(m.email || '').toLowerCase())),
    [members]
  );

  useEffect(() => {
    if (!showAddModal || addTab !== 'pick' || !isTeacher) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      setDirectoryLoading(true);
      try {
        const params = { role: 'student', page: 1, page_size: 20 };
        if (studentSearch.trim()) params.q = studentSearch.trim();
        const { data } = await directoryAPI.getDirectory(params);
        if (active) {
          setDirectoryStudents(data.users || []);
        }
      } catch {
        if (active) {
          setDirectoryStudents([]);
        }
      } finally {
        if (active) setDirectoryLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [showAddModal, addTab, studentSearch, isTeacher]);

  const handleQuickAddStudent = async (student) => {
    if (addingStudentId) return;
    setAddingStudentId(student.id);
    setModalError('');
    setModalSuccess('');
    try {
      await classroomAPI.addMember(id, { email: student.email });
      setModalSuccess(tr(`Đã thêm ${student.full_name} vào lớp học.`, `Added ${student.full_name} to the class.`));
      fetchClassDetail();
      if (gradebookData) {
        fetchGradebook();
      }
    } catch (err) {
      setModalError(err.response?.data?.error || tr('Không thể thêm sinh viên này vào lớp', 'Failed to add this student to the class'));
    } finally {
      setAddingStudentId(null);
    }
  };

  const handleToggleArchiveClass = async () => {
    if (!classData) return;
    setTogglingSetting(true);
    setError('');
    setSuccess('');
    try {
      const nextVal = !classData.is_archived;
      await classroomAPI.archive(id, nextVal);
      setSuccess(
        nextVal
          ? tr('Đã lưu trữ lớp học phần (khóa ghi danh mới).', 'Classroom archived (new enrollment disabled).')
          : tr('Đã khôi phục lớp học phần về trạng thái hoạt động.', 'Classroom restored to active status.')
      );
      await fetchClassDetail();
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể cập nhật trạng thái lưu trữ.', 'Failed to update archive status.'));
    } finally {
      setTogglingSetting(false);
    }
  };

  const handleExportGradebookXLSX = async () => {
    setExportingGradebookXLSX(true);
    setError('');
    try {
      const res = await classroomAPI.exportGradebookXLSX(id);
      downloadBlob(
        res.data,
        `so-diem-lop-${classData?.code || id}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      setSuccess(tr('Đã tải xuống sổ điểm Excel (.xlsx) chuẩn CMC University.', 'Downloaded formatted Excel (.xlsx) gradebook.'));
    } catch (err) {
      const msg = await extractBlobError(err, tr('Không thể xuất sổ điểm Excel (.xlsx).', 'Failed to export Excel (.xlsx) gradebook.'));
      setError(msg);
    } finally {
      setExportingGradebookXLSX(false);
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    const val = addInputValue.trim();
    if (!val) {
      setModalError(tr('Vui lòng nhập thông tin tìm kiếm sinh viên', 'Please enter student email or student ID'));
      return;
    }

    try {
      setAdding(true);
      setModalError('');
      setError('');
      setSuccess('');
      const payload = {};
      if (addMode === 'email') payload.email = val;
      if (addMode === 'student_code') payload.student_code = val;

      const { data } = await classroomAPI.addMember(id, payload);
      setShowAddModal(false);
      setAddInputValue('');
      const addedName = data.member?.student?.full_name || data.member?.full_name || val;
      setSuccess(tr(`Đã thêm sinh viên ${addedName} vào lớp`, `Added student ${addedName} to the class`));
      fetchClassDetail();
      if (gradebookData) {
        fetchGradebook();
      }
    } catch (err) {
      setModalError(
        err.response?.data?.error ||
          tr('Không tìm thấy sinh viên hoặc sinh viên đã trong lớp', 'Student not found or already enrolled in this class')
      );
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveMember = async (member) => {
    if (
      !window.confirm(
        tr(
          `Xác nhận xóa sinh viên "${member.full_name}" khỏi lớp học này?`,
          `Remove student "${member.full_name}" from this class?`
        )
      )
    ) {
      return;
    }

    try {
      setError('');
      setSuccess('');
      await classroomAPI.removeMember(id, member.student_id);
      setSuccess(tr(`Đã xóa sinh viên ${member.full_name} khỏi lớp`, `Removed student ${member.full_name} from the class`));
      setMembers((prev) => prev.filter((m) => m.student_id !== member.student_id));
      if (gradebookData) {
        fetchGradebook();
      }
    } catch (err) {
      setError(err.response?.data?.error || tr('Không thể xóa sinh viên', 'Failed to remove student'));
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-slate-500 text-sm">
        {tr('Đang tải thông tin lớp học...', 'Loading class details...')}
      </div>
    );
  }

  if (error && !classData) {
    return (
      <div className="space-y-4">
        <button
          onClick={() => navigate('/classes')}
          className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
        >
          {tr('Quay lại danh sách lớp học', 'Back to Classes')}
        </button>
        <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-md">
          {error}
        </div>
      </div>
    );
  }

  const teacherInitial = (teacher?.full_name || 'G').charAt(0).toUpperCase();

  return (
    <div className="space-y-6">
      {/* Breadcrumb / Back button */}
      <div>
        <button
          onClick={() => navigate('/classes')}
          className="text-xs text-indigo-600 hover:text-indigo-800 font-medium hover:underline inline-flex items-center gap-1"
        >
          <span>&larr;</span> {tr('Quay lại danh sách lớp học', 'Back to Classes')}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-md">
          {error}
        </div>
      )}

      {success && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded-md">
          {success}
        </div>
      )}

      {/* CMC Classroom Animated Hero Cover Banner */}
      <div
        className={`group relative overflow-hidden rounded-2xl bg-gradient-to-br ${getClassBannerGradient(classData?.code || classData?.id)} animate-cmc-gradient text-white p-6 shadow-xl shadow-[#0055B8]/20 border border-white/15 space-y-4 animate-fade-in`}
      >
        <CmcBannerPattern showWatermark animated />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-white/15 pb-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold bg-white/20 backdrop-blur-md text-white border border-white/25 px-2.5 py-0.5 rounded-full">
                {classData?.code}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="text-[11px] font-semibold bg-white/15 hover:bg-white/25 backdrop-blur-md text-white border border-white/20 px-2.5 py-0.5 rounded-md transition-colors"
                title={tr('Sao chép mã lớp', 'Copy class code')}
              >
                {copiedCode ? tr('✓ Đã chép mã', '✓ Code copied') : tr('Chép mã lớp', 'Copy code')}
              </button>
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="text-[11px] font-semibold bg-white/15 hover:bg-white/25 backdrop-blur-md text-white border border-white/20 px-2.5 py-0.5 rounded-md transition-colors"
                title={
                  classData?.invite_token
                    ? tr(`Link mời UUID bảo mật: ${classData.invite_token}`, `Secure UUID invite token: ${classData.invite_token}`)
                    : tr('Sao chép link mời sinh viên bấm là vào lớp ngay', 'Copy 1-click student invite link')
                }
              >
                {copiedLink ? tr('✓ Đã chép link UUID', '✓ UUID link copied') : tr('Chép link mời (UUID)', 'Copy UUID Invite')}
              </button>
              {isTeacher && (
                <button
                  type="button"
                  disabled={rotatingCode}
                  onClick={handleRotateCode}
                  className="text-[11px] font-semibold bg-white/10 hover:bg-white/20 backdrop-blur-md text-sky-100 border border-white/20 px-2.5 py-0.5 rounded-md transition-colors disabled:opacity-50"
                  title={tr('Tạo mã lớp ngẫu nhiên mới và vô hiệu hóa mã cũ', 'Generate a new random code and invalidate the old one')}
                >
                  {rotatingCode ? tr('Đang đổi...', 'Rotating...') : tr('Đổi mã mới', 'Rotate Code')}
                </button>
              )}
              {classData?.is_enrollment_locked && (
                <span className="text-[11px] font-bold bg-rose-500/85 text-white px-2.5 py-0.5 rounded-full">
                  {tr('Đang khóa ghi danh', 'Enrollment Locked')}
                </span>
              )}
              {classData?.require_approval && (
                <span className="text-[11px] font-bold bg-amber-400/90 text-slate-900 px-2.5 py-0.5 rounded-full">
                  {tr('Cần duyệt SV', 'Approval On')}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight mt-2.5">
              {classData?.name}
            </h1>
            <p className="text-xs sm:text-sm text-sky-100/90 mt-1.5 max-w-2xl leading-relaxed">
              {classData?.description || tr('Chưa có mô tả cho lớp học phần này.', 'No description provided for this course class.')}
            </p>
          </div>

          {/* Glass Teacher Info Card */}
          {teacher && (
            <div className="bg-white/15 backdrop-blur-md p-3.5 rounded-xl border border-white/20 flex items-center gap-3 min-w-[240px]">
              {teacher.avatar_url ? (
                <img
                  src={teacher.avatar_url}
                  alt={teacher.full_name}
                  className="w-10 h-10 rounded-full object-cover border border-white/40"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-white/25 border border-white/30 text-white flex items-center justify-center font-bold text-sm">
                  {teacherInitial}
                </div>
              )}
              <div className="min-w-0">
                <span className="text-[10px] uppercase font-bold tracking-wider text-sky-200">
                  {tr('Giảng viên phụ trách', 'Course Lecturer')}
                </span>
                <h4 className="text-xs font-bold text-white truncate">{teacher.full_name}</h4>
                <p className="text-[11px] text-sky-100/80 truncate">{teacher.email}</p>
              </div>
            </div>
          )}
        </div>

        {/* Glass Stats & Quick Teacher Enrollment Controls Strip */}
        <div className="relative z-10 flex items-center justify-between gap-4 text-xs text-sky-100/90 flex-wrap">
          <div className="flex items-center gap-5 flex-wrap">
            <div>
              {tr('Thông báo:', 'Announcements:')} <span className="font-extrabold text-white">{announcements.length}</span>
            </div>
            <div>
              {tr('Sinh viên:', 'Students:')} <span className="font-extrabold text-white">{members.length}</span>
              {isTeacher && pendingMembers.length > 0 && (
                <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-400 text-slate-900">
                  +{pendingMembers.length} {tr('chờ duyệt', 'pending')}
                </span>
              )}
            </div>
            <div>
              {tr('Đề thi phân bổ:', 'Assigned Exams:')} <span className="font-extrabold text-white">{exams.length}</span>
            </div>
            <div className="text-sky-200/80">
              {tr('Ngày lập:', 'Created:')} {new Date(classData?.created_at).toLocaleDateString(locale)}
            </div>
          </div>

          {isTeacher && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={togglingSetting}
                onClick={() => handleToggleClassSetting('require_approval')}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors disabled:opacity-50 ${
                  classData?.require_approval
                    ? 'bg-amber-400/90 text-slate-900 border-amber-300'
                    : 'bg-white/10 hover:bg-white/20 text-white border-white/25'
                }`}
              >
                {classData?.require_approval ? tr('Duyệt SV: Đang bật', 'Approval: ON') : tr('Duyệt SV: Tắt', 'Approval: OFF')}
              </button>
              <button
                type="button"
                disabled={togglingSetting}
                onClick={() => handleToggleClassSetting('is_enrollment_locked')}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors disabled:opacity-50 ${
                  classData?.is_enrollment_locked
                    ? 'bg-rose-500/90 text-white border-rose-300'
                    : 'bg-white/10 hover:bg-white/20 text-white border-white/25'
                }`}
              >
                {classData?.is_enrollment_locked ? tr('Mở khóa ghi danh', 'Unlock Enrollment') : tr('Khóa ghi danh', 'Lock Enrollment')}
              </button>
              <button
                type="button"
                disabled={togglingSetting}
                onClick={handleToggleArchiveClass}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition-colors disabled:opacity-50 ${
                  classData?.is_archived
                    ? 'bg-slate-900/80 text-amber-200 border-amber-300/60'
                    : 'bg-white/10 hover:bg-white/20 text-white border-white/25'
                }`}
              >
                {classData?.is_archived ? tr('Khôi phục lớp', 'Restore Class') : tr('Lưu trữ lớp', 'Archive Class')}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 gap-3 flex-wrap">
        <div className="flex gap-4 overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('announcements')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'announcements'
                ? 'border-[#0055B8] text-[#0055B8] dark:border-[#36B3FF] dark:text-[#36B3FF]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tr('Thông báo lớp', 'Announcements')} ({announcements.length})
          </button>
          <button
            onClick={() => setActiveTab('exams')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'exams'
                ? 'border-[#0055B8] text-[#0055B8] dark:border-[#36B3FF] dark:text-[#36B3FF]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tr('Đề thi lớp học', 'Class Exams')} ({exams.length})
          </button>
          <button
            onClick={() => setActiveTab('members')}
            className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeTab === 'members'
                ? 'border-[#0055B8] text-[#0055B8] dark:border-[#36B3FF] dark:text-[#36B3FF]'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <span>{tr('Thành viên', 'Members')} ({members.length})</span>
            {isTeacher && pendingMembers.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                {pendingMembers.length}
              </span>
            )}
          </button>
          {isTeacher && (
            <button
              onClick={() => setActiveTab('gradebook')}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                activeTab === 'gradebook'
                  ? 'border-[#0055B8] text-[#0055B8] dark:border-[#36B3FF] dark:text-[#36B3FF]'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tr('Sổ điểm tổng hợp', 'Gradebook')}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 pb-2">
          {isTeacher && activeTab === 'announcements' && (
            <button type="button" onClick={openNewAnnouncement} className="btn-primary btn-sm">
              {tr('+ Đăng thông báo', '+ Post Announcement')}
            </button>
          )}
          {isTeacher && activeTab === 'gradebook' && gradebookData && (
            <>
              <button
                type="button"
                onClick={handleExportGradebookXLSX}
                disabled={exportingGradebookXLSX}
                className="btn-primary text-xs font-semibold px-3 py-1.5 flex items-center gap-1.5 rounded-lg"
              >
                {exportingGradebookXLSX ? tr('Đang xuất .xlsx...', 'Exporting .xlsx...') : tr('Xuất Excel (.xlsx)', 'Export Excel (.xlsx)')}
              </button>
              <button
                type="button"
                onClick={handleExportGradebookCSV}
                className="btn-secondary text-xs font-semibold px-3 py-1.5 flex items-center gap-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                {tr('Xuất CSV', 'Export CSV')}
              </button>
            </>
          )}
          {isTeacher && activeTab === 'members' && (
            <>
              <button
                type="button"
                onClick={() => setShowExcelImportMembers(true)}
                className="btn-secondary btn-sm"
              >
                {tr('Import SV (Excel)', 'Import Excel')}
              </button>
              <button
                onClick={() => {
                  setModalError('');
                  setModalSuccess('');
                  setAddTab('pick');
                  setShowAddModal(true);
                }}
                className="btn-primary btn-sm"
              >
                {tr('+ Thêm sinh viên', '+ Add Student')}
              </button>
            </>
          )}
          {isTeacher && activeTab === 'exams' && (
            <button
              type="button"
              onClick={() => setShowCreateExamModal(true)}
              className="btn-primary btn-sm"
            >
              {tr('+ Tạo đề cho lớp này', '+ Create Exam for Class')}
            </button>
          )}
        </div>
      </div>

      {/* Tab 0: Class Announcements (1-way Google Classroom style stream) */}
      {activeTab === 'announcements' && (
        <div className="space-y-4">
          {isTeacher && showAnnouncementForm && (
            <form
              onSubmit={handleSaveAnnouncement}
              className="bg-white dark:bg-[#0B1628] rounded-2xl border border-[#7CC9FF] dark:border-[#1E3F73] p-5 shadow-md space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#182A46] pb-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {editingAnnouncement
                    ? tr('Chỉnh sửa thông báo lớp học', 'Edit Class Announcement')
                    : tr('Đăng thông báo mới tới toàn bộ lớp', 'Post Announcement to Class')}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowAnnouncementForm(false);
                    setEditingAnnouncement(null);
                  }}
                  className="text-slate-400 hover:text-slate-600 text-lg leading-none"
                >
                  &times;
                </button>
              </div>
              {annError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                  {annError}
                </div>
              )}
              <div>
                <label className="label">{tr('Tiêu đề thông báo *', 'Title *')}</label>
                <input
                  type="text"
                  required
                  maxLength={255}
                  value={annForm.title}
                  onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
                  placeholder={tr('VD: Nhắc lịch thi Giữa kỳ & Quy chế phòng thi Fullscreen', 'e.g. Midterm Exam Schedule & Fullscreen Rules')}
                  className="input"
                />
              </div>
              <div>
                <label className="label">{tr('Nội dung dặn dò *', 'Message *')}</label>
                <textarea
                  rows={4}
                  required
                  maxLength={4000}
                  value={annForm.content}
                  onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })}
                  placeholder={tr('Nhập chi tiết dặn dò lịch thi, nội dung ôn tập, lưu ý quan trọng cho sinh viên...', 'Share exam reminders, study guidance, or important notices...')}
                  className="input resize-y"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div>
                  <label className="label">
                    {tr('Liên kết Google Drive / YouTube bài giảng (tùy chọn)', 'Google Drive / YouTube Lecture URL (optional)')}
                  </label>
                  <input
                    type="url"
                    maxLength={500}
                    value={annForm.attachment_url}
                    onChange={(e) => setAnnForm({ ...annForm, attachment_url: e.target.value })}
                    placeholder={tr('https://drive.google.com/... hoặc https://www.youtube.com/watch?v=...', 'https://drive.google.com/... or https://www.youtube.com/watch?v=...')}
                    className="input"
                  />
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                    {tr('Link YouTube sẽ tự động hiển thị khung phát video ngay trong thông báo.', 'YouTube links automatically render an inline video preview.')}
                  </p>
                </div>

                <div>
                  <label className="label">
                    {tr('Đính kèm tệp tài liệu (tùy chọn · tối đa 20 MB)', 'Attach Material File (optional · max 20 MB)')}
                  </label>
                  <input
                    ref={annFileInputRef}
                    type="file"
                    accept={CLASS_ATTACHMENT_ACCEPT}
                    onChange={handleAnnFileChange}
                    className="hidden"
                  />
                  {annForm.attachment_file_name ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2">
                      <div className="min-w-0 flex items-center gap-2 text-xs text-emerald-900 dark:text-emerald-200">
                        <svg className="w-4 h-4 flex-shrink-0 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13" />
                        </svg>
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{annForm.attachment_file_name}</div>
                          {annForm.attachment_file_size > 0 && (
                            <div className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                              {formatFileSize(annForm.attachment_file_size)}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoveAnnFile}
                        disabled={uploadingAnnFile || savingAnnouncement}
                        className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline flex-shrink-0"
                      >
                        {tr('Gỡ tệp', 'Remove')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadingAnnFile || savingAnnouncement}
                      onClick={() => annFileInputRef.current?.click()}
                      className="w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 hover:border-[#0077C8] hover:bg-[#F0F8FF]/60 dark:hover:bg-[#0F264A]/40 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors disabled:opacity-50"
                    >
                      <svg className="w-4 h-4 text-[#0055B8] dark:text-[#56C8FF]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
                      </svg>
                      <span>
                        {uploadingAnnFile
                          ? tr('Đang tải tệp lên...', 'Uploading file...')
                          : tr('Chọn tệp PDF, DOCX, PPTX, XLSX, ZIP, Ảnh...', 'Upload PDF, DOCX, PPTX, XLSX, ZIP, Image...')}
                      </span>
                    </button>
                  )}
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                    {tr('Chỉ giảng viên và sinh viên đã được duyệt vào lớp mới có quyền tải tệp.', 'Only the instructor and approved class members can download this file.')}
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={annForm.is_pinned}
                  onChange={(e) => setAnnForm({ ...annForm, is_pinned: e.target.checked })}
                  className="rounded border-slate-300 text-[#0055B8] focus:ring-[#0055B8]"
                />
                <span>{tr('Ghim thông báo quan trọng lên đầu lớp', 'Pin important announcement to top')}</span>
              </label>
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-[#182A46] flex-wrap">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {editingAnnouncement
                    ? tr('Chỉ cập nhật nội dung bài đăng hiện tại.', 'Updates this announcement without re-notifying.')
                    : tr(`Tự động gửi thông báo tới Chuông của ${members.length} sinh viên trong lớp.`, `Automatically sends a notification to all ${members.length} enrolled student(s).`)}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={savingAnnouncement}
                    onClick={() => {
                      setShowAnnouncementForm(false);
                      setEditingAnnouncement(null);
                    }}
                    className="btn-secondary btn-sm"
                  >
                    {tr('Hủy', 'Cancel')}
                  </button>
                  <button type="submit" disabled={savingAnnouncement || uploadingAnnFile} className="btn-primary btn-sm">
                    {savingAnnouncement
                      ? tr('Đang lưu...', 'Saving...')
                      : editingAnnouncement
                        ? tr('Lưu cập nhật', 'Save Changes')
                        : tr('Đăng & gửi thông báo', 'Post & Notify Class')}
                  </button>
                </div>
              </div>
            </form>
          )}

          {announcements.length === 0 ? (
            <div className="bg-white dark:bg-[#0B1628] rounded-2xl border border-dashed border-slate-300 dark:border-[#1E3557] p-10 text-center space-y-3 shadow-sm">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                {tr('Chưa có thông báo nào trong lớp học phần này.', 'No announcements posted in this class yet.')}
              </p>
              {isTeacher && !showAnnouncementForm && (
                <button type="button" onClick={openNewAnnouncement} className="btn-primary btn-sm">
                  {tr('+ Đăng thông báo đầu tiên', '+ Post First Announcement')}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {announcements.map((ann) => {
                const authorInit = (ann.teacher_name || teacher?.full_name || 'G').charAt(0).toUpperCase();
                const youtubeId = extractYouTubeId(ann.attachment_url);
                const isDownloadingThis = downloadingAnnId === ann.id;
                const previewMeta = ann.has_attachment_file ? getDocumentPreviewMeta(ann.attachment_file_name) : null;
                return (
                  <article
                    key={ann.id}
                    className={`rounded-2xl bg-white dark:bg-[#0B1628] border p-5 shadow-sm space-y-3 ${
                      ann.is_pinned
                        ? 'border-[#7CC9FF] dark:border-[#009FE3]/60 ring-1 ring-[#009FE3]/15'
                        : 'border-slate-200/90 dark:border-[#182A46]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3 min-w-0">
                        {ann.teacher_avatar_url ? (
                          <img
                            src={ann.teacher_avatar_url}
                            alt={ann.teacher_name}
                            className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-[#24436F] flex-shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0055B8] to-[#009FE3] text-white flex items-center justify-center font-bold text-xs flex-shrink-0">
                            {authorInit}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {ann.teacher_name || teacher?.full_name}
                            </span>
                            {ann.is_pinned && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#EBF5FF] text-[#0055B8] border border-[#CBE6FF] dark:bg-[#0055B8]/30 dark:text-[#7CC9FF] dark:border-[#0072CE]/50">
                                {tr('Đã ghim', 'Pinned')}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {new Date(ann.created_at).toLocaleString(locale)}
                          </p>
                        </div>
                      </div>

                      {isTeacher && (
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => handleTogglePinAnnouncement(ann)}
                            className="text-slate-500 hover:text-[#0055B8] dark:text-slate-400 dark:hover:text-[#56C8FF] font-semibold"
                          >
                            {ann.is_pinned ? tr('Bỏ ghim', 'Unpin') : tr('Ghim', 'Pin')}
                          </button>
                          <span className="text-slate-300 dark:text-slate-700">|</span>
                          <button
                            type="button"
                            onClick={() => openEditAnnouncement(ann)}
                            className="text-slate-500 hover:text-[#0055B8] dark:text-slate-400 dark:hover:text-[#56C8FF] font-semibold"
                          >
                            {tr('Sửa', 'Edit')}
                          </button>
                          <span className="text-slate-300 dark:text-slate-700">|</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteAnnouncement(ann)}
                            className="text-rose-600 dark:text-rose-400 hover:underline font-semibold"
                          >
                            {tr('Xóa', 'Delete')}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                        {ann.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                        {ann.content}
                      </p>
                    </div>

                    {(ann.has_attachment_file || ann.attachment_url) && (
                      <div className="pt-1 space-y-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          {ann.has_attachment_file && (
                            <div className="inline-flex flex-wrap items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/80 max-w-full">
                              <svg className="w-4 h-4 flex-shrink-0 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                              </svg>
                              <span className="truncate max-w-[220px] sm:max-w-xs">
                                {ann.attachment_file_name || tr('Tài liệu đính kèm', 'Attached Document')}
                              </span>
                              {ann.attachment_file_size > 0 && (
                                <span className="text-[11px] font-normal text-emerald-700/80 dark:text-emerald-300/80 flex-shrink-0">
                                  ({formatFileSize(ann.attachment_file_size)})
                                </span>
                              )}
                              <div className="inline-flex items-center gap-1.5 flex-shrink-0">
                                {previewMeta && (
                                  <button
                                    type="button"
                                    onClick={() => handlePreviewAnnouncementAttachment(ann)}
                                    className="px-2.5 py-1 rounded-lg bg-[#0055B8] hover:bg-[#004494] text-white text-[11px] font-bold transition-colors inline-flex items-center gap-1"
                                  >
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
                                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                    </svg>
                                    <span>{tr('Xem trước', 'Preview')}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={Boolean(downloadingAnnId)}
                                  onClick={() => handleDownloadAnnouncementAttachment(ann)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors disabled:opacity-60"
                                >
                                  {isDownloadingThis ? tr('Đang tải...', 'Downloading...') : tr('Tải về', 'Download')}
                                </button>
                              </div>
                            </div>
                          )}

                          {ann.attachment_url && (
                            <a
                              href={ann.attachment_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-[#F0F8FF] hover:bg-[#E1F0FF] dark:bg-[#0F264A] dark:hover:bg-[#163464] text-[#0055B8] dark:text-[#7CC9FF] border border-[#CBE6FF] dark:border-[#1E3F73] transition-colors max-w-full"
                            >
                              <span className="truncate max-w-[280px] sm:max-w-md">{ann.attachment_url}</span>
                              <span className="flex-shrink-0">↗</span>
                            </a>
                          )}
                        </div>

                        {youtubeId && (
                          <div className="max-w-xl rounded-xl overflow-hidden border border-slate-200 dark:border-[#1E3557] bg-black shadow-sm">
                            <div className="relative w-full aspect-video">
                              <iframe
                                src={`https://www.youtube-nocookie.com/embed/${youtubeId}`}
                                title={ann.title || tr('Video bài giảng YouTube', 'YouTube Lecture Video')}
                                loading="lazy"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                                referrerPolicy="strict-origin-when-cross-origin"
                                className="absolute inset-0 w-full h-full border-0"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 1: Members */}
      {activeTab === 'members' && (
        <div className="space-y-4">
          {isTeacher && pendingMembers.length > 0 && (
            <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/80 p-4 space-y-3 shadow-sm">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                    {tr(
                      `Yêu cầu tham gia chờ duyệt (${pendingMembers.length})`,
                      `Pending Join Requests (${pendingMembers.length})`
                    )}
                  </h3>
                  <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                    {tr(
                      'Sinh viên chờ duyệt chưa thể xem đề thi hoặc làm bài kiểm tra của lớp cho đến khi bạn bấm Duyệt.',
                      'Pending students cannot view or take class exams until approved.'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={approvingId !== null}
                  onClick={handleApproveAllMembers}
                  className="btn-primary btn-sm"
                >
                  {approvingId === 'all' ? tr('Đang duyệt...', 'Approving...') : tr('Duyệt tất cả', 'Approve All')}
                </button>
              </div>
              <div className="divide-y divide-amber-200/70 dark:divide-amber-800/60 bg-white dark:bg-[#0B1628] rounded-xl border border-amber-200/80 dark:border-amber-800/60 overflow-hidden">
                {pendingMembers.map((pm) => (
                  <div key={pm.id} className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{pm.full_name}</span>
                        {pm.student_code && (
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {pm.student_code}
                          </span>
                        )}
                        {pm.cohort && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                            {pm.cohort}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {pm.email}
                        {pm.major ? ` · ${pm.major}` : pm.department ? ` · ${pm.department}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={approvingId !== null}
                        onClick={() => handleRejectMember(pm)}
                        className="btn-danger-outline btn-sm"
                      >
                        {tr('Từ chối', 'Reject')}
                      </button>
                      <button
                        type="button"
                        disabled={approvingId !== null}
                        onClick={() => handleApproveMember(pm)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-50"
                      >
                        {approvingId === pm.student_id ? tr('Đang duyệt...', 'Approving...') : tr('Duyệt vào lớp', 'Approve')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          {members.length === 0 ? (
            <div className="py-12 text-center text-slate-500 dark:text-slate-400 text-sm">
              {tr('Lớp học hiện chưa có sinh viên nào ghi danh.', 'No students have enrolled in this class yet.')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-800 text-left text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 uppercase text-xs">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{tr('Sinh viên', 'Student')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Mã sinh viên', 'Student ID')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Khoa · Ngành · Khóa', 'Faculty · Major · Cohort')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Ngày tham gia', 'Joined')}</th>
                    {isTeacher && <th className="px-4 py-3 font-semibold text-right">{tr('Thao tác', 'Actions')}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {members.map((m) => {
                    const initial = (m.full_name || 'S').charAt(0).toUpperCase();
                    return (
                      <tr key={m.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {m.avatar_url ? (
                              <img
                                src={m.avatar_url}
                                alt={m.full_name}
                                className="w-8 h-8 rounded-full object-cover border border-slate-200"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs">
                                {initial}
                              </div>
                            )}
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100">{m.full_name}</div>
                              <div className="text-xs text-slate-500">{m.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                          {m.student_code || tr('Chưa cập nhật', 'Not updated')}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                          {m.department || m.major || m.cohort ? (
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {m.cohort && (
                                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                                    {m.cohort}
                                  </span>
                                )}
                                <span className="font-medium text-slate-800 dark:text-slate-200">
                                  {m.major || m.department}
                                </span>
                              </div>
                              {m.major && m.department && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">{m.department}</div>
                              )}
                            </div>
                          ) : (
                            tr('Chưa cập nhật', 'Not updated')
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                          {new Date(m.joined_at).toLocaleDateString(locale)}
                        </td>
                        {isTeacher && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(m)}
                              className="text-xs text-red-600 hover:text-red-800 font-medium hover:underline"
                            >
                              {tr('Xóa khỏi lớp', 'Remove')}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </div>
      )}

      {/* Tab 2: Exams */}
      {activeTab === 'exams' && (
        <div className="space-y-4">
          {exams.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-3 shadow-sm">
              <p className="text-slate-600 dark:text-slate-300 text-sm font-medium">
                {tr('Chưa có đề thi nào được gán cho lớp học này.', 'No exams have been assigned to this class yet.')}
              </p>
              {isTeacher && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowCreateExamModal(true)}
                    className="btn-primary btn-sm"
                  >
                    {tr('+ Tạo đề thi cho lớp này', '+ Create Exam for This Class')}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {exams.map((exam) => {
                const startMs = exam.start_time ? new Date(exam.start_time).getTime() : NaN;
                const endMs = exam.end_time ? new Date(exam.end_time).getTime() : NaN;
                const isExpired = exam.status === 'published' && !Number.isNaN(endMs) && nowMs > endMs;
                const isUpcoming = exam.status === 'published' && !Number.isNaN(startMs) && nowMs < startMs;
                return (
                <div
                  key={exam.id}
                  className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-all"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {exam.title}
                      </h3>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded whitespace-nowrap ${
                          exam.status !== 'published'
                            ? 'bg-slate-100 text-slate-600 border border-slate-200'
                            : isExpired
                              ? 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
                              : isUpcoming
                                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                        }`}
                      >
                        {exam.status !== 'published'
                          ? tr('Bản nháp', 'Draft')
                          : isExpired
                            ? tr('Đã kết thúc', 'Ended')
                            : isUpcoming
                              ? tr('Chưa mở', 'Upcoming')
                              : tr('Đang mở', 'Open')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-2 mb-3">
                      {exam.description || tr('Không có mô tả cho đề thi này.', 'No description provided for this exam.')}
                    </p>
                    <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400 flex-wrap">
                      <div>
                        {tr('Thời gian:', 'Duration:')}{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {exam.duration} {tr('phút', 'min')}
                        </span>
                      </div>
                      {exam.question_count > 0 && (
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {exam.question_count} {tr('câu', 'Qs')}
                          </span>
                          {exam.total_points > 0 ? ` (${exam.total_points} ${tr('điểm', 'pts')})` : ''}
                        </div>
                      )}
                      <div className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded">
                        {tr('Mã:', 'Code:')} {exam.exam_code}
                      </div>
                      {exam.exam_mode === 'practice' && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800">
                          {tr('Luyện tập', 'Practice')}
                        </span>
                      )}
                      {exam.requires_password && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800">
                          {tr('Có mật khẩu', 'Password')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                    {isTeacher ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setCloningExam(exam)}
                          className="btn-secondary text-xs font-semibold px-3 py-1.5 text-indigo-700 dark:text-indigo-300"
                        >
                          {tr('Dùng lại đề', 'Reuse Exam')}
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(`/teacher/exams/${exam.id}?tab=${exam.status === 'draft' ? 'questions' : 'scores'}`)}
                          className="btn-primary text-xs font-semibold px-3 py-1.5 bg-indigo-600 text-white rounded hover:bg-indigo-700"
                        >
                          {exam.status === 'draft' ? tr('Tiếp tục soạn', 'Continue Editing') : tr('Xem chi tiết đề', 'View Exam Details')}
                        </button>
                      </>
                    ) : exam.attempt_status === 'in_progress' ? (
                      <button
                        type="button"
                        onClick={() => navigate(`/student/exam/${exam.id}/take`)}
                        className="btn-primary text-xs font-semibold px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg"
                      >
                        {tr('Tiếp tục làm bài', 'Resume Exam')} &rarr;
                      </button>
                    ) : exam.attempt_status === 'submitted' || exam.attempt_status === 'time_up' ? (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            exam.attempt_id
                              ? `/student/attempts/${exam.attempt_id}/result`
                              : '/student/history'
                          )
                        }
                        className="btn-secondary text-xs font-semibold px-3.5 py-1.5"
                      >
                        {exam.score !== undefined && exam.score !== null
                          ? tr(`Xem kết quả (${Number(exam.score).toFixed(2)} điểm)`, `View Result (${Number(exam.score).toFixed(2)} pts)`)
                          : tr('Xem kết quả bài làm', 'View Attempt Result')}
                      </button>
                    ) : isUpcoming ? (
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-medium py-1">
                        {tr('Chưa đến giờ mở đề', 'Not open yet')}
                      </span>
                    ) : isExpired ? (
                      <span className="text-xs text-rose-600 dark:text-rose-400 font-medium py-1">
                        {tr('Đã hết hạn tham gia', 'Exam closed')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/student/exam/${exam.id}/take`, {
                            state: {
                              requiresPassword: Boolean(exam.requires_password),
                              examTitle: exam.title,
                            },
                          })
                        }
                        className="btn-primary text-xs font-semibold px-3.5 py-1.5"
                      >
                        {tr('Vào phòng thi ngay', 'Enter Exam Room')} &rarr;
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Gradebook */}
      {isTeacher && activeTab === 'gradebook' && (
        <div className="space-y-5">
          {gradebookLoading ? (
            <div className="py-16 text-center text-slate-500 text-sm">
              {tr('Đang tải sổ điểm lớp học...', 'Loading class gradebook...')}
            </div>
          ) : gradebookError ? (
            <div className="p-4 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-sm rounded-lg">
              {gradebookError}
            </div>
          ) : !gradebookData || (gradebookData.students?.length === 0 && gradebookData.exams?.length === 0) ? (
            <div className="bg-white dark:bg-slate-900 p-12 rounded-xl border border-slate-200 dark:border-slate-800 text-center text-slate-500 dark:text-slate-400 text-sm">
              {tr(
                'Lớp học hiện chưa có đủ dữ liệu (Cần có ít nhất 1 sinh viên và 1 đề thi).',
                'Not enough data yet (requires at least 1 student and 1 exam).'
              )}
            </div>
          ) : (
            <>
              {/* Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {tr('Điểm trung bình lớp', 'Class Average')}
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold text-blue-600 dark:text-blue-400 font-mono">
                      {gradebookData.summary?.class_average !== undefined
                        ? Number(gradebookData.summary.class_average).toFixed(2)
                        : '0.00'}
                    </span>
                    <span className="text-xs text-slate-400 font-medium">/ 10.0</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {tr('Thang điểm hệ 10', '10-point scale')}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {tr('Biên độ điểm số', 'Score Range')}
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2 flex-wrap">
                    <div className="flex items-baseline gap-1.5 whitespace-nowrap">
                      <span className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 font-mono">
                        {Number(gradebookData.summary?.highest_average || 0).toFixed(2)}
                      </span>
                      <span className="text-[11px] text-slate-400">{tr('cao nhất', 'highest')}</span>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
                      {tr('Thấp:', 'Low:')} {Number(gradebookData.summary?.lowest_average || 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {tr('Chênh lệch:', 'Spread:')}{' '}
                    {(Number(gradebookData.summary?.highest_average || 0) - Number(gradebookData.summary?.lowest_average || 0)).toFixed(2)}{' '}
                    {tr('điểm', 'pts')}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {tr('Cảnh báo học vụ', 'Academic Warning')}
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className={`text-2xl font-extrabold font-mono ${
                      gradebookData.summary?.at_risk_count > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200'
                    }`}>
                      {gradebookData.summary?.at_risk_count || 0}
                    </span>
                    <span className="text-xs text-slate-400">
                      {tr('sinh viên', (gradebookData.summary?.at_risk_count || 0) === 1 ? 'student' : 'students')}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                    {tr('Điểm TB < 4.0 (nguy cơ thi lại)', 'Avg < 4.0 (at risk of failing)')}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
                  <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                    {tr('Quy mô khảo thí', 'Assessment Scope')}
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">
                      {gradebookData.summary?.total_students || 0}
                    </span>
                    <span className="text-xs text-slate-400">
                      {tr('SV', 'students')} / {gradebookData.summary?.total_exams || 0}{' '}
                      {tr('đề thi', (gradebookData.summary?.total_exams || 0) === 1 ? 'exam' : 'exams')}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {tr('Tổng lượt tham gia lớp', 'Total class enrollment')}
                  </div>
                </div>
              </div>

              {/* Toolbar */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-sm">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      placeholder={tr('Tìm theo tên, email hoặc mã số sinh viên...', 'Search by name, email, or student ID...')}
                      value={gradebookSearch}
                      onChange={(e) => setGradebookSearch(e.target.value)}
                      className="w-full text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>

                  <select
                    value={gradebookRankFilter}
                    onChange={(e) => setGradebookRankFilter(e.target.value)}
                    className="input sm:w-52 text-xs py-2"
                  >
                    <option value="all">{tr('Tất cả xếp loại', 'All Classifications')}</option>
                    <option value="Xuất sắc">{tr('Xuất sắc (>= 8.5)', 'Excellent (>= 8.5)')}</option>
                    <option value="Giỏi">{tr('Giỏi (7.0 - 8.4)', 'Very Good (7.0 - 8.4)')}</option>
                    <option value="Khá">{tr('Khá (5.5 - 6.9)', 'Good (5.5 - 6.9)')}</option>
                    <option value="Trung bình">{tr('Trung bình (4.0 - 5.4)', 'Average (4.0 - 5.4)')}</option>
                    <option value="Yếu / Cảnh báo">{tr('Yếu / Cảnh báo (< 4.0)', 'Weak / At Risk (< 4.0)')}</option>
                    <option value="Chưa có điểm">{tr('Chưa có điểm', 'Not Graded')}</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowGradebookPreview(true)}
                    className="btn-primary text-xs px-3 py-2 rounded-lg flex items-center justify-center gap-1.5 font-semibold"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                    </svg>
                    {tr('Xem & Xuất sổ điểm A4', 'Preview & Export A4 Gradebook')}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportGradebookXLSX}
                    disabled={exportingGradebookXLSX}
                    className="btn-secondary text-xs px-3 py-2 border border-emerald-300 dark:border-emerald-700 rounded-lg flex items-center justify-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                  >
                    {exportingGradebookXLSX ? tr('Đang xuất .xlsx...', 'Exporting .xlsx...') : tr('Xuất Excel (.xlsx)', 'Export .xlsx')}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportGradebookCSV}
                    className="btn-secondary text-xs px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg flex items-center justify-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    {tr('Tải bảng điểm CSV (Excel)', 'Download Gradebook CSV')}
                  </button>
                </div>
              </div>

              {/* Gradebook Matrix Table */}
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider text-[11px]">
                      <tr>
                        <th className="px-2.5 py-3 whitespace-nowrap text-center w-10">{tr('STT', '#')}</th>
                        <th className="px-3 py-3 whitespace-nowrap min-w-[170px]">{tr('Sinh viên', 'Student')}</th>
                        <th className="px-2.5 py-3 whitespace-nowrap text-center">{tr('Mã SV', 'Student ID')}</th>
                        <th className="px-2.5 py-3 whitespace-nowrap">{tr('Khoa', 'Faculty')}</th>
                        {(gradebookData.exams || []).map((ex) => (
                          <th key={ex.id} className="px-2.5 py-3 whitespace-nowrap text-center min-w-[100px]">
                            <div className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[115px] mx-auto" title={ex.title}>
                              {ex.title}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {ex.exam_code}{ex.max_points > 0 ? ` (${ex.max_points}${tr('đ', ' pts')})` : ''}
                            </div>
                          </th>
                        ))}
                        <th className="px-2.5 py-3 whitespace-nowrap text-center bg-blue-50/60 dark:bg-blue-950/30 text-blue-900 dark:text-blue-300 font-bold">
                          {tr('Điểm TB', 'Avg Score')}
                        </th>
                        <th className="px-2.5 py-3 whitespace-nowrap text-center">
                          {tr('Xếp loại', 'Classification')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(() => {
                        const filtered = (gradebookData.students || []).filter((st) => {
                          const q = gradebookSearch.trim().toLowerCase();
                          const matchSearch =
                            !q ||
                            st.full_name?.toLowerCase().includes(q) ||
                            st.email?.toLowerCase().includes(q) ||
                            st.student_code?.toLowerCase().includes(q);
                          const matchRank =
                            gradebookRankFilter === 'all' || st.academic_rank === gradebookRankFilter;
                          return matchSearch && matchRank;
                        });

                        if (filtered.length === 0) {
                          return (
                            <tr>
                              <td
                                colSpan={6 + (gradebookData.exams?.length || 0)}
                                className="py-12 text-center text-slate-500 dark:text-slate-400"
                              >
                                {tr('Không tìm thấy sinh viên nào khớp với điều kiện lọc.', 'No students match your current filter.')}
                              </td>
                            </tr>
                          );
                        }

                        return filtered.map((st, idx) => {
                          const initial = (st.full_name || 'S').charAt(0).toUpperCase();

                          let rankBadgeClass = 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
                          if (st.academic_rank === 'Xuất sắc') rankBadgeClass = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800';
                          else if (st.academic_rank === 'Giỏi') rankBadgeClass = 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-300 dark:border-blue-800';
                          else if (st.academic_rank === 'Khá') rankBadgeClass = 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border border-sky-300 dark:border-sky-800';
                          else if (st.academic_rank === 'Trung bình') rankBadgeClass = 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-800';
                          else if (st.academic_rank === 'Yếu / Cảnh báo') rankBadgeClass = 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800';

                          return (
                            <tr key={st.student_id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                              <td className="px-3 py-3 text-center text-slate-400 font-mono">{idx + 1}</td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2.5">
                                  {st.avatar_url ? (
                                    <img
                                      src={st.avatar_url}
                                      alt={st.full_name}
                                      className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                                    />
                                  ) : (
                                    <div className="w-7 h-7 rounded-full bg-slate-800 dark:bg-slate-700 text-white flex items-center justify-center font-bold text-[10px]">
                                      {initial}
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{st.full_name}</div>
                                    <div className="text-[11px] text-slate-400 truncate font-mono">{st.email}</div>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-3 text-center font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {st.student_code || '—'}
                              </td>
                              <td className="px-3 py-3 text-slate-600 dark:text-slate-400 truncate max-w-[150px]">
                                {st.department || '—'}
                              </td>

                              {/* Exam Columns */}
                              {(gradebookData.exams || []).map((ex) => {
                                const scoreEntry = st.exam_scores?.[ex.id];
                                if (scoreEntry && scoreEntry.status === 'in_progress') {
                                  return (
                                    <td key={ex.id} className="px-4 py-3 text-center whitespace-nowrap">
                                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800">
                                        {tr('Đang thi', 'In Progress')}
                                      </span>
                                    </td>
                                  );
                                }
                                if (scoreEntry && scoreEntry.status === 'completed' && scoreEntry.score !== null && scoreEntry.score !== undefined) {
                                  const sNum = Number(scoreEntry.score);
                                  const scaledNum = scoreEntry.scaled_score !== undefined && scoreEntry.scaled_score !== null ? Number(scoreEntry.scaled_score) : sNum;
                                  const isFail = scaledNum < 4.0;
                                  return (
                                    <td key={ex.id} className="px-4 py-3 text-center whitespace-nowrap">
                                      <button
                                        type="button"
                                        onClick={() => navigate(`/teacher/exams/${ex.id}/results`)}
                                        className={`font-mono font-bold hover:underline ${
                                          isFail ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                                        }`}
                                        title={tr(
                                          `Xem bảng điểm chi tiết (Vi phạm: ${scoreEntry.violation_count})`,
                                          `View detailed results (Violations: ${scoreEntry.violation_count})`
                                        )}
                                      >
                                        {sNum.toFixed(2)}
                                      </button>
                                      {scoreEntry.violation_count > 0 && (
                                        <span
                                          className="ml-1 text-[10px] text-rose-500 font-bold"
                                          title={tr(
                                            `${scoreEntry.violation_count} lần vi phạm quy chế`,
                                            `${scoreEntry.violation_count} integrity violation(s)`
                                          )}
                                        >
                                          (!{scoreEntry.violation_count})
                                        </span>
                                      )}
                                    </td>
                                  );
                                }
                                return (
                                  <td key={ex.id} className="px-4 py-3 text-center text-slate-400 whitespace-nowrap">
                                    —
                                  </td>
                                );
                              })}

                              {/* Average Column */}
                              <td className="px-3 py-3 text-center font-mono font-extrabold text-blue-600 dark:text-blue-400 bg-blue-50/40 dark:bg-blue-950/20 whitespace-nowrap">
                                {st.completed_count > 0 ? Number(st.average_score).toFixed(2) : '—'}
                              </td>

                              {/* Academic Rank Column */}
                              <td className="px-3 py-3 text-center whitespace-nowrap">
                                <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${rankBadgeClass}`}>
                                  {translateRank(st.academic_rank)}
                                </span>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Teacher Add Member Modal (Searchable Picker + Manual Fallback) */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] flex flex-col border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{tr('Thêm sinh viên vào lớp', 'Add Student to Class')}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {tr(
                    'Tìm nhanh theo tên/email để bấm thêm ngay, hoặc nhập mã SV thủ công.',
                    'Search quickly by name/email to add right away, or enter email/student ID manually.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setModalError('');
                  setModalSuccess('');
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none p-1"
              >
                &times;
              </button>
            </div>

            <div className="px-6 pt-3 border-b border-slate-200 dark:border-slate-800 flex gap-4">
              <button
                type="button"
                onClick={() => {
                  setAddTab('pick');
                  setModalError('');
                }}
                className={`text-xs font-semibold pb-2.5 border-b-2 transition-colors ${
                  addTab === 'pick'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {tr('Chọn từ danh sách sinh viên', 'Pick from Student Directory')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddTab('manual');
                  setModalError('');
                  setModalSuccess('');
                }}
                className={`text-xs font-semibold pb-2.5 border-b-2 transition-colors ${
                  addTab === 'manual'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {tr('Nhập Email / Mã SV thủ công', 'Enter Email / Student ID')}
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {modalError && (
                <div className="p-2.5 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-800 text-red-700 dark:text-rose-300 text-xs rounded">
                  {modalError}
                </div>
              )}
              {modalSuccess && (
                <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs rounded">
                  {modalSuccess}
                </div>
              )}

              {addTab === 'pick' ? (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder={tr('Gõ họ tên, email hoặc mã sinh viên để tìm...', 'Type name, email, or student ID to search...')}
                    className="input text-sm"
                  />

                  {directoryLoading ? (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      {tr('Đang tìm sinh viên...', 'Searching students...')}
                    </div>
                  ) : directoryStudents.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-lg border border-slate-200 dark:border-slate-700">
                      {tr('Không tìm thấy sinh viên phù hợp.', 'No matching students found.')}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg max-h-72 overflow-y-auto">
                      {directoryStudents.map((st) => {
                        const alreadyInClass =
                          memberIdSet.has(st.id) ||
                          memberEmailSet.has(String(st.email || '').toLowerCase());
                        const isAddingThis = addingStudentId === st.id;
                        return (
                          <div
                            key={st.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {st.full_name}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-2">
                                <span>{st.email}</span>
                                {st.student_code && (
                                  <span className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1.5 rounded">
                                    {st.student_code}
                                  </span>
                                )}
                              </div>
                            </div>
                            {alreadyInClass ? (
                              <span className="px-2.5 py-1 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 flex-shrink-0">
                                {tr('✓ Đã trong lớp', '✓ Enrolled')}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(addingStudentId)}
                                onClick={() => handleQuickAddStudent(st)}
                                className="btn-primary btn-sm flex-shrink-0"
                              >
                                {isAddingThis ? tr('Đang thêm...', 'Adding...') : tr('+ Thêm', '+ Add')}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddModal(false);
                        setModalError('');
                        setModalSuccess('');
                      }}
                      className="btn-secondary btn-sm"
                    >
                      {tr('Xong', 'Done')}
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAddMember} className="space-y-4">
                  <div className="flex gap-4 border-b border-slate-200 dark:border-slate-800 pb-2">
                    <button
                      type="button"
                      onClick={() => setAddMode('email')}
                      className={`text-xs font-semibold pb-1 border-b-2 ${
                        addMode === 'email' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tr('Theo địa chỉ Email', 'By Email Address')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddMode('student_code')}
                      className={`text-xs font-semibold pb-1 border-b-2 ${
                        addMode === 'student_code' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tr('Theo Mã sinh viên', 'By Student ID')}
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase mb-1">
                      {addMode === 'email' ? tr('Email sinh viên *', 'Student Email *') : tr('Mã sinh viên *', 'Student ID *')}
                    </label>
                    <input
                      type={addMode === 'email' ? 'email' : 'text'}
                      required
                      placeholder={addMode === 'email' ? 'student@test.com' : 'SV2026...'}
                      value={addInputValue}
                      onChange={(e) => setAddInputValue(e.target.value)}
                      className="input text-sm"
                    />
                  </div>

                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddModal(false);
                        setModalError('');
                      }}
                      className="btn-secondary btn-sm"
                    >
                      {tr('Hủy', 'Cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={adding}
                      className="btn-primary btn-sm"
                    >
                      {adding ? tr('Đang thêm...', 'Adding...') : tr('Thêm sinh viên', 'Add Student')}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Inline Document Preview Modal (PDF, Image, Text/MD/CSV) */}
      <DocumentPreviewModal
        preview={previewDoc}
        onClose={closePreviewDoc}
        downloading={Boolean(previewDoc?.announcement && downloadingAnnId === previewDoc.announcement.id)}
        onDownload={() => {
          if (!previewDoc) return;
          if (previewDoc.blob) {
            downloadBlob(previewDoc.blob, previewDoc.fileName);
          } else if (previewDoc.announcement) {
            handleDownloadAnnouncementAttachment(previewDoc.announcement);
          }
        }}
      />

      {/* Create / Reuse Exam directly for this class */}
      {(showCreateExamModal || cloningExam) && (
        <CreateExamModal
          initialClassroomId={classData?.id}
          initialSourceExam={cloningExam}
          onClose={() => {
            setShowCreateExamModal(false);
            setCloningExam(null);
          }}
          onCreated={(created) => {
            setShowCreateExamModal(false);
            setCloningExam(null);
            navigate(`/teacher/exams/${created.id}?tab=questions`);
          }}
        />
      )}
      {/* Modal: A4 Class Gradebook Preview & Word/PDF Export */}
      <ReportPreviewModal
        isOpen={showGradebookPreview}
        onClose={() => setShowGradebookPreview(false)}
        title={tr(
          `Sổ điểm tổng hợp lớp · ${classData?.code || ''}`,
          `Class Gradebook Summary · ${classData?.code || ''}`
        )}
        filenameBase={`so-diem-lop-${classData?.code || classData?.id || 'class'}`}
        landscape={(gradebookData?.exams?.length || 0) >= 3}
        initialDepartment={user?.department || ''}
        buildHtml={({ department, proctorName, note }) =>
          buildClassGradebookReportHtml({
            classroom: classData,
            gradebookData,
            teacherName: user?.full_name || '',
            department,
            proctorName,
            note,
            lang,
          })
        }
        onDownloadSuccess={(savedFile) =>
          setSuccess(tr(`Đã lưu sổ điểm về máy: ${savedFile}`, `Saved gradebook to disk: ${savedFile}`))
        }
      />

      <ExcelImportModal
        isOpen={showExcelImportMembers}
        onClose={() => setShowExcelImportMembers(false)}
        mode="class_members"
        targetId={id}
        title={tr(`Import sinh viên vào lớp ${classData?.code || ''}`, `Import Students to Class ${classData?.code || ''}`)}
        onImported={() => {
          fetchClassDetail();
          if (gradebookData) fetchGradebook();
        }}
      />
    </div>
  );
}
