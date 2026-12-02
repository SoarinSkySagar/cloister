# Recording the live demo

One take of the real system on the final rollup `cloister` (live on qorechain-diana, batches 0–7 finalized). In about 15 minutes of raw footage you will:

- send **two frame transactions** that land in **one batch** (batch 8): an atomic alice↔carol swap sponsored by the treasury, and a withdrawal from carol to L1;
- see QoreChain **verify the Groth16 proof** and the withdrawal **paid on L1**;
- run the **watchtower**, which re-executes every batch;
- verify the new **settlement receipt** against the chain;
- show it all in the rollup explorer and on QoreChain's own explorer.

The edit cuts the waits and keeps it under 3 minutes. The numbers below were checked on 2 Dec: alice (#2) holds 100.12 QOR and 15 USD, carol (#3) 99.34 QOR and 5 USD, and the operator has about 7,173 QOR on L1. That is plenty.

---

## 0. Before you hit record (off camera, ~10 min)

**Screen.** Record at 1920×1080. Use OBS (installed): Settings → Video → 1920×1080 base and output, 30 fps; Output → recording format `mkv`, quality "High". Add a single **Screen Capture** source. Turn off notifications (GNOME: Settings → Notifications → Do Not Disturb).

**Terminals.** Open two terminal windows side by side (Super+← and Super+→):

| Window | Font | Used for |
|---|---|---|
| **Left: "wallet"** | zoom to about 18 pt (Ctrl+Shift+= a few times) | every command you type |
| **Right: "sequencer"** | about 15 pt | the sequencer log, which scrolls by itself |

Set a short prompt in both so the commands are readable:

```bash
cd ~/work/cloister && export PS1='\[\e[1;32m\]cloister\[\e[0m\] $ ' && export NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection" && export CLOISTER_SEQUENCER_URL=http://127.0.0.1:8788 && clear
```

`CLOISTER_SEQUENCER_URL` makes `wallet send` hand transactions to the relayer; without it, `send` refuses ("cloister is not based").

(If the terminal is zsh, use `PROMPT='%F{green}%Bcloister%b%f $ '` instead of `PS1=…`.)

**Never on screen:** `.env`, `cat`ing any key file, `circuits/setup/*/keys.json`, shell history, or your mnemonic. Nothing below prints a secret.

**Start the relayer in the background** (left window, then `clear`):

```bash
(nohup pnpm relayer --id cloister --port 8788 --upstream http://127.0.0.1:8787 > /tmp/rel-demo.log 2>&1 &)
```

**Start the explorer** if it isn't running (`curl -s 127.0.0.1:8790 >/dev/null && echo running`):

```bash
(nohup pnpm explorer > /tmp/explorer.log 2>&1 &)
```

**Browser.** Two tabs, zoomed to about 125%:
1. `http://127.0.0.1:8790` (the rollup explorer, the members' decrypted view)
2. `https://explore.qore.network` (QoreChain's explorer, the public view)

**Warm up (not recorded):** the first `wallet build` takes ~30 s while it fetches chain data. Run one throwaway build so the cache is warm, then delete it:

```bash
pnpm --silent wallet build --as carol --id cloister --withdraw 0.25 --fee 0.01 --out /tmp/warm.hex && rm /tmp/warm.hex && clear
```

The sequencer is started **on camera** (step 2). If something goes wrong mid-take, see "Retakes" at the end.

---

## 1. "This is live on QoreChain" (~20 s of final video)

**Start recording.** Left window:

```bash
curl -s https://api-testnet.qore.host/qorechain/rdk/v1/rollup/cloister | jq '.rollup | {rollup_id, status, settlement_mode, proof_system, privacy, members: (.members | length), has_verification_key}'
curl -s https://api-testnet.qore.host/qorechain/rdk/v1/latest_batch/cloister | jq '.batch | {batch_index, status, tx_count}'
```

**Show:** `status: active`, `proof_system: snark`, `privacy: encapsulated`, 2 members, the verifying key set, then the latest batch `7`, `finalized`.

**Say / caption:** "The rollup is live on QoreChain testnet: eight batches, every one proven."

---

## 2. Start the sequencer (~10 s)

Right window:

```bash
pnpm sequencer --id cloister --port 8787 --interval 25 --proof-log
```

**Show:** it starts and waits for transactions. Leave it scrolling for the rest of the take.

---

## 3. Build a frame transaction: an atomic, sponsored swap (~35 s)

Left window. alice sells 2 USD for 0.3 of carol's QOR, in one transaction, both legs or neither, with the treasury (`operator`) paying the gas:

```bash
pnpm --silent wallet build --as alice --id cloister --party 3 --atomic --sponsor 0 --fee 0.01 \
  --leg 2:3:2:usd --leg 3:2:0.3:qor --out /tmp/swap.hex
```

(With a sequencer, other accounts are private, so they are given by index: operator #0, alice #2, carol #3.)

**Show:** the printout: sender `#2`, payer `#0 (sponsor)`, co-signer `#3`, the two `[atomic]` transfers, the sighash, and "next: sign --as alice, then #3, #0".

Then the three signatures, one per frame owner (ML-DSA-87):

```bash
pnpm --silent wallet sign --as alice    --in /tmp/swap.hex
pnpm --silent wallet sign --as carol    --in /tmp/swap.hex
pnpm --silent wallet sign --as operator --in /tmp/swap.hex
pnpm --silent wallet inspect --in /tmp/swap.hex
```

**Show:** `inspect` ending in `structure: ok` and **no unsigned slots left**.

**Caption:** "One frame transaction: sender, co-signer and sponsor each sign their own frame with ML-DSA-87. The sponsor pays the gas."

---

## 4. A second transaction: a withdrawal to L1 (~15 s)

```bash
pnpm --silent wallet build --as carol --id cloister --withdraw 0.25 --fee 0.01 --out /tmp/withdraw.hex
pnpm --silent wallet sign  --as carol --in /tmp/withdraw.hex
```

**Show:** `withdraw 0.25 QOR -> L1 qor18c9v…`. Note that L1 address; you'll look at it later.

---

## 5. Send both, back to back, so they share one batch (~10 s typed, then waiting)

Type both lines **quickly, one after the other** (the sequencer closes a batch every 25 s):

```bash
pnpm --silent wallet send --in /tmp/swap.hex     --id cloister | head -1
pnpm --silent wallet send --in /tmp/withdraw.hex --id cloister | head -1
```

**Show (left):** each prints that the sealed transaction was accepted. **Copy the swap's tx id** from the first line; it's needed in step 9.

**Show (right, the money shot):** the sequencer log, which over the next 1–3 minutes prints:

```
[seq] cloister batch 8: sealed bundle of 2 signed frame tx(s) posted (… B, members only) `<hash A>`
[seq] cloister batch 8: sequencer service, 2 frame tx(s), 1 withdrawal(s), circuit v3 proof verified on chain; status finalized `<hash B>`
[seq] cloister batch 8: withdrawal #0 of 0.25 QOR to qor18c9v… paid on L1 `<hash C>`
```

Keep recording while it proves; it gets sped up in the edit. **Copy hashes A, B and C** from the right window into a note (off camera, after the take is fine).

> If the two transactions land in **separate** batches (8 and 9), that's fine. Carry on, and the edit will say "two batches". If you want a retake for the "2 tx in one batch" shot, see "Retakes".

**Caption:** "Two frame transactions, one batch, sealed with ML-KEM-1024 to the members only, one Groth16 proof, verified by QoreChain. The withdrawal is paid on L1 seconds later."

---

## 6. Check it on chain (~20 s)

Left window:

```bash
curl -s https://api-testnet.qore.host/qorechain/rdk/v1/latest_batch/cloister | jq '.batch | {batch_index, status, tx_count, submitted_at, finalized_at}'
```

**Show:** `batch_index: "8"`, `status: finalized`, `tx_count: "2"`, and **`submitted_at` equal to `finalized_at`**: final in the same block, no challenge window.

Browser tab 2 (QoreChain's explorer): search **hash A** (the sealed post). **Show** that the public sees only an encrypted envelope, no amounts, no accounts. Then search **hash C** (or carol's L1 address `qor18c9v…`) and **show** the 0.25 QOR arriving.

**Caption:** "The public sees ciphertext and a proof. Final in one block."

---

## 7. The watchtower re-executes everything (~25 s)

Left window:

```bash
pnpm watchtower --id cloister --sign --replay --alerts --explorer $PWD/packages/explorer/data.json
```

**Show:** a line per batch with ✓ link, structure, signatures and **re-execution**, for batches 0–8, then **no alerts** and the signed verdicts. (It takes ~30–60 s; it will be sped up.)

**Caption:** "An independent member node re-checks every signature and re-executes every batch from genesis. Any mismatch raises an alarm."

---

## 8. The rollup explorer (~25 s)

Browser tab 1, **reload** `http://127.0.0.1:8790`. Click slowly:

1. The overview: batch 8 at the top.
2. **Batch 8**: roots, the proof, `2` transactions, watchtower checks all green.
3. Click the **swap transaction**: the frames decoded one by one (VERIFY_SENDER, VERIFY_PARTY, VERIFY_PAYER, two atomic legs).
4. Back, click the **withdrawal**.

**Caption:** "What members see: every frame decoded, every check passed."

---

## 9. Anyone can verify (~20 s)

```bash
pnpm --filter @cloister/receipts cli build --id cloister --batch 8
pnpm --filter @cloister/receipts cli verify --all
```

**Show:** every receipt `valid` against live chain state, plus the watchtower verdicts.

Optional, if time allows (needs the swap's tx id from step 5):

```bash
pnpm --silent wallet proof --as alice --tx <swap tx id> --out $PWD/receipts/inclusion/cloister-batch8-swap.json
pnpm --filter @cloister/receipts cli verify-proof receipts/inclusion/cloister-batch8-swap.json
```

**Caption:** "Anyone can check the settlement receipt. No keys needed."

**Stop recording.** Leave the sequencer running a minute, then stop it with Ctrl+C.

---

## After the take

1. Send me the raw recording (put it at `video/raw/demo.mkv`; it's not committed) and I'll cut it: speed up the waits with a visible "×N" label, add the captions, the frame-transaction and batching explainers as short intros, and the music. Final length under 3:00.
2. Send me hashes A, B and C (or I read them from the sequencer output: the right window's scrollback). They go into PROOF.md as live-demo evidence.

---

## Retakes

- **Batches only go forward.** Every send creates a new real batch (9, 10, …). That's fine: the rollup is meant to be used. Just change the step-6 expectation to the new batch number.
- **To retake the "2 tx in one batch" shot:** build and sign both transactions first (steps 3–4 with new file names, e.g. `/tmp/swap2.hex`, and new amounts such as `2:usd` → `1:usd`), then send both in one line:
  ```bash
  pnpm --silent wallet send --in /tmp/swap2.hex --id cloister | head -1; pnpm --silent wallet send --in /tmp/withdraw2.hex --id cloister | head -1
  ```
- **Balances for more takes:** alice has 13 USD left after the first swap, carol about 98.5 QOR. Enough for many takes.
- **If the sequencer stops** with an error, restart it with the step-2 command. It resumes from the last finalized batch.
- **Never** stop the rollup (`spike:stop-dev`) or the relayer account; keep `cloister` active until after judging (16 Dec).
