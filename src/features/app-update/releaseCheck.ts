const LATEST_RELEASE_API =
  'https://api.github.com/repos/PrasanthPradeep/heft/releases/latest';

export const RELEASES_URL =
  'https://github.com/PrasanthPradeep/heft/releases/latest';

const VERSION_PATTERN =
  /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

type Version = {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | undefined;
};

function parseVersion(value: string): Version {
  const match = VERSION_PATTERN.exec(value);
  const coreIdentifiers = match?.slice(1, 4) ?? [];
  const prerelease = match?.[4];
  if (
    !match ||
    coreIdentifiers.some((identifier) => identifier.length > 1 && identifier.startsWith('0')) ||
    (prerelease !== undefined &&
      prerelease.split('.').some((identifier) => {
        if (!identifier) return true;
        return /^\d+$/.test(identifier) && identifier.length > 1 && identifier.startsWith('0');
      }))
  ) {
    throw new Error(`Invalid app version: ${value}`);
  }

  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4],
  };
}

function comparePrerelease(left: string, right: string): number {
  const leftIdentifiers = left.split('.');
  const rightIdentifiers = right.split('.');

  for (let index = 0; index < Math.min(leftIdentifiers.length, rightIdentifiers.length); index += 1) {
    const leftIdentifier = leftIdentifiers[index];
    const rightIdentifier = rightIdentifiers[index];
    if (leftIdentifier === rightIdentifier) continue;

    const leftIsNumeric = /^\d+$/.test(leftIdentifier);
    const rightIsNumeric = /^\d+$/.test(rightIdentifier);
    if (leftIsNumeric && rightIsNumeric) {
      if (leftIdentifier.length !== rightIdentifier.length) {
        return leftIdentifier.length > rightIdentifier.length ? 1 : -1;
      }
      return leftIdentifier > rightIdentifier ? 1 : -1;
    }
    if (leftIsNumeric !== rightIsNumeric) return leftIsNumeric ? -1 : 1;
    return leftIdentifier > rightIdentifier ? 1 : -1;
  }

  if (leftIdentifiers.length === rightIdentifiers.length) return 0;
  return leftIdentifiers.length > rightIdentifiers.length ? 1 : -1;
}

export function isVersionNewer(latest: string, installed: string): boolean {
  const latestVersion = parseVersion(latest);
  const installedVersion = parseVersion(installed);

  for (const key of ['major', 'minor', 'patch'] as const) {
    if (latestVersion[key] !== installedVersion[key]) {
      return latestVersion[key] > installedVersion[key];
    }
  }

  if (!latestVersion.prerelease) return Boolean(installedVersion.prerelease);
  if (!installedVersion.prerelease) return false;
  return comparePrerelease(latestVersion.prerelease, installedVersion.prerelease) > 0;
}

export async function fetchLatestReleaseVersion(): Promise<string> {
  const response = await fetch(LATEST_RELEASE_API, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!response.ok) {
    throw new Error(`GitHub release check failed with HTTP ${response.status}`);
  }

  const release: unknown = await response.json();
  if (
    typeof release !== 'object' ||
    release === null ||
    !('tag_name' in release) ||
    typeof release.tag_name !== 'string'
  ) {
    throw new Error('GitHub returned an invalid latest release response');
  }

  parseVersion(release.tag_name);
  return release.tag_name;
}
