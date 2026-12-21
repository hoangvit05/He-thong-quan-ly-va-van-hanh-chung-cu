import crypto from 'crypto';
import { Role } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import {
  requireCloudinaryConfig,
  initCloudinaryClient,
  DELIVERY_TYPE_BY_PURPOSE,
  MEDIA_LIMITS,
} from '../media.config';
import { SignatureRequestInput, ConfirmRequestInput } from '../media.validator';
import {
  UploadIntentPayload,
  SignatureResponseData,
  ConfirmedAssetData,
  confirmedAssetsStore,
  isInMemoryMediaFallbackAllowed,
  generateIntentToken,
  verifyIntentToken,
} from './media-intent.service';
import { validateMediaPermission } from './media-permission.service';

/**
 * 1. CẤP CHỮ KÝ TẢI LÊN TRỰC TIẾP (DIRECT SIGNED UPLOAD)
 */
export async function createUploadSignature(
  currentUser: { id: number; role: Role; roomId?: number | null },
  input: SignatureRequestInput
): Promise<SignatureResponseData> {
  const { purpose, resourceType, ticketId } = input;

  // 1-2. Kiểm tra quyền hạn RBAC theo purpose & Ticket từ CSDL
  await validateMediaPermission(currentUser, { purpose, ticketId });

  // 3. Chuẩn bị cấu hình Cloudinary (Yêu cầu biến môi trường khi chạy thực tế)
  const config = requireCloudinaryConfig();
  const cloudinary = initCloudinaryClient();

  // 4. Máy chủ toàn quyền quyết định Folder và Public ID (Ngẫu nhiên cao & Chống trùng)
  const folder = ticketId
    ? `apartment/${purpose}/ticket_${ticketId}`
    : `apartment/${purpose}`;

  const randomEntropy = crypto.randomBytes(6).toString('hex');
  const publicId = `${purpose}_u${currentUser.id}_${Date.now()}_${randomEntropy}`;

  // 5. Thiết lập giới hạn định dạng và dung lượng theo loại tệp
  const limits = resourceType === 'video' ? MEDIA_LIMITS.VIDEO : MEDIA_LIMITS.IMAGE;
  const timestamp = Math.floor(Date.now() / 1000);

  const tags = `apartment,${purpose},u_${currentUser.id}${ticketId ? `,t_${ticketId}` : ''}`;
  const context = `uploaded_by=${currentUser.id}|purpose=${purpose}${ticketId ? `|ticket_id=${ticketId}` : ''}`;

  // 6. Xây dựng danh sách tham số chuẩn để ký với Cloudinary SDK
  const deliveryType = DELIVERY_TYPE_BY_PURPOSE[purpose] || 'upload';
  const paramsToSign: Record<string, any> = {
    folder,
    public_id: publicId,
    timestamp,
    overwrite: false,
    tags,
    context,
  };

  if (deliveryType === 'authenticated') {
    paramsToSign.type = 'authenticated';
  }

  const signature = cloudinary.utils.api_sign_request(paramsToSign, config.apiSecret);

  // 7. Tạo Upload Intent Token nội bộ (Thời hạn 15 phút)
  const intentPayload: UploadIntentPayload = {
    userId: currentUser.id,
    userRole: currentUser.role,
    purpose,
    ticketId,
    publicId,
    folder,
    resourceType,
    deliveryType,
    allowedFormats: limits.ALLOWED_FORMATS,
    maxBytes: limits.MAX_BYTES,
    timestamp,
    exp: timestamp + 15 * 60,
  };

  const intentToken = generateIntentToken(intentPayload);

  // 8. Trả về dữ liệu cho Client tải lên (Tuyệt đối KHÔNG trả apiSecret)
  return {
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    timestamp,
    signature,
    folder,
    publicId,
    resourceType,
    deliveryType,
    uploadUrl: `https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/upload`,
    allowedFormats: limits.ALLOWED_FORMATS,
    maxFileSize: limits.MAX_BYTES,
    tags,
    context,
    intentToken,
  };
}

/**
 * 2. XÁC NHẬN VÀ KIỂM DUYỆT TÀI SẢN ĐÃ TẢI LÊN (CONFIRM UPLOADED ASSET)
 */
