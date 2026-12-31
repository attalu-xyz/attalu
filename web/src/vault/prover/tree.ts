import type { Words } from "./client";

const DEPTH = 32;

export interface Path {
  root: Words;
  /** 32 nodes, leaves first. */
  siblings: Words[];
}

export interface Tree {
  /** Adds leaves in the order of the contract's `leaves`. Hashing waits until it is needed. */
  append(leaves: readonly Words[]): void;
  count(): number;
  root(): Promise<Words>;
  path(index: number): Promise<Path>;
}

/** The vault's tree, rebuilt from its leaves. `parent` is the prover's. */
export function createTree(parent: (left: Words, right: Words) => Promise<Words>): Tree {
  const levels: Words[][] = Array.from({ length: DEPTH + 1 }, () => []);
  const [leaves = []] = levels;
  // empty[h] is the root of an empty tree of height h. An empty leaf is all zeros.
  const empty: Words[] = [new Uint8Array(36)];
  let hashed = 0;
  let queue: Promise<unknown> = Promise.resolve();

  const node = (level: number, i: number, count: number) =>
    (i < Math.ceil(count / 2 ** level) ? levels[level]?.[i] : empty[level]) as Words;

  /** Rehashes what the leaves after `hashed` changed. A failure leaves `hashed` as it was. */
  async function hash(count: number) {
    if (count === hashed && empty[DEPTH]) return;
    for (let level = 1; level <= DEPTH; level++) {
      const below = empty[level - 1] as Words;
      empty[level] ??= await parent(below, below);
      const row = levels[level] as Words[];
      for (let i = Math.floor(hashed / 2 ** level); i < Math.ceil(count / 2 ** level); i++) {
        row[i] = await parent(node(level - 1, 2 * i, count), node(level - 1, 2 * i + 1, count));
      }
    }
    hashed = count;
  }

  /** One at a time, so that a reader never sees a level half rehashed. */
  function read<T>(of: (count: number) => T): Promise<T> {
    const result = queue.then(async () => {
      const count = leaves.length;
      await hash(count);
      return of(count);
    });
    queue = result.catch(() => {});
    return result;
  }

  const root = (count: number) => node(DEPTH, 0, count);

  return {
    append: (more) => {
      for (const leaf of more) leaves.push(leaf);
    },
    count: () => leaves.length,
    root: () => read(root),
    path: (index) =>
      read((count) => {
        if (!Number.isInteger(index) || index < 0 || index >= count) throw new Error("no such leaf");
        const siblings = Array.from({ length: DEPTH }, (_, level) => {
          const i = Math.floor(index / 2 ** level);
          return node(level, i % 2 ? i - 1 : i + 1, count);
        });
        return { root: root(count), siblings };
      }),
  };
}
