import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { firestoreDb, handleFirestoreError, OperationType } from '../firebase';
import type { Attachment } from '../types/chat';
import {
  cacheResolvedBlobUrl,
  compressImageToDataUrl,
  readFileToDataUrl,
} from './blobCache';
import {
  BLOB_CHUNK_CHAR_SIZE,
  classifyAttachmentKind,
  formatFileSize,
  inferMimeTypeFromFileName,
  INLINE_BLOB_MAX_CHARS,
  MAX_CHUNKED_UPLOAD_BYTES,
  sanitizeFileName,
  splitStringIntoChunks,
} from './chatLogic';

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
  if (file.size > MAX_CHUNKED_UPLOAD_BYTES) {
    throw new Error(
      `Dosya boyutu çok büyük (${formatFileSize(file.size)}). Maksimum bulut yükleme sınırı ${formatFileSize(MAX_CHUNKED_UPLOAD_BYTES)} değeridir.`,
    );
  }

  const startedAt = performance.now();
  const safeName = sanitizeFileName(file.name || 'dosya');
  const resolvedMime = inferMimeTypeFromFileName(file.type || 'application/octet-stream', safeName);
  const kind = classifyAttachmentKind(resolvedMime, safeName);
  const isAnimatedGif =
    resolvedMime.toLowerCase() === 'image/gif' || safeName.toLowerCase().endsWith('.gif');

  onProgress({
    uploadedBytes: Math.round(file.size * 0.08),
    totalBytes: file.size,
    progress: 8,
    speedBytesPerSec: file.size,
  });

  let dataUrl: string;
  if (kind === 'image' && !isAnimatedGif && file.size <= 2_500_000) {
    dataUrl = await compressImageToDataUrl(file, 1440, INLINE_BLOB_MAX_CHARS);
  } else {
    dataUrl = await readFileToDataUrl(file);
  }

  if (signal?.aborted) {
    throw new DOMException('Yükleme iptal edildi', 'AbortError');
  }

  const blobId = `att_${crypto.randomUUID()}`;
  const collectionRoot = scope.type === 'server' ? 'servers' : 'dm_threads';
  const docPath = `${collectionRoot}/${scope.id}/file_blobs/${blobId}`;
  const koraUri = `kora-blob://${scope.type}/${scope.id}/${blobId}`;

  if (dataUrl.length <= INLINE_BLOB_MAX_CHARS) {
    onProgress({
      uploadedBytes: Math.round(file.size * 0.65),
      totalBytes: file.size,
      progress: 65,
      speedBytesPerSec: file.size,
    });
    try {
      await setDoc(doc(firestoreDb, collectionRoot, scope.id, 'file_blobs', blobId), {
        id: blobId,
        uploaderId: scope.uploaderId,
        fileName: safeName.slice(0, 180),
        mimeType: resolvedMime.slice(0, 120),
        sizeBytes: file.size,
        totalSizeBytes: file.size,
        chunkCount: 0,
        dataUrl,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }
    cacheResolvedBlobUrl(koraUri, dataUrl);
  } else {
    const chunks = splitStringIntoChunks(dataUrl, BLOB_CHUNK_CHAR_SIZE);
    const totalChunks = chunks.length;
    const CONCURRENCY = 4;

    for (let i = 0; i < totalChunks; i += CONCURRENCY) {
      if (signal?.aborted) {
        throw new DOMException('Yükleme iptal edildi', 'AbortError');
      }
      const slice = chunks.slice(i, i + CONCURRENCY);
      await Promise.all(
        slice.map(async (chunkData, offset) => {
          const chunkIndex = i + offset;
          const chunkId = `chk_${String(chunkIndex).padStart(4, '0')}`;
          const chunkPath = `${docPath}/chunks/${chunkId}`;
          try {
            await setDoc(
              doc(firestoreDb, collectionRoot, scope.id, 'file_blobs', blobId, 'chunks', chunkId),
              {
                id: chunkId,
                blobId,
                uploaderId: scope.uploaderId,
                chunkIndex,
                data: chunkData,
                createdAt: serverTimestamp(),
              },
            );
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, chunkPath);
          }
        }),
      );

      const completed = Math.min(totalChunks, i + slice.length);
      const ratio = completed / totalChunks;
      const progress = Math.min(92, Math.max(15, Math.round(15 + ratio * 77)));
      const elapsed = Math.max(0.05, (performance.now() - startedAt) / 1000);
      const uploadedBytes = Math.round(file.size * ratio);
      onProgress({
        uploadedBytes,
        totalBytes: file.size,
        progress,
        speedBytesPerSec: uploadedBytes / elapsed,
      });
    }

    if (signal?.aborted) {
      throw new DOMException('Yükleme iptal edildi', 'AbortError');
    }

    try {
      await setDoc(doc(firestoreDb, collectionRoot, scope.id, 'file_blobs', blobId), {
        id: blobId,
        uploaderId: scope.uploaderId,
        fileName: safeName.slice(0, 180),
        mimeType: resolvedMime.slice(0, 120),
        sizeBytes: file.size,
        totalSizeBytes: file.size,
        chunkCount: totalChunks,
        dataUrl: '',
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, docPath);
    }

    cacheResolvedBlobUrl(koraUri, URL.createObjectURL(file));
  }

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

