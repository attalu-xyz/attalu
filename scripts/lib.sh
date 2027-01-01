# Shared by local.sh and testnet.sh, which set ROOT, RPC, FRIENDBOT, PASSPHRASE, ENV_FILE and STELLAR_CONFIG_HOME.
STELLAR=${STELLAR:-$(command -v stellar || echo "$HOME/.local/share/stellar-cli-30/stellar")}
export STELLAR_RPC_URL=$RPC STELLAR_NETWORK_PASSPHRASE=$PASSPHRASE STELLAR_NO_UPDATE_CHECK=true
unset STELLAR_NETWORK STELLAR_ACCOUNT
export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-$ROOT/target}

die() { echo "$(basename "$0"): $*" >&2; exit 1; }

rpc() { curl -sS -m 10 "$RPC" -H 'content-type: application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\"}"; }

guard() {
  rpc getNetwork | grep -qF "\"passphrase\":\"$PASSPHRASE\"" || die "$RPC is not the network \"$PASSPHRASE\", refusing"
}

# wait_for <seconds> <what> <command...>
wait_for() {
  local until=$((SECONDS + $1)) what=$2
  shift 2
  until "$@" >/dev/null 2>&1; do
    ((SECONDS < until)) || die "gave up waiting for $what"
    sleep 2
  done
}

address() { "$STELLAR" keys public-key "pm-$1"; }
fund() { curl -sS -m 60 -f "$FRIENDBOT?addr=$1" >/dev/null; }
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

# Builds the contracts, deploys them with fresh keys and writes the app's settings.
deploy() {
  local package wasm=$CARGO_TARGET_DIR/wasm32v1-none/release token market vault accounts faucet
  for package in market vault account faucet; do
    "$STELLAR" contract build --package $package --optimize=false --manifest-path "$ROOT/Cargo.toml"
  done

  person issuer
  person admin
  token=$("$STELLAR" contract asset deploy --asset "USDC:$(address issuer)" --source-account pm-issuer)
  market=$("$STELLAR" contract deploy --wasm "$wasm/market.wasm" --source-account pm-admin \
    -- --token "$token" --admin "$(address admin)")
  vault=$("$STELLAR" contract deploy --wasm "$wasm/vault.wasm" --source-account pm-admin \
    -- --token "$token" --market "$market")
  accounts=$("$STELLAR" contract deploy --wasm "$wasm/account.wasm" --source-account pm-admin)
  faucet=$("$STELLAR" contract deploy --wasm "$wasm/faucet.wasm" --source-account pm-admin -- --token "$token")
  send issuer "$token" set_admin --new_admin "$faucet"

  cat >"$ENV_FILE" <<END
VITE_RPC_URL=$RPC
VITE_NETWORK_PASSPHRASE=$PASSPHRASE
VITE_TOKEN_ID=$token
VITE_MARKET_ID=$market
VITE_VAULT_ID=$vault
VITE_ACCOUNTS_ID=$accounts
VITE_FAUCET_ID=$faucet
VITE_FRIENDBOT_URL=$FRIENDBOT
VITE_RELAYER_URL=http://127.0.0.1:8787
END
}

# Pays the network for hidden accounts until stopped, at the VITE_RELAYER_URL that deploy writes.
# Its key is kept: it holds the reserves of the accounts it opened and pays for no others.
relayer() {
  [[ -f $ENV_FILE ]] || die "no contracts on this network yet"
  guard
  address relayer >/dev/null 2>&1 || "$STELLAR" keys generate pm-relayer >/dev/null 2>&1
  # Friendbot refuses an account that is there already.
  fund "$(address relayer)" 2>/dev/null || true
  local name
  for name in VITE_RPC_URL VITE_NETWORK_PASSPHRASE VITE_VAULT_ID VITE_MARKET_ID VITE_ACCOUNTS_ID; do
    export "$name=$(config $name)"
  done
  cd "$ROOT/web"
  RELAYER_SECRET=$("$STELLAR" keys secret pm-relayer) exec npm run --silent relayer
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
