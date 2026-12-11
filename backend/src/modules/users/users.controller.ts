// =========================================================================
// BARREL CONTROLLER: PHÂN HỆ QUẢN LÝ NGƯỜI DÙNG & TÀI KHOẢN
// Đã tách gọn thành các module nghiệp vụ cùng thư mục:
//   - admin-users.routes.ts      : Router /api/admin/users
//   - residents.routes.ts        : Router /api/apartments/residents
//   - resident-actions.handlers.ts: approveResidentHandler & assignResidentRoomHandler
// =========================================================================

export { approveResidentHandler, assignResidentRoomHandler } from './resident-actions.handlers';
export { adminUsersRouter, adminUsersRouter as default } from './admin-users.routes';
export { residentsRouter } from './residents.routes';
