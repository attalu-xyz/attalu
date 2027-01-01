import { expect, test } from "vitest";
import { keyFile, keyInFile } from "./key-file";

const KEY = "acorn album almond";

test("the key comes back out of its file, also after a Windows editor saved it", () => {
  expect(keyInFile(keyFile(KEY, "example.org"))).toBe(KEY);
  expect(keyInFile(`${keyFile(KEY, "example.org").replaceAll("\n", "\r\n")}\r\n`)).toBe(KEY);
  expect(keyInFile(KEY)).toBe(KEY);
  expect(keyInFile("")).toBe("");
});
