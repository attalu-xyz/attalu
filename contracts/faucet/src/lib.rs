//! Hands out test dollars to anybody, so that a new wallet can bet at once. Never for real money:
//! this contract is the token's admin, and it says yes to everyone.
#![no_std]
use soroban_sdk::{Address, Env, contract, contractimpl, symbol_short, token::StellarAssetClient};

const DRIP: i128 = 1_000 * 10_000_000;

#[contract]
pub struct Faucet;

#[contractimpl]
impl Faucet {
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&symbol_short!("token"), &token);
    }

    /// Opens the trustline of `who` if there is none, which is why it needs their signature.
    pub fn drip(env: Env, who: Address) {
        who.require_auth();
        env.storage().instance().extend_ttl(100_000, 500_000);
        let token: Address = env.storage().instance().get(&symbol_short!("token")).unwrap();
        let token = StellarAssetClient::new(&env, &token);
        token.trust(&who);
        token.mint(&who, &DRIP);
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, token::TokenClient};

    #[test]
    fn drips_only_for_the_one_who_signs() {
        let env = Env::default();
        let token = env.register_stellar_asset_contract_v2(Address::generate(&env)).address();
        let id = env.register(Faucet, (&token,));
        let who = Address::generate(&env);
        assert!(FaucetClient::new(&env, &id).try_drip(&who).is_err());
        env.mock_all_auths();
        StellarAssetClient::new(&env, &token).set_admin(&id);
        env.set_auths(&[]);
        assert!(FaucetClient::new(&env, &id).try_drip(&who).is_err());
        env.mock_all_auths();
        FaucetClient::new(&env, &id).drip(&who);
        FaucetClient::new(&env, &id).drip(&who);
        assert_eq!(TokenClient::new(&env, &token).balance(&who), 2 * DRIP);
    }
}
