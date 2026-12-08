import { isVersionNewer } from '../releaseCheck';

describe('isVersionNewer', () => {
  it('recognizes a newer patch, minor, or major release', () => {
    expect(isVersionNewer('v1.5.1', '1.5.0')).toBe(true);
    expect(isVersionNewer('1.6.0', '1.5.9')).toBe(true);
    expect(isVersionNewer('2.0.0', '1.99.99')).toBe(true);
  });

  it('does not prompt for the same or an older release', () => {
    expect(isVersionNewer('v1.5.0', '1.5.0')).toBe(false);
    expect(isVersionNewer('1.4.9', '1.5.0')).toBe(false);
    expect(isVersionNewer('1.5.0', '1.5.1')).toBe(false);
  });

  it('treats a stable release as newer than its installed prerelease', () => {
    expect(isVersionNewer('1.5.0', '1.5.0-rc.1')).toBe(true);
    expect(isVersionNewer('1.5.0-beta.2', '1.5.0-beta.1')).toBe(true);
    expect(isVersionNewer('1.5.0-beta.1', '1.5.0-beta.2')).toBe(false);
    expect(isVersionNewer('1.5.0-rc.1', '1.5.0-beta.5')).toBe(true);
  });

  it('rejects malformed version tags', () => {
    expect(() => isVersionNewer('latest', '1.5.0')).toThrow(
      'Invalid app version: latest'
    );
  });
});
