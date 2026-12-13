const ALLOWED_SCREENSHOT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const MAX_ISSUE_SCREENSHOT_BYTES = 5 * 1024 * 1024;

export function getIssueScreenshotError(file: Pick<File, 'type' | 'size'>): string | null {
  if (!ALLOWED_SCREENSHOT_TYPES.has(file.type)) {
    return 'Choose a JPEG, PNG, or WebP image.';
  }

  if (file.size > MAX_ISSUE_SCREENSHOT_BYTES) {
    return 'Screenshot must be 5 MB or smaller.';
  }

  return null;
}
