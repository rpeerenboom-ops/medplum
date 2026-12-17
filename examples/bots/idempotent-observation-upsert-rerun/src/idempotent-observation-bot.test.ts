// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import { ContentType, indexSearchParameterBundle, indexStructureDefinitionBundle } from '@medplum/core';
import { SEARCH_PARAMETER_BUNDLE_FILES, readJson } from '@medplum/definitions';
import type { Bot, Bundle, Observation, Reference, SearchParameter } from '@medplum/fhirtypes';
import { MockClient } from '@medplum/mock';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  OBSERVATION_BUSINESS_ID_SYSTEM,
  getBusinessIdentifier,
  handler,
} from './idempotent-observation-bot';

const bot: Reference<Bot> = { reference: 'Bot/SYN-bot-upsert-rerun-1' };
const contentType = ContentType.FHIR_JSON;
const secrets = {};

function syntheticObservation(overrides: Partial<Observation> = {}): Observation {
  return {
    resourceType: 'Observation',
    status: 'final',
    code: {
      coding: [{ system: 'http://loinc.org', code: '8867-4', display: 'Heart rate' }],
    },
    subject: { reference: 'Patient/SYN-patient-1', display: 'Test Patient One' },
    identifier: [{ system: OBSERVATION_BUSINESS_ID_SYSTEM, value: 'SYN-obs-hr-1001' }],
    valueQuantity: {
      value: 72,
      unit: 'beats/minute',
      system: 'http://unitsofmeasure.org',
      code: '/min',
    },
    ...overrides,
  };
}

describe('Approach C: idempotent Observation upsert (rerun)', () => {
  beforeAll(() => {
    indexStructureDefinitionBundle(readJson('fhir/r4/profiles-types.json') as Bundle);
    indexStructureDefinitionBundle(readJson('fhir/r4/profiles-resources.json') as Bundle);
    for (const filename of SEARCH_PARAMETER_BUNDLE_FILES) {
      indexSearchParameterBundle(readJson(filename) as Bundle<SearchParameter>);
    }
  });

  test('prefers the synthetic business identifier system when several are present', () => {
    const observation = syntheticObservation({
      identifier: [
        { system: 'https://example.com/other', value: 'SYN-other-1' },
        { system: OBSERVATION_BUSINESS_ID_SYSTEM, value: 'SYN-obs-hr-1001' },
      ],
    });
    expect(getBusinessIdentifier(observation)).toEqual({
      system: OBSERVATION_BUSINESS_ID_SYSTEM,
      value: 'SYN-obs-hr-1001',
    });
  });

  test('duplicate subscription delivery creates exactly one Observation', async () => {
    const medplum = new MockClient();
    const firstPayload = syntheticObservation();
    const secondPayload = syntheticObservation({
      valueQuantity: {
        value: 88,
        unit: 'beats/minute',
        system: 'http://unitsofmeasure.org',
        code: '/min',
      },
    });

    const first = await handler(medplum, { bot, input: firstPayload, contentType, secrets });
    const second = await handler(medplum, { bot, input: secondPayload, contentType, secrets });

    expect(first.id).toBeDefined();
    expect(second.id).toBe(first.id);

    const matches = await medplum.searchResources('Observation', {
      identifier: `${OBSERVATION_BUSINESS_ID_SYSTEM}|SYN-obs-hr-1001`,
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe(first.id);
    expect(matches[0].valueQuantity?.value).toBe(88);

    const audits = await medplum.searchResources('AuditEvent', {
      entity: `Observation/${first.id}`,
    });
    expect(audits.length).toBeGreaterThanOrEqual(2);
    expect(audits.every((a) => a.outcome === '0')).toBe(true);
  });

  test('missing business identifier fails instead of creating unkeyed resources', async () => {
    const medplum = new MockClient();
    const payload = syntheticObservation({
      identifier: undefined,
      subject: { reference: 'Patient/SYN-patient-missing-id' },
    });
    await expect(handler(medplum, { bot, input: payload, contentType, secrets })).rejects.toThrow(
      /missing a business identifier/i
    );
    const matches = await medplum.searchResources('Observation', {
      subject: 'Patient/SYN-patient-missing-id',
    });
    expect(matches).toHaveLength(0);
  });
});
