import { useLocation } from 'react-router-dom';
import { useLanguage } from '../contexts/useLanguage';
import PortalLayout, {
  IconExam,
  IconCalendar,
  IconClassroom,
  IconGrades,
  IconHistory,
  IconDirectory,
  IconProfile,
} from './PortalLayout';

export default function StudentLayout() {
  const { tr } = useLanguage();
  const { pathname } = useLocation();

  const pageLabel = (() => {
    if (pathname === '/student') return tr('Đề thi của tôi', 'My Exams');
    if (pathname.startsWith('/student/grades')) return tr('Bảng điểm & GPA', 'Grades & GPA');
    if (pathname.startsWith('/student/mistakes')) return tr('Sổ tay câu sai', 'Mistake Notebook');
    if (pathname.startsWith('/student/history')) return tr('Lịch sử & Phúc khảo', 'History & Appeals');
    if (pathname.startsWith('/student/attempts')) return tr('Kết quả bài thi', 'Exam Result');
    if (pathname.startsWith('/classes')) return tr('Lớp học phần', 'Course Classes');
    if (pathname.startsWith('/schedule')) return tr('Lịch thi', 'Exam Schedule');
    if (pathname.startsWith('/directory')) return tr('Danh bạ trường', 'University Directory');
    if (pathname.startsWith('/profile')) return tr('Hồ sơ cá nhân', 'My Profile');
    return tr('Cổng Sinh viên', 'Student Portal');
  })();

  const navSections = [
    {
      key: 'assessment',
      title: tr('KHẢO THÍ', 'EXAMINATIONS'),
      links: [
        {
          to: '/student',
          label: tr('Đề thi của tôi', 'My Exams'),
          title: tr(
            'Xem các bài thi đang mở và nhập mã đề để vào phòng thi',
            'View active exams and enter exam codes to join sessions'
          ),
          end: true,
          icon: IconExam,
        },
        {
          to: '/schedule',
          label: tr('Lịch thi', 'Exam Schedule'),
          title: tr(
            'Theo dõi thời gian mở đề và đồng hồ đếm ngược các ca thi',
            'Track exam opening times and live session countdowns'
          ),
          icon: IconCalendar,
        },
        {
          to: '/classes',
          label: tr('Lớp học phần', 'Course Classes'),
          title: tr(
            'Xem các lớp đã ghi danh và nhập mã lớp để tham gia',
            'View enrolled classes and enter class codes to join'
          ),
          icon: IconClassroom,
        },
      ],
    },
    {
      key: 'results',
      title: tr('KẾT QUẢ HỌC TẬP', 'ACADEMIC RESULTS'),
      links: [
        {
          to: '/student/grades',
          label: tr('Bảng điểm & GPA', 'Grades & GPA'),
          title: tr(
            'Xem điểm tổng hợp, CPA thang 4 và cảnh báo học vụ',
            'View transcripts, 4.0-scale CPA, and academic warnings'
          ),
          icon: IconGrades,
        },
        {
          to: '/student/mistakes',
          label: tr('Sổ tay câu sai', 'Mistake Notebook'),
          title: tr(
            'Xem lại các câu từng làm sai và ôn tập nhanh không giới hạn',
            'Review missed questions and drill weak spots in quick practice mode'
          ),
          icon: IconExam,
        },
        {
          to: '/student/history',
          label: tr('Lịch sử & Phúc khảo', 'History & Appeals'),
          title: tr(
            'Xem lại bài đã nộp, đáp án sau giờ đóng ca và gửi đơn phúc khảo',
            'Review submitted attempts, answer keys after close, and file appeals'
          ),
          icon: IconHistory,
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
            'Tra cứu thông tin giảng viên và sinh viên trong trường',
            'Search lecturers and students across the university'
          ),
          icon: IconDirectory,
        },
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

  const mobileTabs = [
    { to: '/student', end: true, shortLabel: tr('Đề thi', 'Exams'), icon: IconExam },
    { to: '/schedule', shortLabel: tr('Lịch thi', 'Schedule'), icon: IconCalendar },
    { to: '/classes', shortLabel: tr('Lớp học', 'Classes'), icon: IconClassroom },
    { to: '/student/grades', shortLabel: tr('Điểm GPA', 'Grades'), icon: IconGrades },
  ];

  return (
    <PortalLayout
      roleSubtitle={tr('Sinh viên', 'Student')}
      breadcrumbRoot={tr('CUni Sinh viên', 'CUni Student')}
      pageLabel={pageLabel}
      fallbackInitial="S"
      navSections={navSections}
      mobileTabs={mobileTabs}
    />
  );
}
