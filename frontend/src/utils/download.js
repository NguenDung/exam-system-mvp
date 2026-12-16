const PREVIEW_MIME_MAP = {
  '.pdf': { kind: 'pdf', mime: 'application/pdf', label: 'PDF' },
  '.png': { kind: 'image', mime: 'image/png', label: 'PNG' },
  '.jpg': { kind: 'image', mime: 'image/jpeg', label: 'JPG' },
  '.jpeg': { kind: 'image', mime: 'image/jpeg', label: 'JPEG' },
  '.webp': { kind: 'image', mime: 'image/webp', label: 'WEBP' },
  '.gif': { kind: 'image', mime: 'image/gif', label: 'GIF' },
  '.txt': { kind: 'text', mime: 'text/plain;charset=utf-8', label: 'TXT' },
  '.md': { kind: 'text', mime: 'text/markdown;charset=utf-8', label: 'MD' },
  '.csv': { kind: 'text', mime: 'text/csv;charset=utf-8', label: 'CSV' },
};

export function getDocumentPreviewMeta(fileName) {
  const clean = String(fileName || '').trim().toLowerCase();
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx < 0) return null;
  const ext = clean.slice(dotIdx);
  return PREVIEW_MIME_MAP[ext] || null;
}

export function downloadBlob(blobData, filename, mimeType) {
  const blob = blobData instanceof Blob ? blobData : new Blob([blobData], mimeType ? { type: mimeType } : undefined);
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export async function extractBlobError(err, fallbackMessage) {
  let message = fallbackMessage;
  if (err?.response?.data instanceof Blob) {
    try {
      const parsed = JSON.parse(await err.response.data.text());
      if (parsed?.error) message = parsed.error;
    } catch {
      // Ignore unparseable blob bodies and use fallback.
    }
  } else if (err?.response?.data?.error) {
    message = err.response.data.error;
  }
  return message;
}
