import { useState, useEffect, useMemo, useRef } from 'react';
import { teacherAPI, classroomAPI, fetchAllPages } from '../api/endpoints';
import { getServerNowMs } from '../api/axios';
import { useLanguage } from '../contexts/useLanguage';
import { toLocalDatetimeInputValue } from '../utils/examTime';
import Spinner from './Spinner';

const DURATION_PRESETS = [15, 30, 45, 60, 90];

function buildPresetRange(presetKey) {
  const nowMs = getServerNowMs();
  const now = new Date(nowMs);
  if (presetKey === 'now_2h') {
    const start = new Date(nowMs);
    const end = new Date(nowMs + 2 * 60 * 60 * 1000);
    return {
      start_time: toLocalDatetimeInputValue(start.toISOString()),
      end_time: toLocalDatetimeInputValue(end.toISOString()),
    };
  }
  if (presetKey === 'tomorrow_morning') {
    const start = new Date(now);
    start.setDate(start.getDate() + 1);
    start.setHours(8, 0, 0, 0);
    const end = new Date(start);
    end.setHours(10, 0, 0, 0);
    return {
      start_time: toLocalDatetimeInputValue(start.toISOString()),
      end_time: toLocalDatetimeInputValue(end.toISOString()),
    };
  }
  if (presetKey === '3_days') {
    const start = new Date(nowMs);
    const end = new Date(nowMs + 3 * 24 * 60 * 60 * 1000);
    return {
      start_time: toLocalDatetimeInputValue(start.toISOString()),
      end_time: toLocalDatetimeInputValue(end.toISOString()),
    };
  }
  // Default: 'now_7d'
  const start = new Date(nowMs);
  const end = new Date(nowMs + 7 * 24 * 60 * 60 * 1000);
  return {
    start_time: toLocalDatetimeInputValue(start.toISOString()),
    end_time: toLocalDatetimeInputValue(end.toISOString()),
  };
}

function defaultFutureRange(srcExam) {
  const nowMs = getServerNowMs();
  const srcStartMs = srcExam?.start_time ? new Date(srcExam.start_time).getTime() : NaN;
  const srcEndMs = srcExam?.end_time ? new Date(srcExam.end_time).getTime() : NaN;
  if (!Number.isNaN(srcStartMs) && !Number.isNaN(srcEndMs) && srcStartMs > nowMs && srcEndMs > srcStartMs) {
    return {
      start_time: toLocalDatetimeInputValue(new Date(srcStartMs).toISOString()),
      end_time: toLocalDatetimeInputValue(new Date(srcEndMs).toISOString()),
    };
  }
  const durationMs = Math.max(Number(srcExam?.duration || 30), 15) * 60 * 1000;
  const srcWindowMs = !Number.isNaN(srcStartMs) && !Number.isNaN(srcEndMs) ? srcEndMs - srcStartMs : 0;
  const windowMs = srcWindowMs >= Math.max(durationMs, 60 * 60 * 1000) ? srcWindowMs : 7 * 24 * 60 * 60 * 1000;
  const start = new Date(nowMs + 10 * 60 * 1000);
  const end = new Date(start.getTime() + windowMs);
  return {
    start_time: toLocalDatetimeInputValue(start.toISOString()),
    end_time: toLocalDatetimeInputValue(end.toISOString()),
  };
}

