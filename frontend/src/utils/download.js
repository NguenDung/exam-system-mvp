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
