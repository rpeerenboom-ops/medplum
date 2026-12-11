// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import {
  LOINC,
  UCUM,
  indexSearchParameterBundle,
  indexStructureDefinitionBundle,
} from '@medplum/core';
import { SEARCH_PARAMETER_BUNDLE_FILES, readJson } from '@medplum/definitions';
import type { Bundle, Observation, Patient, SearchParameter } from '@medplum/fhirtypes';
import { MockClient } from '@medplum/mock';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  BUSINESS_IDENTIFIER_SYSTEM,
  buildIdentifierQuery,
  handler,
} from './idempotent-observation-bot';

const BUSINESS_ID = 'SYN-OBS-HR-001';

function makeEventInput(patient: Patient): Observation {
  return {
    resourceType: 'Observation',
    status: 'final',
    code: {
      coding: [
        {
          system: LOINC,
          code: '8867-4',
          display: 'Heart rate',
        },
      ],
    },
    subject: { reference: `Patient/${patient.id}` },
    identifier: [
      {
        system: BUSINESS_IDENTIFIER_SYSTEM,
        value: BUSINESS_ID,
      },
    ],
    valueQuantity: {
      value: 72,
      unit: 'beats/minute',
      system: UCUM,
      code: '/min',
    },
    effectiveDateTime: '2024-06-15',
  };
}

describe('Idempotent Observation Bot (conditionalCreate rerun)', () => {
  beforeAll(() => {
    indexStructureDefinitionBundle(readJson('fhir/r4/profiles-types.json') as Bundle);
    indexStructureDefinitionBundle(readJson('fhir/r4/profiles-resources.json') as Bundle);
    for (const filename of SEARCH_PARAMETER_BUNDLE_FILES) {
      indexSearchParameterBundle(readJson(filename) as Bundle<SearchParameter>);
    }
  });

  test('duplicate delivery creates only one Observation', async () => {
    const medplum = new MockClient();
    const patient = await medplum.createResource<Patient>({
      resourceType: 'Patient',
      name: [{ family: 'One', given: ['Test', 'Patient'] }],
      identifier: [{ system: 'https://example.com/synthetic-mrn', value: 'SYN-MRN-001' }],
    });

    const input = makeEventInput(patient);
    const bot = { reference: 'Bot/syn-idempotent-obs-rerun' as const };
    const contentType = 'application/fhir+json';

    const first = await handler(medplum, { bot, input, contentType, secrets: {} });
    const second = await handler(medplum, { bot, input, contentType, secrets: {} });

    expect(first.id).toBeDefined();
    expect(second.id).toBe(first.id);

    const matches = await medplum.searchResources(
      'Observation',
      buildIdentifierQuery({ system: BUSINESS_IDENTIFIER_SYSTEM, value: BUSINESS_ID })
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe(first.id);

    const audits = await medplum.searchResources('AuditEvent', {
      entity: `Observation/${first.id}`,
    });
    expect(audits.length).toBeGreaterThanOrEqual(2);
  });

  test('rejects Observation without business identifier', async () => {
    const medplum = new MockClient();
    const bot = { reference: 'Bot/syn-idempotent-obs-rerun' as const };

    await expect(
      handler(medplum, {
        bot,
        input: {
          resourceType: 'Observation',
          status: 'final',
          code: { coding: [{ system: LOINC, code: '8867-4' }] },
        },
        contentType: 'application/fhir+json',
        secrets: {},
      })
    ).rejects.toThrow(/business identifier/);
  });
});
