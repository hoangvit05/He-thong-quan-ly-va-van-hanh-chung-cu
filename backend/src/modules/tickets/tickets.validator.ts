import { TicketStatus, Role } from '@prisma/client';
import { isValidMediaUrl, sanitizeMaterials, containsBase64Payload } from '../../common/utils/validation';

/**
 * Kiểm tra xem một giá trị có phải là TicketStatus hợp lệ hay không
 */
export function isValidTicketStatus(status: unknown): status is TicketStatus {
  return typeof status === 'string' && Object.values(TicketStatus).includes(status as TicketStatus);
}

/**
 * Ma trận chuyển đổi trạng thái (State Machine) và phân quyền vai trò
 */
export interface StateTransitionResult {
  allowed: boolean;
  errorType?: 'FORBIDDEN' | 'INVALID_TRANSITION';
  reason?: string;
}

export interface TransitionCheckOptions {
  hasTechnician?: boolean;
  hasCompletedMediaUrl?: boolean;
}

export function canTransitionTicketStatus(
  currentStatus: TicketStatus,
  targetStatus: TicketStatus,
  userRole?: Role,
  isAssignedTechnician = false,
  isCreator = false,
  options: TransitionCheckOptions = {}
): StateTransitionResult {
  // Quản trị viên và Ban quản lý có quyền điều phối rộng nhất
  const isManager = userRole === Role.ADMIN || userRole === Role.BQL;

  // BẮT BUỘC (P0 F-01): Kiểm tra quyền sở hữu/phân công trên bản ghi TRƯỚC mọi kiểm tra trạng thái,
  // kể cả khi currentStatus === targetStatus (ngăn IDOR & tiết lộ dữ liệu chéo căn hộ).
  if (!userRole || !Object.values(Role).includes(userRole)) {
    return {
      allowed: false,
      errorType: 'FORBIDDEN',
      reason: 'Không xác định được vai trò hợp lệ để thao tác trên phiếu sự cố.',
    };
  }

  if (userRole === Role.TECHNICIAN && !isAssignedTechnician) {
    return {
      allowed: false,
      errorType: 'FORBIDDEN',
      reason: 'Bạn không được phân công phụ trách phiếu sự cố này.',
    };
  }

  if (userRole === Role.RESIDENT && !isCreator) {
    return {
      allowed: false,
      errorType: 'FORBIDDEN',
      reason: 'Bạn không có quyền thao tác trên phiếu sự cố của cư dân hoặc căn hộ khác.',
    };
  }

  // Không cho phép đính kèm/ghi đè completedMediaUrl trên phiếu đã CLOSED hoặc khi chuyển về PENDING
  if (options.hasCompletedMediaUrl) {
    if (currentStatus === TicketStatus.CLOSED || targetStatus === TicketStatus.CLOSED) {
      return {
        allowed: false,
        errorType: 'INVALID_TRANSITION',
        reason: 'Phiếu đã đóng (CLOSED), không thể cập nhật hoặc thay đổi ảnh nghiệm thu.',
      };
    }
    if (targetStatus !== TicketStatus.IN_PROGRESS && targetStatus !== TicketStatus.COMPLETED) {
      return {
        allowed: false,
        errorType: 'INVALID_TRANSITION',
        reason: 'Chỉ được phép gắn ảnh nghiệm thu (completedMediaUrl) khi phiếu đang xử lý hoặc hoàn thành.',
      };
    }
  }

  if (currentStatus === targetStatus) {
    return { allowed: true };
  }

  switch (currentStatus) {
    case TicketStatus.PENDING:
      // PENDING -> ASSIGNED: Ban quản lý gán việc (yêu cầu có thợ được chỉ định)
      if (targetStatus === TicketStatus.ASSIGNED) {
        if (!isManager) {
          return {
            allowed: false,
            errorType: 'FORBIDDEN',
            reason: 'Chỉ Ban quản lý hoặc Quản trị viên mới có quyền gán việc.',
          };
        }
        if (options.hasTechnician === false) {
          return {
            allowed: false,
            errorType: 'INVALID_TRANSITION',
            reason: 'Không thể chuyển sang ASSIGNED khi chưa có thợ phụ trách. Vui lòng dùng API gán việc (/assign).',
          };
        }
        return { allowed: true };
      }
      // PENDING -> CLOSED: Hủy phiếu khi chưa xử lý (Cư dân tự hủy hoặc BQL hủy)
      if (targetStatus === TicketStatus.CLOSED) {
        if (!isManager && !isCreator) {
          return {
            allowed: false,
            errorType: 'FORBIDDEN',
            reason: 'Chỉ người tạo phiếu hoặc Ban quản lý mới có quyền hủy phiếu.',
          };
        }
        return { allowed: true };
      }
      return {
        allowed: false,
        errorType: 'INVALID_TRANSITION',
        reason: `Không thể chuyển trực tiếp từ PENDING sang ${targetStatus}. Cần gán thợ trước.`,
      };

    case TicketStatus.ASSIGNED:
      // ASSIGNED -> IN_PROGRESS: Thợ bắt đầu sửa hoặc BQL xác nhận
      if (targetStatus === TicketStatus.IN_PROGRESS) {
        if (!isManager && !isAssignedTechnician) {
          return {
            allowed: false,
            errorType: 'FORBIDDEN',
            reason: 'Chỉ Thợ kỹ thuật được chỉ định hoặc Ban quản lý mới có thể chuyển trạng thái Đang sửa (IN_PROGRESS).',
          };
        }
        return { allowed: true };
      }
      // ASSIGNED -> PENDING: BQL thu hồi gán việc
      if (targetStatus === TicketStatus.PENDING) {
        if (!isManager) {
          return {
            allowed: false,
            errorType: 'FORBIDDEN',
            reason: 'Chỉ Ban quản lý mới có quyền hủy gán việc về PENDING.',
          };
        }
        return { allowed: true };
      }
      // ASSIGNED -> CLOSED: BQL hủy phiếu
      if (targetStatus === TicketStatus.CLOSED) {
        if (!isManager) {
          return {
            allowed: false,
            errorType: 'FORBIDDEN',
            reason: 'Chỉ Ban quản lý mới có quyền hủy phiếu đã gán.',
          };
        }
        return { allowed: true };
      }
      return {
        allowed: false,
        errorType: 'INVALID_TRANSITION',
        reason: `Chuyển đổi trạng thái từ ASSIGNED sang ${targetStatus} không hợp lệ.`,
      };

    case TicketStatus.IN_PROGRESS:
      // IN_PROGRESS -> COMPLETED: Thợ kỹ thuật đã sửa xong
      if (targetStatus === TicketStatus.COMPLETED) {
        if (!isManager && !isAssignedTechnician) {
          return {
            allowed: false,
            errorType: 'FORBIDDEN',
            reason: 'Chỉ Thợ kỹ thuật phụ trách hoặc Ban quản lý mới có quyền báo Hoàn thành (COMPLETED).',
          };
        }
        return { allowed: true };
      }
      // IN_PROGRESS -> ASSIGNED: Tạm dừng / Điều phối lại thợ
      if (targetStatus === TicketStatus.ASSIGNED) {
        if (!isManager) {
          return {
            allowed: false,
            errorType: 'FORBIDDEN',
            reason: 'Chỉ Ban quản lý mới có thể điều phối lại phiếu đang sửa.',
          };
        }
        return { allowed: true };
      }
      return {
        allowed: false,
        errorType: 'INVALID_TRANSITION',
        reason: `Không thể chuyển từ IN_PROGRESS sang ${targetStatus}. Thợ cần chuyển sang COMPLETED trước khi đóng phiếu.`,
      };

    case TicketStatus.COMPLETED:
      // COMPLETED -> CLOSED: Cư dân nghiệm thu chấm điểm hoặc BQL đóng phiếu
      if (targetStatus === TicketStatus.CLOSED) {
        if (!isManager && !isCreator) {
          return {
            allowed: false,
            errorType: 'FORBIDDEN',
            reason: 'Chỉ Cư dân tạo phiếu (khi nghiệm thu) hoặc Ban quản lý mới có quyền đóng phiếu (CLOSED).',
          };
        }
        return { allowed: true };
      }
      // COMPLETED -> IN_PROGRESS: Cư dân hoặc BQL từ chối nghiệm thu, yêu cầu sửa lại
      if (targetStatus === TicketStatus.IN_PROGRESS) {
        if (!isManager && !isCreator) {
          return {
            allowed: false,
            errorType: 'FORBIDDEN',
            reason: 'Chỉ Cư dân hoặc Ban quản lý mới có quyền yêu cầu sửa lại phiếu chưa đạt.',
          };
        }
        return { allowed: true };
      }
      return {
        allowed: false,
        errorType: 'INVALID_TRANSITION',
        reason: `Chuyển đổi trạng thái từ COMPLETED sang ${targetStatus} không hợp lệ.`,
      };

    case TicketStatus.CLOSED:
      // CLOSED là trạng thái kết thúc (Terminal State)
      if (isManager && targetStatus === TicketStatus.IN_PROGRESS) {
        if (options.hasTechnician === false) {
          return {
            allowed: false,
            errorType: 'INVALID_TRANSITION',
            reason: 'Phiếu đã đóng chưa có thợ phụ trách, không thể mở lại trực tiếp sang IN_PROGRESS.',
          };
        }
        return { allowed: true }; // BQL mở lại sự cố phát sinh
      }
      if (!isManager && targetStatus === TicketStatus.IN_PROGRESS) {
        return {
          allowed: false,
          errorType: 'FORBIDDEN',
          reason: 'Chỉ Quản trị viên hoặc Ban quản lý mới có quyền mở lại phiếu đã đóng (CLOSED).',
        };
      }
      return {
        allowed: false,
        errorType: 'INVALID_TRANSITION',
        reason: 'Phiếu đã đóng (CLOSED). Không thể thay đổi trạng thái trừ khi Ban quản lý mở lại.',
      };

    default:
      return {
        allowed: false,
        errorType: 'INVALID_TRANSITION',
        reason: 'Trạng thái hiện tại không xác định.',
      };
  }
}

