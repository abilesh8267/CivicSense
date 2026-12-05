const API_BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return API_BASE ? `${API_BASE}${path.startsWith('/') ? path : `/${path}`}` : path;
}

export function resolveAssetUrl(url: string): string {
  if (!url) return url;
  if (url.startsWith('/uploads/') && API_BASE) {
    return `${API_BASE}${url}`;
  }
  return url;
}

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const response = await fetch(resolveApiUrl(path), {
    ...options,
    headers,
  });

  const text = await response.text();
  let data: unknown = {};
  let jsonParseFailed = false;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    jsonParseFailed = true;
    data = { error: 'Unexpected response format from server.' };
  }

  if (!response.ok || jsonParseFailed) {
    const msg =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${response.status})`;
    const err = new Error(msg) as Error & { status?: number; code?: string };
    err.status = response.status;
    err.code = (data as { status?: string }).status;
    throw err;
  }

  return data as T;
}

export interface PreparedUploadImage {
  dataUrl: string;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  uploadBlob: Blob;
  filename: string;
}

function isSupportedImageFile(file: File): { valid: boolean; inferredMime: string; ext: string } {
  const mime = (file.type || '').toLowerCase().trim();
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return { valid: true, inferredMime: 'image/jpeg', ext: 'jpg' };
  }
  if (mime === 'image/png') {
    return { valid: true, inferredMime: 'image/png', ext: 'png' };
  }
  if (mime === 'image/webp') {
    return { valid: true, inferredMime: 'image/webp', ext: 'webp' };
  }
  // Android/mobile file managers sometimes supply an empty MIME type
  if (!mime || mime === 'application/octet-stream') {
    const lowerName = (file.name || '').toLowerCase();
    if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) {
      return { valid: true, inferredMime: 'image/jpeg', ext: 'jpg' };
    }
    if (lowerName.endsWith('.png')) {
      return { valid: true, inferredMime: 'image/png', ext: 'png' };
    }
    if (lowerName.endsWith('.webp')) {
      return { valid: true, inferredMime: 'image/webp', ext: 'webp' };
    }
  }
  return { valid: false, inferredMime: '', ext: '' };
}

function dataUrlToBlob(dataUrl: string, fallbackMime: string): { blob: Blob; base64: string } {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Could not prepare image for upload.');
  }
  const base64 = dataUrl.slice(commaIdx + 1);
  if (!base64) {
    throw new Error('Compressed image was empty.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = /^data:(image\/(?:jpeg|png|webp));base64$/i.exec(header);
  const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : fallbackMime;

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { blob: new Blob([bytes], { type: mimeType }), base64 };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1280,
  quality = 0.82
): Promise<PreparedUploadImage> {
  const check = isSupportedImageFile(file);
  if (!check.valid) {
    throw new Error('Invalid image format. Please choose a JPG, JPEG, PNG, or WebP photograph.');
  }
  if (file.size === 0) {
    throw new Error('The selected photo file appears to be empty. Please choose another image.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Original photo exceeds the 20 MB selection limit. Please choose a smaller image.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Browser could not decode the selected image.'));
      el.src = objectUrl;
    });

    const attempts: Array<{ dim: number; q: number }> = [
      { dim: maxDimension, q: quality },
      { dim: 1024, q: 0.68 },
      { dim: 800, q: 0.55 },
    ];

    for (const attempt of attempts) {
      let { width, height } = img;
      if (width > attempt.dim || height > attempt.dim) {
        if (width >= height) {
          height = Math.round((height * attempt.dim) / width);
          width = attempt.dim;
        } else {
          width = Math.round((width * attempt.dim) / height);
          height = attempt.dim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Image processing is unavailable in this browser.');
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const outputMime = check.inferredMime === 'image/webp' ? 'image/webp' : 'image/jpeg';
      let dataUrl = canvas.toDataURL(outputMime, attempt.q);
      if (!dataUrl.startsWith('data:image/')) {
        dataUrl = canvas.toDataURL('image/jpeg', attempt.q);
      }
      const { blob, base64 } = dataUrlToBlob(dataUrl, 'image/jpeg');
      if (blob.size <= 3.2 * 1024 * 1024) {
        const finalMime = blob.type || 'image/jpeg';
        const finalExt = finalMime === 'image/webp' ? 'webp' : 'jpg';
        return {
          dataUrl,
          base64,
          mimeType: finalMime,
          width: canvas.width,
          height: canvas.height,
          uploadBlob: blob,
          filename: `issue-photo.${finalExt}`,
        };
      }
    }

    throw new Error('Photo remains larger than 4 MB after compression. Please select a smaller image.');
  } catch (err) {
    // Fallback for WebViews / low-memory mobile devices if original file already fits within 4 MB
    if (file.size <= 4 * 1024 * 1024) {
      const fallbackDataUrl = await readFileAsDataUrl(file);
      const commaIdx = fallbackDataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? fallbackDataUrl.slice(commaIdx + 1) : '';
      return {
        dataUrl: fallbackDataUrl,
        base64,
        mimeType: check.inferredMime,
        width: 0,
        height: 0,
        uploadBlob: file,
        filename: file.name || `issue-photo.${check.ext}`,
      };
    }
    throw err instanceof Error
      ? err
      : new Error('Unable to process the selected image. Please choose a JPG, PNG, or WebP photo under 4 MB.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function uploadImageWithProgress(
  input: string | { uploadBlob: Blob; filename?: string },
  onProgress: (percent: number) => void
): Promise<{ imageUrl: string; sizeBytes: number; mimeType?: string }> {
  return new Promise((resolve, reject) => {
    let blob: Blob;
    let filename = 'issue-photo.jpg';

    if (typeof input === 'string') {
      const commaIdx = input.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Invalid image payload.'));
        return;
      }
      const header = input.slice(0, commaIdx);
      const mimeMatch = /^data:(image\/(?:jpeg|png|webp));base64$/i.exec(header);
      const mimeType = mimeMatch ? mimeMatch[1].toLowerCase() : 'image/jpeg';
      const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
      filename = `issue-photo.${ext}`;
      try {
        blob = dataUrlToBlob(input, mimeType).blob;
      } catch {
        reject(new Error('Could not prepare image for upload.'));
        return;
      }
    } else {
      blob = input.uploadBlob;
      filename = input.filename || 'issue-photo.jpg';
    }

    if (blob.size > 4 * 1024 * 1024) {
      reject(new Error('Image exceeds the 4 MB upload limit. Please select a smaller photo.'));
      return;
    }

    const formData = new FormData();
    formData.append('image', blob, filename);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', resolveApiUrl('/api/uploads/image'), true);
    xhr.timeout = 60000;
    if (inMemoryToken) {
      xhr.setRequestHeader('Authorization', `Bearer ${inMemoryToken}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(95, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      let parsed: { imageUrl?: string; sizeBytes?: number; mimeType?: string; error?: string } = {};
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        parsed = {};
      }

      if (xhr.status >= 200 && xhr.status < 300 && parsed.imageUrl) {
        onProgress(100);
        resolve({
          imageUrl: parsed.imageUrl,
          sizeBytes: parsed.sizeBytes ?? blob.size,
          mimeType: parsed.mimeType,
        });
        return;
      }

      if (parsed.error) {
        reject(new Error(parsed.error));
        return;
      }

      if (xhr.status === 404) {
        reject(new Error('Upload endpoint is unavailable (404). Please refresh the page and retry.'));
      } else if (xhr.status === 401 || xhr.status === 403) {
        reject(new Error('Upload authentication or permission failed. Please sign in again and retry.'));
      } else if (xhr.status === 413) {
        reject(new Error('Image exceeds the 4 MB maximum upload size limit.'));
      } else if (xhr.status === 429) {
        reject(new Error('Too many upload attempts. Please wait a moment and try again.'));
      } else if (xhr.status >= 500) {
        reject(new Error('Server or cloud storage error while saving the photo. Please try again.'));
      } else {
        reject(new Error(`Photo upload could not be completed (status ${xhr.status}). Please try again.`));
      }
    };

    xhr.ontimeout = () =>
      reject(new Error('Upload timed out on a slow connection. Please tap Retry Upload or choose a smaller photo.'));
    xhr.onerror = () =>
      reject(new Error('Network connection failed while uploading the photo. Check your internet connection and retry.'));
    xhr.send(formData);
  });
}
