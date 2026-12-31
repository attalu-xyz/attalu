// @vitest-environment node
import { expect, it, vi } from "vitest";
import { createProver, type Request } from "./client";

function fake() {
  const sent: Request[] = [];
  const worker = {
    postMessage: (m: Request) => sent.push(m),
    terminate: vi.fn(),
    onmessage: (_: { data: unknown }) => {},
    onerror: (_: { preventDefault(): void }) => {},
  };
  return { worker, sent };
}

it("starts on first use, rejects all calls when the worker dies, then starts again", async () => {
  const workers: ReturnType<typeof fake>[] = [];
  const prover = createProver(() => {
    workers.push(fake());
    return workers.at(-1)?.worker as unknown as Worker;
  });
  expect(workers).toHaveLength(0);

  const sk = new Uint8Array(24);
  const bad = prover.leaf(sk);
  workers[0]?.worker.onmessage({ data: { id: 1, error: "secret must be 24 bytes", fatal: false } });
  await expect(bad).rejects.toThrow("24 bytes");

  const two = [prover.leaf(sk), prover.nullifier(sk)];
  workers[0]?.worker.onerror({ preventDefault: () => {} });
  for (const call of two) await expect(call).rejects.toThrow("the prover stopped");
  expect(workers[0]?.worker.terminate).toHaveBeenCalled();

  const after = prover.leaf(sk);
  expect(workers).toHaveLength(2);
  workers[1]?.worker.onmessage({ data: { id: workers[1].sent[0]?.id, error: "unreachable", fatal: true } });
  await expect(after).rejects.toThrow("unreachable");
  expect(workers[1]?.worker.terminate).toHaveBeenCalled();
});
