// =========================================================================
// DANH MỤC SỰ CỐ THỐNG NHẤT CHO TOÀN BỘ UNIFIED WEB PORTAL
// Đồng bộ từ backend/dataset/reference-data/ticket-categories.json
// + giữ tương thích ngược với các giá trị danh mục ngắn/cũ đã lưu trong DB.
// Lưu ý API:
// - POST /api/tickets yêu cầu category <= 50 ký tự.
// - GET /api/tickets & GET /api/technician/tickets lọc theo { contains, mode: 'insensitive' }.
// =========================================================================

export interface TicketCategoryItem {
  id: string;
  /** Giá trị chuẩn lưu vào DB qua POST /api/tickets (<= 50 ký tự) */
  value: string;
  /** Nhãn ngắn hiển thị trên nút chọn nhanh */
  shortLabel: string;
  /** Nhãn đầy đủ hiển thị trong dropdown lọc và giao diện quản trị */
  label: string;
  /** Từ khóa lọc gửi lên Backend (?category=...) để khớp cả bản ghi chuẩn và bản ghi cũ cùng nhóm */
  filterValue: string;
  /** Các tên gọi cũ hoặc biến thể cần nhận diện không làm mất dữ liệu cũ */
  aliases: readonly string[];
}

export interface TicketCategoryFilterOption {
  value: string;
  label: string;
}

export const TICKET_CATEGORIES: readonly TicketCategoryItem[] = [
  {
    id: 'electrical',
    value: 'Hệ thống điện & chiếu sáng',
    shortLabel: 'Điện & chiếu sáng',
    label: 'Hệ thống điện & chiếu sáng',
    filterValue: 'điện',
    aliases: ['Điện', 'Hệ thống điện'],
  },
  {
    id: 'plumbing',
    value: 'Cấp thoát nước & vệ sinh',
    shortLabel: 'Cấp thoát nước',
    label: 'Cấp thoát nước & vệ sinh',
    filterValue: 'nước',
    aliases: ['Nước', 'Cấp thoát nước'],
  },
  {
    id: 'elevator',
    value: 'Hệ thống thang máy',
    shortLabel: 'Thang máy',
    label: 'Hệ thống thang máy',
    filterValue: 'thang máy',
    aliases: ['Thang máy'],
  },
  {
    id: 'fire-safety',
    value: 'Phòng cháy chữa cháy & cứu nạn',
    shortLabel: 'PCCC & cứu nạn',
    label: 'Phòng cháy chữa cháy & cứu nạn (PCCC)',
    filterValue: 'cháy',
    aliases: ['PCCC', 'Phòng cháy chữa cháy'],
  },
  {
    id: 'doors-locks',
    value: 'Cửa, khóa & nhôm kính',
    shortLabel: 'Cửa & khóa',
    label: 'Cửa, khóa & nhôm kính',
    filterValue: 'cửa',
    aliases: ['Khóa cửa', 'Xây dựng / Cửa', 'Cửa'],
  },
  {
    id: 'internet',
    value: 'Mạng Internet & viễn thông',
    shortLabel: 'Internet',
    label: 'Mạng Internet & viễn thông',
    filterValue: 'Internet',
    aliases: ['Internet', 'Mạng Internet'],
  },
  {
    id: 'hvac',
    value: 'Điều hòa & thông gió',
    shortLabel: 'Điều hòa',
    label: 'Điều hòa & thông gió',
    filterValue: 'Điều hòa',
    aliases: ['Điều hòa'],
  },
  {
    id: 'sanitation',
    value: 'Vệ sinh & cảnh quan môi trường',
    shortLabel: 'Vệ sinh & cảnh quan',
    label: 'Vệ sinh & cảnh quan môi trường',
    filterValue: 'cảnh quan',
    aliases: ['Vệ sinh'],
  },
  {
    id: 'parking',
    value: 'Bãi đỗ xe & giao thông nội bộ',
    shortLabel: 'Bãi đỗ xe',
    label: 'Bãi đỗ xe & giao thông nội bộ',
    filterValue: 'Bãi đỗ xe',
    aliases: ['Bãi đỗ xe'],
  },
  {
    id: 'common-area',
    value: 'Khu vực chung & tiện ích cư dân',
    shortLabel: 'Khu vực chung',
    label: 'Khu vực chung & tiện ích cư dân',
    filterValue: 'Khu vực chung',
    aliases: ['Khu vực chung'],
  },
  {
    id: 'security',
    value: 'An ninh & kiểm soát ra vào',
    shortLabel: 'An ninh',
    label: 'An ninh & kiểm soát ra vào',
    filterValue: 'An ninh',
    aliases: ['An ninh'],
  },
  {
    id: 'structure',
    value: 'Chống thấm & kết cấu xây dựng',
    shortLabel: 'Chống thấm & xây dựng',
    label: 'Chống thấm & kết cấu xây dựng',
    filterValue: 'Chống thấm',
    aliases: ['Chống thấm', 'Xây dựng'],
  },
  {
    id: 'other',
    value: 'Khác',
    shortLabel: 'Khác',
    label: 'Sự cố khác',
    filterValue: 'Khác',
    aliases: ['Khác', 'Sự cố khác'],
  },
];

export const TICKET_CATEGORY_FILTER_OPTIONS: readonly TicketCategoryFilterOption[] =
  TICKET_CATEGORIES.map((item) => ({
    value: item.filterValue,
    label: item.label,
  }));

/**
 * Tìm mục danh mục chuẩn khớp với giá trị API hoặc tên gọi cũ (không phân biệt hoa/thường).
 * Không tự động biến đổi dữ liệu gốc đang lưu trong DB.
 */
export function findTicketCategory(rawCategory?: string | null): TicketCategoryItem | null {
  if (typeof rawCategory !== 'string') return null;
  const normalized = rawCategory.trim().toLowerCase();
  if (!normalized) return null;

  for (const item of TICKET_CATEGORIES) {
    if (item.value.toLowerCase() === normalized) {
      return item;
    }
    if (item.aliases.some((alias) => alias.toLowerCase() === normalized)) {
      return item;
    }
  }
  return null;
}

/**
 * Hiển thị tên hạng mục sự cố an toàn: giữ nguyên giá trị lưu trong DB đối với dữ liệu cũ
 * hoặc dữ liệu nhập tự do, đồng thời không bao giờ crash khi null/undefined/rỗng.
 */
export function formatTicketCategoryLabel(rawCategory?: string | null): string {
  if (typeof rawCategory !== 'string') return 'Chưa phân loại';
  const trimmed = rawCategory.trim();
  return trimmed || 'Chưa phân loại';
}
