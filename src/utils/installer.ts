export async function downloadWindowsInstaller(): Promise<void> {
  const res = await fetch('/Kora-Sohbet-Kurulum-1.0.0.exe');
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || contentType.includes('text/html')) {
    throw new Error(`Kurulum dosyası indirilemedi (${res.status}).`);
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = 'Kora-Sohbet-Kurulum-1.0.0.exe';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
}
