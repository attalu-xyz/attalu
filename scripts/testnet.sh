#!/usr/bin/env bash
# The app's contracts on Stellar's public test network. Everybody can see them and use them.
# deploy: new keys, contracts, settings for the app. seed: a few markets with prices.
# relayer: pay the fees of hidden accounts, from this machine.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
RPC=https://soroban-testnet.stellar.org
FRIENDBOT=https://friendbot.stellar.org/
PASSPHRASE="Test SDF Network ; September 2015"
# An hour, so that one can watch a market being settled. On mainnet a day.
WINDOW=3600
# developers.stellar.org/docs/data/oracles/oracle-providers
REFLECTOR=CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63
REDSTONE=CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3
CHAINLINK=CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4
# The admins' keys in here decide disputed markets: keep them. Fixed, so that no setting of the
# caller mixes these keys with those of the local network.
export STELLAR_CONFIG_HOME=$HOME/.local/state/pm-testnet
ENV_FILE=$ROOT/web/.env.testnet

. "$ROOT/scripts/lib.sh"

seed() {
  [[ -f $ENV_FILE ]] || die "run deploy first"
  guard
  MARKET=$(config VITE_MARKET_ID)
  [[ $("$STELLAR" contract invoke --id "$MARKET" --source-account pm-admin -- count) == 0 ]] || die "there are markets already"
  local who
  for who in alice bob; do
    person $who
    send $who "$(config VITE_FAUCET_ID)" drip --who "$(address $who)"
  done

  until_date() { echo $(($(date -ud "$1" +%s) - $(date +%s))); }
  open alice "$(until_date 2027-04-01)" "Will Stellar mainnet run protocol 31 or later on 1 April 2027?" \
    "YES if a mainnet RPC node reports protocolVersion 31 or higher in getNetwork at 00:00 UTC on 1 April 2027." \
    "getNetwork of any Stellar mainnet RPC node"
  open bob "$(until_date 2027-04-15)" "Will Hanoi reach 35 °C before 15 April 2027?" \
    "YES if the daily maximum temperature at 21.03 N, 105.85 E is 35.0 °C or more on any day from 1 January to 14 April 2027, Hanoi time." \
    "archive-api.open-meteo.com, temperature_2m_max"
  # A price market, in the words the app uses for one.
  send alice "$(config VITE_ORACLE_ID)" open --creator "$(address alice)" --asset BTC --price 600000000000 \
    --opens "$(date -ud 2027-02-01 +%s)" --question "Will BTC cost \$60,000 or more at 2027-02-01 00:00 UTC?" \
    --rules "YES wins only if: the mean price of BTC in US dollars given by the oracles Reflector, RedStone and Chainlink on Stellar is \$60,000 or more at the closing time, 2027-02-01 00:00 UTC.

In every other case, NO wins." --source "Reflector, RedStone and Chainlink on Stellar"
  open bob "$(until_date 2028-01-01)" "Will Artemis III lift off before 2028?" \
    "YES if the rocket of NASA's Artemis III mission leaves the pad before 00:00 UTC on 1 January 2028." "nasa.gov"

  # Something to buy on both sides, and one trade each.
  local m p
  for m in 1 2 3 4; do
    p=$((30 + m * 8))
    bid alice $m 0 $p 60
    bid bob $m 1 $((97 - p)) 60
    bid bob $m 1 $((100 - p)) 20
  done
  echo "seeded: 4 markets. No made-up deposits: the vault's crowd is real people or nobody."
}

case ${1:-} in
deploy)
  [[ ! -f $ENV_FILE ]] || die "$ENV_FILE exists. Remove it to deploy anew; the markets of the old contracts stay behind."
  [[ ! -d $STELLAR_CONFIG_HOME ]] || die "$STELLAR_CONFIG_HOME has keys of an earlier deployment. Move them away first."
  guard
  mkdir -p -m 700 "$STELLAR_CONFIG_HOME"
  deploy
  cat "$ENV_FILE"
  ;;
seed) seed ;;
relayer) relayer ;;
*) die "usage: testnet.sh deploy|seed|relayer" ;;
esac
