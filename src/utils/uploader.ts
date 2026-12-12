import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { firestoreDb, handleFirestoreError, OperationType } from '../firebase';
import type { Attachment } from '../types/chat';
import {
  cacheResolvedBlobUrl,
  compressImageToDataUrl,
  readFileToDataUrl,
} from './blobCache';
import {
  classifyAttachmentKind,
  inferMimeTypeFromFileName,
  sanitizeFileName,
} from './chatLogic';

const MAX_DATA_URL_CHARS = 740_000;
const MAX_RAW_NON_IMAGE_BYTES = 520 * 1024; // ~500 KB (base64 fits cleanly inside 1 MB Firestore doc)

export interface UploadProgressInfo {
  uploadedBytes: number;
  totalBytes: number;
  progress: number;
  speedBytesPerSec: number;
}

export interface UploadScopeTarget {
  type: 'server' | 'dm';
  id: string;
  uploaderId: string;
}

export async function uploadProfileImageDataUrl(
  file: File,
  kind: 'avatar' | 'banner',
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Lütfen geçerli bir görsel dosyası seçin.');
  }
  if (kind === 'avatar') {
    return await compressImageToDataUrl(file, 320, 120_000);
  }
  return await compressImageToDataUrl(file, 1080, 180_000);
}

export async function uploadFileInChunks(
  file: File,
  onProgress: (info: UploadProgressInfo) => void,
  signal?: AbortSignal,
  scope?: UploadScopeTarget,
): Promise<Attachment> {
  if (!scope) {
    throw new Error('Dosya yüklemek için aktif bir sohbet seçin.');
  }
  if (signal?.aborted) {
    throw new DOMException('Yükleme iptal edildi', 'AbortError');
  }

  const startedAt = performance.now();
  const safeName = sanitizeFileName(file.name || 'dosya');
  const resolvedMime = inferMimeTypeFromFileName(file.type || 'application/octet-stream', safeName);
  const kind = classifyAttachmentKind(resolvedMime, safeName);

  onProgress({
    uploadedBytes: Math.round(file.size * 0.15),
    totalBytes: file.size,
    progress: 15,
    speedBytesPerSec: file.size,
  });

  let dataUrl: string;
  if (kind === 'image') {
    dataUrl = await compressImageToDataUrl(file, 1280, MAX_DATA_URL_CHARS);
  } else {
    if (file.size > MAX_RAW_NON_IMAGE_BYTES) {
      throw new Error(
        'Sunucusuz Firebase modunda ses, video ve belgeler 500 KB ile sınırlıdır (görseller otomatik sıkıştırılır).',
      );
    }
    dataUrl = await readFileToDataUrl(file);
  }

  if (dataUrl.length > MAX_DATA_URL_CHARS) {
    throw new Error('Dosya boyutu bulut sınırı olan 740 KB değerini aşıyor.');
  }
  if (signal?.aborted) {
    throw new DOMException('Yükleme iptal edildi', 'AbortError');
  }

  onProgress({
    uploadedBytes: Math.round(file.size * 0.65),
    totalBytes: file.size,
    progress: 65,
    speedBytesPerSec: file.size,
  });

  const blobId = `att_${crypto.randomUUID()}`;
  const collectionRoot = scope.type === 'server' ? 'servers' : 'dm_threads';
  const docPath = `${collectionRoot}/${scope.id}/file_blobs/${blobId}`;
  const koraUri = `kora-blob://${scope.type}/${scope.id}/${blobId}`;

  try {
    await setDoc(doc(firestoreDb, collectionRoot, scope.id, 'file_blobs', blobId), {
      id: blobId,
      uploaderId: scope.uploaderId,
      fileName: safeName.slice(0, 180),
      mimeType: resolvedMime.slice(0, 120),
      sizeBytes: Math.min(750_000, dataUrl.length),
      dataUrl,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }

  cacheResolvedBlobUrl(koraUri, dataUrl);

  const elapsedSec = Math.max(0.05, (performance.now() - startedAt) / 1000);
  onProgress({
    uploadedBytes: file.size,
    totalBytes: file.size,
    progress: 100,
    speedBytesPerSec: file.size / elapsedSec,
  });

  return {
    id: blobId,
    messageId: null,
    fileName: safeName,
    mimeType: resolvedMime,
    sizeBytes: file.size,
    kind,
    url: koraUri,
    createdAt: Date.now(),
  };
}
