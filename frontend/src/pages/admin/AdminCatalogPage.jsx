import { useState, useEffect, useCallback, useMemo } from 'react';
import { adminAPI, catalogAPI } from '../../api/endpoints';
import { useLanguage } from '../../contexts/useLanguage';
import { useLiveRefresh } from '../../hooks/useLiveRefresh';
import { PageBannerHeader } from '../../components/CmcBrand';
import Spinner from '../../components/Spinner';

const EMPTY_DEPT = { id: null, code: '', name: '', description: '', is_active: true };
const EMPTY_SEM = {
  id: null,
  code: '',
  name: '',
  start_date: '',
  end_date: '',
  is_current: false,
  is_archived: false,
};

const toDateInput = (iso) => (iso ? String(iso).slice(0, 10) : '');

export default function AdminCatalogPage() {
  const { tr } = useLanguage();
  const [activeTab, setActiveTab] = useState('semesters');
  const [departments, setDepartments] = useState([]);
  const [semesters, setSemesters] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Modal states (keeps main listing clean and full-width!)
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [deptForm, setDeptForm] = useState(EMPTY_DEPT);
  const [semModalOpen, setSemModalOpen] = useState(false);
  const [semForm, setSemForm] = useState(EMPTY_SEM);

  const loadCatalog = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const [dRes, sRes] = await Promise.all([
        catalogAPI.getDepartments({ include_inactive: 1 }),
        catalogAPI.getSemesters(),
      ]);
      setDepartments(dRes.data?.departments || []);
      setSemesters(sRes.data?.semesters || []);
      if (silent) setError('');
    } catch (err) {
      if (!silent) {
        setError(
          err?.response?.data?.error ||
            tr('Không thể tải danh mục Khoa và Học kỳ.', 'Unable to load Departments & Semesters.')
        );
      }
    } finally {
      if (!silent) setLoading(false);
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

  useLiveRefresh(() => loadCatalog({ silent: true }), {
    enabled: !deptModalOpen && !semModalOpen,
  });

  const filteredSemesters = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return semesters;
    return semesters.filter(
      (s) =>
        String(s.code || '').toLowerCase().includes(q) ||
        String(s.name || '').toLowerCase().includes(q)
    );
  }, [semesters, search]);

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter(
      (d) =>
        String(d.code || '').toLowerCase().includes(q) ||
        String(d.name || '').toLowerCase().includes(q) ||
        String(d.description || '').toLowerCase().includes(q)
    );
  }, [departments, search]);

  const currentSemester = useMemo(
    () => semesters.find((s) => s.is_current) || null,
    [semesters]
  );

  const openCreateSemester = () => {
    setSemForm(EMPTY_SEM);
    setSemModalOpen(true);
    setError('');
  };

  const openEditSemester = (s) => {
    setSemForm({
      id: s.id,
      code: s.code || '',
      name: s.name || '',
      start_date: toDateInput(s.start_date),
      end_date: toDateInput(s.end_date),
      is_current: Boolean(s.is_current),
      is_archived: Boolean(s.is_archived),
    });
    setSemModalOpen(true);
    setError('');
  };

  const openCreateDept = () => {
    setDeptForm(EMPTY_DEPT);
    setDeptModalOpen(true);
    setError('');
  };

  const openEditDept = (d) => {
    setDeptForm({
      id: d.id,
      code: d.code || '',
      name: d.name || '',
      description: d.description || '',
      is_active: d.is_active !== false,
    });
    setDeptModalOpen(true);
    setError('');
  };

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
        setNotice(tr('Đã cập nhật thông tin Khoa/Viện.', 'Department updated.'));
      } else {
        await adminAPI.createDepartment(payload);
        setNotice(tr('Đã thêm Khoa/Viện mới.', 'Department created.'));
      }
      setDeptModalOpen(false);
      setDeptForm(EMPTY_DEPT);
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
        setNotice(tr('Đã tạo Học kỳ mới.', 'Semester created.'));
      }
      setSemModalOpen(false);
      setSemForm(EMPTY_SEM);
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

  return (
    <div className="space-y-5">
      <PageBannerHeader
        eyebrow={tr('TRUNG TÂM QUẢN TRỊ · DANH MỤC ĐÀO TẠO', 'ADMIN CENTER · ACADEMIC CATALOG')}
        title={tr('Quản lý Khoa / Viện & Học kỳ', 'Departments & Academic Semesters')}
        description={tr(
          'Chuẩn hóa danh mục Khoa/Viện dùng chung cho hồ sơ, kho đề và thiết lập học kỳ đang diễn ra trên toàn hệ thống.',
          'Standardize university departments for profiles & shared question pools, and control the active academic semester.'
        )}
        actions={
          <button
            type="button"
            onClick={activeTab === 'semesters' ? openCreateSemester : openCreateDept}
            className="btn-primary btn-sm whitespace-nowrap"
          >
            {activeTab === 'semesters'
              ? tr('+ Thêm Học kỳ mới', '+ Add Semester')
              : tr('+ Thêm Khoa / Viện', '+ Add Department')}
          </button>
        }
      />

      {/* Current Active Semester Highlight Strip */}
      {currentSemester && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="w-2 h-2 rounded-full bg-emerald-500 flex-shrink-0" />
            <span className="font-semibold text-emerald-900 dark:text-emerald-200">
              {tr('Học kỳ hiện hành:', 'Current Active Semester:')}
            </span>
            <span className="font-mono font-bold px-2 py-0.5 rounded bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              {currentSemester.code}
            </span>
            <span className="font-bold text-slate-900 dark:text-slate-100">{currentSemester.name}</span>
          </div>
          {(currentSemester.start_date || currentSemester.end_date) && (
            <span className="font-mono text-emerald-800/80 dark:text-emerald-300/80">
              {toDateInput(currentSemester.start_date) || '—'} → {toDateInput(currentSemester.end_date) || '—'}
            </span>
          )}
        </div>
      )}

      {/* Unified Filter & Tab Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 self-start">
          <button
            type="button"
            onClick={() => {
              setActiveTab('semesters');
              setSearch('');
            }}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'semesters'
                ? 'bg-white dark:bg-slate-900 text-[#0055B8] dark:text-[#56C8FF] shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {tr(`Học kỳ (${semesters.length})`, `Semesters (${semesters.length})`)}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('departments');
              setSearch('');
            }}
            className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === 'departments'
                ? 'bg-white dark:bg-slate-900 text-[#0055B8] dark:text-[#56C8FF] shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {tr(`Khoa / Viện (${departments.length})`, `Departments (${departments.length})`)}
          </button>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            activeTab === 'semesters'
              ? tr('Tìm mã hoặc tên học kỳ...', 'Search semester code or name...')
              : tr('Tìm mã hoặc tên Khoa/Viện...', 'Search department code or name...')
          }
          className="input h-9 w-full sm:w-64 text-xs"
        />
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
        <div className="space-y-3">
          {filteredSemesters.length === 0 ? (
            <div className="card py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              {tr('Không tìm thấy học kỳ nào.', 'No semesters found.')}
            </div>
          ) : (
            filteredSemesters.map((s) => (
              <div
                key={s.id}
                className={`card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all ${
                  s.is_current
                    ? 'border-emerald-300 dark:border-emerald-700/80 ring-1 ring-emerald-200/70 dark:ring-emerald-900/50'
                    : ''
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                      {s.code}
                    </span>
                    <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                      {s.name}
                    </h3>
                    {s.is_current && (
                      <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
                        {tr('Đang áp dụng', 'Active Current')}
                      </span>
                    )}
                    {s.is_archived && (
                      <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                        {tr('Đã lưu trữ', 'Archived')}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    {tr('Thời gian:', 'Period:')}{' '}
                    {toDateInput(s.start_date) || '—'} → {toDateInput(s.end_date) || '—'}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap flex-shrink-0">
                  {!s.is_current && (
                    <button
                      type="button"
                      onClick={() => handleSetCurrentSemester(s)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                    >
                      {tr('Đặt làm kỳ hiện hành', 'Set as Current')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditSemester(s)}
                    className="btn-secondary btn-sm text-xs"
                  >
                    {tr('Chỉnh sửa', 'Edit')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredDepartments.length === 0 ? (
            <div className="md:col-span-2 card py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              {tr('Không tìm thấy Khoa/Viện nào.', 'No departments found.')}
            </div>
          ) : (
            filteredDepartments.map((d) => (
              <div
                key={d.id}
                className="card p-5 flex flex-col justify-between gap-4 hover:border-blue-300 dark:hover:border-blue-700/80 transition-all"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      {d.code}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                        d.is_active !== false
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                          : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                      }`}
                    >
                      {d.is_active !== false ? tr('Hoạt động', 'Active') : tr('Tạm ẩn', 'Inactive')}
                    </span>
                  </div>
                  <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100">
                    {d.name}
                  </h3>
                  {d.description && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {d.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => openEditDept(d)}
                    className="btn-secondary btn-sm text-xs"
                  >
                    {tr('Chỉnh sửa', 'Edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteDepartment(d)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                  >
                    {tr('Xóa', 'Delete')}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Semester Create/Edit Modal */}
      {semModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          onClick={() => !saving && setSemModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveSemester}
            className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {semForm.id ? tr('Chỉnh sửa Học kỳ', 'Edit Semester') : tr('Thêm Học kỳ mới', 'Create New Semester')}
              </h2>
              <button
                type="button"
                onClick={() => setSemModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-xl leading-none"
              >
                &times;
              </button>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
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
                {tr('Đặt làm học kỳ hiện hành', 'Set as active current semester')}
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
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

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button type="button" onClick={() => setSemModalOpen(false)} className="btn-secondary">
                {tr('Hủy', 'Cancel')}
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? <Spinner size="sm" /> : null}{' '}
                {semForm.id ? tr('Lưu thay đổi', 'Save Changes') : tr('Tạo học kỳ', 'Create Semester')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Department Create/Edit Modal */}
      {deptModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          onClick={() => !saving && setDeptModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveDepartment}
            className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {deptForm.id ? tr('Chỉnh sửa Khoa / Viện', 'Edit Department') : tr('Thêm Khoa / Viện mới', 'Create Department')}
              </h2>
              <button
                type="button"
                onClick={() => setDeptModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-xl leading-none"
              >
                &times;
              </button>
            </div>

            <div>
              <label className="label">{tr('Mã Khoa/Viện *', 'Department Code *')}</label>
              <input
                value={deptForm.code}
                onChange={(e) => setDeptForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="VD: FIT"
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
              <label className="label">{tr('Mô tả ngắn', 'Short Description')}</label>
              <textarea
                rows={2}
                value={deptForm.description}
                onChange={(e) => setDeptForm((f) => ({ ...f, description: e.target.value }))}
                className="input resize-none"
                placeholder={tr('Các ngành đào tạo thuộc Khoa...', 'Programs or focus areas...')}
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={deptForm.is_active}
                onChange={(e) => setDeptForm((f) => ({ ...f, is_active: e.target.checked }))}
              />
              {tr('Đang hoạt động (hiển thị trong danh sách chọn)', 'Active (available in dropdowns)')}
            </label>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button type="button" onClick={() => setDeptModalOpen(false)} className="btn-secondary">
                {tr('Hủy', 'Cancel')}
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? <Spinner size="sm" /> : null}{' '}
                {deptForm.id ? tr('Lưu thay đổi', 'Save Changes') : tr('Thêm Khoa / Viện', 'Create Department')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
