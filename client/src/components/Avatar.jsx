import { useState } from 'react';
import { ApiError } from '../api.js';

export const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// A profile picture, or the person's initials when they have none. It keeps the size of the .avatar circle it sits in.
export default function Avatar({ name, src, className = '' }) {
  const [broken, setBroken] = useState('');
  const show = src && broken !== src;
  return (
    <span className={`avatar${show ? ' has-img' : ''}${className ? ` ${className}` : ''}`} aria-hidden="true">
      {show ? <img src={src} alt="" loading="lazy" onError={() => setBroken(src)} /> : initials(name)}
    </span>
  );
}

// Crops the middle square of a photo and shrinks it to a 256 px JPG. This also removes hidden data such as the location.
export async function squarePicture(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ApiError('We could not read that picture. Try a JPG or PNG.', 0);
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 256, 256);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.86));
  if (!blob) throw new ApiError('We could not prepare that picture. Try another one.', 0);
  return blob;
}
