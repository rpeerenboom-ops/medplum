// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import { formatQuantity } from '@medplum/core';
import type { Quantity } from '@medplum/fhirtypes';
import type { JSX } from 'react';

export interface QuantityDisplayProps {
  readonly value?: Quantity;
  readonly precision?: number;
}

// Treat blank values as missing so the timeline never prints a stray number.
function normalize(quantity: Quantity | undefined): Quantity | undefined {
  if (!quantity) {
    return undefined;
  }
  if (quantity.value == null) {
    return { ...quantity, value: undefined };
  }
  return quantity;
}

export function QuantityDisplay(props: QuantityDisplayProps): JSX.Element | null {
  return <>{formatQuantity(normalize(props.value), props.precision)}</>;
}
