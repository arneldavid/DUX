import { describe, expect, it } from 'vitest';
import { migrate } from './migrations';

describe('migrate', () => {
  it('runs each step in order up to the target version', () => {
    const table = { 1: (d: unknown) => ({ ...(d as object), a: 1 }), 2: (d: unknown) => ({ ...(d as object), b: 2 }) };
    expect(migrate({ schemaVersion: 1, data: {} }, 3, table)).toEqual({ schemaVersion: 3, data: { a: 1, b: 2 } });
  });
  it('leaves current data alone', () => {
    expect(migrate({ schemaVersion: 1, data: { x: 1 } }, 1, {})).toEqual({ schemaVersion: 1, data: { x: 1 } });
  });
  it('refuses data from a newer version', () => {
    expect(() => migrate({ schemaVersion: 9, data: {} }, 1, {})).toThrow();
  });
});