export const MAX_TICKET_IMAGES = 5;

export const TICKET_MEDIA_ASSETS_INCLUDE = {
  where: { isConfirmed: true, purpose: 'tickets' },
  orderBy: { createdAt: 'asc' as const },
  select: {
    id: true,
    publicId: true,
    url: true,
    resourceType: true,
    purpose: true,
    createdAt: true,
  },
};

/**
 * Chuẩn hóa và loại trùng danh sách URL ảnh từ payload (mediaUrl + mediaUrls), giữ nguyên thứ tự.
 */
export function extractNormalizedTicketMediaUrls(input: {
  mediaUrl?: unknown;
  mediaUrls?: unknown;
}): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    result.push(trimmed);
  };

  if (input.mediaUrl !== undefined && input.mediaUrl !== null && input.mediaUrl !== '') {
    pushUnique(input.mediaUrl);
  }
  if (Array.isArray(input.mediaUrls)) {
    for (const item of input.mediaUrls) {
      pushUnique(item);
    }
  }
  return result;
}

/**
 * Hợp nhất mediaUrl và mediaAssets (purpose='tickets', isConfirmed!==false) thành trường mediaUrls
 * trên Ticket trả về cho Cư dân, BQL và Kỹ thuật viên. Tương thích ngược với các mock thiếu mediaAssets.
 */
