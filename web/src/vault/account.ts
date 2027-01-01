/** The keys of hidden accounts: contracts of `contracts/account`, which approve calls with ML-DSA-44. */
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { Address, StrKey, xdr } from "@stellar/stellar-sdk";

/** `accountsId` is the contract that opens them. It gives a key always the same address. */
export function accountOf(seed: Uint8Array, passphrase: string, accountsId: string) {
  const { publicKey, secretKey } = ml_dsa44.keygen(seed);
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: sha256(utf8ToBytes(passphrase)),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({
          address: new Address(accountsId).toScAddress(),
          salt: sha256(publicKey),
        }),
      ),
    }),
  );
  return {
    address: StrKey.encodeContract(sha256(preimage.toXdr())),
    publicKey,
    approve: (payload: Uint8Array): Uint8Array => ml_dsa44.sign(payload, secretKey),
  };
}
