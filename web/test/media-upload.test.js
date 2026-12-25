import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  WEB_MEDIA_LIMITS,
  validateMediaCandidateFile,
  validateSignaturePayloadForPurpose,
  validateUploadSignatureContract,
  buildCloudinaryFormData,
  executeDirectSignedUpload,
  confirmDirectUploadedAsset,
  MediaWorkflowStageError,
  parseMediaDescriptor,
  resolveDisplayMediaUrl,
  formatMediaWorkflowError,
} from '../src/utils/mediaUpload.ts';
import { API_ENDPOINTS } from '../src/api/endpoints.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.join(__dirname, '..');

function makeMockBlobFile(name, type, sizeBytes) {
  const bytes = Math.min(sizeBytes, 64);
  const blob = new Blob([new Uint8Array(bytes)], { type });
  Object.defineProperty(blob, 'name', { value: name, configurable: true });
  Object.defineProperty(blob, 'size', { value: sizeBytes, configurable: true });
  return blob;
}

describe('1. DIRECT SIGNED UPLOAD CLIENT VALIDATION & SIGNED FLOW (PHASE B)', () => {
  it('MU-01: Chấp thuận ảnh hợp lệ (PNG/JPG/WebP <= 5MB) và video hợp lệ (MP4/MOV <= 20MB)', () => {
    const img = validateMediaCandidateFile({ name: 'after_fix.png', type: 'image/png', size: 1024 * 500 });
    assert.strictEqual(img.isValid, true);
    assert.strictEqual(img.resourceType, 'image');
    assert.strictEqual(img.format, 'png');

    const vid = validateMediaCandidateFile({ name: 'repair_clip.mov', type: 'video/quicktime', size: 15 * 1024 * 1024 });
    assert.strictEqual(vid.isValid, true);
    assert.strictEqual(vid.resourceType, 'video');
    assert.strictEqual(vid.format, 'mov');
  });

  it('MU-02: Từ chối tệp vượt dung lượng, tệp rỗng, MIME cấm và phần mở rộng giả mạo trước khi gọi API', () => {
    const emptyRes = validateMediaCandidateFile({ name: 'empty.jpg', type: 'image/jpeg', size: 0 });
    assert.strictEqual(emptyRes.isValid, false);
    assert.strictEqual(emptyRes.errorCode, 'EMPTY_FILE');

    const bigImgRes = validateMediaCandidateFile({
      name: 'huge.png',
      type: 'image/png',
      size: WEB_MEDIA_LIMITS.image + 1,
    });
    assert.strictEqual(bigImgRes.isValid, false);
    assert.strictEqual(bigImgRes.errorCode, 'FILE_TOO_LARGE');

    const bigVidRes = validateMediaCandidateFile({
      name: 'huge.mp4',
      type: 'video/mp4',
      size: WEB_MEDIA_LIMITS.video + 1,
    });
    assert.strictEqual(bigVidRes.isValid, false);
    assert.strictEqual(bigVidRes.errorCode, 'FILE_TOO_LARGE');

    const badMimeRes = validateMediaCandidateFile({
      name: 'payload.exe',
      type: 'application/x-msdownload',
      size: 2048,
    });
    assert.strictEqual(badMimeRes.isValid, false);
    assert.strictEqual(badMimeRes.errorCode, 'INVALID_MIME_TYPE');

    const mismatchExtRes = validateMediaCandidateFile({
      name: 'fake_video.mp4',
      type: 'image/png',
      size: 2048,
    });
    assert.strictEqual(mismatchExtRes.isValid, false);
    assert.strictEqual(mismatchExtRes.errorCode, 'MIME_EXTENSION_MISMATCH');
  });

  it('MU-03: Từ chối sai purpose hoặc thiếu ticketId khi tải ảnh nghiệm thu (materials)', async () => {
    const badPurpose = validateSignaturePayloadForPurpose({
      purpose: 'random_hack',
      resourceType: 'image',
      ticketId: 12,
    });
    assert.strictEqual(badPurpose.isValid, false);

    const missingTicketId = validateSignaturePayloadForPurpose({
      purpose: 'materials',
      resourceType: 'image',
    });
    assert.strictEqual(missingTicketId.isValid, false);

    let apiCalled = false;
    await assert.rejects(
      () =>
        executeDirectSignedUpload(makeMockBlobFile('fix.png', 'image/png', 1024), {
          purpose: 'materials',
          apiClient: {
            post: async () => {
              apiCalled = true;
              return {};
            },
            get: async () => ({}),
          },
        }),
      /ticketId/i
    );
    assert.strictEqual(apiCalled, false);
  });

  it('MU-04: Thực thi trọn vẹn luồng 3 bước Signed Upload -> Direct Cloudinary -> Confirm thành công', async () => {
    const postCalls = [];
    let cloudinaryCall = null;
    const progressMarks = [];
    const stages = [];

    const mockSigned = {
      cloudName: 'apt_cloud_demo',
      apiKey: '9988776655',
      timestamp: 1730000111,
      signature: 'signed_sha1_hash',
      folder: 'apartment/materials/ticket_42',
      publicId: 'materials_u7_1730000111_abc123',
      resourceType: 'image',
      deliveryType: 'authenticated',
      uploadUrl: 'https://api.cloudinary.com/v1_1/apt_cloud_demo/image/upload',
      allowedFormats: ['jpg', 'jpeg', 'png', 'webp'],
      maxFileSize: 5 * 1024 * 1024,
      tags: 'apartment,materials,u_7,t_42',
      context: 'uploaded_by=7|purpose=materials|ticket_id=42',
      intentToken: 'header.payload.hmacsig',
    };

    const expectedFullPublicId = `${mockSigned.folder}/${mockSigned.publicId}`;
    const expectedSecureUrl = `https://res.cloudinary.com/apt_cloud_demo/image/authenticated/v1730000115/${expectedFullPublicId}.png`;

    const file = makeMockBlobFile('pipe_fixed.png', 'image/png', 4096);

    const confirmed = await executeDirectSignedUpload(file, {
      purpose: 'materials',
      ticketId: 42,
      onStageChange: (s) => stages.push(s),
      onProgress: (p) => progressMarks.push(p),
      apiClient: {
        post: async (url, body) => {
          postCalls.push({ url, body });
          if (url === API_ENDPOINTS.MEDIA.SIGNATURE) {
            return { success: true, data: mockSigned };
          }
          if (url === API_ENDPOINTS.MEDIA.CONFIRM) {
            return {
              success: true,
              data: {
                publicId: expectedFullPublicId,
                secureUrl: expectedSecureUrl,
                resourceType: 'image',
                format: 'png',
                bytes: 4096,
                purpose: 'materials',
                ticketId: 42,
              },
            };
          }
          throw new Error(`Unexpected API URL: ${url}`);
        },
        get: async () => ({}),
      },
      uploadTransport: async ({ uploadUrl, formData, onProgress }) => {
        cloudinaryCall = { uploadUrl, formData };
        onProgress?.(50);
        onProgress?.(100);
        return {
          public_id: expectedFullPublicId,
          resource_type: 'image',
          bytes: 4096,
          format: 'png',
        };
      },
    });

    assert.strictEqual(postCalls.length, 2);
    assert.strictEqual(postCalls[0].url, API_ENDPOINTS.MEDIA.SIGNATURE);
    assert.deepStrictEqual(postCalls[0].body, {
      purpose: 'materials',
      resourceType: 'image',
      ticketId: 42,
    });
    assert.strictEqual(cloudinaryCall.uploadUrl, mockSigned.uploadUrl);
    assert.strictEqual(cloudinaryCall.formData.get('api_key'), mockSigned.apiKey);
    assert.strictEqual(cloudinaryCall.formData.get('folder'), mockSigned.folder);
    assert.strictEqual(cloudinaryCall.formData.get('public_id'), mockSigned.publicId);
    assert.strictEqual(cloudinaryCall.formData.get('type'), 'authenticated');
    assert.strictEqual(cloudinaryCall.formData.get('overwrite'), 'false');
    assert.strictEqual(cloudinaryCall.formData.get('Authorization'), null);

    assert.strictEqual(postCalls[1].url, API_ENDPOINTS.MEDIA.CONFIRM);
    assert.deepStrictEqual(postCalls[1].body, {
      publicId: expectedFullPublicId,
      intentToken: mockSigned.intentToken,
      resourceType: 'image',
    });
    assert.strictEqual(confirmed.secureUrl, expectedSecureUrl);
    assert.deepStrictEqual(stages, ['signing', 'uploading', 'confirming', 'confirmed']);
    assert.strictEqual(progressMarks.includes(100), true);
  });

  it('MU-05: Nếu /api/media/confirm thất bại -> từ chối flow và KHÔNG bao giờ trả secureUrl', async () => {
    const mockSigned = {
      cloudName: 'apt_cloud_demo',
      apiKey: '9988776655',
      timestamp: 1730000111,
      signature: 'signed_sha1_hash',
      folder: 'apartment/materials/ticket_42',
      publicId: 'materials_u7_fail_confirm',
      resourceType: 'image',
      deliveryType: 'authenticated',
      uploadUrl: 'https://api.cloudinary.com/v1_1/apt_cloud_demo/image/upload',
      allowedFormats: ['png'],
      maxFileSize: 5 * 1024 * 1024,
      tags: 'apartment,materials',
      context: 'uploaded_by=7',
      intentToken: 'intent.token.sig',
    };

    await assert.rejects(
      () =>
        executeDirectSignedUpload(makeMockBlobFile('ok.png', 'image/png', 1024), {
          purpose: 'materials',
          ticketId: 42,
          apiClient: {
            post: async (url) => {
              if (url === API_ENDPOINTS.MEDIA.SIGNATURE) {
                return { success: true, data: mockSigned };
              }
              if (url === API_ENDPOINTS.MEDIA.CONFIRM) {
                const err = new Error('Bạn không có quyền xác nhận tài sản này');
                err.status = 403;
                throw err;
              }
              throw new Error('Unexpected URL');
            },
            get: async () => ({}),
          },
          uploadTransport: async () => ({
            public_id: `${mockSigned.folder}/${mockSigned.publicId}`,
            resource_type: 'image',
          }),
        }),
      /quyền xác nhận/
    );
  });

  it('MU-06: Kiểm tra chặt signature response từ server (chặn sai uploadUrl hoặc vượt maxFileSize server)', () => {
    const invalidHost = validateUploadSignatureContract(
      {
        cloudName: 'demo',
        apiKey: 'k',
        timestamp: 1730000000,
        signature: 's',
        folder: 'apartment/materials/ticket_1',
        publicId: 'p1',
        resourceType: 'image',
        deliveryType: 'authenticated',
        uploadUrl: 'https://evil.example.com/upload',
        allowedFormats: ['png'],
        maxFileSize: 5 * 1024 * 1024,
        tags: 't',
        context: 'c',
        intentToken: 'tok',
      },
      'png',
      1024,
      'image'
    );
    assert.strictEqual(invalidHost.isValid, false);

    const formData = buildCloudinaryFormData(makeMockBlobFile('a.png', 'image/png', 10), {
      cloudName: 'demo',
      apiKey: 'k',
      timestamp: 1730000000,
      signature: 's',
      folder: 'apartment/materials/ticket_1',
      publicId: 'p1',
      resourceType: 'image',
      deliveryType: 'authenticated',
      uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
      allowedFormats: ['png'],
      maxFileSize: 1024,
      tags: 't',
      context: 'c',
      intentToken: 'tok',
    });
    assert.strictEqual(formData.get('type'), 'authenticated');
    assert.strictEqual(formData.get('overwrite'), 'false');
  });

  it('MU-07: Hủy quá trình upload bằng AbortController -> dừng ngay và không gọi /api/media/confirm', async () => {
    const controller = new AbortController();
    let confirmCalled = false;

    const mockSigned = {
      cloudName: 'apt_cloud_demo',
      apiKey: '9988776655',
      timestamp: 1730000111,
      signature: 'signed_sha1_hash',
      folder: 'apartment/materials/ticket_42',
      publicId: 'materials_u7_abort_test',
      resourceType: 'image',
      deliveryType: 'authenticated',
      uploadUrl: 'https://api.cloudinary.com/v1_1/apt_cloud_demo/image/upload',
      allowedFormats: ['png'],
      maxFileSize: 5 * 1024 * 1024,
      tags: 'apartment,materials',
      context: 'uploaded_by=7',
      intentToken: 'intent.token.sig',
    };

    await assert.rejects(
      () =>
        executeDirectSignedUpload(makeMockBlobFile('ok.png', 'image/png', 1024), {
          purpose: 'materials',
          ticketId: 42,
          signal: controller.signal,
          apiClient: {
            post: async (url) => {
              if (url === API_ENDPOINTS.MEDIA.SIGNATURE) {
                return { success: true, data: mockSigned };
              }
              if (url === API_ENDPOINTS.MEDIA.CONFIRM) {
                confirmCalled = true;
              }
              return {};
            },
            get: async () => ({}),
          },
          uploadTransport: async ({ signal }) => {
            controller.abort();
            if (signal?.aborted) {
              const err = new Error('Đã hủy tải tệp.');
              err.name = 'AbortError';
              throw err;
            }
            return {};
          },
        }),
      /hủy/i
    );
    assert.strictEqual(confirmCalled, false);
  });
});

