// Barrel re-export bảo toàn tương thích ngược cho phân hệ Media Services
export {
  UploadIntentPayload,
  SignatureResponseData,
  ConfirmedAssetData,
  confirmedAssetsStore,
  isInMemoryMediaFallbackAllowed,
  generateIntentToken,
  verifyIntentToken,
} from './services/media-intent.service';
export { verifyTicketMediaOwnership } from './services/media-permission.service';
export {
  createUploadSignature,
  confirmUploadedAsset,
  generateSignedAccessUrl,
} from './services/media-upload.service';
