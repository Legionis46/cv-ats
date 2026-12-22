import crypto from 'crypto';
import fs from 'fs';
import { mkdir, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { getStorageBaseDir } from '@/lib/db';
import { getFileExtension, getMimeTypeForExtension } from '@/lib/parser';

export async function saveUploadedFile(
  buffer: Buffer,
  originalName: string,
  mimeType: string
): Promise<string> {
  const ext = getFileExtension(originalName) || '.pdf';
  const safeExt = ['.pdf', '.docx', '.doc', '.txt'].includes(ext) ? ext : '.pdf';
  const uniqueFileName = `${crypto.randomUUID()}${safeExt}`;

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const { put } = await import('@vercel/blob');
      const blob = await put(`cvs/${uniqueFileName}`, buffer, {
        access: 'public',
        contentType: mimeType || getMimeTypeForExtension(safeExt),
      });
      return blob.url;
    } catch (blobErr) {
      console.warn('Vercel Blob upload failed, falling back to local disk:', blobErr);
    }
  }

  try {
    const uploadsDir = path.join(getStorageBaseDir(), 'uploads');
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(path.join(uploadsDir, uniqueFileName), buffer);
  } catch (fsErr) {
    console.warn('Local file save failed (non-critical):', fsErr);
  }

  return uniqueFileName;
}

function resolveSafeLocalPath(baseDir: string, storedName: string): string | null {
  const safeName = path.basename(storedName);
  if (!safeName || safeName === '.' || safeName === '..') return null;
  const uploadsDir = path.resolve(baseDir, 'uploads');
  const fullPath = path.resolve(uploadsDir, safeName);
  if (!fullPath.startsWith(uploadsDir + path.sep)) return null;
  return fullPath;
}

export function readStoredLocalFile(storedFilePath: string): Buffer | null {
  const candidateDirs = Array.from(new Set([getStorageBaseDir(), process.cwd()]));
  for (const dir of candidateDirs) {
    const resolved = resolveSafeLocalPath(dir, storedFilePath);
    if (resolved && fs.existsSync(resolved)) {
      return fs.readFileSync(resolved);
    }
  }
  return null;
}

export async function deleteStoredFile(storedFilePath: string | null | undefined): Promise<void> {
  if (!storedFilePath) return;

  if (storedFilePath.startsWith('http://') || storedFilePath.startsWith('https://')) {
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        const { del } = await import('@vercel/blob');
        await del(storedFilePath);
      } catch (err) {
        console.warn('Vercel Blob delete failed (non-critical):', err);
      }
    }
    return;
  }

  const candidateDirs = Array.from(new Set([getStorageBaseDir(), process.cwd()]));
  for (const dir of candidateDirs) {
    const resolved = resolveSafeLocalPath(dir, storedFilePath);
    if (resolved) {
      try {
        await unlink(resolved);
      } catch {
        // File might not exist in this directory
      }
    }
  }
}
