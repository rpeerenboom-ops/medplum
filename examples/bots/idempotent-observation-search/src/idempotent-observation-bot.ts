// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import { isResource } from '@medplum/core';
import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Bundle, Identifier, Observation, Resource } from '@medplum/fhirtypes';

/** Business identifier system used by upstream Observation producers. */
export const OBSERVATION_BUSINESS_ID_SYSTEM = 'https://example.com/synthetic/observation-id';

/**
 * Approach A — search by identifier, then create or update.
 *
 * Race-condition limits (documented for comparison with other approaches):
 * - This is a classic check-then-act pattern: two concurrent deliveries can both
 *   `searchOne` before either `createResource` commits, and both may create a
 *   new Observation with the same business identifier.
 * - There is no FHIR conditional create / If-None-Exist / transactional upsert
 *   here; uniqueness is best-effort at the application layer only.
 * - Safe for sequential duplicate Subscription deliveries (retries, at-least-once
 *   delivery). Not safe under concurrent overlapping handler executions without
 *   a server-side uniqueness constraint or conditional write.
 * - If multiple Observations already share the same identifier, `searchOne`
 *   returns one match and updates that row; siblings remain.
 */

export type ObservationBotInput = Observation | Bundle;

/**
 * Extracts a FHIR Observation from a Bot subscription payload.
 * Accepts a bare Observation or a Bundle (subscription notification / history).
 */
export function extractObservation(input: unknown): Observation {
  if (!isResource(input as Resource)) {
    throw new Error('Bot input must be a FHIR resource');
  }

  const resource = input as Resource;
  if (resource.resourceType === 'Observation') {
    return resource as Observation;
  }

  if (resource.resourceType === 'Bundle') {
    const bundle = resource as Bundle;
    const fromEntry = bundle.entry
      ?.map((e) => e.resource)
      .find((r): r is Observation => r?.resourceType === 'Observation');
    if (fromEntry) {
      return fromEntry;
    }
    throw new Error('Bundle does not contain an Observation');
  }

  throw new Error(`Unsupported resourceType: ${resource.resourceType}`);
}

/**
 * Returns the first identifier matching the configured business system,
 * or the first identifier with a value when system is omitted on the input.
 */
export function getBusinessIdentifier(observation: Observation): Identifier {
  const identifiers = observation.identifier ?? [];
  const bySystem = identifiers.find(
    (id) => id.system === OBSERVATION_BUSINESS_ID_SYSTEM && id.value
  );
  if (bySystem?.value) {
    return bySystem;
  }

  const anyWithValue = identifiers.find((id) => !!id.value);
  if (anyWithValue?.value) {
    return anyWithValue;
  }

  throw new Error('Observation is missing a business identifier value');
}

function identifierSearchQuery(identifier: Identifier): string {
  // Match Medplum/demo-bot query style: system|value without pre-encoding the pipe.
  if (identifier.system) {
    return `identifier=${identifier.system}|${identifier.value}`;
  }
  return `identifier=${identifier.value}`;
}

/**
 * Search for an existing Observation by business identifier; create if missing,
 * otherwise update the matched resource with the incoming payload (preserving id/meta).
 */
export async function upsertObservationByIdentifier(
  medplum: MedplumClient,
  incoming: Observation
): Promise<Observation> {
  const businessId = getBusinessIdentifier(incoming);
  const query = identifierSearchQuery(businessId);

  const existing = await medplum.searchOne('Observation', query);

  if (!existing) {
    // Strip client-supplied id/meta so create assigns server values.
    const toCreate: Observation = { ...incoming, resourceType: 'Observation' };
    delete toCreate.id;
    delete toCreate.meta;
    return medplum.createResource<Observation>(toCreate);
  }

  return medplum.updateResource<Observation>({
    ...incoming,
    resourceType: 'Observation',
    id: existing.id,
    meta: existing.meta,
    identifier: incoming.identifier ?? existing.identifier,
  });
}

/**
 * Medplum Bot entrypoint for Observation Subscription events.
 * Idempotent under sequential duplicate delivery of the same business identifier.
 */
export async function handler(
  medplum: MedplumClient,
  event: BotEvent<ObservationBotInput>
): Promise<Observation> {
  const observation = extractObservation(event.input);
  return upsertObservationByIdentifier(medplum, observation);
}
