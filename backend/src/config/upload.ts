import fs from 'fs';
import path from 'path';
import { env } from './env';

export function ensureUploadDir(): string {
  const resolved = path.resolve(env.UPLOAD_DIR);
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  return resolved;
}

export function resolveSafeUploadPath(relativePath: string): string {
  const baseDir = ensureUploadDir();
  const target = path.resolve(baseDir, relativePath);
  if (!target.startsWith(baseDir + path.sep) && target !== baseDir) {
    throw new Error('Invalid upload path traversal attempt');
  }
  return target;
}
