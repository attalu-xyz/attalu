/** The Freighter browser extension as a `Signer`. */
import { isConnected, requestAccess, signTransaction } from "@stellar/freighter-api";
import { ExchangeError, type Signer } from "../exchange/exchange";
import { NotReady } from "./refusals";

/** The extension's code for "the user rejected this request"; the library does not export it. */
const DECLINED = -4;

function refuse(error: { code: number; message: string }): never {
  throw new ExchangeError(error.code === DECLINED ? "declined" : "unknown", { cause: error });
}

export async function connectFreighter(networkPassphrase: string): Promise<Signer> {
  if (!(await isConnected()).isConnected) {
    throw new NotReady("Freighter is not installed. Add the extension, then connect again.");
  }
  const { address, error } = await requestAccess();
  if (error) refuse(error);
  return {
    address,
    async sign(transactionXdr) {
      const signed = await signTransaction(transactionXdr, { networkPassphrase, address });
      if (signed.error) refuse(signed.error);
      return signed.signedTxXdr;
    },
  };
}
