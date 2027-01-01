/** The recovery phrase of the chain vault and every key that comes out of it. */
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { generateMnemonic, mnemonicToEntropy, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import type { Recovery } from "./vault";

/** `key` names the network and the vault, so that each has its own phrase. */
export function phraseRecovery(storage: Storage, key: string): Recovery {
  // A record that cannot be read throws: it must never be overwritten by a new phrase.
  const stored = (): { phrase: string; saved: boolean } | null => {
    const text = storage.getItem(key);
    return text ? JSON.parse(text) : null;
  };
  const store = (phrase: string, saved: boolean) => storage.setItem(key, JSON.stringify({ phrase, saved }));

  return {
    exists: () => stored() !== null,
    phrase() {
      const have = stored();
      if (have) return have.phrase;
      const phrase = generateMnemonic(wordlist, 128);
      store(phrase, false);
      return phrase;
    },
    confirmSaved() {
      const have = stored();
      if (have) store(have.phrase, true);
    },
    isSaved: () => stored()?.saved ?? false,
    restore(typed) {
      const words = typed.trim().toLowerCase().split(/\s+/);
      const phrase = words.join(" ");
      if (words.length !== 12 || !validateMnemonic(phrase, wordlist))
        throw new Error("not a recovery phrase");
      // Whoever typed the words has them.
      store(phrase, true);
    },
  };
}

export interface Keys {
  /** Names this phrase in the device's records without giving it away. */
  id: string;
  /** The 24 bytes behind note `number`. */
  noteSecret(number: number): Uint8Array;
  /** The ML-DSA-44 seed of the hidden account of one market. */
  accountSeed(marketId: number): Uint8Array;
  /** The Ed25519 seed of the account that pays the fees of that hidden account. */
  feeSeed(marketId: number): Uint8Array;
  /** The Ed25519 seed of the hidden account itself, as it was before ML-DSA. */
  oldAccountSeed(marketId: number): Uint8Array;
}

/** Changing anything here loses the money of everybody who has a phrase. */
export function keysOf(phrase: string, passphrase: string, vaultId: string): Keys {
  const entropy = mnemonicToEntropy(phrase, wordlist);
  const salt = utf8ToBytes("stellar-prediction-market 1");
  // A JSON array, so that no two purposes, networks, vaults or numbers can spell the same bytes.
  const derive = (
    purpose: "note" | "account" | "ml-dsa-44" | "fees" | "record",
    number: number,
    length: number,
  ) =>
    hkdf(sha256, entropy, salt, utf8ToBytes(JSON.stringify([purpose, passphrase, vaultId, number])), length);
  return {
    id: bytesToHex(derive("record", 0, 8)),
    noteSecret: (number) => derive("note", number, 24),
    accountSeed: (marketId) => derive("ml-dsa-44", marketId, 32),
    feeSeed: (marketId) => derive("fees", marketId, 32),
    oldAccountSeed: (marketId) => derive("account", marketId, 32),
  };
}
