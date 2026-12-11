import { runCapture } from '../features/capture/capture';
import type { CaptureConfig } from '../features/capture/config';
import type { CaptureKind, ScriptOutput } from '../features/capture/types';

/**
 * Injected on demand by the background worker after the user presses Capture, then it exits (spec section 7).
 * It only reads the page. Input and output are passed through globals of this script's isolated world.
 */
export default defineUnlistedScript(() => {
  const g = globalThis as unknown as {
    __duxCaptureInput?: { kind: CaptureKind; config: CaptureConfig };
    __duxCaptureOutput?: ScriptOutput;
  };
  const input = g.__duxCaptureInput;
  try {
    if (!input) throw new Error('No capture input.');
    g.__duxCaptureOutput = { ok: true, result: runCapture(document, location.href, input.kind, input.config) };
  } catch (e) {
    g.__duxCaptureOutput = { ok: false, error: e instanceof Error ? e.message : 'Capture failed.' };
  }
});
