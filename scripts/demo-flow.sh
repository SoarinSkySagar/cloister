#!/usr/bin/env bash
# The demo flow on a running rollup, through the relayer and sequencer (both must be up):
#   onboard alice and carol (sponsored), fund them, a two-party swap that applies, a swap whose second leg cannot apply
#   (both legs skipped, fee charged), a withdrawal paid on L1, a time-locked payment and an ordinary payment.
# usage: scripts/demo-flow.sh <rollup-id> [sequencer-url] [relayer-url]      (about 12 minutes; needs .env with the testnet keys)
set -euo pipefail
cd "$(dirname "$0")/.."
ID="${1:?rollup id}"; SEQ="${2:-http://127.0.0.1:8787}"; REL="${3:-http://127.0.0.1:8788}"
export NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" CLOISTER_SEQUENCER_URL="$REL"
OUT="$(mktemp -d)"; echo "files in $OUT"
w() { pnpm --silent wallet "$@"; }
batches() { curl -s -m 5 "$SEQ/status" | python3 -c "import sys,json;d=json.load(sys.stdin);print(d['batches'],d['queued'],int(d['busy']))"; }
# After sending, wait until at least one more batch has settled and the queue is empty and idle. (Two transactions sent together may
# share a batch, so the flow counts "one more than before", not absolute numbers.)
nbatch() { batches | cut -d' ' -f1; }
settle() { local before="$1"; for _ in $(seq 1 120); do read -r b q busy <<<"$(batches)"; [ "$b" -gt "$before" ] && [ "$q" = 0 ] && [ "$busy" = 0 ] && return 0; sleep 10; done; echo "timed out waiting for a batch after $before"; exit 1; }
send() { w send --in "$1" --id "$ID" | head -1; }
if [ -z "${SKIP_REG:-}" ]; then
  B="$(nbatch)"
  for u in alice carol; do
    w build --as $u --id "$ID" --register --sponsor 0 --fee 0.01 --out $OUT/$u-reg.hex | tail -1
    w sign --as $u --in $OUT/$u-reg.hex | tail -1; w sign --as operator --in $OUT/$u-reg.hex | tail -1; send $OUT/$u-reg.hex
  done
  settle $B
fi
echo "== fund alice and carol from the treasury"
B="$(nbatch)"
w build --as operator --id "$ID" --leg 0:2:100:qor --leg 0:3:100:qor --leg 0:2:20:usd --fee 0.01 --out $OUT/fund.hex | tail -1
w sign --as operator --in $OUT/fund.hex | tail -1; send $OUT/fund.hex; settle $B
swap() { f=$OUT/$1.hex; shift; w build --as alice --id "$ID" --party 3 --atomic --sponsor 0 --fee 0.01 "$@" --out $f | tail -1
  w sign --as alice --in $f | tail -1; w sign --as carol --in $f | tail -1; w sign --as operator --in $f | tail -1; send $f; }
echo "== a two-party swap that applies"; B="$(nbatch)"; swap swap-ok --leg 2:3:5:usd --leg 3:2:0.4:qor; settle $B
echo "== a swap whose second leg cannot apply (carol asks for 5,000 QOR, holds about 100)"; B="$(nbatch)"; swap swap-skip --leg 2:3:1:usd --leg 3:2:5000:qor; settle $B
echo "== a withdrawal to alice's L1 address"
w build --as alice --id "$ID" --withdraw 0.5 --fee 0.01 --out $OUT/wd.hex | tail -1; B="$(nbatch)"; w sign --as alice --in $OUT/wd.hex | tail -1; send $OUT/wd.hex; settle $B
LOCK=$(( $(nbatch) + 1 ))
echo "== a payment locked until batch $LOCK, then ordinary payments to move the batch counter"
w build --as carol --id "$ID" --to 2 --amount 1 --not-before $LOCK --fee 0.01 --out $OUT/lock.hex | tail -1; w sign --as carol --in $OUT/lock.hex | tail -1; send $OUT/lock.hex
w build --as alice --id "$ID" --to 3 --amount 0.5 --fee 0.01 --out $OUT/pay1.hex | tail -1; w sign --as alice --in $OUT/pay1.hex | tail -1; B="$(nbatch)"; send $OUT/pay1.hex
settle $B
w build --as alice --id "$ID" --to 3 --amount 0.25 --fee 0.01 --out $OUT/pay2.hex | tail -1; w sign --as alice --in $OUT/pay2.hex | tail -1; B="$(nbatch)"; send $OUT/pay2.hex
settle $B
echo "done: $(batches) (batches queued busy). Signed transactions are in $OUT"
