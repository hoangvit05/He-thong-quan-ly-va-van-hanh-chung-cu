import type { FeatureAccent } from './theme.ts';

export type AppRole = 'ADMIN' | 'BQL' | 'TECHNICIAN' | 'RESIDENT';

/** Nhãn hiển thị tiếng Việt thống nhất cho các vai trò trên giao diện */
export const ROLE_DISPLAY_NAMES: Record<AppRole, string> = {
  ADMIN: 'Quản trị',
  BQL: 'Ban quản lý',
  TECHNICIAN: 'Kỹ thuật',
  RESIDENT: 'Cư dân',
};

/** Trả về tên vai trò tiếng Việt tương ứng (fallback về mã gốc nếu không xác định) */
export function getRoleDisplayName(role?: string | null): string {
  if (!role) return 'Chưa xác thực';
  return ROLE_DISPLAY_NAMES[role as AppRole] ?? role;
}

export interface MenuItem {
  title: string;
  path: string;
  roles: AppRole[];
  accent: FeatureAccent;
  group: string;
  badgeIcon: string;
}

export const MENU_ITEMS: MenuItem[] = [
  {
    title: 'Bàn làm việc tổng quan',
    path: '/dashboard',
    roles: ['BQL', 'ADMIN'],
    accent: 'indigo',
    group: 'Tổng quan',
    badgeIcon: '📊',
  },
  {
    title: 'Quản lý tài khoản',
    path: '/admin/accounts',
    roles: ['ADMIN'],
    accent: 'rose',
    group: 'Quản trị hệ thống',
    badgeIcon: '🛡️',
  },
  {
    title: 'Cư dân & Căn hộ',
    path: '/residents',
    roles: ['BQL'],
    accent: 'blue',
    group: 'Vận hành tòa nhà',
    badgeIcon: '🏢',
  },
  {
    title: 'Điều phối sự cố',
    path: '/tickets/dispatch',
    roles: ['BQL'],
    accent: 'orange',
    group: 'Vận hành tòa nhà',
    badgeIcon: '🔧',
  },
  {
    title: 'Nhiệm vụ kỹ thuật',
    path: '/technician/tasks',
    roles: ['TECHNICIAN'],
    accent: 'emerald',
    group: 'Công việc kỹ thuật',
    badgeIcon: '🛠️',
  },
  {
    title: 'Bảng tin tòa nhà',
    path: '/technician/notifications',
    roles: ['TECHNICIAN'],
    accent: 'cyan',
    group: 'Công việc kỹ thuật',
    badgeIcon: '📢',
  },
  {
    title: 'Hóa đơn & Thu phí',
    path: '/billing',
    roles: ['BQL'],
    accent: 'emerald',
    group: 'Tài chính & Giao tiếp',
    badgeIcon: '💳',
  },
  {
    title: 'Phản ánh & Đóng góp',
    path: '/feedback',
    roles: ['BQL'],
    accent: 'violet',
    group: 'Tài chính & Giao tiếp',
    badgeIcon: '💬',
  },
  {
    title: 'Thông báo tòa nhà',
    path: '/announcements',
    roles: ['BQL'],
    accent: 'cyan',
    group: 'Tài chính & Giao tiếp',
    badgeIcon: '📢',
  },
  {
    title: 'Tài khoản & Bảo mật',
    path: '/account',
    roles: ['ADMIN', 'BQL', 'TECHNICIAN'],
    accent: 'violet',
    group: 'Cá nhân',
    badgeIcon: '🔐',
  },
  // Menu dành riêng cho Cư dân (RESIDENT)
  {
    title: 'Căn hộ của tôi',
    path: '/resident/profile',
    roles: ['RESIDENT'],
    accent: 'sky',
    group: 'Cổng cư dân',
    badgeIcon: '🏠',
  },
  {
    title: 'Hỗ trợ sửa chữa',
    path: '/resident/tickets',
    roles: ['RESIDENT'],
    accent: 'orange',
    group: 'Cổng cư dân',
    badgeIcon: '🔧',
  },
  {
    title: 'Hóa đơn của tôi',
    path: '/resident/invoices',
    roles: ['RESIDENT'],
    accent: 'emerald',
    group: 'Tài chính & Tương tác',
    badgeIcon: '🧾',
  },
  {
    title: 'Góp ý của tôi',
    path: '/resident/feedback',
    roles: ['RESIDENT'],
    accent: 'violet',
    group: 'Tài chính & Tương tác',
    badgeIcon: '✉️',
  },
  {
    title: 'Bảng tin tòa nhà',
    path: '/resident/notifications',
    roles: ['RESIDENT'],
    accent: 'cyan',
    group: 'Tài chính & Tương tác',
    badgeIcon: '🔔',
  },
];

export function getMenuItemsForRole(role?: AppRole): MenuItem[] {
  if (!role) return [];
  return MENU_ITEMS.filter((item) => item.roles.includes(role));
}
