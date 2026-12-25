import { Link, useLocation } from 'react-router-dom';
import { useLanguage } from '../contexts/useLanguage';
import PortalLayout, {
  IconDirectory,
  IconSystemLogs,
  IconProfile,
  IconExam,
  IconGrades,
  IconClassroom,
  IconStudents,
} from './PortalLayout';

export default function AdminLayout() {
  const { tr } = useLanguage();
  const { pathname } = useLocation();

  const pageLabel = (() => {
    if (pathname === '/admin') return tr('Tổng quan hệ thống', 'System Overview');
    if (pathname.startsWith('/admin/catalog')) return tr('Khoa & Học kỳ', 'Departments & Semesters');
    if (pathname.startsWith('/admin/audit-logs')) return tr('Kiểm toán Nghiệp vụ', 'Business Audit Trail');
    if (pathname.startsWith('/admin/logs')) return tr('Nhật ký Kỹ thuật', 'System Log Tracer');
    return tr('Trung tâm Quản trị', 'Admin Center');
  })();

  const navSections = [
    {
      key: 'admin-core',
      title: tr('TRUNG TÂM QUẢN TRỊ', 'ADMIN CONTROL'),
      links: [
        {
          to: '/admin',
          label: tr('Tổng quan hệ thống', 'System Overview'),
          title: tr('Bảng điều khiển số liệu toàn trường và lối tắt quản trị', 'University KPIs, quick actions, and runtime status'),
          end: true,
          icon: IconGrades,
        },
        {
          to: '/admin/catalog',
          label: tr('Khoa & Học kỳ', 'Departments & Semesters'),
          title: tr('Quản lý danh mục Khoa/Viện và chuyển Học kỳ hiện hành', 'Manage Departments and switch active Academic Semester'),
          icon: IconClassroom,
        },
        {
          to: '/admin/audit-logs',
          label: tr('Kiểm toán Nghiệp vụ', 'Audit Trail'),
          title: tr('Lịch sử sửa điểm, duyệt phúc khảo, xuất bản đề và thao tác quản trị', 'Business audit log for score edits, appeals, exams, and admin changes'),
          icon: IconExam,
        },
        {
          to: '/admin/logs',
          label: tr('Nhật ký Kỹ thuật', 'System Logs'),
          title: tr('Xem lỗi HTTP 4xx/5xx, cảnh báo và truy vết theo Trace ID', 'Inspect HTTP errors, warnings, and Trace ID logs'),
          icon: IconSystemLogs,
        },
      ],
    },
    {
      key: 'admin-academic',
      title: tr('QUẢN LÝ ĐÀO TẠO', 'ACADEMIC MANAGEMENT'),
      links: [
        {
          to: '/directory',
          label: tr('Danh bạ & Phân quyền', 'Directory & Roles'),
          title: tr('Tra cứu giảng viên, sinh viên và nâng/hạ vai trò', 'Search directory and promote/demote roles'),
          icon: IconDirectory,
        },
        {
          to: '/teacher/students',
          label: tr('Tài khoản Sinh viên', 'Student Accounts'),
          title: tr('Tạo mới, import Excel và đặt lại mật khẩu sinh viên', 'Create, bulk-import, and reset student accounts'),
          icon: IconStudents,
        },
        {
          to: '/teacher',
          label: tr('Cổng Giảng viên', 'Lecturer Portal'),
          title: tr('Chuyển sang chế độ Giảng viên để soạn đề và quản lý lớp', 'Switch to Lecturer mode for exams and classes'),
          icon: IconExam,
        },
        {
          to: '/profile',
          label: tr('Hồ sơ cá nhân', 'My Profile'),
          title: tr('Thông tin tài khoản và bảo mật', 'Account profile & security'),
          icon: IconProfile,
        },
      ],
    },
  ];

  const headerAction = (
    <Link
      to="/teacher"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-[#EBF5FF] text-slate-700 hover:text-[#0055B8] dark:bg-slate-800 dark:hover:bg-[#0F264A] dark:text-slate-200 dark:hover:text-[#56C8FF] border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap"
    >
      <span>&larr;</span>
      <span>{tr('Về Cổng Giảng viên', 'Lecturer Mode')}</span>
    </Link>
  );

  const mobileTabs = [
    { to: '/admin', end: true, shortLabel: tr('Tổng quan', 'Overview'), icon: IconGrades },
    { to: '/admin/catalog', shortLabel: tr('Danh mục', 'Catalog'), icon: IconClassroom },
    { to: '/admin/audit-logs', shortLabel: tr('Kiểm toán', 'Audit'), icon: IconExam },
    { to: '/admin/logs', shortLabel: tr('Nhật ký', 'Logs'), icon: IconSystemLogs },
  ];

  return (
    <PortalLayout
      roleSubtitle={tr('Quản trị viên', 'Administrator')}
      breadcrumbRoot={tr('CUni Admin', 'CUni Admin')}
      pageLabel={pageLabel}
      fallbackInitial="A"
      navSections={navSections}
      headerAction={headerAction}
      mobileTabs={mobileTabs}
    />
  );
}
