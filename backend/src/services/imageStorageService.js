import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const SUPPORTED_SIGNATURES = [
  {
    mimeType: 'image/jpeg',
    extension: '.jpg',
    matches: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  {
    mimeType: 'image/png',
    extension: '.png',
    matches: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a,
  },
  {
    mimeType: 'image/webp',
    extension: '.webp',
    matches: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
];

export function verifyImageBuffer(buffer, originalName = 'upload') {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(
      `Uploaded image '${originalName}' is empty`,
      400,
      'EMPTY_IMAGE_FILE'
    );
  }

  if (buffer.length > env.uploadMaxFileSizeBytes) {
    throw new AppError(
      `Uploaded image '${originalName}' exceeds the maximum allowed size`,
      413,
      'FILE_TOO_LARGE'
    );
  }

  const detected = SUPPORTED_SIGNATURES.find((sig) => sig.matches(buffer));
  if (!detected) {
    throw new AppError(
      `Unsupported or invalid image file '${originalName}'. Allowed formats: JPEG, PNG, WebP (verified by binary header).`,
      400,
      'UNSUPPORTED_IMAGE_TYPE'
    );
  }

  return {
    mimeType: detected.mimeType,
    extension: detected.extension,
  };
}

/**
 * Replaceable storage provider abstraction for private industrial component imagery.
 * Can be swapped for S3/GCS private object storage without changing controllers or models.
 */
export class LocalPrivateImageStorage {
  constructor(baseDirGetter = () => env.uploadStorageDir) {
    this._getBaseDir = baseDirGetter;
  }

  _resolveSafePath(storageKey) {
    const baseDir = path.resolve(this._getBaseDir());
    const targetPath = path.resolve(baseDir, storageKey);
    const relative = path.relative(baseDir, targetPath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new AppError('Invalid image storage key', 400, 'INVALID_STORAGE_KEY');
    }
    return targetPath;
  }

  async saveImage({ organizationId, file, uploadedBy, purpose = 'component' }) {
    const { mimeType, extension } = verifyImageBuffer(file.buffer, file.originalname);
    const imageId = crypto.randomUUID();
    const storedFilename = `${imageId}${extension}`;
    const orgFolder = String(organizationId).replace(/[^a-fA-F0-9]/g, '');
    if (!orgFolder) {
      throw new AppError('Invalid organization scope for image upload', 400, 'INVALID_ORG_SCOPE');
    }

    const storageKey = `${orgFolder}/${storedFilename}`;
    const fullPath = this._resolveSafePath(storageKey);

    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, file.buffer, { flag: 'wx' });

    return {
      imageId,
      originalName: path.basename(file.originalname || storedFilename).slice(0, 200),
      storedFilename,
      storageKey,
      mimeType,
      sizeBytes: file.buffer.length,
      purpose,
      uploadedBy,
      uploadedAt: new Date(),
    };
  }

  async readImage(storageKey) {
    const fullPath = this._resolveSafePath(storageKey);
    try {
      return await fs.readFile(fullPath);
    } catch (err) {
      if (err?.code === 'ENOENT') {
        throw new AppError('Stored image file not found', 404, 'IMAGE_NOT_FOUND');
      }
      throw err;
    }
  }

  async deleteImage(storageKey) {
    try {
      const fullPath = this._resolveSafePath(storageKey);
      await fs.unlink(fullPath);
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        console.warn('Failed to clean up image file:', err?.message);
      }
    }
  }
}

export const imageStorage = new LocalPrivateImageStorage();

export async function storeUploadedImages({
  files = [],
  organizationId,
  uploadedBy,
  purposes = [],
}) {
  if (!files.length) return [];

  if (files.length > env.uploadMaxFiles) {
    throw new AppError(
      `Maximum ${env.uploadMaxFiles} images may be uploaded per request`,
      400,
      'TOO_MANY_IMAGES'
    );
  }

  const stored = [];
  try {
    for (let i = 0; i < files.length; i += 1) {
      const purpose = purposes[i] || 'component';
      const meta = await imageStorage.saveImage({
        organizationId,
        file: files[i],
        uploadedBy,
        purpose,
      });
      stored.push(meta);
    }
    return stored;
  } catch (error) {
    await cleanupStoredImages(stored.map((s) => s.storageKey));
    throw error;
  }
}

export async function cleanupStoredImages(storageKeys = []) {
  await Promise.all(storageKeys.map((key) => imageStorage.deleteImage(key)));
}
