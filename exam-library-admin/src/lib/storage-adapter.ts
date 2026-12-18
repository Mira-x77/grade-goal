import { isR2Configured, r2Delete, r2KeyFromUrl, r2PublicUrl, r2Upload } from './r2Client';

export interface UploadOptions {
  contentType?: string;
  onProgress?: (percent: number) => void;
}

/**
 * Single entry point for file storage. Cloudflare R2 is the only destination:
 * it is what the app serves and what the R2 catalogue points at.
 */
class StorageAdapter {
  get providerLabel(): string {
    return 'Cloudflare R2';
  }

  get configured(): boolean {
    return isR2Configured();
  }

  async uploadFile(
    path: string,
    file: File | Blob,
    options: UploadOptions = {},
  ): Promise<string> {
    if (!isR2Configured()) {
      throw new Error(
        'Cloudflare R2 is not configured. Add VITE_R2_ACCOUNT_ID, VITE_R2_ACCESS_KEY_ID, ' +
          'VITE_R2_SECRET_ACCESS_KEY and VITE_R2_PUBLIC_URL to exam-library-admin/.env.',
      );
    }

    console.log(`📤 Uploading to R2: ${path}`);
    const url = await r2Upload(path, file, {
      contentType: options.contentType,
      cacheControl: 'public, max-age=31536000, immutable',
      onProgress: options.onProgress,
    });
    console.log('✅ R2 upload successful:', url);
    return url;
  }

  /** Delete the R2 object behind a public URL. Unknown URLs are ignored. */
  async deleteFile(fileUrl: string): Promise<void> {
    if (!fileUrl) return;

    const key = r2KeyFromUrl(fileUrl);
    if (!key) {
      console.warn('⚠️ Unrecognised storage URL, nothing deleted:', fileUrl);
      return;
    }

    if (!isR2Configured()) {
      throw new Error(
        'R2 is not configured, so the stored object cannot be deleted. Add the VITE_R2_* values to exam-library-admin/.env.',
      );
    }

    await r2Delete(key);
  }

  publicUrl(path: string): string {
    return r2PublicUrl(path);
  }
}

export const storageAdapter = new StorageAdapter();
