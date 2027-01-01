//! Three price oracles, each asked for its last price from before a moment.
use crate::*;
use soroban_sdk::{I256, U256, contractclient};

/// Decimals prices are compared with: Reflector's own.
const DECIMALS: u32 = 14;
/// From the token's 7 decimals, and from RedStone's 8.
const TOKEN_UP: i128 = 10_000_000;
const REDSTONE_UP: i128 = 1_000_000;
/// RedStone and Chainlink write a price at least once a day, give or take their delay.
const MAX_AGE: u64 = DAY + 3600;
/// Prices RedStone keeps.
const HISTORY: u32 = 10;
/// Chainlink's rounds to look back through: more calls may not fit in one transaction.
const LOOK_BACK: u32 = 30;
/// The highest price may be this many percent above the lowest. One broken oracle would
/// otherwise move the mean as far as it likes. Each oracle alone lags by up to 0.5%.
const MAX_SPREAD: i128 = 2;

/// What the oracles call one asset; Reflector calls it by its symbol.
#[contracttype]
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Feed {
    pub redstone: String,
    pub chainlink: BytesN<32>,
}

#[contracttype]
#[derive(Clone)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}
#[contracttype]
#[derive(Clone)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}
#[contractclient(name = "ReflectorClient")]
#[allow(dead_code)]
pub trait Reflector {
    fn price(env: Env, asset: Asset, timestamp: u64) -> Option<PriceData>;
}

/// Times in milliseconds.
#[contracttype]
#[derive(Clone)]
pub struct Package {
    pub package_timestamp: u64,
    pub price: U256,
    pub write_timestamp: u64,
}
#[contractclient(name = "RedstoneClient")]
#[allow(dead_code)]
pub trait Redstone {
    fn read_price_history(env: Env, feed_id: String, limit: u32) -> Vec<Package>;
}

#[contracttype]
#[derive(Clone)]
pub struct Round {
    pub answer: I256,
    pub round_id: u64,
    pub timestamp: u64,
}
#[contractclient(name = "ChainlinkClient")]
#[allow(dead_code)]
pub trait Chainlink {
    fn latest_round(env: Env, data_id: BytesN<32>, decimals: u32) -> Round;
    fn get_round(env: Env, data_id: BytesN<32>, round_id: u64, decimals: u32) -> Round;
}

/// A price and when it was written, in seconds.
type Seen = (i128, u64);

fn reflector(env: &Env, config: &Config, t: &Target, at: u64) -> Option<Seen> {
    let client = ReflectorClient::new(env, &config.reflector);
    let p = client.try_price(&Asset::Other(t.asset.clone()), &at).ok()?.ok()??;
    Some((p.price, p.timestamp))
}
fn redstone(env: &Env, config: &Config, feed: &Feed, at: u64) -> Option<Seen> {
    let client = RedstoneClient::new(env, &config.redstone);
    let all = client.try_read_price_history(&feed.redstone, &HISTORY).ok()?.ok()?;
    let p = all.iter().filter(|p| p.write_timestamp <= at * 1000).max_by_key(|p| p.write_timestamp)?;
    Some((i128::try_from(p.price.to_u128()?).ok()?.checked_mul(REDSTONE_UP)?, p.write_timestamp / 1000))
}
fn chainlink(env: &Env, config: &Config, feed: &Feed, at: u64) -> Option<Seen> {
    let client = ChainlinkClient::new(env, &config.chainlink);
    let mut r = client.try_latest_round(&feed.chainlink, &DECIMALS).ok()?.ok()?;
    for _ in 0..LOOK_BACK {
        if r.timestamp <= at {
            return Some((r.answer.to_i128()?, r.timestamp));
        }
        r = client.try_get_round(&feed.chainlink, &r.round_id.checked_sub(1)?, &DECIMALS).ok()?.ok()?;
    }
    None
}

/// Whether the mean of the three prices at `at` is the target or more. None if one of them
/// is missing or old, or if they are too far apart.
pub fn reached(env: &Env, config: &Config, t: &Target, at: u64) -> Option<bool> {
    let feed = config.feeds.get(t.asset.clone())?;
    let seen = [
        reflector(env, config, t, at)?,
        redstone(env, config, &feed, at)?,
        chainlink(env, config, &feed, at)?,
    ];
    let fresh = seen.iter().all(|(price, when)| *price > 0 && *when <= at && at - when <= MAX_AGE);
    let prices = seen.map(|(price, _)| price);
    let (low, high) = (*prices.iter().min()?, *prices.iter().max()?);
    // Checked: an absurd price must read as no price.
    if !fresh || high.checked_sub(low)?.checked_mul(100)? > low.checked_mul(MAX_SPREAD)? {
        return None;
    }
    // The mean against the target, times three: nothing to round.
    let sum = low.checked_mul(3)?.checked_add(prices.iter().map(|p| p - low).sum())?;
    Some(sum >= t.price.checked_mul(3 * TOKEN_UP)?)
}
