import type { Prover, Reply, Request, Words } from "./client";
import init, { leaf, nullifier, parent, prove } from "./pkg/prover";

const calls: Record<keyof Prover, (...args: never[]) => unknown> = {
  leaf,
  nullifier,
  parent,
  prove: (sk: Uint8Array, index: number, siblings: Words[], ctx: Words) => {
    if (siblings.some((s) => s.length !== 36)) throw new Error("siblings must be 36 bytes each");
    const joined = new Uint8Array(36 * siblings.length);
    siblings.forEach((s, level) => {
      joined.set(s, 36 * level);
    });
    const out = prove(sk, index, joined, ctx);
    return { publics: out.slice(0, 116), proof: out.slice(116) };
  },
};

const ready = init();

self.onmessage = async ({ data: { id, method, args } }: MessageEvent<Request>) => {
  let loaded = false;
  try {
    await ready;
    loaded = true;
    self.postMessage({ id, ok: calls[method](...(args as never[])) } satisfies Reply);
  } catch (e) {
    // After a trap the wasm memory cannot be trusted: the client starts a new worker.
    const fatal = !loaded || e instanceof WebAssembly.RuntimeError || e instanceof RangeError;
    self.postMessage({ id, error: e instanceof Error ? e.message : String(e), fatal } satisfies Reply);
  }
};
