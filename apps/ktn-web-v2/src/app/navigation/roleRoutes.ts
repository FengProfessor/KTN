import type { KtnUserSession, UserRole } from '@/types/ktn.types';
import { type AppLanguage, trStatic } from '@/i18n';

export function formatShortPersonName(
  fullName?: string | null,
  lang?: AppLanguage
): string {
  const raw = String(fullName || '')
    .replace(/\s*\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return trStatic('bạn', 'there', lang);
  const cleaned = raw.replace(/^(Bé\s+|Học viên\s+)/i, '').trim();
  if (!cleaned) return trStatic('bạn', 'there', lang);
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length <= 2) return cleaned;
  return parts.slice(-2).join(' ');
}

export function resolveHeaderTitle(
  pathname: string,
  role: UserRole,
  user?: KtnUserSession | null,
  lang?: AppLanguage,
  search: string = ''
): { title: string; subtitle?: string } {
  if (role === 'advisor') {
    if (pathname.startsWith('/admin/consultations') || pathname.startsWith('/consultations')) {
      return {
        title: trStatic('Tư vấn', 'Consultations', lang),
        subtitle: trStatic('Hộp thư & Chăm sóc khách hàng', 'Customer Inbox & Care', lang),
      };
    }
    return {
      title: trStatic(
        `Chào ${user?.name || 'Tư vấn viên'}`,
        `Hi, ${user?.name || 'Advisor'}`,
        lang
      ),
      subtitle: trStatic('Hộp thư tư vấn KTN', 'KTN Consultation Desk', lang),
    };
  }
  if (role === 'writer') {
    if (pathname.startsWith('/writer/new')) {
      return {
        title: trStatic('Viết bài mới', 'New Article', lang),
        subtitle: trStatic('Soạn bài chuẩn tìm kiếm Google', 'Write & optimize article', lang),
      };
    }
    if (pathname.startsWith('/writer/edit')) {
      return {
        title: trStatic('Chỉnh sửa bài viết', 'Edit Article', lang),
        subtitle: trStatic('Hoàn thiện nội dung & gửi duyệt', 'Refine content & submit', lang),
      };
    }
    return {
      title: trStatic(
        `Chào ${user?.name || 'Người viết bài'}`,
        `Hi, ${user?.name || 'Writer'}`,
        lang
      ),
      subtitle: trStatic('Không gian soạn & quản lý bài viết', 'Article Studio', lang),
    };
  }
  if (pathname.startsWith('/chat')) {
    return { title: trStatic('Tin nhắn', 'Messages', lang) };
  }
  if (pathname.startsWith('/learning')) {
    return { title: trStatic('Học tiếp', 'Lessons', lang) };
  }
  if (pathname.startsWith('/lectures') || pathname.startsWith('/admin/lectures')) {
    return {
      title: trStatic('Kho bài giảng', 'Lecture Library', lang),
      subtitle: trStatic(
        'Trình chiếu trực tiếp theo từng lộ',
        'View-only presentations by track',
        lang
      ),
    };
  }
  if (pathname.startsWith('/flashcards')) {
    return {
      title: trStatic('Flashcard Từ Vựng', 'Vocabulary Flashcards', lang),
      subtitle: trStatic(
        '605 thẻ · 7 Lộ · Mễ Tự Cách',
        '605 cards · 7 Tracks · Mi Zi Ge',
        lang
      ),
    };
  }
  if (pathname.startsWith('/radicals')) {
    return {
      title: trStatic('60 Bộ Thủ & Chiết Tự', '60 Radicals & Etymology Lab', lang),
      subtitle: trStatic(
        'Biến hình tượng hình · Ghép chữ · Thám tử',
        'Pictograph Morph · Alchemy · Detective',
        lang
      ),
    };
  }
  if (pathname.startsWith('/games')) {
    return {
      title: trStatic('Trò chơi tiếng Trung', 'Chinese Games', lang),
      subtitle: trStatic('Vừa chơi vừa nhớ từ vựng', 'Learn & play vocabulary games', lang),
    };
  }
  if (pathname.startsWith('/classrooms')) {
    return { title: trStatic('Lớp của em', 'My Classrooms', lang) };
  }
  if (pathname.startsWith('/notifications')) {
    return { title: trStatic('Thông báo', 'Notifications', lang) };
  }
  if (pathname.startsWith('/profile')) {
    return { title: trStatic('Hồ sơ', 'Profile', lang) };
  }
  if (pathname.startsWith('/teacher')) {
    if (pathname.includes('/grading')) return { title: trStatic('Chấm bài', 'Grading', lang) };
    if (pathname.includes('/assign')) return { title: trStatic('Giao bài', 'Assignments', lang) };
    if (
      pathname.includes('/forum') ||
      search.includes('tab=forum') ||
      search.includes('questionId=')
    ) {
      return {
        title: trStatic('Hỏi đáp bài học', 'Lesson Q&A', lang),
        subtitle: trStatic(
          'Giải đáp & tích điểm đóng góp',
          'Answer student questions & earn points',
          lang
        ),
      };
    }
    return { title: trStatic('Lớp học', 'Classes', lang) };
  }
  if (pathname.startsWith('/admin')) {
    if (pathname.includes('/students')) return { title: trStatic('Học viên', 'Students', lang) };
    if (pathname.includes('/classes')) return { title: trStatic('Lớp học', 'Classes', lang) };
    if (pathname.includes('/teachers')) {
      return {
        title: trStatic('Giáo viên', 'Teachers', lang),
        subtitle: trStatic(
          'Hồ sơ, hiệu suất & phê duyệt',
          'Profiles, performance & approvals',
          lang
        ),
      };
    }
    if (pathname.includes('/forum')) {
      return {
        title: trStatic('Diễn đàn', 'Forum', lang),
        subtitle: trStatic('Hỏi đáp & bài tập học viên', 'Student Q&A & homework', lang),
      };
    }
    if (pathname.includes('/orders')) return { title: trStatic('Đơn hàng', 'Orders', lang) };
    if (pathname.includes('/consultations')) {
      return {
        title: trStatic('Tư vấn', 'Consultations', lang),
        subtitle: trStatic('Hộp thư & Chăm sóc khách hàng', 'Customer Inbox & Care', lang),
      };
    }
    if (pathname.includes('/blog')) {
      return {
        title: trStatic('Bài viết & Cẩm nang', 'Articles & Blog', lang),
        subtitle: trStatic('Duyệt bài, quản lý bài cũ & sắp xếp thứ tự', 'Review, legacy posts & ordering', lang),
      };
    }
    if (pathname.includes('/more')) {
      return { title: trStatic('Hệ thống', 'System', lang) };
    }
    return { title: trStatic('Tổng quan học vụ', 'Academic Overview', lang) };
  }
  if (pathname.startsWith('/consultations')) {
    return {
      title: trStatic('Tư vấn', 'Consultations', lang),
      subtitle: trStatic('Hộp thư & Chăm sóc khách hàng', 'Customer Inbox & Care', lang),
    };
  }

  // Home route '/'
  if (role === 'teacher') {
    const tName = user?.name || trStatic('Thầy/Cô', 'Teacher', lang);
    return {
      title: trStatic(`Chào ${tName}`, `Hi, ${tName}`, lang),
      subtitle: trStatic('Không gian giáo viên', 'Teacher Portal', lang),
    };
  }
  if (role === 'admin') {
    return {
      title: trStatic('Quản lý học vụ', 'Academic Operations', lang),
      subtitle: trStatic('Việc cần xử lý hôm nay', 'Tasks for today', lang),
    };
  }

  const shortName = formatShortPersonName(user?.name, lang);
  const studentClasses = Array.from(
    new Set(
      [user?.classCode, ...(Array.isArray(user?.enrolledClasses) ? user.enrolledClasses : [])]
        .map((c) => String(c || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );
  const studentHasCourses =
    Array.isArray(user?.onlineCourses) && user.onlineCourses.length > 0;
  return {
    title: trStatic(`Chào ${shortName} 👋`, `Hi, ${shortName} 👋`, lang),
    subtitle:
      studentClasses.length > 1
        ? trStatic(
            `Lớp ${studentClasses[0]} · +${studentClasses.length - 1} lớp`,
            `Class ${studentClasses[0]} · +${studentClasses.length - 1} more`,
            lang
          )
        : studentClasses.length === 1
        ? trStatic(`Lớp ${studentClasses[0]}`, `Class ${studentClasses[0]}`, lang)
        : studentHasCourses
        ? trStatic('Khóa học video', 'Video Courses', lang)
        : undefined,
  };
}
