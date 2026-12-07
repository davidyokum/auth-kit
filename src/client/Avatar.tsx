'use client';

import type { CSSProperties, ReactNode } from 'react';
import { useState } from 'react';
import { computePersonInitials } from '../shared/admin-types.js';
import { PROFILE } from './copy.js';

export const AVATAR_CROP_SIZE_PX = 160;
const MAX_SOURCE_FILE_BYTES = 12 * 1024 * 1024;

/**
 * Crops an uploaded image file to a centered 160×160 square on an HTML5 `<canvas>` and re-encodes
 * it as compact WebP (with JPEG fallback), stripping EXIF metadata and staying within 48 KB.
 */
export async function cropImageFileToAvatarDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error(PROFILE.avatarBadType);
  }
  if (file.size > MAX_SOURCE_FILE_BYTES) {
    throw new Error(PROFILE.avatarTooLarge);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(PROFILE.avatarDecodeError));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error(PROFILE.avatarInvalidDimensions);
    }

    const side = Math.min(srcW, srcH);
    const sx = Math.round((srcW - side) / 2);
    const sy = srcH > srcW ? Math.round((srcH - side) * 0.28) : Math.round((srcH - side) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_CROP_SIZE_PX;
    canvas.height = AVATAR_CROP_SIZE_PX;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(PROFILE.avatarCanvasUnavailable);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, AVATAR_CROP_SIZE_PX, AVATAR_CROP_SIZE_PX);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_CROP_SIZE_PX, AVATAR_CROP_SIZE_PX);

    for (const quality of [0.84, 0.72, 0.58]) {
      const webp = canvas.toDataURL('image/webp', quality);
      if (webp.startsWith('data:image/webp;base64,') && webp.length <= 62_000) return webp;
      const jpeg = canvas.toDataURL('image/jpeg', quality);
      if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length <= 62_000) return jpeg;
    }

    const compactJpeg = canvas.toDataURL('image/jpeg', 0.45);
    if (compactJpeg.length > 65_000) {
      throw new Error(PROFILE.avatarCropTooLarge);
    }
    return compactJpeg;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface PersonAvatarProps {
  readonly nameOrEmail: string;
  readonly avatarUrl?: string | null;
  readonly sizePx?: number;
  readonly variant?: 'light' | 'dark';
  readonly className?: string;
}

/** Circular headshot avatar with deterministic initials fallback and fixed intrinsic geometry. */
export function PersonAvatar({
  nameOrEmail,
  avatarUrl,
  sizePx = 28,
  variant = 'light',
  className,
}: PersonAvatarProps): ReactNode {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const initials = computePersonInitials(nameOrEmail);
  const activeSrc = avatarUrl && avatarUrl !== failedSrc ? avatarUrl : null;
  const fontSize = Math.max(9.5, Math.round(sizePx * 0.42 * 10) / 10);

  const rootStyle: CSSProperties = {
    inlineSize: `${sizePx}px`,
    blockSize: `${sizePx}px`,
    minInlineSize: `${sizePx}px`,
    minBlockSize: `${sizePx}px`,
    borderRadius: '999px',
    overflow: 'hidden',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    verticalAlign: 'middle',
    flexShrink: 0,
    fontSize: `${fontSize}px`,
    fontWeight: 700,
    letterSpacing: '0.02em',
    lineHeight: 1,
    userSelect: 'none',
    backgroundColor: variant === 'dark' ? 'rgba(255, 255, 255, 0.16)' : '#e2e8f0',
    color: variant === 'dark' ? '#ffffff' : '#0f172a',
    border: variant === 'dark' ? '1px solid rgba(255, 255, 255, 0.28)' : '1px solid #cbd5e1',
  };

  return (
    <span
      className={className ? `ak-avatar ${className}` : 'ak-avatar'}
      data-variant={variant}
      style={rootStyle}
      aria-hidden="true"
    >
      {activeSrc ? (
        <img
          src={activeSrc}
          alt=""
          width={sizePx}
          height={sizePx}
          onError={() => setFailedSrc(activeSrc)}
          style={{ inlineSize: '100%', blockSize: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <span>{initials}</span>
      )}
    </span>
  );
}
