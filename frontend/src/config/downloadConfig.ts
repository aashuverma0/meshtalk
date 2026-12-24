// ============================================================================
// ☁️ CLOUDFLARE R2 STORAGE DOWNLOAD CONFIGURATION
// ============================================================================
// Configure your Cloudflare R2 bucket public URL or custom domain here.
//
// HOW TO CONNECT YOUR CLOUDFLARE R2 BUCKET:
// Option 1 (Recommended - Custom Subdomain):
//   1. In Cloudflare Dashboard -> R2 -> select your bucket.
//   2. Go to "Settings" tab -> "Custom Domains" -> "Connect Domain".
//   3. Enter e.g. "download.chitchatpro.buzz" or "cdn.chitchatpro.buzz".
//   4. Upload ChitChat.apk inside the bucket.
//   5. Set r2DownloadUrl to "https://download.chitchatpro.buzz/ChitChat.apk".
//
// Option 2 (R2.dev Public Bucket URL):
//   1. In Cloudflare Dashboard -> R2 -> select your bucket -> Settings.
//   2. Under "Public access", enable "R2.dev subdomain".
//   3. Copy your public URL (e.g. https://pub-xxxxxxxx.r2.dev/ChitChat.apk).
//
// Option 3 (Direct fallback):
//   If R2 is not configured yet, it automatically falls back to /download/ChitChat.apk.
// ============================================================================

export interface DownloadConfig {
  r2DownloadUrl: string;
  fallbackUrl: string;
  version: string;
  fileName: string;
  fileSize: string;
  releaseDate: string;
  minAndroid: string;
  isR2Configured: boolean;
}

// Configured R2 endpoint - user can also set VITE_R2_DOWNLOAD_URL in frontend/.env
const ENV_R2_URL = (import.meta as any).env?.VITE_R2_DOWNLOAD_URL || '';

// Live Cloudflare R2 Download URL served by Worker
const DEFAULT_R2_URL = '/download/ChitChat.apk';

export const DOWNLOAD_CONFIG: DownloadConfig = {
  r2DownloadUrl: ENV_R2_URL || DEFAULT_R2_URL,
  fallbackUrl: '/download/ChitChat.apk',
  version: 'v1.1.0',
  fileName: 'ChitChat.apk',
  fileSize: '59 MB',
  releaseDate: 'September 2026',
  minAndroid: 'Android 8.0+ (Oreo to Android 15)',
  isR2Configured: true,
};

/**
 * Returns the effective download URL to use for user downloads.
 */
export function getApkDownloadUrl(): string {
  if (typeof window !== 'undefined') {
    // 1. Check URL query params (e.g. ?r2_url=https://... or ?download=local)
    const urlParams = new URLSearchParams(window.location.search);
    const queryR2 = urlParams.get('r2_url');
    if (queryR2) {
      localStorage.setItem('chitchat_r2_download_url', queryR2);
      return queryR2;
    }
    if (urlParams.get('download') === 'local') {
      return DOWNLOAD_CONFIG.fallbackUrl;
    }

    // 2. Check localStorage override
    const localOverride = localStorage.getItem('chitchat_r2_download_url');
    if (localOverride) return localOverride;
  }

  return DOWNLOAD_CONFIG.r2DownloadUrl || DOWNLOAD_CONFIG.fallbackUrl;
}
