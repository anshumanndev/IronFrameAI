import fs from 'fs/promises';
import { createReadStream, existsSync, statSync } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { env } from '../config/env.js';

export const ALLOWED_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
  'image/jpeg',
  'image/png',
  'image/webp',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/aac',
  'audio/ogg',
  'text/plain',
  'text/vtt',
  'application/x-subrip',
]);

export function inferAssetType(mimeType: string, filename: string): string {
  const lower = filename.toLowerCase();
  if (mimeType.startsWith('video/')) return 'VIDEO_FOOTAGE';
  if (mimeType.startsWith('image/')) return 'IMAGE';
  if (mimeType.startsWith('audio/')) return 'AUDIO';
  if (lower.endsWith('.srt') || lower.endsWith('.vtt') || mimeType.includes('subrip')) {
    return 'SUBTITLE';
  }
  return 'SCRIPT';
}

export function sanitizeExtension(filename: string): string {
  const ext = path.extname(filename).toLowerCase().replace(/[^a-z0-9.]/g, '');
  return ext.slice(0, 12) || '.bin';
}

export async function ensureStorageDir(): Promise<void> {
  await fs.mkdir(env.STORAGE_ROOT, { recursive: true });
}

export function resolveStoragePath(storageKey: string): string {
  // Prevent path traversal
  const cleaned = storageKey.replace(/^[/\\]+/, '');
  const resolved = path.resolve(env.STORAGE_ROOT, cleaned);
  const rootResolved = path.resolve(env.STORAGE_ROOT);
  if (!resolved.startsWith(rootResolved + path.sep) && resolved !== rootResolved) {
    throw new Error('Invalid storage key path');
  }
  return resolved;
}

export async function saveBufferToPrivateStorage(
  workspaceId: string,
  subdir: 'uploads' | 'exports' | 'thumbnails',
  filename: string,
  buffer: Buffer,
): Promise<{ storageKey: string; absPath: string; sha256: string }> {
  const ext = sanitizeExtension(filename);
  const id = crypto.randomUUID();
  const storageKey = path.posix.join(workspaceId, subdir, `${id}${ext}`);
  const absPath = resolveStoragePath(storageKey);
  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, buffer);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return { storageKey, absPath, sha256 };
}

export async function moveTempFileToPrivateStorage(
  workspaceId: string,
  subdir: 'uploads' | 'exports' | 'thumbnails',
  originalFilename: string,
  tempPath: string,
): Promise<{ storageKey: string; absPath: string; sha256: string; sizeBytes: number }> {
  const ext = sanitizeExtension(originalFilename);
  const id = crypto.randomUUID();
  const storageKey = path.posix.join(workspaceId, subdir, `${id}${ext}`);
  const absPath = resolveStoragePath(storageKey);
  await fs.mkdir(path.dirname(absPath), { recursive: true });

  const data = await fs.readFile(tempPath);
  await fs.writeFile(absPath, data);
  await fs.unlink(tempPath).catch(() => {});

  const sha256 = crypto.createHash('sha256').update(data).digest('hex');
  return { storageKey, absPath, sha256, sizeBytes: data.length };
}

export async function deleteStoredFile(storageKey: string | null | undefined): Promise<void> {
  if (!storageKey) return;
  try {
    const absPath = resolveStoragePath(storageKey);
    if (existsSync(absPath)) {
      await fs.unlink(absPath);
    }
  } catch (err) {
    console.warn('[storage] Could not delete file:', err);
  }
}

export function getStoredFileInfo(storageKey: string): { absPath: string; size: number } | null {
  try {
    const absPath = resolveStoragePath(storageKey);
    if (!existsSync(absPath)) return null;
    const stats = statSync(absPath);
    return { absPath, size: stats.size };
  } catch {
    return null;
  }
}

export function createFileStream(absPath: string, start?: number, end?: number) {
  return createReadStream(absPath, start !== undefined && end !== undefined ? { start, end } : undefined);
}
