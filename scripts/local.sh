#!/usr/bin/env bash
# A Stellar network on this machine only, with the app's contracts on it.
# up: start it and deploy. seed: people, markets, trades, deposits. down: remove it.
# test: run the adapter against it.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
NAME=pm-local-stellar
PORT=${PM_PORT:-8000}
HOST=http://127.0.0.1:$PORT
PASSPHRASE="Standalone Network ; February 2017"
STELLAR=${STELLAR:-$(command -v stellar || echo "$HOME/.local/share/stellar-cli-30/stellar")}
# Keys of this throwaway network only, outside the repository.
export STELLAR_CONFIG_HOME=${STELLAR_CONFIG_HOME:-$HOME/.local/state/pm-local-stellar}
export STELLAR_RPC_URL=$HOST/rpc STELLAR_NETWORK_PASSPHRASE=$PASSPHRASE STELLAR_NO_UPDATE_CHECK=true
unset STELLAR_NETWORK STELLAR_ACCOUNT
export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-$ROOT/target}
ENV_FILE=$ROOT/web/.env.local

die() { echo "local.sh: $*" >&2; exit 1; }

rpc() { curl -sS -m 10 "$HOST/rpc" -H 'content-type: application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\"}"; }

guard() {
  rpc getNetwork | grep -qF "\"passphrase\":\"$PASSPHRASE\"" || die "$HOST is not the local network, refusing"
}

# wait_for <seconds> <what> <command...>
wait_for() {
  local until=$((SECONDS + $1)) what=$2
  shift 2
  until "$@" >/dev/null 2>&1; do
    ((SECONDS < until)) || die "gave up waiting for $what (docker logs $NAME)"
    sleep 2
  done
}

healthy() { rpc getHealth | grep -q '"status":"healthy"'; }

setting() { grep -o "\"$1\": *\"\\?[0-9]*" <<<"$SETTINGS" | grep -o '[0-9]*$'; }
# At least what testnet allows, and not unlimited.
limits_ok() {
  SETTINGS=$("$STELLAR" network settings --output json)
  local cpu tx code
  cpu=$(setting tx_max_instructions) tx=$(setting tx_max_size_bytes) code=$(setting contract_max_size_bytes)
  ((cpu >= 400000000 && cpu <= 1000000000 && tx >= 132096 && tx <= 1000000 && code >= 131072 && code <= 1000000))
}

address() { "$STELLAR" keys public-key "pm-$1"; }
fund() { curl -sS -m 60 -f "$HOST/friendbot?addr=$1" >/dev/null; }
person() {
  "$STELLAR" keys generate "pm-$1" --overwrite >/dev/null 2>&1
  wait_for 60 "friendbot" fund "$(address "$1")"
}

# send <who> <contract> <function> <args...>
send() {
  local who=$1 contract=$2
  shift 2
  "$STELLAR" contract invoke --id "$contract" --source-account "pm-$who" --send=yes -- "$@"
}

config() { sed -n "s/^$1=//p" "$ENV_FILE"; }

up() {
  command -v docker >/dev/null || die "docker is not installed"
  [[ -x $STELLAR ]] || die "no stellar CLI, set STELLAR"
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker run -d --name "$NAME" -p "127.0.0.1:$PORT:8000" stellar/quickstart:latest \
    --local --limits testnet --enable core,rpc >/dev/null
  wait_for 180 "the RPC" healthy
  guard
  wait_for 120 "testnet limits" limits_ok

  "$STELLAR" contract build --package market --optimize=false --manifest-path "$ROOT/Cargo.toml"
  "$STELLAR" contract build --package vault --optimize=false --manifest-path "$ROOT/Cargo.toml"
  "$STELLAR" contract build --package faucet --optimize=false --manifest-path "$ROOT/Cargo.toml"
  local wasm=$CARGO_TARGET_DIR/wasm32v1-none/release

  person issuer
  person admin
  local token market vault faucet
  token=$("$STELLAR" contract asset deploy --asset "USDC:$(address issuer)" --source-account pm-issuer)
  market=$("$STELLAR" contract deploy --wasm "$wasm/market.wasm" --source-account pm-admin \
    -- --token "$token" --admin "$(address admin)")
  vault=$("$STELLAR" contract deploy --wasm "$wasm/vault.wasm" --source-account pm-admin \
    -- --token "$token" --market "$market")

  faucet=$("$STELLAR" contract deploy --wasm "$wasm/faucet.wasm" --source-account pm-admin -- --token "$token")
  send issuer "$token" set_admin --new_admin "$faucet"

  cat >"$ENV_FILE" <<END
VITE_RPC_URL=$HOST/rpc
VITE_NETWORK_PASSPHRASE=$PASSPHRASE
VITE_TOKEN_ID=$token
VITE_MARKET_ID=$market
VITE_VAULT_ID=$vault
VITE_FAUCET_ID=$faucet
VITE_FRIENDBOT_URL=$HOST/friendbot
END
  echo "up: $HOST/rpc, market $market, vault $vault. Keys in $STELLAR_CONFIG_HOME."
  echo "Next: scripts/local.sh seed. Stop: scripts/local.sh down"
}

# open <creator> <closes in seconds> <question> <rules> <source>
open() {
  send "$1" "$MARKET" open --creator "$(address "$1")" --question "$3" --rules "$4" --source "$5" \
    --opens $(($(date +%s) + $2))
}
# bid <who> <market> <Yes=0|No=1> <cents> <tickets> [by ticket]
bid() {
  send "$1" "$MARKET" bid --who "$(address "$1")" --id "$2" --side "$3" --price "$4" --qty "$5" \
    --by_ticket "${6:-false}" >/dev/null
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
  send admin "$MARKET" resolve --id 1 --result 0
  # Dev builds sign with this instead of a wallet extension, on this network only.
  echo "VITE_DEV_WALLET_SECRET=$("$STELLAR" keys secret pm-alice)" >>"$ENV_FILE"
  echo "seeded: 6 markets (1 resolved YES, 2 waiting), 12 vault deposits, alice bob carol dan with \$5,000 each, the app signs as alice. token $token"
}

down() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  rm -f "$ENV_FILE"
}

run_tests() {
  guard
  cd "$ROOT/web"
  CHAIN_TEST=1 CHAIN_ADMIN_SECRET=$("$STELLAR" keys secret pm-admin) \
    CHAIN_ISSUER_SECRET=$("$STELLAR" keys secret pm-issuer) \
    npx vitest run src/exchange/chain "$@"
}

case ${1:-} in
up) up ;;
seed) seed ;;
down) down ;;
test)
  shift
  run_tests "$@"
  ;;
*) die "usage: local.sh up|seed|down|test" ;;
esac
