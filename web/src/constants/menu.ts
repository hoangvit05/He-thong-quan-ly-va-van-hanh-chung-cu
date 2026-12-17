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
}

export const MENU_ITEMS: MenuItem[] = [
  {
    title: 'Bàn làm việc tổng quan',
    path: '/dashboard',
    roles: ['BQL', 'ADMIN'],
  },
  {
    title: 'Quản lý tài khoản',
    path: '/admin/accounts',
    roles: ['ADMIN'],
  },
  {
    title: 'Cư dân & Căn hộ',
    path: '/residents',
    roles: ['BQL'],
  },
  {
    title: 'Điều phối sự cố',
    path: '/tickets/dispatch',
    roles: ['BQL'],
  },
  {
    title: 'Nhiệm vụ kỹ thuật',
    path: '/technician/tasks',
    roles: ['TECHNICIAN'],
  },
  {
    title: 'Bảng tin tòa nhà',
    path: '/technician/notifications',
    roles: ['TECHNICIAN'],
  },
  {
    title: 'Hóa đơn & Thu phí',
    path: '/billing',
    roles: ['BQL'],
  },
  {
    title: 'Phản ánh & Đóng góp',
    path: '/feedback',
    roles: ['BQL'],
  },
  {
    title: 'Thông báo tòa nhà',
    path: '/announcements',
    roles: ['BQL'],
  },
  {
    title: 'Tài khoản & Bảo mật',
    path: '/account',
    roles: ['ADMIN', 'BQL', 'TECHNICIAN'],
  },
  // Menu dành riêng cho Cư dân (RESIDENT)
  {
    title: 'Căn hộ của tôi',
    path: '/resident/profile',
    roles: ['RESIDENT'],
  },
  {
    title: 'Hỗ trợ sửa chữa',
    path: '/resident/tickets',
    roles: ['RESIDENT'],
  },
  {
    title: 'Hóa đơn của tôi',
    path: '/resident/invoices',
    roles: ['RESIDENT'],
  },
  {
    title: 'Góp ý của tôi',
    path: '/resident/feedback',
    roles: ['RESIDENT'],
  },
  {
    title: 'Bảng tin tòa nhà',
    path: '/resident/notifications',
    roles: ['RESIDENT'],
  },
];

export function getMenuItemsForRole(role?: AppRole): MenuItem[] {
  if (!role) return [];
  return MENU_ITEMS.filter((item) => item.roles.includes(role));
}
