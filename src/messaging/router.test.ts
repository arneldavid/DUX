import { describe, expect, it } from 'vitest';
import { DuxError } from '../shared/errors';
import { dispatch, type Handlers } from './router';

describe('dispatch', () => {
  const handlers = {
    'panel.mode': () => ({ sidePanel: true }),
    'settings.get': () => {
      throw new DuxError('no_api_key', 'Add your key.');
    },
  } as unknown as Handlers;

  it('wraps a result in an ok envelope', async () => {
    expect(await dispatch(handlers, { type: 'panel.mode' })).toEqual({ ok: true, data: { sidePanel: true } });
  });
  it('turns a DuxError into a friendly error envelope', async () => {
    expect(await dispatch(handlers, { type: 'settings.get' })).toEqual({
      ok: false,
      error: { code: 'no_api_key', message: 'Add your key.' },
    });
  });
  it('rejects unknown message types', async () => {
    const r = await dispatch(handlers, { type: 'nope' });
    expect(r.ok).toBe(false);
  });
});