export function attachTicketMediaUrls<
  T extends {
    mediaUrl?: string | null;
    mediaAssets?: Array<{ url?: string | null; purpose?: string | null; isConfirmed?: boolean }> | null;
  }
>(ticket: T): T & { mediaUrls: string[] } {
  const result: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (raw?: string | null) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    result.push(trimmed);
  };

  pushUnique(ticket.mediaUrl);
  if (Array.isArray(ticket.mediaAssets)) {
    for (const asset of ticket.mediaAssets) {
      if (!asset) continue;
      if (asset.purpose && asset.purpose !== 'tickets') continue;
      if (asset.isConfirmed === false) continue;
      pushUnique(asset.url);
    }
  }

  return {
    ...ticket,
    mediaUrls: result,
  };
}

/**
 * Kiểm tra dữ liệu khi tạo phiếu mới
 */
export function validateTicketInput(data: any): { isValid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return {
      isValid: false,
      errors: ['Dữ liệu gửi lên không đúng định dạng JSON.'],
    };
  }

  if (!data.category || typeof data.category !== 'string' || data.category.trim().length === 0) {
    errors.push('Danh mục sự cố (category) không được để trống (ví dụ: Điện, Nước, Internet, Thang máy...).');
  } else if (data.category.trim().length > 50) {
    errors.push('Tên danh mục không được vượt quá 50 ký tự.');
  }

  if (!data.description || typeof data.description !== 'string' || data.description.trim().length < 5) {
    errors.push('Mô tả chi tiết sự cố (description) phải có ít nhất 5 ký tự.');
  } else if (data.description.trim().length > 2000) {
    errors.push('Mô tả chi tiết sự cố không được vượt quá 2000 ký tự.');
  }

  if (data.title !== undefined && data.title !== null) {
    if (typeof data.title !== 'string') {
      errors.push('Tiêu đề phiếu phải là chuỗi văn bản hợp lệ.');
    } else if (data.title.trim().length > 100) {
      errors.push('Tiêu đề phiếu không được vượt quá 100 ký tự.');
    }
  }

  if (data.mediaUrl) {
    if (!isValidMediaUrl(data.mediaUrl)) {
      errors.push('Đường dẫn ảnh/video đính kèm không hợp lệ hoặc chứa mã Base64. Vui lòng tải ảnh lên Cloud trước.');
    }
  }

  if (data.mediaUrls !== undefined && data.mediaUrls !== null) {
    if (!Array.isArray(data.mediaUrls)) {
      errors.push('Danh sách ảnh đính kèm (mediaUrls) phải là một mảng.');
    } else {
      if (data.mediaUrls.length > MAX_TICKET_IMAGES) {
        errors.push(`Chỉ được đính kèm tối đa ${MAX_TICKET_IMAGES} ảnh cho mỗi phiếu sự cố.`);
      }
      for (const item of data.mediaUrls) {
        if (!isValidMediaUrl(item)) {
          errors.push('Có đường dẫn ảnh đính kèm không hợp lệ hoặc chứa mã Base64. Vui lòng tải ảnh lên Cloud trước.');
          break;
        }
      }
    }
  }

  const combinedMediaUrls = extractNormalizedTicketMediaUrls({
    mediaUrl: data.mediaUrl,
    mediaUrls: data.mediaUrls,
  });
  if (combinedMediaUrls.length > MAX_TICKET_IMAGES) {
    const limitMsg = `Chỉ được đính kèm tối đa ${MAX_TICKET_IMAGES} ảnh cho mỗi phiếu sự cố.`;
    if (!errors.includes(limitMsg)) {
      errors.push(limitMsg);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Kiểm tra dữ liệu đánh giá chất lượng (Rating)
 */
export function validateRatingInput(rating: any, comment?: any): { isValid: boolean; error?: string } {
  if (typeof rating === 'boolean' || rating === null || rating === undefined || rating === '') {
    return { isValid: false, error: 'Điểm đánh giá phải là số nguyên từ 1 đến 5 sao.' };
  }
  const numRating = Number(rating);
  if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
    return { isValid: false, error: 'Điểm đánh giá phải là số nguyên từ 1 đến 5 sao.' };
  }

  if (comment !== undefined && comment !== null) {
    if (typeof comment !== 'string') {
      return { isValid: false, error: 'Nhận xét đánh giá phải là chuỗi văn bản hợp lệ.' };
    }
    if (comment.length > 500) {
      return { isValid: false, error: 'Nhận xét đánh giá không được vượt quá 500 ký tự.' };
    }
    if (containsBase64Payload(comment)) {
      return { isValid: false, error: 'Nhận xét đánh giá không được chứa dữ liệu mã hóa Base64.' };
    }
  }

  return { isValid: true };
}

const TICKET_CATEGORY_ALIAS_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ['cháy', 'pccc', 'cứu nạn'],
  ['khóa', 'cửa', 'nhôm kính'],
  ['xây dựng', 'chống thấm', 'kết cấu'],
  ['mạng', 'internet', 'viễn thông', 'wifi'],
  ['điều hòa', 'thông gió', 'máy lạnh'],
  ['nước', 'thoát nước'],
  ['điện'],
  ['thang máy'],
];

/**
 * Mở rộng từ khóa lọc danh mục sự cố theo các nhóm đồng nghĩa giữa bản Web chuẩn hóa và dữ liệu cũ/Dataset.
 */
export function expandTicketCategoryFilterTerms(rawCategory: string): string[] {
  const trimmed = String(rawCategory || '').trim().slice(0, 50);
  if (!trimmed) {
    return [];
  }

  const normalizedInput = trimmed.toLowerCase();
  const matchedTerms = new Map<string, string>([[normalizedInput, trimmed]]);

  for (const group of TICKET_CATEGORY_ALIAS_GROUPS) {
    if (group.some((alias) => normalizedInput.includes(alias))) {
      for (const alias of group) {
        if (!matchedTerms.has(alias)) {
          matchedTerms.set(alias, alias);
        }
      }
    }
  }

  return Array.from(matchedTerms.values());
}
