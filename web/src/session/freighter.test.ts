import * as api from "@stellar/freighter-api";
import { beforeEach, expect, it, vi } from "vitest";
import { connectFreighter } from "./freighter";

vi.mock("@stellar/freighter-api", () => ({
  isConnected: vi.fn(),
  requestAccess: vi.fn(),
  signTransaction: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(api.isConnected).mockResolvedValue({ isConnected: true });
  vi.mocked(api.requestAccess).mockResolvedValue({ address: "GME" });
});

it("signs through the extension for the connected address", async () => {
  vi.mocked(api.signTransaction).mockResolvedValue({ signedTxXdr: "signed", signerAddress: "GME" });
  const signer = await connectFreighter("Test Network");
  expect([signer.address, await signer.sign("xdr")]).toEqual(["GME", "signed"]);
  expect(api.signTransaction).toHaveBeenCalledWith("xdr", {
    networkPassphrase: "Test Network",
    address: "GME",
  });
});

it("tells a rejection from other failures", async () => {
  const signer = await connectFreighter("Test Network");
  for (const [code, refusal] of [
    [-4, "declined"],
    [-1, "unknown"],
  ] as const) {
    vi.mocked(api.signTransaction).mockResolvedValue({
      signedTxXdr: "",
      signerAddress: "",
      error: { code, message: "" },
    });
    await expect(signer.sign("xdr")).rejects.toMatchObject({ refusal });
  }
});

it("says when the extension is missing", async () => {
  vi.mocked(api.isConnected).mockResolvedValue({ isConnected: false });
  await expect(connectFreighter("Test Network")).rejects.toThrow("Freighter is not installed");
});
