/** Nine field elements, 36 bytes: a leaf, a nullifier, a tree node or a context. */
export type Words = Uint8Array;

export interface Proof {
  /** 116 bytes, as the vault's `spend` takes them. */
  publics: Uint8Array;
  proof: Uint8Array;
}

/** `sk` is 24 random bytes. Every method rejects on bad input and when the worker dies. */
export interface Prover {
  leaf(sk: Uint8Array): Promise<Words>;
  nullifier(sk: Uint8Array): Promise<Words>;
  parent(left: Words, right: Words): Promise<Words>;
  /** `siblings` are the 32 of the leaf number `index`, leaves first. */
  prove(sk: Uint8Array, index: number, siblings: Words[], ctx: Words): Promise<Proof>;
}

export type Request = { id: number; method: keyof Prover; args: unknown[] };
export type Reply = { id: number; ok: unknown } | { id: number; error: string; fatal: boolean };

type Waiting = { resolve(value: never): void; reject(error: Error): void };

/** The worker starts on the first call, and again on the first call after it died. */
export function createProver(
  spawn = () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
): Prover {
  let worker: Worker | undefined;
  let lastId = 0;
  const waiting = new Map<number, Waiting>();

  function die(why: string) {
    worker?.terminate();
    worker = undefined;
    for (const call of waiting.values()) call.reject(new Error(why));
    waiting.clear();
  }

  function start() {
    const w = spawn();
    w.onmessage = ({ data }: MessageEvent<Reply>) => {
      if ("error" in data && data.fatal) return die(data.error);
      const call = waiting.get(data.id);
      waiting.delete(data.id);
      if ("error" in data) call?.reject(new Error(data.error));
      else call?.resolve(data.ok as never);
    };
    w.onerror = (event) => {
      event.preventDefault();
      die("the prover stopped");
    };
    w.onmessageerror = () => die("the prover sent an unreadable answer");
    return w;
  }

  const call = <T>(method: keyof Prover, ...args: unknown[]) =>
    new Promise<T>((resolve, reject) => {
      worker ??= start();
      const id = ++lastId;
      worker.postMessage({ id, method, args } satisfies Request);
      waiting.set(id, { resolve, reject });
    });

  return {
    leaf: (sk) => call("leaf", sk),
    nullifier: (sk) => call("nullifier", sk),
    parent: (left, right) => call("parent", left, right),
    prove: (sk, index, siblings, ctx) => call("prove", sk, index, siblings, ctx),
  };
}
