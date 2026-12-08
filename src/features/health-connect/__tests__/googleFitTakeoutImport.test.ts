import {
  classifyGoogleFitTakeoutImport,
} from '../googleFitTakeoutImport';

import type { GoogleFitTakeoutWeight } from '@/features/export/exportService';

const candidates: GoogleFitTakeoutWeight[] = [
  {
    id: 'takeout-1',
    weightKg: 52.35,
    measuredAt: '2026-10-19T20:14:08.146Z',
  },
  {
    id: 'takeout-2',
    weightKg: 53.2,
    measuredAt: '2026-11-29T07:37:44.051Z',
  },
  {
    id: 'takeout-3',
    weightKg: 53.2,
    measuredAt: '2026-11-29T07:37:44.051Z',
  },
];

describe('classifyGoogleFitTakeoutImport', () => {
  it('skips records already in Health Connect and duplicates in the Takeout file', () => {
    const preview = classifyGoogleFitTakeoutImport(candidates, [
      {
        externalId: 'existing',
        clientRecordId: null,
        weightKg: 52.35,
        measuredAt: '2026-10-19T20:14:08.146Z',
        sourcePackage: 'com.google.android.apps.fitness',
        recordingMethod: null,
      },
    ]);

    expect(preview.records.map((record) => record.id)).toEqual(['takeout-2']);
    expect(preview.duplicateCount).toBe(2);
  });

  it('uses timestamp and gram precision for duplicate identity', () => {
    const preview = classifyGoogleFitTakeoutImport(
      [candidates[0]],
      [
        {
          externalId: 'existing',
          clientRecordId: null,
          weightKg: 52.3501,
          measuredAt: '2026-10-19T20:14:08.146Z',
          sourcePackage: 'com.heft.app',
          recordingMethod: null,
        },
      ]
    );

    expect(preview.records).toHaveLength(0);
    expect(preview.duplicateCount).toBe(1);
  });
});
