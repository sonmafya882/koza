export { useResolvedFileUrl } from './blobCache';

export function getFileAccessUrl(baseUrl: string, _download = false): string {
  return baseUrl || '';
}
