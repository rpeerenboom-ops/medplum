// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import { isResource } from '@medplum/core';
import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Bundle, Identifier, Observation, Resource } from '@medplum/fhirtypes';

/** Business identifier system for synthetic Observation producers. */
export const OBSERVATION_BUSINESS_ID_SYSTEM = 'https://example.com/synthetic/observation-id';

/**
 * Approach A — search by identifier, then create or update.
 *
 * Race limits: check-then-act only. Concurrent handlers can both miss
 * `searchOne` and both `createResource`. No If-None-Exist / conditional
 * update / transactional upsert. Safe for sequential at-least-once retries;
 * not safe under overlapping concurrent runs. If several Observations share
 * the identifier, `searchOne` updates one match; siblings remain.
 */

export type ObservationBotInput = Observation | Bundle;

/** Accept a bare Observation or a Bundle that contains one. */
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

/** Prefer the configured business system; otherwise the first valued identifier. */
export function getBusinessIdentifier(observation: Observation): Identifier {
  const identifiers = observation.identifier ?? [];
  const bySystem = identifiers.find((id) => id.system === OBSERVATION_BUSINESS_ID_SYSTEM && id.value);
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
  // system|value; do not URL-encode the pipe (Medplum client style).
  if (identifier.system) {
    return `identifier=${identifier.system}|${identifier.value}`;
  }
  return `identifier=${identifier.value}`;
}

/** Search by business identifier; create if missing, else update in place. */
export async function upsertObservationByIdentifier(
  medplum: MedplumClient,
  incoming: Observation
): Promise<Observation> {
  const businessId = getBusinessIdentifier(incoming);
  const query = identifierSearchQuery(businessId);

  const existing = await medplum.searchOne('Observation', query);

  if (!existing) {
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

/** Bot entrypoint: idempotent under sequential duplicate deliveries. */
export async function handler(
  medplum: MedplumClient,
  event: BotEvent<ObservationBotInput>
): Promise<Observation> {
  const observation = extractObservation(event.input);
  return upsertObservationByIdentifier(medplum, observation);
}
