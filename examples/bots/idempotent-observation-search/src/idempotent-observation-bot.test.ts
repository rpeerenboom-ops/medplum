// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import { ContentType, indexSearchParameterBundle, indexStructureDefinitionBundle } from '@medplum/core';
import { SEARCH_PARAMETER_BUNDLE_FILES, readJson } from '@medplum/definitions';
import type { Bot, Bundle, Observation, Reference, SearchParameter } from '@medplum/fhirtypes';
import { MockClient } from '@medplum/mock';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  OBSERVATION_BUSINESS_ID_SYSTEM,
  extractObservation,
  handler,
  upsertObservationByIdentifier,
} from './idempotent-observation-bot';

const bot: Reference<Bot> = { reference: 'Bot/SYN-bot-idempotent-obs' };
const contentType = ContentType.FHIR_JSON;
const secrets = {};

const BUSINESS_VALUE = 'SYN-OBS-1001';

function buildObservation(overrides: Partial<Observation> = {}): Observation {
  return {
    resourceType: 'Observation',
    status: 'final',
    code: {
      coding: [
        {
          system: 'http://loinc.org',
          code: '8867-4',
          display: 'Heart rate',
        },
      ],
    },
    subject: { reference: 'Patient/SYN-patient-1' },
    identifier: [
      {
        system: OBSERVATION_BUSINESS_ID_SYSTEM,
        value: BUSINESS_VALUE,
      },
    ],
    valueQuantity: {
      value: 72,
      unit: 'beats/minute',
      system: 'http://unitsofmeasure.org',
      code: '/min',
    },
    ...overrides,
  };
}

describe('idempotent-observation-bot (Approach A: search then create/update)', () => {
  beforeAll(() => {
    indexStructureDefinitionBundle(readJson('fhir/r4/profiles-types.json') as Bundle);
    indexStructureDefinitionBundle(readJson('fhir/r4/profiles-resources.json') as Bundle);
    for (const filename of SEARCH_PARAMETER_BUNDLE_FILES) {
      indexSearchParameterBundle(readJson(filename) as Bundle<SearchParameter>);
    }
  });

  test('extractObservation accepts Observation and Bundle payloads', () => {
    const obs = buildObservation();
    expect(extractObservation(obs).resourceType).toBe('Observation');

    const bundle: Bundle = {
      resourceType: 'Bundle',
      type: 'history',
      entry: [{ resource: obs }],
    };
    expect(extractObservation(bundle).identifier?.[0]?.value).toBe(BUSINESS_VALUE);
  });

  test('two deliveries with the same business identifier yield one Observation', async () => {
    const medplum = new MockClient();
    const first = buildObservation({
      valueQuantity: {
        value: 72,
        unit: 'beats/minute',
        system: 'http://unitsofmeasure.org',
        code: '/min',
      },
    });
    const second = buildObservation({
      status: 'amended',
      valueQuantity: {
        value: 75,
        unit: 'beats/minute',
        system: 'http://unitsofmeasure.org',
        code: '/min',
      },
    });

    const created = await handler(medplum, { bot, input: first, contentType, secrets });
    const updated = await handler(medplum, { bot, input: second, contentType, secrets });

    expect(created.id).toBeDefined();
    expect(updated.id).toBe(created.id);
    expect(updated.status).toBe('amended');
    expect(updated.valueQuantity?.value).toBe(75);

    const matches = await medplum.searchResources('Observation', {
      identifier: `${OBSERVATION_BUSINESS_ID_SYSTEM}|${BUSINESS_VALUE}`,
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].id).toBe(created.id);
  });

  test('Bundle subscription-style payload is idempotent across duplicate delivery', async () => {
    const medplum = new MockClient();
    const observation = buildObservation();
    const notification: Bundle = {
      resourceType: 'Bundle',
      type: 'history',
      entry: [{ resource: observation }],
    };

    await handler(medplum, { bot, input: notification, contentType, secrets });
    await handler(medplum, { bot, input: notification, contentType, secrets });

    const matches = await medplum.searchResources('Observation', {
      identifier: `${OBSERVATION_BUSINESS_ID_SYSTEM}|${BUSINESS_VALUE}`,
    });
    expect(matches).toHaveLength(1);
  });

  test('different business identifiers create separate Observations', async () => {
    const medplum = new MockClient();
    const a = buildObservation({
      identifier: [{ system: OBSERVATION_BUSINESS_ID_SYSTEM, value: 'SYN-OBS-A' }],
    });
    const b = buildObservation({
      identifier: [{ system: OBSERVATION_BUSINESS_ID_SYSTEM, value: 'SYN-OBS-B' }],
      valueQuantity: {
        value: 80,
        unit: 'beats/minute',
        system: 'http://unitsofmeasure.org',
        code: '/min',
      },
    });

    const first = await upsertObservationByIdentifier(medplum, a);
    const second = await upsertObservationByIdentifier(medplum, b);

    expect(first.id).not.toBe(second.id);
    const all = await medplum.searchResources('Observation', {
      identifier: OBSERVATION_BUSINESS_ID_SYSTEM + '|',
    });
    // Fallback: filter locally in case token system-only search is empty in mock
    const ours = (all.length ? all : await medplum.searchResources('Observation', {})).filter((o) =>
      o.identifier?.some(
        (id) =>
          id.system === OBSERVATION_BUSINESS_ID_SYSTEM &&
          (id.value === 'SYN-OBS-A' || id.value === 'SYN-OBS-B')
      )
    );
    expect(ours).toHaveLength(2);
  });

  test('rejects Observation without a business identifier', async () => {
    const medplum = new MockClient();
    await expect(
      handler(medplum, {
        bot,
        input: buildObservation({ identifier: undefined }),
        contentType,
        secrets,
      })
    ).rejects.toThrow(/business identifier/i);
  });

  test('rejects Observation that only has a non-business identifier', async () => {
    const medplum = new MockClient();
    await expect(
      handler(medplum, {
        bot,
        input: buildObservation({
          identifier: [{ system: 'https://example.com/synthetic/lab-accession', value: 'SYN-ACC-9' }],
        }),
        contentType,
        secrets,
      })
    ).rejects.toThrow(/business identifier/i);
  });
});