export default function CreateExamModal({
  onClose,
  onCreated,
  initialSourceExam = null,
  initialClassroomId = null,
  selectedBankIds = null,
  classes: providedClasses = null,
}) {
  const { isEn, tr } = useLanguage();
  const isFromBank = Array.isArray(selectedBankIds) && selectedBankIds.length > 0;
  const defaultClassroomStr =
    initialClassroomId !== null && initialClassroomId !== undefined && initialClassroomId !== ''
      ? String(initialClassroomId)
      : initialSourceExam?.classroom_id
        ? String(initialSourceExam.classroom_id)
        : '';

  const initialTimes = initialSourceExam ? defaultFutureRange(initialSourceExam) : buildPresetRange('now_7d');
  const initialAutoFilled = initialSourceExam
    ? {
        title: `[${tr('Dùng lại', 'Reuse')}] ${initialSourceExam.title || ''}`.slice(0, 200),
        description: initialSourceExam.description || '',
        duration: initialSourceExam.duration || 30,
        start_time: initialTimes.start_time,
        end_time: initialTimes.end_time,
        classroom_id: defaultClassroomStr,
      }
    : null;

  const autoFilledRef = useRef(initialAutoFilled);
  const createdExamRef = useRef(null);

  const [mode, setMode] = useState(() => {
    if (isFromBank) return 'bank';
    return initialSourceExam ? 'reuse' : 'blank';
  });
  const [sourceExamId, setSourceExamId] = useState(initialSourceExam ? String(initialSourceExam.id) : '');
  const [examSearch, setExamSearch] = useState('');
  const [existingExams, setExistingExams] = useState(() => (initialSourceExam ? [initialSourceExam] : []));
  const [classes, setClasses] = useState(() => (Array.isArray(providedClasses) ? providedClasses : []));
  const [activeSchedulePreset, setActiveSchedulePreset] = useState(initialSourceExam ? '' : 'now_7d');

  const [form, setForm] = useState({
    title: initialAutoFilled?.title || '',
    description: initialAutoFilled?.description || '',
    duration: initialAutoFilled?.duration || 30,
    start_time: initialTimes.start_time,
    end_time: initialTimes.end_time,
    classroom_id: defaultClassroomStr,
    access_password: '',
    shuffle_questions: initialSourceExam ? initialSourceExam.shuffle_questions !== false : true,
    shuffle_options: initialSourceExam ? Boolean(initialSourceExam.shuffle_options) : false,
    partial_credit: initialSourceExam ? Boolean(initialSourceExam.partial_credit) : false,
    exam_mode: initialSourceExam?.exam_mode === 'practice' ? 'practice' : 'official',
    max_attempts: initialSourceExam?.exam_mode === 'practice' ? (initialSourceExam?.max_attempts ?? 0) : 1,
    dynamic_question_count: initialSourceExam?.dynamic_question_count || 0,
    dynamic_easy_count: initialSourceExam?.dynamic_easy_count || 0,
    dynamic_medium_count: initialSourceExam?.dynamic_medium_count || 0,
    dynamic_hard_count: initialSourceExam?.dynamic_hard_count || 0,
    is_shared: false,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!Array.isArray(providedClasses)) {
      fetchAllPages(classroomAPI.list, 'classes').then(setClasses).catch(() => {});
    }
    if (!isFromBank) {
      fetchAllPages(teacherAPI.listExams, 'exams')
        .then((list) => {
          if (initialSourceExam && !list.some((ex) => String(ex.id) === String(initialSourceExam.id))) {
            setExistingExams([initialSourceExam, ...list]);
          } else {
            setExistingExams(list);
          }
        })
        .catch(() => {});
    }
  }, [isFromBank, providedClasses, initialSourceExam]);

  const filteredExistingExams = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    if (!q) return existingExams;
    return existingExams.filter(
      (item) =>
        (item.title || '').toLowerCase().includes(q) ||
        (item.exam_code || '').toLowerCase().includes(q)
    );
  }, [existingExams, examSearch]);

  const selectedSourceExam = useMemo(
    () => existingExams.find((item) => String(item.id) === String(sourceExamId)) || initialSourceExam || null,
    [existingExams, sourceExamId, initialSourceExam]
  );

  const applySourceExam = (src) => {
    const prevAuto = autoFilledRef.current;
    if (!src) {
      setSourceExamId('');
      setForm((prev) => ({
        title: !prevAuto || prev.title === prevAuto.title ? '' : prev.title,
        description: !prevAuto || prev.description === prevAuto.description ? '' : prev.description,
        duration: !prevAuto || String(prev.duration) === String(prevAuto.duration) ? 30 : prev.duration,
        classroom_id:
          !prevAuto || String(prev.classroom_id) === String(prevAuto.classroom_id)
            ? initialClassroomId
              ? String(initialClassroomId)
              : ''
            : prev.classroom_id,
        start_time: prev.start_time,
        end_time: prev.end_time,
        access_password: prev.access_password,
        shuffle_questions: prev.shuffle_questions,
        shuffle_options: prev.shuffle_options,
        partial_credit: prev.partial_credit,
        exam_mode: prev.exam_mode,
        max_attempts: prev.max_attempts,
        dynamic_question_count: prev.dynamic_question_count,
        dynamic_easy_count: prev.dynamic_easy_count,
        dynamic_medium_count: prev.dynamic_medium_count,
        dynamic_hard_count: prev.dynamic_hard_count,
        is_shared: prev.is_shared,
      }));
      autoFilledRef.current = null;
      return;
    }

    setSourceExamId(String(src.id));
    const times = defaultFutureRange(src);
    const nextClassId =
      initialClassroomId !== null && initialClassroomId !== undefined && initialClassroomId !== ''
        ? String(initialClassroomId)
        : src.classroom_id
          ? String(src.classroom_id)
          : '';
    const nextAuto = {
      title: `[${tr('Dùng lại', 'Reuse')}] ${src.title || ''}`.slice(0, 200),
      description: src.description || '',
      duration: src.duration || 30,
      classroom_id: nextClassId,
      start_time: times.start_time,
      end_time: times.end_time,
    };
    setActiveSchedulePreset('');
    setForm((prev) => ({
      title: !prev.title.trim() || (prevAuto && prev.title === prevAuto.title) ? nextAuto.title : prev.title,
      description:
        !prev.description.trim() || (prevAuto && prev.description === prevAuto.description)
          ? nextAuto.description
          : prev.description,
      duration: !prevAuto || String(prev.duration) === String(prevAuto.duration) ? nextAuto.duration : prev.duration,
      classroom_id:
        !prevAuto || String(prev.classroom_id) === String(prevAuto.classroom_id)
          ? nextAuto.classroom_id
          : prev.classroom_id,
      start_time:
        !prev.start_time || (prevAuto && prev.start_time === prevAuto.start_time) || activeSchedulePreset === 'now_7d'
          ? nextAuto.start_time
          : prev.start_time,
      end_time:
        !prev.end_time || (prevAuto && prev.end_time === prevAuto.end_time) || activeSchedulePreset === 'now_7d'
          ? nextAuto.end_time
          : prev.end_time,
      access_password: prev.access_password,
      shuffle_questions: src.shuffle_questions !== false,
      shuffle_options: Boolean(src.shuffle_options),
      partial_credit: Boolean(src.partial_credit),
      exam_mode: src.exam_mode === 'practice' ? 'practice' : 'official',
      max_attempts: src.exam_mode === 'practice' ? (src.max_attempts ?? 0) : 1,
      dynamic_question_count: src.dynamic_question_count || 0,
      dynamic_easy_count: src.dynamic_easy_count || 0,
      dynamic_medium_count: src.dynamic_medium_count || 0,
      dynamic_hard_count: src.dynamic_hard_count || 0,
      is_shared: prev.is_shared,
    }));
    autoFilledRef.current = nextAuto;
  };

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    setError('');
    if (nextMode === 'blank') {
      applySourceExam(null);
      if (!form.start_time || !form.end_time) {
        const range = buildPresetRange('now_7d');
        setForm((prev) => ({ ...prev, ...range }));
        setActiveSchedulePreset('now_7d');
      }
    }
  };

  const handleApplySchedulePreset = (presetKey) => {
    const range = buildPresetRange(presetKey);
    setForm((prev) => ({ ...prev, ...range }));
    setActiveSchedulePreset(presetKey);
    setError('');
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'start_time' || name === 'end_time') {
      setActiveSchedulePreset('');
    }
    setForm((f) => ({ ...f, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (mode === 'reuse' && !sourceExamId) {
      setError(tr('Vui lòng chọn 1 đề thi gốc để dùng lại câu hỏi', 'Please select a source exam to reuse its questions'));
      return;
    }
    if (!form.start_time || !form.end_time || new Date(form.end_time) <= new Date(form.start_time)) {
      setError(tr('Thời gian kết thúc phải sau thời gian bắt đầu', 'End time must be after start time'));
      return;
    }
    setLoading(true);
    setError('');
    try {
      const parsedDuration = parseInt(form.duration, 10);
      if (isFromBank) {
        let createdExam = createdExamRef.current;
        if (!createdExam) {
          const payload = {
            title: form.title,
            description: form.description,
            duration: parsedDuration,
            start_time: new Date(form.start_time).toISOString(),
            end_time: new Date(form.end_time).toISOString(),
            classroom_id: form.classroom_id ? parseInt(form.classroom_id, 10) : null,
            access_password: form.access_password.trim(),
            shuffle_questions: Boolean(form.shuffle_questions),
            shuffle_options: Boolean(form.shuffle_options),
            partial_credit: Boolean(form.partial_credit),
            exam_mode: form.exam_mode,
            max_attempts: form.exam_mode === 'practice' ? Math.max(0, parseInt(form.max_attempts, 10) || 0) : 1,
            dynamic_question_count: Math.max(0, parseInt(form.dynamic_question_count, 10) || 0),
            dynamic_easy_count: Math.max(0, parseInt(form.dynamic_easy_count, 10) || 0),
            dynamic_medium_count: Math.max(0, parseInt(form.dynamic_medium_count, 10) || 0),
            dynamic_hard_count: Math.max(0, parseInt(form.dynamic_hard_count, 10) || 0),
            is_shared: Boolean(form.is_shared),
          };
          const { data } = await teacherAPI.createExam(payload);
          createdExam = data.exam;
          createdExamRef.current = createdExam;
        }
        await teacherAPI.copyQuestionsToExam(createdExam.id, {
          bank_item_ids: selectedBankIds,
        });
        onCreated(createdExam);
      } else if (mode === 'reuse' && sourceExamId) {
        const clonePayload = {
          title: form.title,
          description: form.description,
          duration: parsedDuration,
          start_time: new Date(form.start_time).toISOString(),
          end_time: new Date(form.end_time).toISOString(),
          classroom_id: form.classroom_id ? parseInt(form.classroom_id, 10) : 0,
          access_password: form.access_password.trim(),
          shuffle_questions: Boolean(form.shuffle_questions),
          shuffle_options: Boolean(form.shuffle_options),
          partial_credit: Boolean(form.partial_credit),
          exam_mode: form.exam_mode,
          max_attempts: form.exam_mode === 'practice' ? Math.max(0, parseInt(form.max_attempts, 10) || 0) : 1,
          dynamic_question_count: Math.max(0, parseInt(form.dynamic_question_count, 10) || 0),
          dynamic_easy_count: Math.max(0, parseInt(form.dynamic_easy_count, 10) || 0),
          dynamic_medium_count: Math.max(0, parseInt(form.dynamic_medium_count, 10) || 0),
          dynamic_hard_count: Math.max(0, parseInt(form.dynamic_hard_count, 10) || 0),
          is_shared: Boolean(form.is_shared),
        };
        const { data } = await teacherAPI.cloneExam(parseInt(sourceExamId, 10), clonePayload);
        onCreated(data.exam);
      } else {
        const payload = {
          title: form.title,
          description: form.description,
          duration: parsedDuration,
          start_time: new Date(form.start_time).toISOString(),
          end_time: new Date(form.end_time).toISOString(),
          classroom_id: form.classroom_id ? parseInt(form.classroom_id, 10) : null,
          access_password: form.access_password.trim(),
          shuffle_questions: Boolean(form.shuffle_questions),
          shuffle_options: Boolean(form.shuffle_options),
          partial_credit: Boolean(form.partial_credit),
          exam_mode: form.exam_mode,
          max_attempts: form.exam_mode === 'practice' ? Math.max(0, parseInt(form.max_attempts, 10) || 0) : 1,
          dynamic_question_count: Math.max(0, parseInt(form.dynamic_question_count, 10) || 0),
          dynamic_easy_count: Math.max(0, parseInt(form.dynamic_easy_count, 10) || 0),
          dynamic_medium_count: Math.max(0, parseInt(form.dynamic_medium_count, 10) || 0),
          dynamic_hard_count: Math.max(0, parseInt(form.dynamic_hard_count, 10) || 0),
          is_shared: Boolean(form.is_shared),
        };
        const { data } = await teacherAPI.createExam(payload);
        onCreated(data.exam);
      }
    } catch (err) {
      setError(
        err.response?.data?.error ||
          (mode === 'reuse'
            ? tr('Không thể dùng lại đề thi này', 'Unable to reuse this exam')
            : isFromBank && createdExamRef.current
              ? tr('Đã tạo đề nháp nhưng sao chép câu hỏi chưa thành công. Hãy bấm thử lại.', 'Draft exam created, but copying questions failed. Please try again.')
              : tr('Tạo đề thi không thành công', 'Failed to create exam'))
      );
    } finally {
      setLoading(false);
    }
  };

  const modalTitle = isFromBank
    ? tr(`Tạo đề thi từ ${selectedBankIds.length} câu hỏi đã chọn`, `Create exam from ${selectedBankIds.length} selected questions`)
    : mode === 'reuse' && selectedSourceExam
      ? tr(`Dùng lại đề [${selectedSourceExam.exam_code}]`, `Reuse exam [${selectedSourceExam.exam_code}]`)
      : tr('Tạo đề thi mới', 'Create New Exam');

  return (
    <div className="fixed inset-0 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 animate-scale-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{modalTitle}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {tr(
                'Đề tạo xong sẽ ở trạng thái Bản nháp — bạn có thể xem lại, chỉnh sửa câu hỏi rồi mới Xuất bản.',
                'New exams start as a Draft — you can review and edit questions before publishing.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xl leading-none p-1"
            aria-label={tr('Đóng', 'Close')}
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Mode selector cards */}
          {isFromBank ? (
            <div className="rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 px-3.5 py-2.5 text-xs text-indigo-900 dark:text-indigo-200 leading-relaxed">
              {isEn ? (
                <>
                  The system will automatically add the <strong>{selectedBankIds.length} selected questions</strong> from the{' '}
                  <strong>Question Bank</strong> into this new draft exam.
                </>
              ) : (
                <>
                  Hệ thống sẽ tự động đưa <strong>{selectedBankIds.length} câu hỏi</strong> bạn đã tích chọn từ{' '}
                  <strong>Kho câu hỏi</strong> vào đề nháp mới này.
                </>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleModeSwitch('blank')}
                className={`text-left rounded-xl border p-3.5 transition-all ${
                  mode === 'blank'
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 ring-1 ring-blue-600/30'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tr('Soạn đề mới từ đầu', 'Start from scratch')}
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                      mode === 'blank'
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {mode === 'blank' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {tr(
                    'Tạo đề nháp trống, sau đó tự nhập hoặc lấy từng câu từ Kho câu hỏi.',
                    'Create an empty draft exam, then add questions manually or from the Question Bank.'
                  )}
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleModeSwitch('reuse')}
                className={`text-left rounded-xl border p-3.5 transition-all ${
                  mode === 'reuse'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 ring-1 ring-indigo-600/30'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {tr('Dùng lại từ đề có sẵn', 'Reuse an existing exam')}
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                      mode === 'reuse'
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {mode === 'reuse' && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {tr(
                    'Chép toàn bộ câu hỏi của 1 đề cũ sang mã đề mới cho lớp hoặc ca thi mới.',
                    'Copy all questions from an existing exam into a new code for another class or session.'
                  )}
                </p>
              </button>
            </div>
          )}

          {/* Source Exam Picker (Reuse Mode) */}
          {mode === 'reuse' && !isFromBank && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="label mb-0 text-indigo-900 dark:text-indigo-200">{tr('Chọn đề thi gốc *', 'Select source exam *')}</label>
                {selectedSourceExam && (
                  <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                    {tr(`Đang chọn: ${selectedSourceExam.exam_code}`, `Selected: ${selectedSourceExam.exam_code}`)}
                  </span>
                )}
              </div>
              {existingExams.length > 4 && (
                <input
                  type="text"
                  value={examSearch}
                  onChange={(e) => setExamSearch(e.target.value)}
                  placeholder={tr('Tìm nhanh theo tên đề hoặc mã đề...', 'Quick search by exam title or code...')}
                  className="input text-xs py-1.5"
                />
              )}
              {existingExams.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  {tr(
                    'Bạn chưa có đề thi nào trước đó. Hãy chuyển sang "Soạn đề mới từ đầu".',
                    'You have no previous exams yet. Please switch to "Start from scratch".'
                  )}
                </p>
              ) : filteredExistingExams.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  {tr(
                    `Không tìm thấy đề thi nào khớp "${examSearch}".`,
                    `No exams match "${examSearch}".`
                  )}
                </p>
              ) : (
                <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                  {filteredExistingExams.map((item) => {
                    const isSelected = String(item.id) === String(sourceExamId);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => applySourceExam(item)}
                        className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-all flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'border-indigo-600 bg-white dark:bg-slate-900 shadow-sm ring-1 ring-indigo-500/30'
                            : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 hover:border-indigo-300 dark:hover:border-indigo-700'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <code className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                              {item.exam_code}
                            </code>
                            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {item.title}
                            </span>
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 flex-shrink-0">
                          {tr(`${item.duration}p`, `${item.duration}m`)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {selectedSourceExam && (
                <p className="text-[11px] text-indigo-800 dark:text-indigo-300">
                  {isEn ? (
                    <>
                      All questions from exam <strong>{selectedSourceExam.exam_code}</strong> will be copied into a new draft (the original exam is unaffected).
                    </>
                  ) : (
                    <>
                      Toàn bộ câu hỏi của đề <strong>{selectedSourceExam.exam_code}</strong> sẽ được chép sang bản nháp mới (không ảnh hưởng đề cũ).
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          {/* Exam Details */}
          <div>
            <label className="label">{tr('Tên đề thi / môn thi *', 'Exam / Course Title *')}</label>
            <input
              name="title"
              value={form.title}
              onChange={handleChange}
              className="input"
              placeholder={tr('Ví dụ: Kiểm tra giữa kỳ Cơ sở dữ liệu - Ca 1', 'e.g. Database Systems Midterm - Session 1')}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label">{tr('Áp dụng cho lớp học', 'Assign to class')}</label>
              <select
                name="classroom_id"
                value={form.classroom_id || ''}
                onChange={handleChange}
                className="input"
              >
                <option value="">{tr('Công khai cho tất cả sinh viên', 'Public for all students')}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">{tr('Thời lượng làm bài (phút) *', 'Duration (minutes) *')}</label>
              <input
                name="duration"
                type="number"
                min="1"
                max="720"
                value={form.duration}
                onChange={handleChange}
                className="input"
                required
              />
            </div>
          </div>

          {/* Quick Duration Chips */}
          <div className="flex items-center gap-1.5 flex-wrap -mt-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">{tr('Chọn nhanh thời lượng:', 'Quick duration:')}</span>
            {DURATION_PRESETS.map((mins) => {
              const active = Number(form.duration) === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, duration: mins }))}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {tr(`${mins} phút`, `${mins} min`)}
                </button>
              );
            })}
          </div>

          {/* Schedule Presets + Datetime Inputs */}
          <div className="space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-1.5">
              <span className="label mb-0">{tr('Khung giờ mở & đóng đề *', 'Open & Close Window *')}</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { key: 'now_7d', label: tr('Mở ngay · 7 ngày', 'Open now · 7 days') },
                  { key: '3_days', label: tr('Mở ngay · 3 ngày', 'Open now · 3 days') },
                  { key: 'now_2h', label: tr('Hôm nay (+2 giờ)', 'Today (+2 hrs)') },
                  { key: 'tomorrow_morning', label: tr('Ngày mai 8h–10h', 'Tomorrow 8–10 AM') },
                ].map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => handleApplySchedulePreset(preset.key)}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors ${
                      activeSchedulePreset === preset.key
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">{tr('Thời gian mở đề', 'Start time')}</label>
                <input
                  name="start_time"
                  type="datetime-local"
                  value={form.start_time}
                  onChange={handleChange}
                  className="input"
                  required
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">{tr('Thời gian đóng đề', 'End time')}</label>
                <input
                  name="end_time"
                  type="datetime-local"
                  value={form.end_time}
                  onChange={handleChange}
                  className="input"
                  required
                />
              </div>
            </div>
          </div>

          <div>
            <label className="label">{tr('Mật khẩu phòng thi (tùy chọn)', 'Exam Room Password (optional)')}</label>
            <input
              name="access_password"
              type="text"
              maxLength={50}
              value={form.access_password}
              onChange={handleChange}
              className="input font-mono"
              placeholder={tr('Để trống nếu không yêu cầu mật khẩu vào thi', 'Leave empty if no room password is required')}
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {tr(
                'Nếu đặt mật khẩu, sinh viên phải nhập đúng mật khẩu mới mở được đề thi (không hỏi lại khi F5 tiếp tục làm bài).',
                'If set, students must enter this password to start the exam (not re-asked when resuming).'
              )}
            </p>
          </div>

          {/* Exam Mode (Official vs Practice) + Dynamic Pool */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label text-xs">{tr('Chế độ thi', 'Exam Mode')}</label>
                <select
                  name="exam_mode"
                  value={form.exam_mode}
                  onChange={(e) => {
                    const nextMode = e.target.value;
                    setForm((f) => ({
                      ...f,
                      exam_mode: nextMode,
                      max_attempts: nextMode === 'practice' ? 0 : 1,
                    }));
                  }}
                  className="input text-xs"
                >
                  <option value="official">{tr('Thi chính thức (1 lượt · khóa đáp án đến hết giờ)', 'Official Exam (1 try · answer key after close)')}</option>
                  <option value="practice">{tr('Ôn tập / Luyện tập (nhiều lượt · xem đáp án ngay)', 'Practice Mode (multi-try · instant answer key)')}</option>
                </select>
              </div>
              {form.exam_mode === 'practice' ? (
                <div>
                  <label className="label text-xs">{tr('Số lượt làm tối đa (0 = Không giới hạn)', 'Max Attempts (0 = Unlimited)')}</label>
                  <input
                    name="max_attempts"
                    type="number"
                    min="0"
                    max="50"
                    value={form.max_attempts}
                    onChange={handleChange}
                    className="input text-xs"
                  />
                </div>
              ) : (
                <div>
                  <label className="label text-xs">{tr('Rút đề ngẫu nhiên mỗi SV (0 = Dùng hết)', 'Dynamic Pool per Student (0 = All)')}</label>
                  <input
                    name="dynamic_question_count"
                    type="number"
                    min="0"
                    max="500"
                    value={form.dynamic_question_count}
                    onChange={handleChange}
                    className="input text-xs"
                    placeholder="0"
                  />
                </div>
              )}
            </div>
            {form.exam_mode === 'practice' && (
              <div>
                <label className="label text-xs">{tr('Số câu rút ngẫu nhiên cho mỗi lượt (0 = Dùng toàn bộ câu trong đề)', 'Random questions per attempt (0 = Use all questions)')}</label>
                <input
                  name="dynamic_question_count"
                  type="number"
                  min="0"
                  max="500"
                  value={form.dynamic_question_count}
                  onChange={handleChange}
                  className="input text-xs"
                  placeholder="0"
                />
              </div>
            )}
            <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  {tr('Ma trận rút đề theo độ khó (tùy chọn · 0 = không chia độ khó)', 'Dynamic Difficulty Matrix (optional · 0 = ignore)')}
                </span>
                {(Number(form.dynamic_easy_count) || 0) + (Number(form.dynamic_medium_count) || 0) + (Number(form.dynamic_hard_count) || 0) > 0 && (
                  <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300">
                    {tr(
                      `Tổng rút: ${(Number(form.dynamic_easy_count) || 0) + (Number(form.dynamic_medium_count) || 0) + (Number(form.dynamic_hard_count) || 0)} câu`,
                      `Draws ${(Number(form.dynamic_easy_count) || 0) + (Number(form.dynamic_medium_count) || 0) + (Number(form.dynamic_hard_count) || 0)} Qs`
                    )}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 block mb-1">{tr('Số câu Dễ', 'Easy Qs')}</label>
                  <input name="dynamic_easy_count" type="number" min="0" max="200" value={form.dynamic_easy_count} onChange={handleChange} className="input text-xs" />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-amber-700 dark:text-amber-300 block mb-1">{tr('Số câu TB', 'Medium Qs')}</label>
                  <input name="dynamic_medium_count" type="number" min="0" max="200" value={form.dynamic_medium_count} onChange={handleChange} className="input text-xs" />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-rose-700 dark:text-rose-300 block mb-1">{tr('Số câu Khó', 'Hard Qs')}</label>
                  <input name="dynamic_hard_count" type="number" min="0" max="200" value={form.dynamic_hard_count} onChange={handleChange} className="input text-xs" />
                </div>
              </div>
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.shuffle_questions)}
              onChange={(e) => setForm((f) => ({ ...f, shuffle_questions: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-xs leading-relaxed">
              <strong className="block text-slate-900 dark:text-slate-100">
                {tr('Xáo trộn thứ tự câu hỏi theo từng thí sinh', 'Shuffle question order per student')}
              </strong>
              <span className="text-slate-500 dark:text-slate-400">
                {tr(
                  'Bật để giảm nguy cơ trao đổi bài. Tắt nếu đề có câu hỏi theo trình tự bài đọc/nghe cố định.',
                  'Enable to reduce answer sharing. Disable if questions follow a fixed reading/listening sequence.'
                )}
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.shuffle_options)}
              onChange={(e) => setForm((f) => ({ ...f, shuffle_options: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-xs leading-relaxed">
              <strong className="block text-slate-900 dark:text-slate-100">
                {tr('Xáo trộn thứ tự phương án A/B/C/D theo từng thí sinh', 'Shuffle answer choices A/B/C/D per student')}
              </strong>
              <span className="text-slate-500 dark:text-slate-400">
                {tr(
                  'Hệ thống tự đảo thứ tự hiển thị A/B/C/D trên máy chủ (câu Đúng/Sai vẫn giữ nguyên).',
                  'Server deterministically permutes choice order per attempt while preserving exact grading.'
                )}
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.partial_credit)}
              onChange={(e) => setForm((f) => ({ ...f, partial_credit: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-xs leading-relaxed">
              <strong className="block text-slate-900 dark:text-slate-100">
                {tr('Chấm điểm từng phần cho câu Nhiều đáp án (Partial Credit)', 'Partial credit for Multi-Select questions')}
              </strong>
              <span className="text-slate-500 dark:text-slate-400">
                {tr(
                  'Áp dụng công thức cân bằng max(0, (số ý đúng - số ý sai) / tổng đáp án đúng) × điểm câu (mặc định tắt = All-or-Nothing).',
                  'Balanced formula max(0, (hits - false positives) / total correct) × points (off by default).'
                )}
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(form.is_shared)}
              onChange={(e) => setForm((f) => ({ ...f, is_shared: e.target.checked }))}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-xs leading-relaxed">
              <strong className="block text-slate-900 dark:text-slate-100">
                {tr('Chia sẻ mẫu đề cho giảng viên cùng Khoa', 'Share exam template with Faculty colleagues')}
              </strong>
              <span className="text-slate-500 dark:text-slate-400">
                {tr(
                  'Đồng nghiệp cùng Khoa có thể tham khảo và nhân bản sang đề nháp riêng (không xem được mật khẩu phòng thi hay điểm sinh viên).',
                  'Colleagues in your Faculty can clone this template into their own draft (room password and student results remain private).'
                )}
              </span>
            </span>
          </label>

          <div>
            <label className="label">{tr('Mô tả kỳ thi (tùy chọn)', 'Exam description (optional)')}</label>
            <textarea
              name="description"
              rows={2}
              value={form.description}
              onChange={handleChange}
              className="input resize-none"
              placeholder={tr('Ghi chú phạm vi kiến thức, lưu ý cho sinh viên...', 'Topic scope, rules, or notes for students...')}
            />
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={onClose} disabled={loading} className="btn-secondary">
              {tr('Hủy bỏ', 'Cancel')}
            </button>
            <button type="submit" disabled={loading} className="btn-primary">
              {loading ? <Spinner size="sm" /> : null}
              {isFromBank
                ? tr(`Tạo đề & thêm ${selectedBankIds.length} câu`, `Create & add ${selectedBankIds.length} questions`)
                : mode === 'reuse'
                  ? tr('Dùng lại & mở soạn đề', 'Reuse & open editor')
                  : tr('Tạo đề & soạn câu hỏi', 'Create & add questions')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
