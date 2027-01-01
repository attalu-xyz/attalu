//! What the key approves. Opening accounts takes the compiled contract: `scripts/local.sh test` does that.
use super::*;
use ml_dsa::{MlDsa44, SigningKey};
use soroban_sdk::{IntoVal, InvokeError, vec};

fn key(seed: u8) -> SigningKey<MlDsa44> {
    SigningKey::from_seed(&[seed; 32].into())
}
fn public(env: &Env, key: &SigningKey<MlDsa44>) -> PublicKey {
    BytesN::from_array(env, &key.expanded_key().verifying_key().encode().into())
}

#[test]
fn approves_what_its_key_signed_and_nothing_else() {
    let env = Env::default();
    let own = key(1);
    let account = env.register(Account, (Some(public(&env, &own)),));
    let (payload, other) = ([7; 32], [8; 32]);
    let check = |account: &Address, signer: &SigningKey<MlDsa44>, signed: &[u8], context: &[u8]| {
        let signature = signer.expanded_key().sign_deterministic(signed, context).unwrap().encode();
        let signature: BytesN<2420> = BytesN::from_array(&env, &signature.into());
        let payload = BytesN::from_array(&env, &payload);
        env.try_invoke_contract_check_auth::<InvokeError>(
            account,
            &payload,
            signature.into_val(&env),
            &vec![&env],
        )
        .is_ok()
    };
    assert!(check(&account, &own, &payload, b""));
    assert!(!check(&account, &key(2), &payload, b""));
    assert!(!check(&account, &own, &other, b""));
    assert!(!check(&account, &own, &payload, b"another use of the key"));
    // The one without a key approves nothing.
    let first = env.register(Account, (None::<PublicKey>,));
    assert!(!check(&first, &own, &payload, b""));
}
