# Cloister

[![Built on QoreChain](https://build.qorechain.io/badge/cloister.svg)](https://build.qorechain.io/p/cloister)

**A private ZK rollup on QoreChain built around frame transactions: one post-quantum-signed transaction that carries several parties, several legs, a sponsor who pays the gas and a time window, settled atomically with a validity proof and no smart contracts.**

Two firms swap assets, a company pays its suppliers, an escrow releases on a date, a new user with no QOR is onboarded. Each of these is **one frame transaction**. **Members see the data.** Everyone else sees ciphertext, a validity proof and a post-quantum signature, and can still verify that one specific transaction happened.

> Built for the **Build Before Q-Day** hackathon (Protocol Builders track). Testnet (`qorechain-diana`) only. The live rollup is **`cloister`** (circuit v3, created 30 Nov UTC, 12 batches verified by QoreChain). `cloister-dev-5` runs the same circuit and holds earlier evidence; `cloister-dev-2` and `-3` are stopped. Demo video: on the [project page](https://build.qorechain.io/p/cloister).

---

## Frame transactions: the core of Cloister

### What a frame transaction is

An ordinary blockchain transaction is one signer doing one thing and paying for it. A **frame transaction** is a short, ordered list of **frames**, each one a step with a single job:

| Frame | Its job | Example |
|---|---|---|
| `VERIFY_SENDER` | Who starts the transaction. Their signature is required, and their nonce is used | alice |
| `VERIFY_PARTY` | A **co-signer**. They sign the same transaction, and by signing they let its actions debit their account | carol, the other side of a swap |
| `VERIFY_PAYER` | A **sponsor** who pays the fee instead of the sender | the treasury, or a dApp paying for its users |
| `GUARD` | **When** the transaction may run: not before a given batch | an escrow that releases at batch 100 |
| `ACTION` | **What** happens: `transfer`, `transfer_from`, `withdraw`, `withdraw_from`, `register_key`. Actions marked *atomic* all apply or none does | the two legs of a swap |

Every signer signs the **same hash of the whole transaction**, so each party commits to every frame: every leg, the sponsor, the fee ceiling and the time window. Nobody can take one party's signature and attach it to different terms.

The idea comes from Ethereum's [EIP-8141](https://eips.ethereum.org/EIPS/eip-8141) (frames, VERIFY approvals, a sponsor as payer). Cloister adapts it to a ZK rollup with post-quantum signatures. Its format is **not** EIP-8141-compatible, and we don't claim it is. The wire format is in [spec/frame-tx.md](spec/frame-tx.md).

### A real one, from batch 11 of `cloister`

This atomic swap ran live on testnet and is shown in the demo video. alice gives carol 2 USD, carol gives alice 0.3 QOR, and the treasury pays the gas:

```
frame tx v1  qorechain-diana / cloister    sender #2 (alice)   nonce 8   valid in batches 0-61   max fee 0.01 QOR

  frame 0  VERIFY_SENDER                     signed by alice #2
  frame 1  VERIFY_PARTY    carol #3          co-signer: her balance may be debited by this tx
  frame 2  VERIFY_PAYER    operator #0       sponsor: pays the fee
  frame 3  ACTION  transfer_from  #2 -> #3   2 USD     [atomic]
  frame 4  ACTION  transfer_from  #3 -> #2   0.3 QOR   [atomic]

  signatures: 3 x ML-DSA-87 (alice, carol, operator), all over one sighash
```

If carol could not pay, **both** legs would be skipped and only the fee charged. Batch 3 of `cloister` is exactly that case, accepted by the circuit, with a proof you can check yourself (below).

### Why Cloister uses frames

1. **There are no smart contracts, and none are needed.** QoreChain verifies one kind of rollup proof: Groth16 over BLS12-381 with four public inputs. A general virtual machine inside such a proof is far too expensive, so the rollup is a fixed-function circuit. Frames give contract-like composition as **data** the circuit checks with fixed rules: a swap, a delivery-versus-payment, an escrow release or a sponsored onboarding. There is no contract code to write, deploy, audit or exploit.
2. **Post-quantum signatures are big, so each signature should do as much as possible.** One ML-DSA-87 signature is **4,627 bytes**, about 70 times an ECDSA signature. With frames, each party signs **once**, however many legs the transaction has. A swap is one transaction with three signatures, instead of separate transfers plus an escrow, each signed and posted on its own.
3. **Atomicity without escrow and without trust.** Atomic legs apply all or none, across accounts. Neither side of a swap has to go first, and nobody holds the funds in between.
4. **Gas sponsorship is built into the protocol.** The `VERIFY_PAYER` frame lets anyone pay for anyone. On `cloister`, two users who held **zero QOR on L1** were onboarded in batch 0 with the treasury paying their fees. Fees go to a relayer account that the circuit fixes, so a sequencer cannot redirect them.
5. **Time locks come free.** A `GUARD` frame and the expiry make "release to B from batch 100" and "refund to A until batch 100" two ordinary transactions. The circuit enforces the window, and the time-locked payment in batch 6 of `cloister` proves it on chain.
6. **Every transaction is accountable.** Each included transaction leaves a record with a digest of exactly what its signers signed. The holder of a signed transaction can get an inclusion proof (about 1 KB) and check that this transaction ran in that batch, and which of its actions applied, without seeing anything else in the batch.

### What you can build with them

| Use | Frames |
|---|---|
| Two-party swap, delivery-versus-payment | `VERIFY_PARTY` + two atomic `transfer_from` legs |
| Sponsored onboarding (the user holds no QOR) | `register_key` + `VERIFY_PAYER` |
| Payroll, or paying several suppliers at once | up to three `transfer` actions in one signed transaction |
| Escrow that releases or refunds on a date | `GUARD` (not before) and the expiry (not after), on two transactions |
| Withdrawal to L1 on someone's behalf | `withdraw_from` with that account as a co-signer |
| An app that pays its users' gas | `VERIFY_PAYER` = the app's account |

### How a frame transaction is enforced

```
wallet: build -> each party signs the same sighash (ML-DSA-87)
   -> relayer (public door: checks the format, the fee floor and the rate)
   -> sequencer (verifies every signature, the nonce, the window and the balances; batches up to 4 transactions)
   -> sealed with ML-KEM-1024 to the rollup's members and posted on QoreChain (the chain refuses anything else)
   -> Groth16 proof of the batch: QoreChain verifies it and finalizes in the same block
   -> member watchtower: decrypts the post, re-verifies every signature, re-executes every batch from genesis, signs a verdict
```

The **circuit** enforces every frame rule that touches state:
- An action may debit only the sender or a listed co-signer.
- Atomic groups apply all or none.
- A skipped action must **prove** that some leg of its group could not apply (insufficient balance, overflow, full withdrawal slots, or the key already set). A sequencer cannot drop a valid action and keep the fee.
- The fee is at most what was signed, and it goes to the fixed relayer account.
- New accounts land on an empty leaf.
- The time window is checked against a batch counter kept in the state.

The ML-DSA signatures themselves are checked by the sequencer and re-checked by the member watchtowers, not inside the circuit (see Honest limits).

**Limits of the current circuit:** at most 3 actions, 3 co-signers and 5 signatures per transaction, and 4 transactions per batch. The action kinds are a fixed set.

### Try it

Account indexes on `cloister`: operator `#0`, relayer `#1`, alice `#2`, carol `#3`. With a sequencer, other people's accounts are private, so you refer to them by index.

```bash
pnpm --silent wallet build --as alice --id cloister --party 3 --atomic --sponsor 0 --fee 0.01 \
  --leg 2:3:2:usd --leg 3:2:0.3:qor --out /tmp/swap.hex          # the swap above
pnpm --silent wallet sign --as alice --in /tmp/swap.hex            # sender
pnpm --silent wallet sign --as carol --in /tmp/swap.hex            # co-signer
pnpm --silent wallet sign --as operator --in /tmp/swap.hex         # sponsor
pnpm --silent wallet inspect --in /tmp/swap.hex                    # every frame, "structure: ok"
pnpm --silent wallet send --in /tmp/swap.hex --id cloister         # needs CLOISTER_SEQUENCER_URL (see "Run it")
```

Signing needs those accounts' keys in your `.env`. To run the whole thing on a rollup of your own, see [Reproduce it](#reproduce-it-your-own-rollup-on-testnet).

---

## What else is in it

- **Sealed posts (ML-KEM-1024).** Each batch is one post, encrypted to the member set. QoreChain refuses any post that is not a proper envelope for the current members. Bundles can be padded to hide their size (`--pad bucket|fixed`).
- **Validity proofs.** Every batch is proven with Groth16 (BLS12-381, gnark, 1,586,035 constraints for `cloister`), verified by QoreChain and anchored with an ML-DSA-87 signature. Withdrawals are part of the proof, so there is **no challenge window**: a batch is final in the block that submits it ([docs/finality.md](docs/finality.md)).
- **Fully reserved funds.** Supply can never exceed the L1 escrow, and the proof enforces it. The chain has no deposit path for a private ZK rollup (checked by simulation), so members are onboarded and funded by the operator.
- **A member watchtower** decrypts every batch, re-verifies every signature, **re-executes the rollup from genesis** against the chain's state roots (`--replay`, 12 of 12 batches on `cloister`), raises alerts on stalls, key changes and disagreements (`--alerts`), and signs a verdict per batch.
- **Three things anyone can check against the chain:** a settlement receipt per batch, a signed verdict from each member watchtower, and an **inclusion proof** that one transaction ran in a given batch, with nothing else revealed. The proof's root is committed inside the state root the chain stores.
- **A rollup explorer** for members: batches, roots, proofs, watchtower checks and every frame decoded.

## Verify it yourself (no keys, about a minute)

You need Node 20 or later and pnpm 10.

```bash
pnpm install
pnpm --filter @cloister/receipts cli verify --all                 # every receipt and every watchtower verdict, against live chain state
pnpm --filter @cloister/receipts cli verify-proof receipts/inclusion/cloister-batch3-skipped-swap.json
pnpm --filter @cloister/receipts cli check-tx receipts/inclusion/cloister-batch3-skipped-swap.json receipts/inclusion/cloister-batch3-skipped-swap.tx.hex
pnpm spike:network                                                # read-only check of the live testnet
```

The first command checks all 39 receipts and the watchtower verdicts against QoreChain.

The second checks a real two-party atomic swap that **could not apply**: batch 3 of `cloister`, where one leg was unaffordable, so both legs were skipped and the fee still charged. It is checked against the state root QoreChain holds, and the circuit accepted the skip only because it proves a leg fails.

The third checks that the proof is for the transaction that was signed, and says which actions applied. Give it another transaction and it is refused. Change any field in the proof file (an amount, the batch number, remove the co-signer) and it is refused too.

For a page instead of a CLI, run `pnpm --filter @cloister/receipts start`, open http://127.0.0.1:8791 and paste a receipt or a proof.

The rollup's live record is public: `https://api-testnet.qore.host/qorechain/rdk/v1/rollup/cloister`, and `.../latest_batch/cloister` for the latest batch.

## Run the tests (no chain needed)

You need Go 1.26.8 or later (it is downloaded automatically) and Python 3.

```bash
pnpm typecheck && pnpm test           # TypeScript packages
cd circuits && go test ./...          # circuit, including every negative test and the randomised comparison
python3 circuits/mutation_check.py    # removes each constraint in turn; a test must fail each time (70 of 70)
```

## Reproduce it: your own rollup on testnet

This is how `cloister` itself was created. It costs real **testnet** stake: about 11,000 QOR locked (a 10,000 QOR rollup stake, 1% of it burned, plus a 1,000 QOR layer stake), which is refunded when you stop a dedicated rollup. Read [docs/zk-rollup-on-qorechain.md](docs/zk-rollup-on-qorechain.md) first. Use `cloister-dev-N` ids; the id `cloister` is guarded behind `--final`. Every script is a **dry run** until you add `--send`.

**1. Keys.** Use testnet-only keys.

```bash
cp .env.example .env                        # then put a funded TESTNET operator mnemonic in QORE_MNEMONIC
pnpm spike:keygen                           # fills the watchtower and relayer mnemonics and both members' ML-KEM seeds (prints no secrets)
pnpm spike:register-keys -- --send          # registers the members' ML-DSA-87 and ML-KEM-1024 keys on chain
pnpm spike:fund -- --to watchtower --amount 50 --send
pnpm spike:fund -- --to relayer --amount 50 --send
pnpm --silent wallet new alice && pnpm --silent wallet new carol      # demo users (mnemonics go to .env, never printed)
```

**2. Circuit keys.** Copy `circuits/setup/cloister/config.json` to `circuits/setup/cloister-dev-6/config.json`. Set `rollup_id`, and set the two genesis `pk_commit` values to your operator's (index 0, the treasury) and your relayer's (index 1). Get them with `pnpm --silent wallet whoami --as operator --id cloister-dev-6` and `--as relayer`. Then run the setup. It is single-party and needs about 12 GB of memory:

```bash
cd circuits && go run ./cmd/ledger setup -dir setup/cloister-dev-6 && cd ..
```

**3. Create the rollup and set its members.**

```bash
pnpm spike:create-dev -- --id cloister-dev-6 --vk-dir setup/cloister-dev-6                       # simulate
pnpm spike:create-dev -- --id cloister-dev-6 --vk-dir setup/cloister-dev-6 --send --encoding raw  # create
pnpm spike:members-post -- --id cloister-dev-6 --send       # members = [operator, watchtower], plus a first sealed post
```

**4. Run it.** Use three terminals.

```bash
export NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"   # the testnet is reached over IPv4
pnpm sequencer --id cloister-dev-6 --port 8787 --interval 25 --proof-log                 # terminal 1
pnpm relayer --id cloister-dev-6 --port 8788 --upstream http://127.0.0.1:8787            # terminal 2
scripts/demo-flow.sh cloister-dev-6                                                      # terminal 3, about 12 minutes
```

`demo-flow.sh` onboards alice and carol with the treasury sponsoring, funds them, then runs:
- a swap that applies;
- a swap whose second leg cannot apply (both legs skipped, the fee charged);
- a withdrawal paid on L1;
- a time-locked payment and an ordinary payment.

To send your own transactions, set `export CLOISTER_SEQUENCER_URL=http://127.0.0.1:8788` and use the wallet commands under [Try it](#try-it) with `--id cloister-dev-6`.

**5. Watch and verify it.**

```bash
pnpm watchtower --id cloister-dev-6 --sign --replay --alerts --explorer $PWD/packages/explorer/data.json
pnpm explorer                                                         # http://127.0.0.1:8790 (reload after each watchtower run)
pnpm --filter @cloister/receipts cli build --id cloister-dev-6 --batch 0
pnpm --filter @cloister/receipts cli verify --all
```

**6. Get the stake back:** `pnpm spike:stop-dev -- --id cloister-dev-6 --send`. This works for dedicated rollups only. The final rollup is refused.

## Build your own ZK rollup on QoreChain

As far as we know this is the only custom-circuit ZK rollup settled by `x/rdk`, so the guide is part of the submission: [docs/zk-rollup-on-qorechain.md](docs/zk-rollup-on-qorechain.md). It covers what the chain accepts, the verifying key, posting, gas, withdrawals, costs, and which directories to fork.

How fast a withdrawal really is: [docs/finality.md](docs/finality.md). It is final in the submitting block, there is no challenge window, and on `cloister` batch 4 the withdrawal was paid on L1 14 seconds after the post.

## Future plans

These are possible next steps, and none of them is built:
- **smart contracts through a zkEVM** (a zkVM running an EVM as the execution layer), once QoreChain can settle the proofs those provers make;
- signatures verified inside the circuit;
- a post-quantum proof;
- a multi-party setup ceremony;
- more than one sequencer.

Each is blocked by something specific, mostly the proof system the chain accepts. The table is in [docs/roadmap.md](docs/roadmap.md).

## Evidence

| What | Where |
|---|---|
| Every testnet transaction that proves something (creations, 12 batches of `cloister`, a two-party swap, a skipped swap, a time lock, withdrawals paid on L1, refunds) | [PROOF.md](PROOF.md) |
| Receipts, watchtower verdicts and inclusion proofs | [receipts/](receipts/) |
| What each circuit rule is, and the test that makes it fail | [docs/circuit-review.md](docs/circuit-review.md) |
| What can go wrong, and what covers it | [THREAT_MODEL.md](THREAT_MODEL.md) |
| What we know is missing or weak | [LIMITS.md](LIMITS.md) |
| Which parts Claude wrote, the team's role, and the mistakes made | [AI_USAGE.md](AI_USAGE.md) |

## Honest limits (the full list is in LIMITS.md)

- Privacy is from outsiders. Members, including the sequencer and the watchtowers, see everything.
- ML-DSA signatures are not proven in the circuit. The sequencer and the member watchtowers verify them, and there is one member watchtower so far. [docs/pq-auth.md](docs/pq-auth.md) measures why ML-DSA-87 cannot be verified in this circuit, and prototypes a hash-based signature that can.
- The proof system (Groth16 over BLS12-381) is not post-quantum. The chain's STARK settlement is paused.
- The team reviewed the circuit against [docs/circuit-review.md](docs/circuit-review.md), and every constraint has a test that fails without it. No external audit has been done.
- `cloister`'s trusted setup was run by one party. A multi-party ceremony tool exists and has been tested ([docs/ceremony.md](docs/ceremony.md)), but it was not run for the real key.
- **Withdrawals that repeat an earlier one are not paid.** QoreChain identifies a withdrawal by its rollup, its position in the batch, the recipient and the amount, not by the batch. So a withdrawal identical to one already paid is refused on L1 as "already executed", and the sequencer does not yet refuse it beforehand. This happened in batches 9 to 11 of `cloister` (0.25 QOR each to the same address; batch 8's identical withdrawal was paid).

## Layout

| Path | What |
|---|---|
| `circuits/` | Groth16 circuit (Go, gnark), its reference model, tests and the mutation check; `ceremony/` multi-party setup; `hbs/` hash-based signature prototype |
| `packages/common` | Frame-transaction codec, signatures, state types |
| `packages/wallet` | CLI: keys, build and sign multi-party frame transactions, fetch inclusion proofs |
| `packages/relayer` | Public door: validates and forwards transactions |
| `packages/sequencer` | Verifies signed transactions, batches, proves, posts, submits, pays withdrawals |
| `packages/watchtower` | Member node: decrypts and checks every batch, re-executes, alerts, signs verdicts |
| `packages/receipts` | Verifier for receipts, verdicts and inclusion proofs (CLI and page) |
| `packages/explorer` | Explorer for the rollup (frames decoded) |
| `scripts/spike` | Testnet scripts: keys, funding, rollup creation, members, stop |
| `spec/` | Wire formats (frame transactions first), state layout, inclusion proofs, golden vectors |
| `video/` | Sources of the demo video (scenes, music, edit) |

More in [CLAUDE.md](CLAUDE.md#layout) and [design.md](design.md).

## Credits

Built with these open source libraries and kits:

| Library | Licence | Use |
|---|---|---|
| [@qorechain/rdk](https://github.com/qorechain/qorechain-rdk) | Apache-2.0 | Rollup lifecycle, batches, envelopes, receipts, withdrawals |
| [@qorechain/pqc](https://github.com/qorechain/qorechain-pqc) | Apache-2.0 | ML-DSA / ML-KEM / SHAKE-256 primitives |
| [@qorechain/qoresign](https://github.com/qorechain/qoresign) | Apache-2.0 | Hybrid ML-DSA-87 signing |
| [@qorechain/qoreseal](https://github.com/qorechain/qoreseal) | Apache-2.0 | ML-KEM-1024 sealing helpers |
| [gnark](https://github.com/Consensys/gnark) | Apache-2.0 | Groth16 circuit and prover |
| [esbuild](https://github.com/evanw/esbuild) | MIT | Bundles the receipt verifier page for the browser |
| [@noble/hashes](https://github.com/paulmillr/noble-hashes) | MIT | SHAKE-256 and Keccak for verdicts and the Poseidon2 round keys, in the browser and Node |
| [playwright-core](https://github.com/microsoft/playwright) | Apache-2.0 | Renders the demo video's scenes and captions (video tooling only, not a workspace dependency) |
| [FFmpeg](https://ffmpeg.org) | LGPL-2.1+ | Encodes the demo video (an external tool, not bundled) |

The frame format is inspired by [EIP-8141](https://eips.ethereum.org/EIPS/eip-8141), and the inclusion-proof design by [EIP-8288](https://eips.ethereum.org/EIPS/eip-8288) (Vitalik Buterin, Thomas Coratger). The explorer's layout follows the Dora beacon-chain explorer; no code was taken from it. The demo video's music is original, synthesised by `video/music.py`.

## License

MIT. See [LICENSE](LICENSE).
