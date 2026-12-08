import { randomUUID } from 'expo-crypto';
import {
  RecordingMethod,
  deleteRecordsByUuids,
  insertRecords,
  readRecords,
  type HeightRecord,
  type WeightRecord,
} from 'react-native-health-connect';

import { normalizeWeightKg } from '@/features/weight/weightCalculations';

import { ensureHealthConnectReady } from './healthConnectPermissions';

/** A weight record as returned by Health Connect. */
export type HealthConnectWeight = {
  externalId: string;
  /** Set when Heft wrote the record; used to gate edit/delete. */
  clientRecordId: string | null;
  weightKg: number;
  measuredAt: string;
  sourcePackage: string | null;
  recordingMethod: number | null;
};

export type WriteWeightInput = {
  /** Heft-generated id, stored as the Health Connect `clientRecordId`. */
  id: string;
  weightKg: number;
  measuredAt: string;
};

const PAGE_SIZE = 1000;
export const HEFT_PACKAGE_NAME = 'com.heft.app';

/**
 * Every record operation needs an initialised client. Callers already treat a
 * throw as "Health Connect is not usable right now" — queueing writes and
 * leaving caches untouched — so failing loudly here is the safe behaviour.
 */
async function requireReadyClient(): Promise<void> {
  if (!(await ensureHealthConnectReady())) {
    throw new Error('Health Connect is not available.');
  }
}

/**
 * Writes a single manual weight measurement and returns the Health Connect
 * record id. Health Connect rejects invalid values, and so do we.
 */
export async function writeWeight(input: WriteWeightInput): Promise<string> {
  await requireReadyClient();

  const weightKg = normalizeWeightKg(input.weightKg);
  const time = new Date(input.measuredAt).toISOString();

  const record: WeightRecord = {
    recordType: 'Weight',
    time,
    weight: { value: weightKg, unit: 'kilograms' },
    metadata: {
      clientRecordId: input.id,
      clientRecordVersion: 0,
      recordingMethod: RecordingMethod.RECORDING_METHOD_MANUAL_ENTRY,
    },
  };

  const ids = await insertRecords([record]);
  const id = ids[0];
  if (!id) {
    throw new Error('Health Connect did not return a record id.');
  }
  return id;
}

/**
 * Reads weight records in a time range, following pagination to completion.
 * Only records with a usable id, timestamp and weight are returned.
 */
export async function readWeightHistory(
  startTime: string,
  endTime: string
): Promise<HealthConnectWeight[]> {
  await requireReadyClient();

  const results: HealthConnectWeight[] = [];
  let pageToken: string | undefined;
  const seenTokens = new Set<string>();

  for (let page = 1; ; page += 1) {
    const response = await readRecords('Weight', {
      timeRangeFilter: { operator: 'between', startTime, endTime },
      ascendingOrder: false,
      pageSize: PAGE_SIZE,
      ...(pageToken ? { pageToken } : {}),
    });

    for (const record of response.records) {
      const weightKg = record.weight?.inKilograms;
      if (!Number.isFinite(weightKg) || weightKg <= 0) continue;
      if (!Number.isFinite(Date.parse(record.time))) continue;

      const measuredAt = new Date(record.time).toISOString();
      const sourcePackage = record.metadata?.dataOrigin ?? null;
      const rawClientRecordId = record.metadata?.clientRecordId ?? null;
      const belongsToHeft =
        rawClientRecordId !== null &&
        (sourcePackage === null || sourcePackage === HEFT_PACKAGE_NAME);
      const externalId =
        record.metadata?.id ??
        rawClientRecordId ??
        `weight:${sourcePackage ?? 'unknown'}:${measuredAt}:${weightKg}`;

      results.push({
        externalId,
        clientRecordId: belongsToHeft ? rawClientRecordId : null,
        weightKg,
        measuredAt,
        sourcePackage,
        recordingMethod: record.metadata?.recordingMethod ?? null,
      });
    }

    pageToken = response.pageToken || undefined;
    if (!pageToken) break;
    if (seenTokens.has(pageToken)) {
      throw new Error('Health Connect returned a repeated weight pagination token.');
    }
    seenTokens.add(pageToken);

    if (__DEV__) {
      console.log(`[Health Connect] weight page ${page} complete`);
    }
  }

  if (__DEV__) {
    console.log(`[Health Connect] weight query retrieved ${results.length} records`);
  }

  return results;
}

/**
 * Writes a height entered on the BMI card. Health Connect records are
 * immutable, so an update becomes a new record and the latest one is what the
 * BMI section reads back.
 */
export async function writeHealthConnectHeight(
  heightCm: number
): Promise<string> {
  await requireReadyClient();

  if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) {
    throw new Error('Height must be between 100 and 250 cm.');
  }

  const record: HeightRecord = {
    recordType: 'Height',
    time: new Date().toISOString(),
    height: { value: Math.round(heightCm * 10) / 1000, unit: 'meters' },
    metadata: {
      clientRecordId: randomUUID(),
      clientRecordVersion: 0,
      recordingMethod: RecordingMethod.RECORDING_METHOD_MANUAL_ENTRY,
    },
  };

  const ids = await insertRecords([record]);
  const id = ids[0];
  if (!id) {
    throw new Error('Health Connect did not return a record id.');
  }
  return id;
}

/**
 * Reads the latest height record in centimetres. Health Connect stores height
 * in metres; values outside a plausible adult range are ignored so a bad record
 * never poisons BMI. Returns null when no usable record exists.
 */
export async function readLatestHealthConnectHeight(): Promise<number | null> {
  await requireReadyClient();

  const response = await readRecords('Height', {
    timeRangeFilter: {
      operator: 'before',
      endTime: new Date().toISOString(),
    },
    ascendingOrder: false,
    pageSize: 1,
  });

  const meters = response.records[0]?.height?.inMeters;
  if (!Number.isFinite(meters)) return null;

  const heightCm = meters * 100;
  if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) {
    return null;
  }

  return Math.round(heightCm * 10) / 10;
}

/**
 * Deletes Heft-originated records. Deleting by `clientRecordId` only ever
 * removes records this app created, so data from other apps is never touched.
 */
export async function deleteWeightRecordsByClientId(
  clientRecordIds: string[]
): Promise<void> {
  if (clientRecordIds.length === 0) return;
  await requireReadyClient();
  await deleteRecordsByUuids('Weight', [], clientRecordIds);
}
