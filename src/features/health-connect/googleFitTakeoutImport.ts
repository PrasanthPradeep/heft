import { getDatabase } from '@/db/database';
import type { GoogleFitTakeoutWeight } from '@/features/export/exportService';

import {
  HEFT_PACKAGE_NAME,
  readWeightHistory,
  writeWeight,
  type HealthConnectWeight,
} from './healthConnectAdapter';
import { getWeightPermissionState } from './healthConnectPermissions';
import { upsertCachedWeights } from './weightCache';

const HISTORY_START = new Date(0).toISOString();

export type GoogleFitTakeoutImportPreview = {
  records: GoogleFitTakeoutWeight[];
  duplicateCount: number;
};

function identity(weightKg: number, measuredAt: string): string {
  return `${Date.parse(measuredAt)}|${Math.round(weightKg * 1000)}`;
}

export function classifyGoogleFitTakeoutImport(
  candidates: GoogleFitTakeoutWeight[],
  existing: HealthConnectWeight[]
): GoogleFitTakeoutImportPreview {
  const existingKeys = new Set(
    existing.map((record) => identity(record.weightKg, record.measuredAt))
  );
  const seen = new Set<string>();
  const records: GoogleFitTakeoutWeight[] = [];
  let duplicateCount = 0;

  for (const candidate of candidates) {
    const key = identity(candidate.weightKg, candidate.measuredAt);
    if (existingKeys.has(key) || seen.has(key)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(key);
    records.push(candidate);
  }

  return { records, duplicateCount };
}

async function getCurrentWeights(): Promise<HealthConnectWeight[]> {
  return readWeightHistory(HISTORY_START, new Date().toISOString());
}

export async function previewGoogleFitTakeoutImport(
  candidates: GoogleFitTakeoutWeight[]
): Promise<GoogleFitTakeoutImportPreview> {
  const permissions = await getWeightPermissionState();
  if (!permissions.canRead || !permissions.canWrite) {
    throw new Error(
      'Heft needs both read and write Weight access in Health Connect to check for duplicates and import.'
    );
  }

  return classifyGoogleFitTakeoutImport(candidates, await getCurrentWeights());
}

export type GoogleFitTakeoutImportResult = {
  imported: number;
  skippedAsDuplicates: number;
};

export class GoogleFitTakeoutImportError extends Error {
  constructor(
    message: string,
    readonly imported: number
  ) {
    super(message);
    this.name = 'GoogleFitTakeoutImportError';
  }
}

/**
 * Rechecks Health Connect before writing so records added after the preview are
 * skipped. The stable clientRecordId also makes retrying a partial import safe.
 */
export async function importGoogleFitTakeoutWeights(
  candidates: GoogleFitTakeoutWeight[]
): Promise<GoogleFitTakeoutImportResult> {
  const preview = await previewGoogleFitTakeoutImport(candidates);
  const db = await getDatabase();
  let imported = 0;

  for (const candidate of preview.records) {
    let externalId: string;
    try {
      externalId = await writeWeight({
        id: candidate.id,
        weightKg: candidate.weightKg,
        measuredAt: candidate.measuredAt,
      });
    } catch (error) {
      throw new GoogleFitTakeoutImportError(
        `Health Connect stopped the import after ${imported} record${imported === 1 ? '' : 's'}: ${
          error instanceof Error ? error.message : 'unknown write error'
        }. Retry the preview to continue safely.`,
        imported
      );
    }

    imported += 1;
    try {
      await upsertCachedWeights(db, [
        {
          externalId,
          clientRecordId: candidate.id,
          weightKg: candidate.weightKg,
          measuredAt: candidate.measuredAt,
          sourcePackage: HEFT_PACKAGE_NAME,
          recordingMethod: null,
        },
      ]);
    } catch (error) {
      throw new GoogleFitTakeoutImportError(
        `Health Connect received ${imported} record${imported === 1 ? '' : 's'}, but Heft could not update its cache: ${
          error instanceof Error ? error.message : 'unknown cache error'
        }. Run Sync now to refresh the cache.`,
        imported
      );
    }
  }

  return {
    imported,
    skippedAsDuplicates: preview.duplicateCount,
  };
}
