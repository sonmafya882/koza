import { useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore';
import { firestoreDb, handleFirestoreError, OperationType } from '../firebase';
import { joinChunkStrings, parseKoraBlobUri } from './chatLogic';

const blobUrlCache = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<string>>();

export function cacheResolvedBlobUrl(koraUri: string, resolvedUrl: string): void {
  blobUrlCache.set(koraUri, resolvedUrl);
}

async function dataUrlToOptimizedSrc(dataUrl: string): Promise<string> {
  if (!dataUrl || dataUrl.length <= 120_000) return dataUrl;
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return dataUrl;
  }
}

export async function resolveKoraBlobUrl(rawUrl: string): Promise<string> {
  if (!rawUrl.startsWith('kora-blob://')) return rawUrl;
  const cached = blobUrlCache.get(rawUrl);
  if (cached) return cached;

  const pending = inFlightRequests.get(rawUrl);
  if (pending) return pending;

  const parsed = parseKoraBlobUri(rawUrl);
  if (!parsed) return rawUrl;

  const collectionRoot = parsed.scopeType === 'server' ? 'servers' : 'dm_threads';
  const docPath = `${collectionRoot}/${parsed.scopeId}/file_blobs/${parsed.blobId}`;

  const promise = (async () => {
    try {
      const snap = await getDoc(
        doc(firestoreDb, collectionRoot, parsed.scopeId, 'file_blobs', parsed.blobId),
      );
      if (!snap.exists()) return '';
      const docData = snap.data();
      let fullDataUrl = typeof docData?.dataUrl === 'string' ? docData.dataUrl : '';
      const chunkCount = typeof docData?.chunkCount === 'number' ? docData.chunkCount : 0;

      if (!fullDataUrl && chunkCount > 0) {
        const chunksSnap = await getDocs(
          query(
            collection(
              firestoreDb,
              collectionRoot,
              parsed.scopeId,
              'file_blobs',
              parsed.blobId,
              'chunks',
            ),
            orderBy('chunkIndex', 'asc'),
          ),
        );
        const parts = chunksSnap.docs.map((c) => {
          const cd = c.data();
          return {
            chunkIndex: typeof cd.chunkIndex === 'number' ? cd.chunkIndex : 0,
            data: typeof cd.data === 'string' ? cd.data : '',
          };
        });
        fullDataUrl = joinChunkStrings(parts);
      }

      if (!fullDataUrl) return '';
      const resolvedSrc = await dataUrlToOptimizedSrc(fullDataUrl);
      if (resolvedSrc) {
        blobUrlCache.set(rawUrl, resolvedSrc);
      }
      return resolvedSrc;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, docPath);
    } finally {
      inFlightRequests.delete(rawUrl);
    }
  })();

  inFlightRequests.set(rawUrl, promise);
  return promise;
}

export function useResolvedFileUrl(rawUrl: string | null | undefined): string {
  const normalizedUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const [resolved, setResolved] = useState<string>(() => {
    if (!normalizedUrl) return '';
    if (!normalizedUrl.startsWith('kora-blob://')) return normalizedUrl;
    return blobUrlCache.get(normalizedUrl) ?? '';
  });

  useEffect(() => {
    if (!normalizedUrl) {
      setResolved('');
      return;
    }
    if (!normalizedUrl.startsWith('kora-blob://')) {
      setResolved(normalizedUrl);
      return;
    }
    const cached = blobUrlCache.get(normalizedUrl);
    if (cached) {
      setResolved(cached);
      return;
    }

    let cancelled = false;
    resolveKoraBlobUrl(normalizedUrl)
      .then((url) => {
        if (!cancelled) setResolved(url);
      })
      .catch(() => {
        if (!cancelled) setResolved('');
      });

    return () => {
      cancelled = true;
    };
  }, [normalizedUrl]);

  return resolved;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Dosya okunamadı.'));
    };
    reader.onerror = () => reject(new Error('Dosya okunurken hata oluştu.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Görsel işlenemedi.'));
    img.src = src;
  });
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension: number,
  maxDataUrlLength: number,
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
    let width = Math.max(1, Math.round(img.width * scale));
    let height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return await readBlobAsDataUrl(file);
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      const quality = Math.max(0.45, 0.86 - attempt * 0.1);
      const webpUrl = canvas.toDataURL('image/webp', quality);
      if (webpUrl.startsWith('data:image/webp') && webpUrl.length <= maxDataUrlLength) {
        return webpUrl;
      }
      const jpegUrl = canvas.toDataURL('image/jpeg', quality);
      if (jpegUrl.length <= maxDataUrlLength) {
        return jpegUrl;
      }

      width = Math.max(160, Math.round(width * 0.78));
      height = Math.max(160, Math.round(height * 0.78));
    }

    return canvas.toDataURL('image/jpeg', 0.45).slice(0, maxDataUrlLength);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function readFileToDataUrl(file: File): Promise<string> {
  return await readBlobAsDataUrl(file);
}
