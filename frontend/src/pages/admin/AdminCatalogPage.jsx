import { useState, useEffect, useCallback } from 'react';
import { adminAPI, catalogAPI } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import Spinner from '../../components/Spinner';

export default function AdminCatalogPage() {
  const { tr } = useLanguage();
  const [activeTab, setActiveTab] = useState('semesters');
  const [departments, setDepartments] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Department form state
  const [deptForm, setDeptForm] = useState({ id: null, code: '', name: '', description: '', is_active: true });
  // Semester form state
  const [semForm, setSemForm] = useState({
    id: null,
    code: '',
    name: '',
    start_date: '',
    end_date: '',
    is_current: false,
    is_archived: false,
  });

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dRes, sRes] = await Promise.all([
        catalogAPI.listDepartments({ include_inactive: 1 }),
        catalogAPI.listSemesters(),
      ]);
      setDepartments(dRes.data?.departments || []);
      setSemesters(sRes.data?.semesters || []);
    } catch (err) {
      setError(
        err?.response?.data?.error ||
          tr('Không thể tải danh mục Khoa và Học kỳ.', 'Unable to load Departments & Semesters.')
      );
    } finally {
      setLoading(false);
    }
  }, [tr]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadCatalog();
    });
    return () => {
      active = false;
    };
  }, [loadCatalog]);

  const resetDeptForm = () => setDeptForm({ id: null, code: '', name: '', description: '', is_active: true });
  const resetSemForm = () =>
    setSemForm({ id: null, code: '', name: '', start_date: '', end_date: '', is_current: false, is_archived: false });

  const handleSaveDepartment = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        code: deptForm.code.trim(),
        name: deptForm.name.trim(),
        description: deptForm.description.trim(),
        is_active: Boolean(deptForm.is_active),
      };
      if (deptForm.id) {
        await adminAPI.updateDepartment(deptForm.id, payload);
        setNotice(tr('Đã cập nhật Khoa/Viện.', 'Department updated.'));
      } else {
        await adminAPI.createDepartment(payload);
        setNotice(tr('Đã thêm Khoa/Viện mới.', 'Department created.'));
      }
      resetDeptForm();
      await loadCatalog();
    } catch (err) {
      setError(err?.response?.data?.error || tr('Lưu Khoa/Viện thất bại.', 'Failed to save department.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDepartment = async (dept) => {
    if (!window.confirm(tr(`Xóa danh mục "${dept.name}"?`, `Delete department "${dept.name}"?`))) return;
    setError('');
    setNotice('');
    try {
      await adminAPI.deleteDepartment(dept.id);
      setNotice(tr('Đã xóa Khoa/Viện.', 'Department deleted.'));
      await loadCatalog();
    } catch (err) {
      setError(err?.response?.data?.error || tr('Không thể xóa Khoa/Viện.', 'Failed to delete department.'));
    }
  };

  const handleSaveSemester = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        code: semForm.code.trim(),
        name: semForm.name.trim(),
        start_date: semForm.start_date ? new Date(`${semForm.start_date}T00:00:00Z`).toISOString() : null,
        end_date: semForm.end_date ? new Date(`${semForm.end_date}T23:59:59Z`).toISOString() : null,
        is_current: Boolean(semForm.is_current),
        is_archived: Boolean(semForm.is_archived),
      };
      if (semForm.id) {
        await adminAPI.updateSemester(semForm.id, payload);
        setNotice(tr('Đã cập nhật Học kỳ.', 'Semester updated.'));
      } else {
        await adminAPI.createSemester(payload);
        setNotice(tr('Đã thêm Học kỳ mới.', 'Semester created.'));
      }
      resetSemForm();
      await loadCatalog();
    } catch (err) {
      setError(err?.response?.data?.error || tr('Lưu Học kỳ thất bại.', 'Failed to save semester.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSetCurrentSemester = async (sem) => {
    setError('');
    setNotice('');
    try {
      await adminAPI.setCurrentSemester(sem.id);
      setNotice(tr(`Đã đặt "${sem.name}" làm Học kỳ hiện hành.`, `"${sem.name}" is now the current semester.`));
      await loadCatalog();
    } catch (err) {
      setError(err?.response?.data?.error || tr('Không thể chuyển học kỳ hiện hành.', 'Failed to switch current semester.'));
    }
  };

  const toDateInput = (iso) => (iso ? String(iso).slice(0, 10) : '');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
            {tr('Danh mục Khoa & Học kỳ', 'Departments & Semesters Catalog')}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {tr(
              'Chuẩn hóa cơ cấu Khoa/Viện và Học kỳ để phân nhóm Lớp học phần và kho đề dùng chung toàn trường.',
              'Normalize university departments and semesters to organize course classes and shared faculty pools.'
            )}
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('semesters')}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'semesters'
                ? 'bg-white dark:bg-slate-900 text-[#0055B8] dark:text-[#56C8FF] shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tr(`Học kỳ (${semesters.length})`, `Semesters (${semesters.length})`)}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('departments')}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'departments'
                ? 'bg-white dark:bg-slate-900 text-[#0055B8] dark:text-[#56C8FF] shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tr(`Khoa / Viện (${departments.length})`, `Departments (${departments.length})`)}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="py-12 flex justify-center">
          <Spinner size="lg" />
        </div>
      ) : activeTab === 'semesters' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleSaveSemester} className="lg:col-span-5 card p-5 space-y-3.5 self-start">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {semForm.id ? tr('Chỉnh sửa Học kỳ', 'Edit Semester') : tr('Thêm Học kỳ mới', 'New Semester')}
              </h2>
              {semForm.id && (
                <button type="button" onClick={resetSemForm} className="text-xs text-slate-500 hover:underline">
                  {tr('Hủy sửa', 'Cancel')}
                </button>
              )}
            </div>
            <div>
              <label className="label">{tr('Mã học kỳ *', 'Semester Code *')}</label>
              <input
                value={semForm.code}
                onChange={(e) => setSemForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="VD: 2026-HK2"
                className="input font-mono"
                required
              />
            </div>
            <div>
              <label className="label">{tr('Tên học kỳ *', 'Semester Name *')}</label>
              <input
                value={semForm.name}
                onChange={(e) => setSemForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="VD: Học kỳ 2 năm học 2026-2027"
                className="input"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">{tr('Ngày bắt đầu', 'Start Date')}</label>
                <input
                  type="date"
                  value={semForm.start_date}
                  onChange={(e) => setSemForm((f) => ({ ...f, start_date: e.target.value }))}
                  className="input"
                />
              </div>
              <div>
                <label className="label">{tr('Ngày kết thúc', 'End Date')}</label>
                <input
                  type="date"
                  value={semForm.end_date}
                  onChange={(e) => setSemForm((f) => ({ ...f, end_date: e.target.value }))}
                  className="input"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={semForm.is_current}
                  onChange={(e) =>
                    setSemForm((f) => ({
                      ...f,
                      is_current: e.target.checked,
                      is_archived: e.target.checked ? false : f.is_archived,
                    }))
                  }
                />
                {tr('Đặt làm học kỳ hiện hành', 'Set as current semester')}
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={semForm.is_archived}
                  onChange={(e) =>
                    setSemForm((f) => ({
                      ...f,
                      is_archived: e.target.checked,
                      is_current: e.target.checked ? false : f.is_current,
                    }))
                  }
                />
                {tr('Đã lưu trữ (Kết thúc)', 'Archived')}
              </label>
            </div>
            <button type="submit" disabled={saving} className="btn-primary w-full text-xs">
              {saving ? tr('Đang lưu...', 'Saving...') : semForm.id ? tr('Lưu thay đổi', 'Save Changes') : tr('+ Tạo học kỳ', '+ Create Semester')}
            </button>
          </form>

          <div className="lg:col-span-7 card p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {tr('Danh sách Học kỳ', 'Academic Semesters')}
            </h2>
            <div className="space-y-2.5">
              {semesters.map((s) => (
                <div
                  key={s.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300">
                        {s.code}
                      </span>
                      <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{s.name}</span>
                      {s.is_current && (
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
                          {tr('Hiện hành', 'Current')}
                        </span>
                      )}
                      {s.is_archived && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                          {tr('Lưu trữ', 'Archived')}
                        </span>
                      )}
                    </div>
                    {(s.start_date || s.end_date) && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono">
                        {toDateInput(s.start_date) || '—'} → {toDateInput(s.end_date) || '—'}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {!s.is_current && (
                      <button
                        type="button"
                        onClick={() => handleSetCurrentSemester(s)}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
                      >
                        {tr('Đặt hiện hành', 'Set Current')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setSemForm({
                          id: s.id,
                          code: s.code || '',
                          name: s.name || '',
                          start_date: toDateInput(s.start_date),
                          end_date: toDateInput(s.end_date),
                          is_current: Boolean(s.is_current),
                          is_archived: Boolean(s.is_archived),
                        })
                      }
                      className="btn-secondary text-xs py-1 px-2.5"
                    >
                      {tr('Sửa', 'Edit')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={handleSaveDepartment} className="lg:col-span-5 card p-5 space-y-3.5 self-start">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {deptForm.id ? tr('Chỉnh sửa Khoa/Viện', 'Edit Department') : tr('Thêm Khoa/Viện mới', 'New Department')}
              </h2>
              {deptForm.id && (
                <button type="button" onClick={resetDeptForm} className="text-xs text-slate-500 hover:underline">
                  {tr('Hủy sửa', 'Cancel')}
                </button>
              )}
            </div>
            <div>
              <label className="label">{tr('Mã Khoa/Viện *', 'Department Code *')}</label>
              <input
                value={deptForm.code}
                onChange={(e) => setDeptForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="VD: CNTT"
                className="input font-mono uppercase"
                required
              />
            </div>
            <div>
              <label className="label">{tr('Tên Khoa/Viện *', 'Department Name *')}</label>
              <input
                value={deptForm.name}
                onChange={(e) => setDeptForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="VD: Khoa Công nghệ thông tin"
                className="input"
                required
              />
            </div>
            <div>
              <label className="label">{tr('Mô tả', 'Description')}</label>
              <textarea
                rows={2}
                value={deptForm.description}
                onChange={(e) => setDeptForm((f) => ({ ...f, description: e.target.value }))}
                className="input resize-none"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={deptForm.is_active}
                onChange={(e) => setDeptForm((f) => ({ ...f, is_active: e.target.checked }))}
              />
              {tr('Đang hoạt động', 'Active')}
            </label>
            <button type="submit" disabled={saving} className="btn-primary w-full text-xs">
              {saving ? tr('Đang lưu...', 'Saving...') : deptForm.id ? tr('Lưu thay đổi', 'Save Changes') : tr('+ Thêm Khoa/Viện', '+ Create Department')}
            </button>
          </form>

          <div className="lg:col-span-7 card p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {tr('Danh sách Khoa / Viện', 'University Departments')}
            </h2>
            <div className="space-y-2.5">
              {departments.map((d) => (
                <div
                  key={d.id}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-800 dark:text-indigo-300">
                        {d.code}
                      </span>
                      <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{d.name}</span>
                      {!d.is_active && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                          {tr('Tạm ẩn', 'Inactive')}
                        </span>
                      )}
                    </div>
                    {d.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{d.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setDeptForm({
                          id: d.id,
                          code: d.code || '',
                          name: d.name || '',
                          description: d.description || '',
                          is_active: d.is_active !== false,
                        })
                      }
                      className="btn-secondary text-xs py-1 px-2.5"
                    >
                      {tr('Sửa', 'Edit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDepartment(d)}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      {tr('Xóa', 'Delete')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
