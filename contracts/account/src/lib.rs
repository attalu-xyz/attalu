//! A hidden account: it approves a call if its ML-DSA-44 key (FIPS 204) signed it, a post-quantum
//! signature. The one deployed first has no key and only opens the others. Not audited.
#![no_std]
use soroban_sdk::{
    Address, BytesN, ContractExecutable, Env, Error, Executable, Symbol, Vec,
    auth::{Context, CustomAccountInterface},
    contract, contractimpl,
    crypto::Hash,
    deploy::DeployerWithAddress,
    symbol_short,
};

const KEY: Symbol = symbol_short!("key");
const TTL: u32 = 60 * 17_280;

type PublicKey = BytesN<1312>;

/// The address comes from the key alone, so money may go there before the account is open, and
/// nobody can open it with another key.
fn place(env: &Env, key: &PublicKey) -> DeployerWithAddress {
    env.deployer().with_current_contract(env.crypto().sha256(key.as_ref()))
}

#[contract]
pub struct Account;

#[contractimpl]
impl Account {
    pub fn __constructor(env: Env, key: Option<PublicKey>) {
        if let Some(key) = key {
            env.storage().instance().set(&KEY, &key);
        }
    }

    /// Opens the account of `key`, if it is not open yet. Anyone may.
    pub fn open(env: Env, key: PublicKey) -> Address {
        env.storage().instance().extend_ttl(TTL / 2, TTL);
        let at = place(&env, &key);
        let address = at.deployed_address();
        if !address.exists() {
            let Some(Executable::Wasm(code)) = env.current_contract_address().executable() else { panic!() };
            at.deploy_contract(ContractExecutable::Wasm(code), (Some(key),));
        }
        address
    }

    pub fn is_open(env: Env, key: PublicKey) -> bool {
        place(&env, &key).deployed_address().exists()
    }
}

#[contractimpl]
impl CustomAccountInterface for Account {
    type Signature = BytesN<2420>;
    type Error = Error;

    fn __check_auth(
        env: Env,
        payload: Hash<32>,
        signature: BytesN<2420>,
        _calls: Vec<Context>,
    ) -> Result<(), Error> {
        let s = env.storage().instance();
        let key: PublicKey = s.get(&KEY).unwrap();
        env.crypto().ml_dsa_44_verify(&key, &payload.into(), &signature, &soroban_sdk::Bytes::new(&env));
        s.extend_ttl(TTL / 2, TTL);
        Ok(())
    }
}

#[cfg(test)]
mod test;
