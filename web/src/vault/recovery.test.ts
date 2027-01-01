// @vitest-environment node
import { bytesToHex } from "@noble/hashes/utils.js";
import { Keypair } from "@stellar/stellar-sdk";
import { expect, it } from "vitest";
import { keysOf, phraseRecovery } from "./recovery";

const PASSPHRASE = "Standalone Network ; February 2017";
const VAULT = "CBUD5JDW464JL42NYV66NL46JEVE2MCTLJPHPGZP3CNQLUU6FJXBCTT3";
const PHRASE = `${"abandon ".repeat(11)}about`;

function memory(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
  } as Storage;
}

/**
 * The money of a phrase sits at these keys. If this fails, the change loses it. The numbers were
 * computed with Python's hmac, not with the code under test.
 */
it("derives the same keys from a phrase for ever", () => {
  const keys = keysOf(PHRASE, PASSPHRASE, VAULT);
  const all = [keys.noteSecret(0), keys.noteSecret(1)];
  all.push(keys.oldAccountSeed(1), keys.accountSeed(1), keys.feeSeed(1));
  expect(all.map(bytesToHex)).toEqual([
    "ee647bdf63e129074f365611549af0218564ede8980680b8",
    "306da979701def4a1727dd8901a5d8bcb8605e189882e93a",
    "6e0370354943e380bb0643d1e073ec3ed212ce2a26a87ae8a102c944245bacb4",
    "6b0748bc0767c7266d1cf9649c2bf0837d302ed3eeb8f131668b828981003117",
    "eedd17fea6b95ce19ac565b62d74c55f5eec1cbb3a31f1ed865f5717efc60aff",
  ]);
  expect(keys.id).toBe("16eee3cdc37693e7");
  expect(Keypair.fromRawEd25519Seed(keys.oldAccountSeed(1) as Buffer).publicKey()).toBe(
    "GBFM225ISRUKAAAEK3EW3WU5F3ZA4SKPS26NUI2TKM55KV6PVHVI54AT",
  );
});

it("gives another network or vault other keys", () => {
  const secret = (passphrase: string, vault: string) =>
    bytesToHex(keysOf(PHRASE, passphrase, vault).noteSecret(0));
  const all = [secret(PASSPHRASE, VAULT), secret("another", VAULT), secret(PASSPHRASE, "another")];
  expect(new Set(all).size).toBe(3);
});

it("makes twelve words once, remembers that they were saved, and takes them back", () => {
  const storage = memory();
  const recovery = phraseRecovery(storage, "k");
  expect([recovery.exists(), recovery.isSaved()]).toEqual([false, false]);
  const phrase = recovery.phrase();
  expect(phrase.split(" ")).toHaveLength(12);
  expect([recovery.phrase(), recovery.isSaved()]).toEqual([phrase, false]);
  recovery.confirmSaved();
  expect(phraseRecovery(storage, "k").isSaved()).toBe(true);
  recovery.restore(`  ${PHRASE.toUpperCase()}\n`);
  expect([recovery.phrase(), recovery.isSaved()]).toEqual([PHRASE, true]);
});

it("refuses words that are not a phrase, and keeps what is there", () => {
  const recovery = phraseRecovery(memory(), "k");
  const phrase = recovery.phrase();
  // Wrong checksum, too short, and a valid phrase of 24 words.
  const bad = ["", "abandon ".repeat(12), "abandon ".repeat(11), `${"abandon ".repeat(23)}art`];
  for (const words of bad) expect(() => recovery.restore(words)).toThrow();
  expect(recovery.phrase()).toBe(phrase);
});