export async function confirmUploadedAsset(
  currentUser: { id: number; role: Role; roomId?: number | null },
  input: ConfirmRequestInput
): Promise<ConfirmedAssetData> {
  const { publicId, intentToken, resourceType } = input;

  // 1. Xác thực Intent Token nội bộ (Chống xác nhận chéo chủ sở hữu và chống giả mạo)
  const intent = verifyIntentToken(intentToken);

  if (intent.userId !== currentUser.id) {
    throw new Error('FORBIDDEN_OWNERSHIP: Bạn không có quyền xác nhận tài sản do người dùng khác yêu cầu tải lên.');
  }

  const expectedFullPublicId =
    intent.folder && !intent.publicId.startsWith(`${intent.folder}/`)
      ? `${intent.folder}/${intent.publicId}`
      : intent.publicId;

  if (publicId !== intent.publicId && publicId !== expectedFullPublicId) {
    throw new Error('MISMATCHED_PUBLIC_ID: publicId được yêu cầu xác nhận không khớp với thông tin cấp phép của Intent Token.');
  }

  if (intent.resourceType !== resourceType) {
    throw new Error('MISMATCHED_RESOURCE_TYPE: resourceType không khớp với thông tin đã đăng ký trong phiên tải lên.');
  }

  // 1B. Revalidate quyền hạn hiện tại đối với purpose và Ticket từ principal + CSDL
  await validateMediaPermission(
    currentUser,
    { purpose: intent.purpose, ticketId: intent.ticketId },
    { revalidatingConfirm: true }
  );

  // 2. Xác minh cấu hình Cloudinary và khởi tạo client để truy vấn Admin API
  requireCloudinaryConfig();
  const cloudinary = initCloudinaryClient();

  // 3. Truy vấn trực tiếp Cloudinary Admin API theo đúng deliveryType đã ký
  const verifiedDeliveryType = intent.deliveryType || 'upload';
  let resource: any;
  try {
    resource = await cloudinary.api.resource(publicId, {
      resource_type: resourceType,
      type: verifiedDeliveryType,
    });
  } catch (apiError: any) {
    if (
      apiError?.error?.http_code === 404 ||
      apiError?.http_code === 404 ||
      apiError?.message?.includes('not found')
    ) {
      throw new Error(
        'ASSET_NOT_FOUND: Tệp chưa được tải lên máy chủ Cloudinary đúng chế độ bảo mật hoặc publicId không tồn tại.'
      );
    }
    throw new Error(
      `CLOUDINARY_API_ERROR: Lỗi khi truy vấn thông tin tệp từ Cloudinary: ${apiError.message || 'Lỗi kết nối máy chủ Cloudinary'}`
    );
  }

  if (!resource) {
    throw new Error('ASSET_NOT_FOUND: Không tìm thấy tài sản trên Cloudinary.');
  }

  const actualBytes = Number(resource.bytes);
  const actualFormat = String(resource.format || '').toLowerCase();

  // 4. Kiểm tra giới hạn dung lượng thực tế (chặn 0 byte / NaN / vượt hạn mức)
  if (!Number.isInteger(actualBytes) || actualBytes <= 0 || actualBytes > intent.maxBytes) {
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: resourceType, type: verifiedDeliveryType });
    } catch (cleanupErr: any) {
      console.error(`[Cloudinary Cleanup Warning] Không thể xóa tài sản dung lượng không hợp lệ (${publicId}):`, sanitizeForLog(String(cleanupErr?.message || '')));
    }

    if (!Number.isInteger(actualBytes) || actualBytes <= 0) {
      throw new Error('FILE_TOO_LARGE: Dung lượng tệp thực tế không hợp lệ (<= 0 byte). Tệp đã bị hủy bỏ.');
    }
    const actualMb = (actualBytes / (1024 * 1024)).toFixed(2);
    const maxMb = (intent.maxBytes / (1024 * 1024)).toFixed(0);
    throw new Error(`FILE_TOO_LARGE: Dung lượng tệp thực tế (${actualMb} MB) vượt quá giới hạn cho phép (${maxMb} MB). Tệp đã bị hủy bỏ.`);
  }

  // 5. Kiểm tra định dạng thực tế từ Cloudinary
  if (!intent.allowedFormats.includes(actualFormat)) {
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: resourceType, type: verifiedDeliveryType });
    } catch (cleanupErr: any) {
      console.error(`[Cloudinary Cleanup Warning] Không thể xóa tài sản sai định dạng (${publicId}):`, sanitizeForLog(String(cleanupErr?.message || '')));
    }
    throw new Error(
      `INVALID_FORMAT: Định dạng tệp thực tế (.${actualFormat}) không nằm trong danh sách cho phép: [${intent.allowedFormats.join(', ')}]. Tệp đã bị hủy bỏ.`
    );
  }

  // 6. Lưu bền vững vào PostgreSQL (MediaAsset) TRƯỚC khi ghi nhận cache (fail-closed)
  const persistedPublicId = resource.public_id || publicId;
  const confirmedData: ConfirmedAssetData = {
    publicId: persistedPublicId,
    secureUrl: resource.secure_url,
    resourceType,
    format: actualFormat,
    bytes: actualBytes,
    purpose: intent.purpose,
    ticketId: intent.ticketId,
    uploaderId: currentUser.id,
    width: resource.width,
    height: resource.height,
    duration: resource.duration,
    confirmedAt: new Date().toISOString(),
  };

  let persistedOk = false;
  try {
    const existingAsset = await prisma.mediaAsset.findUnique({
      where: { publicId: persistedPublicId },
      select: { id: true, uploaderId: true, ticketId: true },
    });

    if (existingAsset) {
      if (existingAsset.uploaderId !== currentUser.id) {
        throw new Error(
          'FORBIDDEN_OWNERSHIP: Tài sản này đã được xác nhận bởi người dùng khác.'
        );
      }
      if (
        existingAsset.ticketId &&
        (!intent.ticketId || existingAsset.ticketId !== intent.ticketId)
      ) {
        throw new Error(
          'FORBIDDEN_TICKET_CONFLICT: Tài sản này đã được liên kết với một phiếu sự cố khác.'
        );
      }
    }

    await prisma.mediaAsset.upsert({
      where: { publicId: persistedPublicId },
      update: {
        url: resource.secure_url,
        resourceType,
        deliveryType: verifiedDeliveryType,
        purpose: intent.purpose,
        bytes: actualBytes,
        format: actualFormat,
        width: resource.width || null,
        height: resource.height || null,
        duration: resource.duration ? Number(resource.duration) : null,
        uploaderId: currentUser.id,
        ...(intent.ticketId ? { ticketId: intent.ticketId } : {}),
        isConfirmed: true,
        confirmedAt: new Date(),
      },
      create: {
        publicId: persistedPublicId,
        url: resource.secure_url,
        resourceType,
        deliveryType: verifiedDeliveryType,
        purpose: intent.purpose,
        bytes: actualBytes,
        format: actualFormat,
        width: resource.width || null,
        height: resource.height || null,
        duration: resource.duration ? Number(resource.duration) : null,
        uploaderId: currentUser.id,
        ticketId: intent.ticketId || null,
        isConfirmed: true,
        confirmedAt: new Date(),
      },
    });
    persistedOk = true;
  } catch (dbErr: any) {
    const msg = String(dbErr?.message || '');
    if (msg.startsWith('FORBIDDEN_')) {
      throw dbErr;
    }
    console.error('[MediaAsset DB Persistence Error]:', sanitizeForLog(msg));
    if (!isInMemoryMediaFallbackAllowed()) {
      throw new Error(
        'MEDIA_PERSISTENCE_FAILED: Không thể lưu thông tin tài sản vào cơ sở dữ liệu.'
      );
    }
  }

  if (!persistedOk && isInMemoryMediaFallbackAllowed()) {
    confirmedAssetsStore.set(persistedPublicId, confirmedData);
  }

  return confirmedData;
}

/**
 * 3. TẠO URL TRUY CẬP CÓ CHỮ KÝ CÓ THỜI HẠN (SIGNED EXPIRING URL)
 * Dùng cho các tài sản riêng tư (private / authenticated assets)
 */
export function generateSignedAccessUrl(
  publicId: string,
  resourceType: 'image' | 'video' = 'image',
  expiresInSeconds = 3600,
  format?: string | null,
  deliveryType?: 'upload' | 'authenticated' | 'private'
): string {
  requireCloudinaryConfig();
  const cloudinary = initCloudinaryClient();

  const resolvedFormat =
    typeof format === 'string' && format.trim().length > 0
      ? format.trim().toLowerCase()
      : resourceType === 'video'
        ? 'mp4'
        : 'jpg';

  const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
  return cloudinary.utils.private_download_url(publicId, resolvedFormat, {
    resource_type: resourceType,
    ...(deliveryType ? { type: deliveryType } : {}),
    expires_at: expiresAt,
  });
}
