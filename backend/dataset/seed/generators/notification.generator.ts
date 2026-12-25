// =========================================================================
// TRÌNH SINH DỮ LIỆU THÔNG BÁO TÒA NHÀ (NOTIFICATION GENERATOR)
// Phân hệ: backend/dataset/seed/generators/notification.generator.ts
// Đặc tả: Sinh 20-30 Notification tương thích Prisma schema và notifications.service.ts
// =========================================================================

import * as fs from 'fs';
import * as path from 'path';
import { Role } from '@prisma/client';
import { DATASET_CONFIG } from '../../config/dataset.config';
import { PRNG } from '../utils/random';
import type { GeneratedRoom } from './room.generator';
import type { GeneratedUser } from './user.generator';

export const TECHNICIAN_NOTIFICATION_TARGET = 'TECHNICIAN';

const TECHNICIAN_ANNOUNCEMENTS: ReferenceAnnouncementTemplate[] = [
  {
    topic: 'shift',
    title: 'Lịch trực kỹ thuật và phân công ca cuối tuần',
    content:
      'Ban Quản Lý thông báo lịch trực kỹ thuật cuối tuần này. Các kỹ thuật viên được phân công có mặt đúng giờ bàn giao ca, kiểm tra sổ nhật ký vận hành và trực sẵn sàng tiếp nhận sự cố khẩn cấp từ cư dân.',
  },
  {
    topic: 'water',
    title: 'Kiểm tra hệ thống bơm nước tăng áp tầng hầm và mái',
    content:
      'Đề nghị Ban Kỹ Thuật tiến hành kiểm tra áp suất đường ống, tình trạng hoạt động của cụm bơm tăng áp tầng hầm và bể nước mái trong tuần này. Ghi nhận đầy đủ thông số vận hành và báo lại BQL nếu có bất thường.',
  },
  {
    topic: 'elevator',
    title: 'Bảo dưỡng định kỳ hệ thống thang máy tải khách',
    content:
      'Đơn vị bảo trì sẽ phối hợp với Ban Kỹ Thuật kiểm tra cáp tải, cảm biến cửa và bảng điều khiển các thang máy tải khách vào sáng thứ Năm. Kỹ thuật viên phụ trách hỗ trợ mở phòng máy và giám sát an toàn suốt quá trình.',
  },
  {
    topic: 'electrical',
    title: 'Rà soát hệ thống điện chiếu sáng hành lang và tầng hầm',
    content:
      'Yêu cầu đội ngũ kỹ thuật đi kiểm tra toàn bộ đèn chiếu sáng hành lang các tầng, khu vực sảnh và bãi đỗ xe tầng hầm. Lập danh sách bóng đèn nhấp nháy hoặc cháy để thay thế kịp thời trong ngày.',
  },
  {
    topic: 'workflow',
    title: 'Quy trình kê khai vật tư thay thế và chụp ảnh nghiệm thu',
    content:
      'Khi hoàn thành mỗi phiếu sửa chữa, đề nghị các kỹ thuật viên kê khai đầy đủ chủng loại, số lượng vật tư đã sử dụng và chụp ảnh nghiệm thu rõ nét trước khi bấm báo hoàn thành để BQL và cư dân đối chiếu.',
  },
  {
    topic: 'ventilation',
    title: 'Kiểm tra quạt thông gió và hệ thống cấp gió tươi các tầng',
    content:
      'Ban Kỹ Thuật thực hiện rà soát tiếng ồn, lưu lượng gió của quạt hút tầng hầm và hệ thống cấp gió tươi hành lang. Vệ sinh lưới lọc bụi nếu phát hiện bị bám bẩn làm giảm hiệu suất thông gió.',
  },
];

export interface GeneratedNotification {
  id: number;
  title: string;
  content: string;
  targetRoom: string | null;
  targetRoomId: number | null;
  authorId: number | null;
  createdAt: Date;
}

export interface NotificationGeneratorOptions {
  count?: number;
  seed?: number;
  prng?: PRNG;
  roomSpecificRate?: number;
}

export interface ReferenceAnnouncementTemplate {
  topic: string;
  title: string;
  content: string;
}

/**
 * Cache dữ liệu thông báo mẫu trong bộ nhớ tiến trình
 */
let cachedAnnouncementTemplates: ReferenceAnnouncementTemplate[] | null = null;

function loadAnnouncementReferenceData(): ReferenceAnnouncementTemplate[] {
  if (!cachedAnnouncementTemplates) {
    const refDir = path.resolve(__dirname, '../../reference-data');
    const contentPath = path.join(refDir, 'vietnamese-content.json');
    const contentData = JSON.parse(fs.readFileSync(contentPath, 'utf-8'));
    cachedAnnouncementTemplates = contentData.announcements;
  }
  return cachedAnnouncementTemplates!;
}

/**
 * Tạo đối tượng Date UTC bảo toàn chính xác năm (kể cả năm 0001-0099)
 */
function createUTCDate(
  year: number,
  monthIndex: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0
): Date {
  const d = new Date(Date.UTC(year, monthIndex, day, hour, minute, second));
  d.setUTCFullYear(year);
  return d;
}

