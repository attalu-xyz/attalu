// @vitest-environment node
import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { initSync, parent } from "./pkg/prover";
import { createTree } from "./tree";
// Made by `cargo run --manifest-path prover/web/Cargo.toml --example vectors`.
import vectors from "./tree.vectors.json";

const bytes = (hex: string) => new Uint8Array(Buffer.from(hex, "hex"));
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
let calls = 0;
const hash = async (l: Uint8Array, r: Uint8Array) => {
  calls++;
  return parent(l, r);
};

beforeAll(() => {
  initSync({ module: readFileSync(new URL("./pkg/prover_bg.wasm", import.meta.url)) });
});

it("equals the contract's tree, built at once or leaf by leaf", async () => {
  const grown = createTree(hash);
  for (const { count, index, root, siblings } of vectors.cases) {
    const fresh = createTree(hash);
    fresh.append(vectors.leaves.slice(0, count).map(bytes));
    grown.append(vectors.leaves.slice(grown.count(), count).map(bytes));
    for (const tree of [fresh, grown]) {
      expect(hex(await tree.root())).toBe(root);
      if (count === 0) continue;
      const path = await tree.path(index);
      expect(path.siblings.map(hex)).toEqual(siblings);
      expect(hex(path.root)).toBe(root);
    }
  }
});

it("hashes one path per appended leaf, and nothing twice", async () => {
  const tree = createTree(hash);
  tree.append(vectors.leaves.map(bytes));
  await tree.root();
  calls = 0;
  await tree.root();
  expect(calls).toBe(0);
  tree.append([bytes(vectors.leaves[0] as string)]);
  await tree.path(35);
  expect(calls).toBe(32);
});

it("recovers after a failed hash, and refuses a leaf it does not have", async () => {
  let fail = false;
  const tree = createTree(async (l, r) => {
    if (fail) throw new Error("dead worker");
    return parent(l, r);
  });
  await tree.root();
  tree.append(vectors.leaves.map(bytes));
  fail = true;
  await expect(tree.root()).rejects.toThrow("dead worker");
  fail = false;
  expect(hex(await tree.root())).toBe(vectors.cases.at(-1)?.root);
  await expect(tree.path(35)).rejects.toThrow("no such leaf");
  await expect(tree.path(-1)).rejects.toThrow("no such leaf");
});
