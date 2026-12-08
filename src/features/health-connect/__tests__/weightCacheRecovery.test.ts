import { rowToCachedEntry } from '@/features/weight/types';

import { replaceCacheWindow, upsertCachedWeights } from '../weightCache';

describe('weight cache recovery', () => {
  it('upserts repeated records without changing the record count', async () => {
    const runAsync = jest.fn(async () => ({ changes: 1 }));

    await upsertCachedWeights({ runAsync } as never, [{
      externalId: 'external-1',
      clientRecordId: 'heft-1',
      weightKg: 53.2,
      measuredAt: '2026-11-29T10:00:00.000Z',
      sourcePackage: 'com.heft.app',
      recordingMethod: 3,
    }]);
    await upsertCachedWeights({ runAsync } as never, [{
      externalId: 'external-1',
      clientRecordId: 'heft-1',
      weightKg: 53.2,
      measuredAt: '2026-11-29T10:00:00.000Z',
      sourcePackage: 'com.heft.app',
      recordingMethod: 3,
    }]);

    expect(runAsync).toHaveBeenCalledTimes(2);
  });

  it('rolls back window replacement if insertion fails', async () => {
    const txn = {
      runAsync: jest.fn()
        .mockResolvedValueOnce({ changes: 1 })
        .mockRejectedValueOnce(new Error('insert failed')),
    };
    const db = {
      withExclusiveTransactionAsync: jest.fn(async (callback) => callback(txn)),
    };

    await expect(replaceCacheWindow(
      db as never,
      new Date(0).toISOString(),
      '2026-12-08T10:00:00.000Z',
      [{
        externalId: 'external-1',
        clientRecordId: null,
        weightKg: 53.2,
        measuredAt: '2026-11-29T10:00:00.000Z',
        sourcePackage: 'com.other.app',
        recordingMethod: null,
      }]
    )).rejects.toThrow('insert failed');
  });

  it('distinguishes Heft records from external Health Connect records', () => {
    const heft = rowToCachedEntry({
      external_id: 'external-1',
      client_record_id: 'heft-1',
      weight_kg: 53.2,
      measured_at: '2026-11-29T10:00:00.000Z',
      source_package: 'com.heft.app',
      recording_method: 3,
      updated_at: '2026-12-08T10:00:00.000Z',
    });
    const external = rowToCachedEntry({
      external_id: 'external-2',
      client_record_id: 'other-client-id',
      weight_kg: 52,
      measured_at: '2026-11-01T10:00:00.000Z',
      source_package: 'com.other.app',
      recording_method: null,
      updated_at: '2026-12-08T10:00:00.000Z',
    });

    expect(heft.owned).toBe(true);
    expect(external.owned).toBe(false);
  });
});
