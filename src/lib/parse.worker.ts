/// <reference lib="webworker" />
import { parseBuffer } from './parser';

self.onmessage = (e: MessageEvent<{ buf: ArrayBuffer; name: string; forced: Parameters<typeof parseBuffer>[2]; aov: number }>) => {
  try { self.postMessage({ ok: true, result: parseBuffer(e.data.buf, e.data.name, e.data.forced, e.data.aov) }); }
  catch (err) { self.postMessage({ ok: false, error: err instanceof Error ? err.message : 'Could not read this file.' }); }
};
