/** The vault key as a file: words to read, and the key alone on the last line. */

export const keyFile = (phrase: string, site: string) => `Vault key for ${site}

It opens your private vault: every note and every private bet in it.
Whoever has this file can take that money. Keep it to yourself.
This is not the phrase of your wallet, and your wallet cannot replace it.

${phrase}
`;

/** The key in a key file, or in whatever else was given. */
export const keyInFile = (text: string) => text.trim().split("\n").at(-1)?.trim() ?? "";

export function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers read the blob only after the click has returned.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
