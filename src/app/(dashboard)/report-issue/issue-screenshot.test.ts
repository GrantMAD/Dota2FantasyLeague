import { getIssueScreenshotError, MAX_ISSUE_SCREENSHOT_BYTES } from './issue-screenshot';

describe('getIssueScreenshotError', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp'])('accepts supported image type %s', (type) => {
    expect(getIssueScreenshotError({ type, size: 1024 })).toBeNull();
  });

  it('rejects unsupported image types', () => {
    expect(getIssueScreenshotError({ type: 'image/gif', size: 1024 })).toBe(
      'Choose a JPEG, PNG, or WebP image.',
    );
  });

  it('rejects files larger than 5 MB', () => {
    expect(getIssueScreenshotError({
      type: 'image/png',
      size: MAX_ISSUE_SCREENSHOT_BYTES + 1,
    })).toBe('Screenshot must be 5 MB or smaller.');
  });
});
