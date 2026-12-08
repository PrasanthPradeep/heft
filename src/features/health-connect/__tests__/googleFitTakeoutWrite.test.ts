import { getDatabase } from '@/db/database';
import type { GoogleFitTakeoutWeight } from '@/features/export/exportService';

import {
  readWeightHistory,
  writeWeight,
} from '../healthConnectAdapter';
import { getWeightPermissionState } from '../healthConnectPermissions';
import { upsertCachedWeights } from '../weightCache';
import {
  GoogleFitTakeoutImportError,
  importGoogleFitTakeoutWeights,
} from '../googleFitTakeoutImport';

jest.mock('@/db/database', () => ({
  getDatabase: jest.fn(async () => ({})),
}));

jest.mock('../healthConnectAdapter', () => ({
  HEFT_PACKAGE_NAME: 'com.heft.app',
  readWeightHistory: jest.fn(),
  writeWeight: jest.fn(),
}));

jest.mock('../healthConnectPermissions', () => ({
  getWeightPermissionState: jest.fn(),
}));

jest.mock('../weightCache', () => ({
  upsertCachedWeights: jest.fn(),
}));

const readMock = readWeightHistory as jest.Mock;
const writeMock = writeWeight as jest.Mock;
const permissionMock = getWeightPermissionState as jest.Mock;
const cacheMock = upsertCachedWeights as jest.Mock;

const records: GoogleFitTakeoutWeight[] = [
  {
    id: 'takeout-one',
    weightKg: 52.35,
    measuredAt: '2026-10-19T20:14:08.146Z',
  },
  {
    id: 'takeout-two',
    weightKg: 53.2,
    measuredAt: '2026-11-29T07:37:44.051Z',
  },
];

describe('importGoogleFitTakeoutWeights', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    permissionMock.mockResolvedValue({ canRead: true, canWrite: true });
    readMock.mockResolvedValue([]);
    writeMock.mockResolvedValue('health-connect-id');
    cacheMock.mockResolvedValue(undefined);
  });

  it('rechecks existing records and caches successful writes', async () => {
    readMock.mockResolvedValue([
      {
        externalId: 'already-there',
        clientRecordId: null,
        weightKg: 52.35,
        measuredAt: '2026-10-19T20:14:08.146Z',
        sourcePackage: 'com.google.android.apps.fitness',
        recordingMethod: null,
      },
    ]);

    await expect(importGoogleFitTakeoutWeights(records)).resolves.toEqual({
      imported: 1,
      skippedAsDuplicates: 1,
    });
    expect(writeMock).toHaveBeenCalledTimes(1);
    expect(writeMock).toHaveBeenCalledWith({
      id: 'takeout-two',
      weightKg: 53.2,
      measuredAt: '2026-11-29T07:37:44.051Z',
    });
    expect(cacheMock).toHaveBeenCalledWith(
      expect.anything(),
      [
        expect.objectContaining({
          externalId: 'health-connect-id',
          clientRecordId: 'takeout-two',
          sourcePackage: 'com.heft.app',
        }),
      ]
    );
    expect(getDatabase).toHaveBeenCalledTimes(1);
  });

  it('requires both read and write permissions before importing', async () => {
    permissionMock.mockResolvedValue({ canRead: true, canWrite: false });

    await expect(importGoogleFitTakeoutWeights(records)).rejects.toThrow(
      /both read and write Weight access/
    );
    expect(writeMock).not.toHaveBeenCalled();
  });

  it('reports partial completion if Health Connect rejects a later write', async () => {
    writeMock
      .mockResolvedValueOnce('first-id')
      .mockRejectedValueOnce(new Error('provider failed'));

    await expect(importGoogleFitTakeoutWeights(records)).rejects.toMatchObject({
      name: 'GoogleFitTakeoutImportError',
      imported: 1,
      message: expect.stringContaining('Retry the preview'),
    } satisfies Partial<GoogleFitTakeoutImportError>);
    expect(cacheMock).toHaveBeenCalledTimes(1);
  });
});
