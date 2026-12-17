// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import type { BotEvent, MedplumClient } from '@medplum/core';
import { createReference, normalizeErrorString } from '@medplum/core';
import type { AuditEvent, Bot, Identifier, Observation, Reference } from '@medplum/fhirtypes';

export const OBSERVATION_BUSINESS_ID_SYSTEM = 'https://example.com/synthetic/observation-id';

export interface UpsertObservationResult {
  observation: Observation;
  createdOrUpdatedId: string;
}

export function buildObservationUpsertQuery(identifier: Identifier): { identifier: string } {
  if (!identifier.system || !identifier.value) {
    throw new Error('Observation business identifier requires both system and value');
  }
  return { identifier: `${identifier.system}|${identifier.value}` };
}

export function getBusinessIdentifier(observation: Observation): Identifier {
  const identifiers = observation.identifier ?? [];
  const preferred = identifiers.find(
    (id) => id.system === OBSERVATION_BUSINESS_ID_SYSTEM && !!id.value
  );
  if (preferred?.system && preferred.value) {
    return preferred;
  }
  const fallback = identifiers.find((id) => id.system && id.value);
  if (!fallback?.system || !fallback.value) {
    throw new Error('Observation is missing a business identifier (system + value)');
  }
  return fallback;
}

/** Persist an AuditEvent for the Observation write; never swallow audit failures. */
export async function recordObservationUpsertAudit(
  medplum: MedplumClient,
  observation: Observation,
  agent: Reference<Bot>,
  outcome: '0' | '4' | '8' = '0'
): Promise<AuditEvent> {
  const audit: AuditEvent = {
    resourceType: 'AuditEvent',
    type: {
      system: 'http://terminology.hl7.org/CodeSystem/audit-event-type',
      code: 'rest',
      display: 'RESTful Operation',
    },
    action: 'U',
    recorded: new Date().toISOString(),
    outcome,
    agent: [{ who: agent, requestor: true }],
    source: { observer: agent },
    entity: [
      {
        what: createReference(observation),
        type: {
          system: 'http://terminology.hl7.org/CodeSystem/audit-entity-type',
          code: '2',
          display: 'System Object',
        },
      },
    ],
  };

  try {
    return await medplum.createResource(audit);
  } catch (err) {
    throw new Error(`Failed to record AuditEvent for Observation upsert: ${normalizeErrorString(err)}`);
  }
}

/** Conditional upsert keyed by business identifier (PUT Observation?identifier=system|value). */
export async function upsertObservationByBusinessId(
  medplum: MedplumClient,
  observation: Observation
): Promise<UpsertObservationResult> {
  const query = buildObservationUpsertQuery(getBusinessIdentifier(observation));
  const { id: _clientId, meta: _clientMeta, ...body } = observation;
  const toUpsert: Observation = { ...body, resourceType: 'Observation' };

  const saved = await medplum.upsertResource(toUpsert, query);
  if (!saved.id) {
    throw new Error('Upsert returned Observation without id');
  }
  return { observation: saved, createdOrUpdatedId: saved.id };
}

export async function handler(medplum: MedplumClient, event: BotEvent<Observation>): Promise<Observation> {
  const input = event.input;
  if (!input || input.resourceType !== 'Observation') {
    throw new Error('Expected Observation input from subscription');
  }

  const { observation } = await upsertObservationByBusinessId(medplum, input);
  await recordObservationUpsertAudit(medplum, observation, event.bot, '0');
  return observation;
}
