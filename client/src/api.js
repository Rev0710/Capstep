// Talks to the Capstep API. Every error becomes a clear sentence for the user.
export class ApiError extends Error {
  constructor(message, status, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

async function request(method, path, body) {
  const file = body instanceof Blob;
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'X-Capstep': '1', ...(body ? { 'Content-Type': file ? body.type : 'application/json' } : {}) },
      body: file ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('We cannot reach Capstep. Check your internet connection and try again.', 0);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(data.error || 'Capstep is not answering right now. Please try again in a minute.', res.status, data.fields);
  }
  return res;
}
const json = async (...args) => (await request(...args)).json();

export const api = {
  get: (path) => json('GET', path),
  post: (path, body = {}) => json('POST', path, body),
  patch: (path, body) => json('PATCH', path, body),
  put: (path, body) => json('PUT', path, body),
  del: (path) => json('DELETE', path),
};

export async function download(path, name, type) {
  const blob = await (await request('GET', path)).blob();
  const file = new File([blob], name, { type });
  // An installed phone app has no download folder, so open the share menu there.
  if (matchMedia('(display-mode: standalone) and (pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Makes a picture smaller before the upload, and removes hidden data such as its location.
export async function shrinkImage(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ApiError('We could not read that picture. Try a JPG or PNG.', 0);
  }
  for (const [max, quality] of [[1400, 0.8], [1100, 0.7], [800, 0.6]]) {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', quality));
    if (blob && blob.size < 650_000) return blob;
  }
  throw new ApiError('That picture is too large. Try a smaller one.', 0);
}

export const today = () => new Date().toLocaleDateString('en-CA');
// An assigned task is late when it is still open after its due date, or was finished after it.
export function due(t) {
  if (!t.dueDate) return null;
  const finished = t.status === 'done' && t.completedAt ? new Date(t.completedAt).toLocaleDateString('en-CA') : '';
  const late = finished ? finished > t.dueDate : today() > t.dueDate;
  const days = Math.round((new Date(`${t.dueDate}T00:00:00`) - new Date(`${today()}T00:00:00`)) / 864e5);
  return { late, days, finished: !!finished };
}
export const niceDate = (d) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '');