describe('2. MEDIA ACCESS RESOLUTION & SOURCE SECURITY CONTRACTS (PHASE B)', () => {
  it('MA-01: resolveDisplayMediaUrl luôn gọi Backend /api/media/access/:publicId cho Cloudinary ảnh & video', async () => {
    const calledUrls = [];
    const videoRes = await resolveDisplayMediaUrl(
      'https://res.cloudinary.com/apt_cloud/video/authenticated/v1730000999/apartment/materials/ticket_9/clip_01.mp4',
      {
        apiClient: {
          get: async (url) => {
            calledUrls.push(url);
            return {
              success: true,
              data: {
                publicId: 'apartment/materials/ticket_9/clip_01',
                accessUrl: 'https://res.cloudinary.com/apt_cloud/video/authenticated/signed_123.mp4',
              },
            };
          },
          post: async () => ({}),
        },
      }
    );

    assert.strictEqual(
      calledUrls[0],
      '/api/media/access/apartment/materials/ticket_9/clip_01'
    );
    assert.strictEqual(videoRes.resourceType, 'video');
    assert.strictEqual(videoRes.usedSignedEndpoint, true);
    assert.strictEqual(
      videoRes.displayUrl,
      'https://res.cloudinary.com/apt_cloud/video/authenticated/signed_123.mp4'
    );
  });

  it('MA-02: Từ chối rơi về raw URL khi /api/media/access trả lỗi 401/403/404/503', async () => {
    for (const status of [401, 403, 404, 503]) {
      await assert.rejects(
        () =>
          resolveDisplayMediaUrl(
            'https://res.cloudinary.com/apt_cloud/image/authenticated/v1/apartment/tickets/t1/p1.png',
            {
              apiClient: {
                get: async () => {
                  const err = new Error(`HTTP ${status}`);
                  err.status = status;
                  throw err;
                },
                post: async () => ({}),
              },
            }
          ),
        (err) => {
          const msg = formatMediaWorkflowError(err, 'err');
          return msg.includes(String(status));
        }
      );
    }

    assert.strictEqual(parseMediaDescriptor('javascript:alert(1)').kind, 'invalid');
    assert.strictEqual(parseMediaDescriptor('data:image/png;base64,AAA').kind, 'invalid');
  });

  it('MA-03: Kiểm tra TechnicianTasksPage & TicketDispatchPage loại bỏ manual URL và không gửi limit=200', () => {
    const readFeature = (pageFile, subFolder) => {
      const parts = [fs.readFileSync(path.join(webRoot, 'src/pages', pageFile), 'utf8')];
      const subDir = path.join(webRoot, 'src/pages', subFolder);
      if (fs.existsSync(subDir)) {
        for (const f of fs.readdirSync(subDir).sort()) {
          if (/\.(ts|tsx)$/.test(f)) {
            parts.push(fs.readFileSync(path.join(subDir, f), 'utf8'));
          }
        }
      }
      return parts.join('\n');
    };

    const techPage = readFeature('TechnicianTasksPage.tsx', 'technician-tasks');
    const dispatchPage = readFeature('TicketDispatchPage.tsx', 'ticket-dispatch');
    const billingPage = readFeature('BillingManagerPage.tsx', 'billing');

    assert.strictEqual(techPage.includes('completingMediaUrl'), false, 'Không còn state completingMediaUrl nhập tay');
    assert.strictEqual(techPage.includes('executeDirectSignedUpload'), true, 'Phải dùng executeDirectSignedUpload');
    assert.strictEqual(techPage.includes('SecureMediaViewer'), true, 'Phải dùng SecureMediaViewer');
    assert.strictEqual(dispatchPage.includes('SecureMediaViewer'), true, 'TicketDispatchPage phải dùng SecureMediaViewer');
    assert.strictEqual(dispatchPage.includes('limit=200'), false, 'TicketDispatchPage không gửi limit=200');
    assert.strictEqual(billingPage.includes('limit=200'), false, 'BillingManagerPage không gửi limit=200');
  });

  it('MA-04: Tuyệt đối không chứa CLOUDINARY_API_SECRET hay unsigned preset trong mã nguồn Web', () => {
    const srcFiles = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(fullPath);
        else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) srcFiles.push(fullPath);
      }
    };
    walk(path.join(webRoot, 'src'));

    for (const filePath of srcFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      assert.strictEqual(
        content.includes('CLOUDINARY_API_SECRET'),
        false,
        `Phát hiện CLOUDINARY_API_SECRET trong ${filePath}`
      );
      assert.strictEqual(
        content.includes('upload_preset'),
        false,
        `Không được dùng unsigned upload_preset trong ${filePath}`
      );
    }
  });

  it('MU-08: Retry /api/media/confirm khi lỗi tạm thời (503/network) tái sử dụng cùng publicId + intentToken, không upload lại', async () => {
    const mockSigned = {
      cloudName: 'apt_cloud_demo',
      apiKey: '9988776655',
      timestamp: 1730000111,
      signature: 'signed_sha1_hash',
      folder: 'apartment/materials/ticket_42',
      publicId: 'materials_u7_retry_confirm',
      resourceType: 'image',
      deliveryType: 'authenticated',
      uploadUrl: 'https://api.cloudinary.com/v1_1/apt_cloud_demo/image/upload',
      allowedFormats: ['png'],
      maxFileSize: 5 * 1024 * 1024,
      tags: 'apartment,materials',
      context: 'uploaded_by=7|ticket_id=42',
      intentToken: 'intent.token.retry',
    };
    const expectedFullPublicId = `${mockSigned.folder}/${mockSigned.publicId}`;
    let sigCalls = 0;
    let uploadCalls = 0;
    const confirmBodies = [];
    let pendingFromCallback = null;

    const apiClient = {
      post: async (url, body) => {
        if (url === API_ENDPOINTS.MEDIA.SIGNATURE) {
          sigCalls++;
          return { success: true, data: mockSigned };
        }
        if (url === API_ENDPOINTS.MEDIA.CONFIRM) {
          confirmBodies.push(body);
          if (confirmBodies.length === 1) {
            const err = new Error('Cơ sở dữ liệu tạm gián đoạn');
            err.status = 503;
            throw err;
          }
          return {
            success: true,
            data: {
              publicId: expectedFullPublicId,
              secureUrl: `https://res.cloudinary.com/apt_cloud_demo/image/authenticated/v1/${expectedFullPublicId}.png`,
              resourceType: 'image',
              format: 'png',
              bytes: 1024,
              purpose: 'materials',
              ticketId: 42,
            },
          };
        }
        throw new Error('Unexpected URL');
      },
      get: async () => ({}),
    };

    const uploadTransport = async () => {
      uploadCalls++;
      return { public_id: expectedFullPublicId, resource_type: 'image' };
    };

    const file = makeMockBlobFile('ok.png', 'image/png', 1024);
    let capturedError;
    await assert.rejects(
      () =>
        executeDirectSignedUpload(file, {
          purpose: 'materials',
          ticketId: 42,
          apiClient,
          uploadTransport,
          onPendingConfirm: (p) => {
            pendingFromCallback = p;
          },
        }),
      (err) => {
        capturedError = err;
        return err instanceof MediaWorkflowStageError && err.retryableConfirm === true;
      }
    );

    assert.ok(capturedError.pendingConfirm);
    assert.deepStrictEqual(pendingFromCallback, capturedError.pendingConfirm);

    const confirmed = await executeDirectSignedUpload(file, {
      purpose: 'materials',
      ticketId: 42,
      pendingConfirm: capturedError.pendingConfirm,
      onPendingConfirm: (p) => {
        pendingFromCallback = p;
      },
      apiClient,
      uploadTransport,
    });

    assert.strictEqual(sigCalls, 1);
    assert.strictEqual(uploadCalls, 1);
    assert.strictEqual(confirmBodies.length, 2);
    assert.deepStrictEqual(confirmBodies[0], confirmBodies[1]);
    assert.strictEqual(pendingFromCallback, null);
    assert.strictEqual(confirmed.publicId, expectedFullPublicId);
  });

  it('MU-09: Lỗi 400 (hết hạn Intent Token) hoặc 403 ở /confirm đánh dấu non-retryable và xóa pendingConfirm', async () => {
    const pending = {
      publicId: 'apartment/materials/ticket_42/item',
      intentToken: 'expired.token',
      resourceType: 'image',
      purpose: 'materials',
      ticketId: 42,
      cloudName: 'apt_cloud_demo',
    };
    let updatedPending = pending;

    for (const status of [400, 403]) {
      await assert.rejects(
        () =>
          executeDirectSignedUpload(makeMockBlobFile('ok.png', 'image/png', 1024), {
            purpose: 'materials',
            ticketId: 42,
            pendingConfirm: pending,
            onPendingConfirm: (p) => {
              updatedPending = p;
            },
            apiClient: {
              post: async () => {
                const err = new Error('Rejected confirm');
                err.status = status;
                throw err;
              },
              get: async () => ({}),
            },
          }),
        (err) => err instanceof MediaWorkflowStageError && err.retryableConfirm === false && err.status === status
      );
      assert.strictEqual(updatedPending, null);
    }
  });

  it('MU-10: Abort ở bước confirming không giả định server rollback và giữ pendingConfirm để retry idempotent', async () => {
    const pending = {
      publicId: 'apartment/materials/ticket_42/aborted',
      intentToken: 'valid.token',
      resourceType: 'image',
      purpose: 'materials',
      ticketId: 42,
      cloudName: 'apt_cloud_demo',
    };
    const controller = new AbortController();
    controller.abort();

    await assert.rejects(
      () =>
        confirmDirectUploadedAsset(pending, {
          signal: controller.signal,
          apiClient: { post: async () => ({}), get: async () => ({}) },
        }),
      (err) => {
        const msg = formatMediaWorkflowError(err, 'fallback');
        return (
          err instanceof MediaWorkflowStageError &&
          err.isAbort === true &&
          err.retryableConfirm === true &&
          err.pendingConfirm?.publicId === pending.publicId &&
          /không tự động hoàn tác/i.test(msg)
        );
      }
    );
  });

  it('MU-11: parseMediaDescriptor loại bỏ đoạn chữ ký authenticated s--...-- trước version v...', () => {
    const desc = parseMediaDescriptor(
      'https://res.cloudinary.com/tp1bm6rz/image/authenticated/s--EnfBEvh---/v1798203552/apartment/tickets/tickets_u4_1798203551265_39fd6ffdf089.jpg'
    );
    assert.strictEqual(desc.kind, 'cloudinary');
    assert.strictEqual(desc.resourceType, 'image');
    assert.strictEqual(desc.deliveryType, 'authenticated');
    assert.strictEqual(desc.publicId, 'apartment/tickets/tickets_u4_1798203551265_39fd6ffdf089');
  });

  it('MU-12: SecureMediaViewer & CreateTicketTab hỗ trợ click để phóng to ảnh (Lightbox Portal)', () => {
    const viewerSrc = fs.readFileSync(
      path.join(webRoot, 'src/components/common/SecureMediaViewer.tsx'),
      'utf8'
    );
    assert.strictEqual(viewerSrc.includes('export const ImageLightbox'), true);
    assert.strictEqual(viewerSrc.includes('createPortal'), true);
    assert.strictEqual(viewerSrc.includes('stopImmediatePropagation'), true);
    const zoomInMatches = viewerSrc.match(/cursor:\s*'zoom-in'/g) || [];
    assert.strictEqual(
      zoomInMatches.length >= 2,
      true,
      'Cả chế độ compact và non-compact phải có cursor: zoom-in'
    );
    const titleMatches = viewerSrc.match(/Bấm để phóng to ảnh/g) || [];
    assert.strictEqual(
      titleMatches.length >= 2,
      true,
      'Cả chế độ compact và non-compact phải có title Bấm để phóng to ảnh'
    );

    const createTabSrc = fs.readFileSync(
      path.join(webRoot, 'src/pages/resident-portal/tickets/CreateTicketTab.tsx'),
      'utf8'
    );
    assert.strictEqual(createTabSrc.includes('ImageLightbox'), true);
    assert.strictEqual(createTabSrc.includes('cursor-zoom-in'), true);
    assert.strictEqual(createTabSrc.includes('Bấm để phóng to ảnh'), true);
  });
});
