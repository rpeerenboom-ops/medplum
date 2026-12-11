// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Identifier, Observation } from '@medplum/fhirtypes';

/** Business identifier system for synthetic Observation events. */
export const BUSINESS_IDENTIFIER_SYSTEM = 'https://example.com/synthetic-observation';

/** Builds the If-None-Exist query (search params only — no resource type or "?"). */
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

/**
 * Ensures one Observation per business identifier via conditional create
 * (`createResourceIfNoneExist` / If-None-Exist). Concurrent races can still
 * duplicate without server serialization or a unique identifier constraint.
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

  return medplum.createResourceIfNoneExist(observation, query);
}
