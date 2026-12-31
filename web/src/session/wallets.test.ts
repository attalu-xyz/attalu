import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import * as sdk from "@stellar/varial-sdk";
import { beforeEach, expect, it, vi } from "vitest";
import { signerOf, type Wallet, walletsFor } from "./wallets";

vi.mock("@stellar/varial-sdk", () => ({
  isConnected: vi.fn(),
  requestAccess: vi.fn(),
  getNetworkDetails: vi.fn(),
  signTransaction: vi.fn(),
}));

const NET = Networks.TESTNET;
const [me, stranger] = [Keypair.random(), Keypair.random()];
const [varial, xbull] = walletsFor(NET) as [Wallet, Wallet, Wallet];
const unsigned = new TransactionBuilder(new Account(me.publicKey(), "1"), {
  fee: "100",
  networkPassphrase: NET,
})
  .addOperation(Operation.payment({ destination: me.publicKey(), asset: Asset.native(), amount: "1" }))
  .setTimeout(0)
  .build()
  .toXDR();
function signedBy(key: Keypair, network: string = NET) {
  const transaction = TransactionBuilder.fromXDR(unsigned, network);
  transaction.sign(key);
  return transaction.toXDR();
}
const network = (networkPassphrase: string) => ({ network: "MAINNET", networkUrl: "", networkPassphrase });

beforeEach(() => {
  delete window.xBullSDK;
  vi.mocked(sdk.isConnected).mockResolvedValue({ isConnected: true });
  vi.mocked(sdk.requestAccess).mockResolvedValue({ address: me.publicKey() });
  vi.mocked(sdk.getNetworkDetails).mockResolvedValue(network(NET));
});

it("connects Varial, and says what is missing or set wrong", async () => {
  expect(await varial.connect()).toBe(me.publicKey());
  vi.mocked(sdk.getNetworkDetails).mockResolvedValue(network(Networks.PUBLIC));
  await expect(varial.connect()).rejects.toThrow("Varial is on MAINNET");
  vi.mocked(sdk.requestAccess).mockResolvedValue({ address: "", error: { code: -4, message: "" } });
  await expect(varial.connect()).rejects.toMatchObject({ refusal: "declined" });
  vi.mocked(sdk.isConnected).mockResolvedValue({ isConnected: false });
  await expect(varial.connect()).rejects.toThrow("not installed");
  await expect(xbull.connect()).rejects.toThrow("not installed");
});

it("passes on a good signature only", async () => {
  const signer = signerOf(xbull, me.publicKey(), NET);
  const answer = vi.fn();
  window.xBullSDK = { getAddress: vi.fn(), signTransaction: answer };
  answer.mockResolvedValue({ signedTxXdr: signedBy(me) });
  expect(await signer.sign(unsigned)).toBe(signedBy(me));
  for (const wrong of [signedBy(stranger), signedBy(me, Networks.PUBLIC), unsigned]) {
    answer.mockResolvedValue({ signedTxXdr: wrong });
    await expect(signer.sign(unsigned)).rejects.toMatchObject({ refusal: "wrong-signer" });
  }
  answer.mockResolvedValue({ error: { code: -4, message: "no" } });
  await expect(signer.sign(unsigned)).rejects.toMatchObject({ refusal: "declined" });
  answer.mockRejectedValue(new Error("crashed"));
  await expect(signer.sign(unsigned)).rejects.toMatchObject({ refusal: "unknown" });
});
