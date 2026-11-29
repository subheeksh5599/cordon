#!/usr/bin/env bash
# Deploy everything, in order, from the keys in .env:
#   1. lending markets (unmodified open-source lending code): Base guarded, Unichain guarded and unguarded
#   2. lREACT for the deployer from the Base Sepolia faucet contract
#   3. CordonWatcher on Lasna
#   4. a CordonGate next to each guarded market
#   5. the watcher's rules (hot wallet, cold wallet, drain line, markets)
#   6. seed balances and liquidity (ops/setup.mjs), then sync the dashboard's deployment file
# Each step skips itself when its deployment file already exists, so a failed run can be re-run.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . "${ENV_FILE:-./.env}"; set +a
export PATH="$HOME/.foundry/bin:$PATH"

DEPLOYER=$(cast wallet address "$DEPLOYER_PRIVATE_KEY")
GUARDIAN=$(cast wallet address "$GUARDIAN_PRIVATE_KEY")
HOT=$(cast wallet address "$HOTWALLET_PRIVATE_KEY")
if [ -z "${COLD_WALLET:-}" ]; then   # the exchange's own cold wallet: only ever receives
  COLD_WALLET=$(cast wallet new --json | jq -r '.data | if type=="array" then .[0] else . end | .address')
  echo "COLD_WALLET=$COLD_WALLET" >> "${ENV_FILE:-./.env}"
fi
COLD=$COLD_WALLET
BASE_PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585
UNI_PROXY=0x775c9B990ADe401060B78D0e98684eEf8d2466C1
LINE=${LINE:-5000000000000}          # 5,000,000 tUSDT (6 decimals)
FAUCET_ETH=${FAUCET_ETH:-0.2}        # Base Sepolia ETH sent to the lREACT faucet (1 ETH -> 100 lREACT)
WATCHER_FUNDS=${WATCHER_FUNDS:-10ether}

cd contracts
D=deployments
mkdir -p "$D"
fs() { forge script "$@" --private-key "$DEPLOYER_PRIVATE_KEY" --sender "$DEPLOYER" --broadcast --slow; }

step() { printf '\n== %s\n' "$*"; }

if [ ! -f "$D/84532-base-guarded.json" ]; then
  step "market: Base Sepolia, guarded"
  LABEL=base-guarded fs script/DeployMarket.s.sol --rpc-url "$BASE_SEPOLIA_RPC_URL"
fi
if [ ! -f "$D/1301-uni-guarded.json" ]; then
  step "market: Unichain Sepolia, guarded"
  LABEL=uni-guarded fs script/DeployMarket.s.sol --rpc-url "$UNICHAIN_SEPOLIA_RPC_URL"
fi
if [ ! -f "$D/1301-uni-unguarded.json" ]; then
  step "market: Unichain Sepolia, unguarded (same tokens)"
  LABEL=uni-unguarded TOKENS_FROM="$D/1301-uni-guarded.json" fs script/DeployMarket.s.sol --rpc-url "$UNICHAIN_SEPOLIA_RPC_URL"
fi

LREACT=$(cast balance "$DEPLOYER" --rpc-url "$LASNA_RPC_URL")
if [ "$LREACT" = "0" ] && [ ! -f "$D/5318007-watcher.json" ]; then
  # The faucet takes Sepolia ETH on Ethereum Sepolia or Base Sepolia; use Ethereum Sepolia when SEPOLIA_RPC_URL is set.
  if [ -n "${SEPOLIA_RPC_URL:-}" ]; then FAUCET=0x9b9BB25f1A81078C544C829c5EB7822d747Cf434; FRPC=$SEPOLIA_RPC_URL
  else FAUCET=0x2afaFD298b23b62760711756088F75B7409f5967; FRPC=$BASE_SEPOLIA_RPC_URL; fi
  step "lREACT from the faucet ($FAUCET_ETH ETH)"
  cast send "$FAUCET" "request(address)" "$DEPLOYER" --value "${FAUCET_ETH}ether" \
    --rpc-url "$FRPC" --private-key "$DEPLOYER_PRIVATE_KEY" >/dev/null
  for _ in $(seq 1 60); do
    LREACT=$(cast balance "$DEPLOYER" --rpc-url "$LASNA_RPC_URL"); [ "$LREACT" != "0" ] && break; sleep 5
  done
  echo "lREACT balance: $(cast from-wei "$LREACT")"
fi

if [ ! -f "$D/5318007-watcher.json" ]; then
  step "watcher on Lasna"
  WATCHER_FUNDS=$(cast to-wei "${WATCHER_FUNDS%ether}") fs script/DeployWatcher.s.sol:DeployWatcher --rpc-url "$LASNA_RPC_URL"
fi
WATCHER=$(jq -r .watcher "$D/5318007-watcher.json")
ORIGIN_TOKEN=$(jq -r .tokens.tUSDT "$D/84532-base-guarded.json")

if [ ! -f "$D/84532-gate.json" ]; then
  step "gate: Base Sepolia"
  MARKET_JSON="$D/84532-base-guarded.json" WATCHER=$WATCHER CALLBACK_PROXY=$BASE_PROXY ORIGIN_CHAIN_ID=84532 \
    ORIGIN_TOKEN=$ORIGIN_TOKEN GUARDIAN=$GUARDIAN fs script/DeployGate.s.sol --rpc-url "$BASE_SEPOLIA_RPC_URL"
fi
if [ ! -f "$D/1301-gate.json" ]; then
  step "gate: Unichain Sepolia"
  MARKET_JSON="$D/1301-uni-guarded.json" WATCHER=$WATCHER CALLBACK_PROXY=$UNI_PROXY ORIGIN_CHAIN_ID=84532 \
    ORIGIN_TOKEN=$ORIGIN_TOKEN GUARDIAN=$GUARDIAN fs script/DeployGate.s.sol --rpc-url "$UNICHAIN_SEPOLIA_RPC_URL"
fi

if [ ! -f "$D/5318007-configured.json" ]; then
  step "watcher rules"
  ORIGIN_CHAIN_ID=84532 HOT_WALLET=$HOT COLD_WALLET=$COLD ORIGIN_TOKEN=$ORIGIN_TOKEN LINE=$LINE \
    GATES="$D/84532-gate.json,$D/1301-gate.json" fs script/DeployWatcher.s.sol:ConfigureWatcher --rpc-url "$LASNA_RPC_URL"
  jq -n --arg hot "$HOT" --arg cold "$COLD" --arg token "$ORIGIN_TOKEN" --arg line "$LINE" \
    '{originChainId: 84532, hotWallet: $hot, coldWallet: $cold, token: $token, symbol: "tUSDT", decimals: 6, line: $line}' > "$D/5318007-configured.json"
fi

cd ..
step "seed balances and liquidity"
(cd ops && npm install --no-audit --no-fund >/dev/null && node setup.mjs && node sync.mjs)
