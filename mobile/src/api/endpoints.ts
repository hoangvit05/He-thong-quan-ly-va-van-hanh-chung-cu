// ========================================================
// FILE THỐNG NHẤT DANH MỤC API DÙNG CHUNG TOÀN HỆ THỐNG
// ========================================================

export const API_ENDPOINTS = {
  // 1. Phân hệ Auth & Quản lý User (Phụ trách: Đặng Hoàng)
  AUTH: {
    LOGIN: '/api/auth/login',
    LOGOUT: '/api/auth/logout',
    ME: '/api/auth/me',
    CHANGE_PASSWORD: '/api/auth/change-password',
    ADMIN_USERS: '/api/admin/users',
    RESIDENTS: '/api/apartments/residents',
    APPROVE_RESIDENT: (id: string | number) => `/api/apartments/residents/${id}/approve`,
  },

  // 2. Phân hệ Báo hỏng & Luồng Sự cố (Phụ trách: Hiếu)
  TICKETS: {
    CREATE: '/api/tickets',
    LIST: '/api/tickets',
    MY_TICKETS: '/api/tickets/my-tickets',
    DETAIL: (id: string | number) => '/api/tickets/' + id,
    ASSIGN: (id: string | number) => `/api/tickets/${id}/assign`,
    TECHNICIAN_TICKETS: '/api/technician/tickets',
    UPDATE_STATUS: (id: string | number) => `/api/technician/tickets/${id}/status`,
    SUBMIT_MATERIALS: (id: string | number) => `/api/technician/tickets/${id}/materials`,
    RATE: (id: string | number) => `/api/tickets/${id}/rate`,
  },

  // 3. Phân hệ Hóa đơn & Biểu phí (Phụ trách: Hiếu)
  INVOICES: {
    CREATE: '/api/invoices',
    LIST: '/api/invoices',
    MY_INVOICE: '/api/invoices/my-invoice',
    VIETQR: (id: string | number) => `/api/invoices/${id}/vietqr`,
    UPDATE_STATUS: (id: string | number) => `/api/invoices/${id}/status`,
  },

  // 4. Phân hệ Hòm thư góp ý (Phụ trách: Hiếu)
  FEEDBACK: {
    SUBMIT: '/api/feedback',
    LIST: '/api/feedback',
    MY_FEEDBACK: '/api/feedback/my-feedback',
    REPLY: (id: string | number) => `/api/feedback/${id}/reply`,
  },

  // 5. Phân hệ Thông báo & Push Notification (Phụ trách: Đặng Hoàng)
  MEDIA: { SIGNATURE: '/api/media/signature', CONFIRM: '/api/media/confirm' },
  NOTIFICATIONS: {
    CREATE: '/api/notifications',
    LIST: '/api/notifications',
  },
};
