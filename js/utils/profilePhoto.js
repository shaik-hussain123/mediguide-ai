const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const MAX_PHOTO_BYTES = 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const PHOTO_DATA_URI_RE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function blobToDataUri(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('The photo could not be read.'));
    reader.readAsDataURL(blob);
  });
}

function canvasBlob(canvas, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

export async function readProfilePhoto(file) {
  if (!file) return '';
  if (!ACCEPTED_TYPES.has(file.type)) throw new Error('Choose a JPG, PNG or WEBP photo.');
  if (!file.size || file.size > MAX_SOURCE_BYTES) throw new Error('The photo must be smaller than 10 MB.');

  if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
    const image = await createImageBitmap(file);
    try {
      for (const maxDimension of [512, 384, 256]) {
        const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.86, 0.72, 0.58]) {
          const blob = await canvasBlob(canvas, quality);
          if (blob && blob.size <= MAX_PHOTO_BYTES) return blobToDataUri(blob);
        }
      }
    } finally { image.close?.(); }
    throw new Error('The photo could not be reduced to a suitable size.');
  }

  if (file.size > MAX_PHOTO_BYTES) throw new Error('This browser cannot resize the photo. Choose an image smaller than 1 MB.');
  return blobToDataUri(file);
}

export function avatarMarkup(photo, name, className = 'profile-photo-avatar') {
  const safePhoto = typeof photo === 'string' && photo.length <= 1_400_000 && PHOTO_DATA_URI_RE.test(photo)
    ? photo : '';
  const portraitMatch = typeof photo === 'string'
    ? photo.match(/^(doctor|patient)-sprite:(asha|vikram|meera|arjun|priya|rahul|ananya|suresh)$/)
    : null;
  const portraitId = portraitMatch ? `${portraitMatch[1]}-portrait-${portraitMatch[2]}` : '';
  const initial = escapeHtml(String(name || '?').trim().charAt(0).toUpperCase() || '?');
  const content = safePhoto ? `<img src="${escapeHtml(safePhoto)}" alt="" />`
    : portraitId ? '' : `<span>${initial}</span>`;
  return `<span class="profile-photo-avatar ${portraitId ? escapeHtml(portraitId) : ''} ${escapeHtml(className)}" aria-hidden="true">${content}</span>`;
}
