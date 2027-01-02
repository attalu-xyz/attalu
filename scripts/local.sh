#!/usr/bin/env bash
# A Stellar network on this machine only, with the app's contracts on it.
# network: start it. deploy: the contracts on it. up: both. seed: people, markets, trades, deposits. down: remove it.
# relayer: pay the fees of hidden accounts. test: run the adapter and the relayer against it.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
NAME=pm-local-stellar
PORT=${PM_PORT:-8000}
HOST=http://127.0.0.1:$PORT
RPC=$HOST/rpc
FRIENDBOT=$HOST/friendbot
PASSPHRASE="Standalone Network ; February 2017"
WINDOW=${PM_WINDOW:-20}
# Keys of this throwaway network only, outside the repository. Never taken from the caller, whose
# STELLAR_CONFIG_HOME may hold the test network's keys: `up` writes new ones over them.
export STELLAR_CONFIG_HOME=$HOME/.local/state/pm-local-stellar
ENV_FILE=$ROOT/web/.env.local

. "$ROOT/scripts/lib.sh"

healthy() { rpc getHealth | grep -q '"status":"healthy"'; }

setting() { grep -o "\"$1\": *\"\\?[0-9]*" <<<"$SETTINGS" | grep -o '[0-9]*$'; }
# At least what testnet allows, and not unlimited.
limits_ok() {
  SETTINGS=$("$STELLAR" network settings --output json)
  local cpu tx code
  cpu=$(setting tx_max_instructions) tx=$(setting tx_max_size_bytes) code=$(setting contract_max_size_bytes)
  ((cpu >= 400000000 && cpu <= 1000000000 && tx >= 132096 && tx <= 1000000 && code >= 131072 && code <= 1000000))
}

# A fresh network, without contracts.
network() {
  command -v docker >/dev/null || die "docker is not installed"
  [[ -x $STELLAR ]] || die "no stellar CLI, set STELLAR"
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker run -d --name "$NAME" -p "127.0.0.1:$PORT:8000" stellar/quickstart:latest \
    --local --limits testnet --enable core,rpc >/dev/null
  wait_for 180 "the RPC" healthy
  guard
  wait_for 120 "testnet limits" limits_ok
  echo "network: $RPC. Next: scripts/local.sh deploy"
}

# The contracts on the running network, and the app's settings for them.
contracts() {
  [[ -x $STELLAR ]] || die "no stellar CLI, set STELLAR"
  guard
  deploy
  local market=$(config VITE_MARKET_ID) vault=$(config VITE_VAULT_ID)
  echo "deployed: market $market, vault $vault. Keys in $STELLAR_CONFIG_HOME."
  echo "Next: scripts/local.sh seed. Stop: scripts/local.sh down"
}

up() {
  network
  contracts
}

# A note leaf nobody can spend, which is all the crowd needs: nine words below the field's prime.
leaf() {
  local i out=""
  for i in 1 2 3 4 5 6 7 8 9; do out+=$(openssl rand -hex 3)00; done
  echo "$out"
}

seed() {
  [[ -f $ENV_FILE ]] || die "run up first"
  guard
  MARKET=$(config VITE_MARKET_ID)
  local token vault issuer who
  token=$(config VITE_TOKEN_ID) vault=$(config VITE_VAULT_ID) issuer=$(address issuer)
  [[ $("$STELLAR" contract invoke --id "$MARKET" --source-account pm-admin -- count) == 0 ]] ||
    die "already seeded, run up again for a fresh network"

  for who in alice bob carol dan; do
    person $who
    "$STELLAR" tx new change-trust --source-account pm-$who --line "USDC:$issuer" >/dev/null
    "$STELLAR" tx new payment --source-account pm-issuer --destination "$(address $who)" \
      --asset "USDC:$issuer" --amount 50000000000 >/dev/null
  done

  # Markets 1 and 2 close soon, to have one waiting for a result and one resolved.
  open alice 90 "Did it rain in Hanoi on the day this network started?" \
    "YES if the national weather service reports rain in Hanoi on that day." "National weather service daily report"
  open bob 90 "Did the first block of the day arrive before noon UTC?" \
    "YES if the first block of the day closed before 12:00 UTC." "Any Stellar block explorer"
  open carol 7776000 "Will Vietnam win the next AFF Cup?" \
    "YES if Vietnam wins the final of the next AFF Championship. A cancelled tournament is NO." "aseanutdfc.com"
  open dan 15552000 "Will a crewed mission fly around the Moon again before July?" \
    "YES if a crewed spacecraft passes behind the Moon before 1 July, UTC." "nasa.gov mission reports"
  open alice 2592000 "Will the next Stellar protocol upgrade reach mainnet this month?" \
    "YES if mainnet reports a higher protocol version before the closing time." "stellar.org status page"
  open bob 31536000 "Will this year be the warmest on record?" \
    "YES if the yearly global mean published for this year is the highest in the series." "WMO State of the Global Climate"

  # Two bids that add up to a dollar or more trade; the rest stays in the book.
  local m p
  for m in 1 2 3 4 5; do
    p=$((35 + m * 7))
    bid alice $m 0 $p 40
    bid bob $m 1 $((100 - p)) 40
    bid carol $m 0 $((p + 4)) 25
    bid dan $m 1 $((96 - p)) 25
    bid alice $m 0 $((p - 3)) 30
    bid bob $m 1 $((97 - p)) 20
    bid carol $m 1 $((100 - p - 8)) 15
  done
  # One sale, so the book also holds a ticket order.
  bid bob 3 0 68 10 true

  for who in alice bob carol; do
    send $who "$vault" deposit --from "$(address $who)" \
      --leaves "[\"$(leaf)\",\"$(leaf)\",\"$(leaf)\",\"$(leaf)\"]" >/dev/null
  done

  local closes
  closes=$("$STELLAR" contract invoke --id "$MARKET" --source-account pm-admin -- get_market --id 2 |
    grep -o '"opens": *"\?[0-9]*' | grep -o '[0-9]*$')
  while (($(date +%s) <= closes + 5)); do sleep 2; done
  local oracle=$(config VITE_ORACLE_ID)
  send alice "$oracle" answer --who "$(address alice)" --id 1 --side 0
  wait_for 120 "the answer to stand" send alice "$oracle" settle --id 1
  echo "seeded: 6 markets (1 resolved YES, 2 waiting), 12 vault deposits, alice bob carol dan with \$5,000 each. token $token"
}

down() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -f "$ENV_FILE"
}

run_tests() {
  guard
  cd "$ROOT/web"
  CHAIN_TEST=1 CHAIN_ADMIN_SECRETS="$(for a in admin admin2 admin3; do "$STELLAR" keys secret pm-$a; done | xargs)" \
    CHAIN_ISSUER_SECRET=$("$STELLAR" keys secret pm-issuer) \
    npx vitest run src/exchange/chain src/vault/relayer "$@"
}

case ${1:-} in
network) network ;;
deploy) contracts ;;
up) up ;;
seed) seed ;;
relayer) relayer ;;
down) down ;;
test)
  shift
  run_tests "$@"
  ;;
*) die "usage: local.sh network|deploy|up|seed|relayer|down|test" ;;
esac
