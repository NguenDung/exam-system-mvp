import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { useLanguage } from '../contexts/useLanguage';
import PortalLayout, {
  IconExam,
  IconQuestionBank,
  IconCalendar,
  IconClassroom,
  IconStudents,
  IconDirectory,
  IconProfile,
  IconGrades,
} from './PortalLayout';

export default function TeacherLayout() {
  const { user } = useAuth();
  const { tr } = useLanguage();
  const { pathname } = useLocation();

  const pageLabel = (() => {
    if (pathname === '/teacher') return tr('Đề thi & Kết quả', 'Exams & Results');
    if (pathname.startsWith('/teacher/question-bank')) return tr('Kho câu hỏi', 'Question Bank');
    if (pathname.startsWith('/teacher/exams/')) return tr('Chi tiết & soạn đề thi', 'Exam Details & Editor');
    if (pathname.startsWith('/teacher/students')) return tr('Tài khoản sinh viên', 'Student Accounts');
    if (pathname.startsWith('/teacher/system-logs')) return tr('Nhật ký hệ thống', 'System Log Tracer');
    if (pathname.startsWith('/classes')) return tr('Lớp học phần', 'Course Classes');
    if (pathname.startsWith('/schedule')) return tr('Lịch thi', 'Exam Schedule');
    if (pathname.startsWith('/directory')) return tr('Danh bạ trường', 'University Directory');
    if (pathname.startsWith('/profile')) return tr('Hồ sơ cá nhân', 'My Profile');
    return tr('Phân hệ Giảng viên', 'Lecturer Portal');
  })();

  const navSections = [
    {
      key: 'assessment',
      title: tr('KHẢO THÍ', 'ASSESSMENT'),
      links: [
        {
          to: '/teacher',
          label: tr('Đề thi & Kết quả', 'Exams & Results'),
          title: tr(
            'Tạo, xuất bản đề thi, xem bảng điểm và xử lý đơn phúc khảo',
            'Create and publish exams, view scoreboards, and handle score appeals'
          ),
          end: true,
          icon: IconExam,
        },
        {
          to: '/teacher/question-bank',
          label: tr('Kho câu hỏi', 'Question Bank'),
          title: tr(
            'Lưu trữ, phân loại và tái sử dụng câu hỏi trắc nghiệm',
            'Store, categorize, and reuse multiple-choice questions'
          ),
          icon: IconQuestionBank,
        },
        {
          to: '/schedule',
          label: tr('Lịch thi', 'Exam Schedule'),
          title: tr(
            'Theo dõi các ca thi đang diễn ra, sắp mở và đã kết thúc',
            'Track live, upcoming, and completed exam sessions'
          ),
          icon: IconCalendar,
        },
      ],
    },
    {
      key: 'classes',
      title: tr('LỚP & SINH VIÊN', 'CLASSES & STUDENTS'),
      links: [
        {
          to: '/classes',
          label: tr('Lớp học phần', 'Course Classes'),
          title: tr(
            'Quản lý lớp học, mã lớp, thành viên và sổ điểm lớp',
            'Manage course classes, join codes, rosters, and class gradebooks'
          ),
          icon: IconClassroom,
        },
        {
          to: '/teacher/students',
          label: tr('Tài khoản sinh viên', 'Student Accounts'),
          title: tr(
            'Tạo mới, chỉnh sửa, đặt lại mật khẩu và quản lý tài khoản sinh viên',
            'Create, edit, reset passwords, and manage student accounts'
          ),
          icon: IconStudents,
        },
      ],
    },
    {
      key: 'utilities',
      title: tr('TIỆN ÍCH & CÁ NHÂN', 'UTILITIES & ACCOUNT'),
      links: [
        {
          to: '/directory',
          label: tr('Danh bạ trường', 'University Directory'),
          title: tr(
            'Tra cứu giảng viên, sinh viên và phân quyền (nếu là Admin)',
            'Search lecturers, students, and manage roles (for Admins)'
          ),
          icon: IconDirectory,
        },
        ...(user?.is_admin
          ? [
              {
                to: '/admin',
                label: tr('Trung tâm Quản trị', 'Admin Center'),
                title: tr(
                  'Bảng điều khiển toàn trường, Khoa & Học kỳ và Tra cứu Nhật ký',
                  'University Admin Dashboard, Departments & Semesters, and System Logs'
                ),
                icon: IconGrades,
              },
            ]
          : []),
        {
          to: '/profile',
          label: tr('Hồ sơ cá nhân', 'My Profile'),
          title: tr(
            'Cập nhật thông tin cá nhân, ảnh đại diện và đổi mật khẩu',
            'Update personal info, avatar, and change password'
          ),
          icon: IconProfile,
        },
      ],
    },
  ];

  const headerAction = user?.is_admin ? (
    <Link
      to="/admin"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#EBF5FF] hover:bg-[#D6ECFF] text-[#0055B8] dark:bg-[#0055B8]/25 dark:hover:bg-[#0055B8]/40 dark:text-[#56C8FF] border border-[#BFE0FF] dark:border-[#0072CE]/50 transition-colors whitespace-nowrap"
    >
      <span>{tr('Trung tâm Quản trị', 'Admin Center')}</span>
      <span>&rarr;</span>
    </Link>
  ) : null;

  const mobileTabs = [
    { to: '/teacher', end: true, shortLabel: tr('Đề thi', 'Exams'), icon: IconExam },
    { to: '/teacher/question-bank', shortLabel: tr('Kho câu', 'Bank'), icon: IconQuestionBank },
    { to: '/classes', shortLabel: tr('Lớp học', 'Classes'), icon: IconClassroom },
    { to: '/teacher/students', shortLabel: tr('Sinh viên', 'Students'), icon: IconStudents },
  ];

  return (
    <PortalLayout
      roleSubtitle={tr('Giảng viên', 'Lecturer')}
      breadcrumbRoot={tr('CUni Giảng viên', 'CUni Lecturer')}
      pageLabel={pageLabel}
      fallbackInitial={tr('G', 'L')}
      navSections={navSections}
      headerAction={headerAction}
      mobileTabs={mobileTabs}
    />
  );
}
