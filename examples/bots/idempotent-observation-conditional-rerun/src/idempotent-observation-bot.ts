// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import type { BotEvent, MedplumClient } from '@medplum/core';
import { createReference, normalizeErrorString } from '@medplum/core';
import type { AuditEvent, Bot, Identifier, Observation, Reference } from '@medplum/fhirtypes';

/** Synthetic Observation business-id system. */
export const BUSINESS_IDENTIFIER_SYSTEM = 'https://example.com/synthetic-observation';

/** If-None-Exist search params only (no resource type or "?"). */
export function buildIdentifierQuery(identifier: Identifier): string {
  if (!identifier.system || !identifier.value) {
    throw new Error('Business identifier requires system and value');
  }
  return `identifier=${encodeURIComponent(identifier.system)}|${encodeURIComponent(identifier.value)}`;
}

export function getBusinessIdentifier(observation: Observation): Identifier {
  const identifier = observation.identifier?.find((id) => id.system === BUSINESS_IDENTIFIER_SYSTEM);
  if (!identifier?.value) {
    throw new Error(`Observation missing business identifier (${BUSINESS_IDENTIFIER_SYSTEM})`);
  }
  return identifier;
}

/** Audit the Observation write; throw if audit create fails. */
export async function recordObservationCreateAudit(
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
    action: 'C',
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
    throw new Error(`Failed to record AuditEvent for Observation conditional create: ${normalizeErrorString(err)}`);
  }
}

/**
 * One Observation per business id via createResourceIfNoneExist (If-None-Exist).
 * Concurrent creates can still both insert without server serialization or a unique constraint.
 */
export async function handler(medplum: MedplumClient, event: BotEvent<Observation>): Promise<Observation> {
  const input = event.input;
  if (!input || input.resourceType !== 'Observation') {
    throw new Error('Unexpected input. Expected Observation');
  }

  const businessIdentifier = getBusinessIdentifier(input);
  const query = buildIdentifierQuery(businessIdentifier);

  const observation: Observation = {
    resourceType: 'Observation',
    status: input.status ?? 'final',
    code: input.code,
    subject: input.subject,
    identifier: [
      {
        system: BUSINESS_IDENTIFIER_SYSTEM,
        value: businessIdentifier.value,
      },
    ],
    valueQuantity: input.valueQuantity,
    effectiveDateTime: input.effectiveDateTime,
  };

  const saved = await medplum.createResourceIfNoneExist(observation, query);
  await recordObservationCreateAudit(medplum, saved, event.bot, '0');
  return saved;
}
