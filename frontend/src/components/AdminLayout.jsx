import { useLocation } from 'react-router-dom';
import { useLanguage } from '../contexts/useLanguage';
import PortalLayout, {
  IconDirectory,
  IconSystemLogs,
  IconProfile,
  IconExam,
  IconGrades,
  IconClassroom,
} from './PortalLayout';

export default function AdminLayout() {
  const { tr } = useLanguage();
  const { pathname } = useLocation();

  const pageLabel = (() => {
    if (pathname === '/admin') return tr('Tổng quan hệ thống', 'System Overview');
    if (pathname.startsWith('/admin/catalog')) return tr('Danh mục Khoa & Học kỳ', 'Departments & Semesters');
    if (pathname.startsWith('/admin/logs')) return tr('Nhật ký hệ thống', 'System Log Tracer');
    return tr('Cổng Quản trị', 'Admin Portal');
  })();

  const navSections = [
    {
      key: 'admin-core',
      title: tr('QUẢN TRỊ HỆ THỐNG', 'ADMINISTRATION'),
      links: [
        {
          to: '/admin',
          label: tr('Tổng quan toàn trường', 'University Overview'),
          title: tr('KPI theo thời gian thực, phiên SSE, DB pool và lịch sử migration', 'Real-time KPIs, SSE streams, DB pool, and SQL migrations'),
          end: true,
          icon: IconGrades,
        },
        {
          to: '/admin/catalog',
          label: tr('Khoa & Học kỳ', 'Departments & Semesters'),
          title: tr('Quản trị danh mục Khoa/Viện và Học kỳ hiện tại', 'Manage normalized Departments and Academic Semesters'),
          icon: IconClassroom,
        },
        {
          to: '/admin/logs',
          label: tr('Nhật ký hệ thống', 'System Logs'),
          title: tr('Truy vết log hệ thống theo người dùng, phiên và trace_id', 'Trace JSON system logs by user, session, and trace_id'),
          icon: IconSystemLogs,
        },
      ],
    },
    {
      key: 'admin-shortcuts',
      title: tr('CHUYỂN NHANH', 'QUICK SWITCH'),
      links: [
        {
          to: '/directory',
          label: tr('Danh bạ & Phân quyền', 'Directory & Roles'),
          title: tr('Tra cứu và nâng/hạ quyền giảng viên, sinh viên', 'Browse directory and promote/demote roles'),
          icon: IconDirectory,
        },
        {
          to: '/teacher',
          label: tr('Cổng Giảng viên', 'Lecturer Portal'),
          title: tr('Chuyển về giao diện soạn đề & lớp học phần của Giảng viên', 'Switch back to Lecturer Exams & Classrooms portal'),
          icon: IconExam,
        },
        {
          to: '/profile',
          label: tr('Hồ sơ cá nhân', 'My Profile'),
          title: tr('Thông tin tài khoản và bảo mật', 'Profile & security settings'),
          icon: IconProfile,
        },
      ],
    },
  ];

  return (
    <PortalLayout
      roleSubtitle={tr('Quản trị viên', 'Administrator')}
      breadcrumbRoot={tr('CUni Admin', 'CUni Admin')}
      pageLabel={pageLabel}
      fallbackInitial="A"
      navSections={navSections}
    />
  );
}
