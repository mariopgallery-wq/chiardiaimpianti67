// Input validation helpers shared by import, backup and image-upload flows.
// These checks protect the browser from oversized/untrusted local files and imported data.
export const FILE_LIMITS = Object.freeze({
  quoteDocumentBytes: 20 * 1024 * 1024,
  backupBytes: 15 * 1024 * 1024,
  declarationJsonBytes: 5 * 1024 * 1024,
  logoBytes: Math.floor(1.8 * 1024 * 1024),
  signatureBytes: 5 * 1024 * 1024,
  storedImageBytes: 2 * 1024 * 1024,
  imagePixels: 16 * 1000 * 1000,
});

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function assertFileSize(file, maxBytes, label = 'File') {
  if (!file || typeof file.size !== 'number') throw new Error(`${label}: file non valido.`);
  if (file.size <= 0) throw new Error(`${label}: il file è vuoto.`);
  if (file.size > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toLocaleString('it-IT', { maximumFractionDigits: 1 });
    throw new Error(`${label}: dimensione massima consentita ${maxMb} MB.`);
  }
}

export function assertSafeImageFile(file, maxBytes, label = 'Immagine') {
  assertFileSize(file, maxBytes, label);
  if (!ALLOWED_IMAGE_TYPES.has(String(file.type || '').toLowerCase())) {
    throw new Error(`${label}: usa un file PNG, JPG o WebP.`);
  }
}

export function assertSafePlanImageFile(file, maxBytes, label = 'Planimetria') {
  assertFileSize(file, maxBytes, label);
  const type = String(file.type || '').toLowerCase();
  const extension = String(file.name || '').toLowerCase().split('.').pop();
  if (ALLOWED_IMAGE_TYPES.has(type) || ['png', 'jpg', 'jpeg', 'webp', 'heic', 'heif'].includes(extension) || ['image/heic', 'image/heif'].includes(type)) return;
  throw new Error(`${label}: usa un file PNG, JPG, WebP o HEIC/HEIF.`);
}

export function safeImageDataUrl(value, maxBytes = FILE_LIMITS.storedImageBytes) {
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes * 4 / 3) + 128) return '';
  const match = value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/i);
  if (!match) return '';
  const payload = match[2];
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  const decodedBytes = Math.floor(payload.length * 3 / 4) - padding;
  if (decodedBytes <= 0 || decodedBytes > maxBytes) return '';
  return value;
}

export function assertImageDimensions(width, height, maxPixels = FILE_LIMITS.imagePixels, label = 'Immagine') {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1 || width * height > maxPixels) {
    throw new Error(`${label}: risoluzione eccessiva o immagine non valida.`);
  }
}
