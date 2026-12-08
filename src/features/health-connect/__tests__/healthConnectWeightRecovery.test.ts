import { readRecords } from 'react-native-health-connect';

import { readWeightHistory } from '../healthConnectAdapter';

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'test-uuid') }));

jest.mock('react-native-health-connect', () => ({
  RecordingMethod: { RECORDING_METHOD_MANUAL_ENTRY: 3 },
  deleteRecordsByUuids: jest.fn(),
  insertRecords: jest.fn(),
  readRecords: jest.fn(),
}));

jest.mock('../healthConnectPermissions', () => ({
  ensureHealthConnectReady: jest.fn(async () => true),
}));

const readRecordsMock = readRecords as jest.Mock;

describe('Health Connect weight history recovery', () => {
  beforeEach(() => {
    readRecordsMock.mockReset();
  });

  it('reads every returned weight page and normalizes records', async () => {
    readRecordsMock
      .mockResolvedValueOnce({
        records: [
          {
            recordType: 'Weight',
            time: '2026-11-29T10:00:00.000Z',
            weight: { inKilograms: 53.2 },
            metadata: {
              id: 'external-1',
              clientRecordId: 'heft-1',
              dataOrigin: 'com.heft.app',
              recordingMethod: 3,
            },
          },
        ],
        pageToken: 'page-2',
      })
      .mockResolvedValueOnce({
        records: [
          {
            recordType: 'Weight',
            time: '2026-09-16T10:00:00.000Z',
            weight: { inKilograms: 51.4 },
            metadata: {
              id: 'external-2',
              dataOrigin: 'com.google.android.apps.fitness',
            },
          },
        ],
      });

    const records = await readWeightHistory(
      new Date(0).toISOString(),
      '2026-12-08T10:00:00.000Z'
    );

    expect(records).toHaveLength(2);
    expect(readRecordsMock).toHaveBeenCalledTimes(2);
    expect(readRecordsMock.mock.calls[1][1].pageToken).toBe('page-2');
    expect(records[0]).toEqual(expect.objectContaining({
      externalId: 'external-1',
      clientRecordId: 'heft-1',
      weightKg: 53.2,
      sourcePackage: 'com.heft.app',
    }));
    expect(records[1]).toEqual(expect.objectContaining({
      externalId: 'external-2',
      clientRecordId: null,
      sourcePackage: 'com.google.android.apps.fitness',
    }));
  });

  it('does not let repeated pagination tokens loop forever', async () => {
    readRecordsMock.mockResolvedValue({
      records: [],
      pageToken: 'repeat',
    });

    await expect(
      readWeightHistory(new Date(0).toISOString(), '2026-12-08T10:00:00.000Z')
    ).rejects.toThrow('repeated weight pagination token');
  });

  it('does not mark another app as owned even if it has a client record id', async () => {
    readRecordsMock.mockResolvedValueOnce({
      records: [{
        recordType: 'Weight',
        time: '2026-11-01T10:00:00.000Z',
        weight: { inKilograms: 52 },
        metadata: {
          id: 'external',
          clientRecordId: 'other-app-id',
          dataOrigin: 'com.other.app',
        },
      }],
    });

    const records = await readWeightHistory(
      new Date(0).toISOString(),
      '2026-12-08T10:00:00.000Z'
    );

    expect(records[0].clientRecordId).toBeNull();
  });
});