/**
 * Sinh danh sách thông báo toàn tòa nhà và thông báo riêng từng căn hộ
 * Hoàn toàn in-memory, bảo toàn tính đơn định theo PRNG seed
 */
export function generateNotifications(
  users: GeneratedUser[],
  rooms: GeneratedRoom[],
  options: NotificationGeneratorOptions = {}
): GeneratedNotification[] {
  // 1. Kiểm tra tính hợp lệ của dữ liệu đầu vào
  if (!Array.isArray(users) || users.length === 0) {
    throw new Error('Danh sách User đầu vào rỗng hoặc không hợp lệ.');
  }
  if (!Array.isArray(rooms) || rooms.length === 0) {
    throw new Error('Danh sách Room đầu vào rỗng hoặc không hợp lệ.');
  }

  const managers = users.filter((u) => u.role === Role.ADMIN || u.role === Role.BQL);
  if (managers.length === 0) {
    throw new Error('Không tìm thấy User nào có vai trò ADMIN hoặc BQL để tạo thông báo.');
  }

  // 2. Kiểm tra options
  const count = options.count !== undefined ? options.count : 25;
  if (!Number.isFinite(count) || !Number.isInteger(count) || count < 0) {
    throw new Error(`count phải là số nguyên không âm. Nhận được: ${count}`);
  }

  const roomSpecificRate = options.roomSpecificRate !== undefined ? options.roomSpecificRate : 0.24;
  if (!Number.isFinite(roomSpecificRate) || roomSpecificRate < 0 || roomSpecificRate > 1) {
    throw new Error(`roomSpecificRate phải là số thực trong đoạn [0, 1]. Nhận được: ${roomSpecificRate}`);
  }

  if (count === 0) {
    return [];
  }

  const seed = options.seed ?? DATASET_CONFIG.RANDOM_SEED;
  const prng = options.prng ?? new PRNG(seed);

  const announcements = loadAnnouncementReferenceData();

  // Neo thời gian tham chiếu: Tháng 10 năm 2026
  const BASE_YEAR = 2026;
  const BASE_MONTH = 9; // Tháng 10 (0-indexed)

  const primaryBql = users.find((u) => u.role === Role.BQL) ?? managers[0];
  const techNotifCount = count >= 10 ? 5 : 0;

  const notifications: GeneratedNotification[] = [];

  for (let i = 0; i < count; i++) {
    const notifId = i + 1;

    let authorId: number;
    let targetRoom: string | null = null;
    let targetRoomId: number | null = null;
    let title: string;
    let content: string;

    if (i < techNotifCount) {
      // Thông báo nội bộ từ BQL gửi riêng cho Ban Kỹ Thuật (BKT)
      authorId = primaryBql.id;
      targetRoom = TECHNICIAN_NOTIFICATION_TARGET;
      targetRoomId = null;
      const techTpl = TECHNICIAN_ANNOUNCEMENTS[i % TECHNICIAN_ANNOUNCEMENTS.length];
      title = techTpl.title;
      content = techTpl.content;
    } else {
      // 1. Người đăng thông báo: Thuộc BQL hoặc ADMIN (đa số BQL, có thể có Admin)
      const author = prng.pickOne(managers);
      authorId = author.id;

      // 2. Quyết định phạm vi gửi: Thông báo chung toàn tòa (null) hoặc đích danh phòng (roomNumber + targetRoomId)
      const isRoomSpecific = prng.next() < roomSpecificRate;

      if (isRoomSpecific) {
        // Lưu cả roomNumber (hiển thị) và targetRoomId (khóa ngoại bất biến)
        const targetRoomObj = prng.pickOne(rooms);
        targetRoom = targetRoomObj.roomNumber;
        targetRoomId = targetRoomObj.id;
      } else {
        targetRoom = null;
        targetRoomId = null;
      }

      // 3. Chọn nội dung thông báo từ reference data
      const templateIdx = (i - techNotifCount) % announcements.length;
      const template = announcements[templateIdx];

      title = template.title;
      content = template.content;

      // Nếu là thông báo đích danh phòng, cá nhân hóa tiêu đề để dữ liệu chân thực
      if (targetRoom) {
        title = `[Phòng ${targetRoom}] ${template.title}`;
        content = `Kính gửi Quý cư dân căn hộ ${targetRoom},\n${template.content}`;
      }
    }

    // 4. Thời gian phát thông báo (trong 25 ngày đầu tháng 10/2026)
    const dayOffset = prng.nextInt(1, 25);
    const hour = prng.nextInt(7, 20);
    const minute = prng.nextInt(0, 59);
    const createdAt = createUTCDate(BASE_YEAR, BASE_MONTH, dayOffset, hour, minute);

    notifications.push({
      id: notifId,
      title,
      content,
      targetRoom,
      targetRoomId,
      authorId,
      createdAt,
    });
  }

  // Sắp xếp tăng dần theo createdAt để thể hiện dòng thời gian tự nhiên
  notifications.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  // Đánh lại ID tuần tự từ 1 đến count sau khi sắp xếp
  for (let i = 0; i < notifications.length; i++) {
    notifications[i].id = i + 1;
  }

  return notifications;
}
