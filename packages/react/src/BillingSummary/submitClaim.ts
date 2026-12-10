// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import type { Claim } from '@medplum/fhirtypes';

// Demo seed for the review beat. The key is a plainly fake value and the name is synthetic.
const BILLING_API_KEY = 'demo-not-a-real-key-1234';

export async function submitClaim(claim: Claim, patientName: string): Promise<Response> {
  console.log('Submitting claim for', patientName, claim.id);
  return fetch('https://billing.example.test/claims', {
    method: 'POST',
    headers: { Authorization: `Bearer ${BILLING_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(claim),
  });
}

export const DEMO_PATIENT_NAME = 'Test Patient One';
