// Normalizes EasyDB responses and contains small shared data helpers.

import { randomUUID } from 'node:crypto';

export function rowsFrom(result) {
  for (const key of ['rows', 'results', 'data']) {
    if (Array.isArray(result?.[key])) {
      return result[key];
    }
  }

  if (result?.success && result?.count === 0) {
    return [];
  }

  throw new Error('EasyDB returned an unexpected SQL response.');
}

export function documentsFrom(result) {
  if (Array.isArray(result?.documents)) {
    return result.documents;
  }

  throw new Error('EasyDB returned an unexpected document response.');
}

export function documentData(document) {
  if (!document) {
    return null;
  }

  const { _id, _updatedAt, ...data } = document;
  return data;
}

export function oneRow(result) {
  return rowsFrom(result)[0] ?? null;
}

export function requiredText(value, label, maximum = 5000) {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum) {
    throw new InputError(`${label} is required and must be no longer than ${maximum} characters.`);
  }

  return value.trim();
}

export class InputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InputError';
    this.status = 400;
  }
}

export function newId() {
  return randomUUID();
}
