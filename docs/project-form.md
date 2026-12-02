# Project form: build.qorechain.io/projects/new

Copy-paste values for the project page (final text, 2 Dec). Fields and limits were read from the live form on 16 Nov 2026. **Update "How it's made", kits, features and addresses as the build progresses.** The jury reads the final version, and kits and features are checked against the repo and the chain.

To create the project you need: **name, tagline, category, description and plan**. Everything else can be added before **2 Dec 23:59 UTC**.

---

## The project

**Name** (required, max 60)
```
Cloister
```

**Tagline** (required, max 120; this one is 112)
```
Private ZK rollup on QoreChain: multi-party frame transactions, sponsored gas, post-quantum, no smart contracts.
```

**Category** (required): `Protocol Builders`

**Description** (max 5000)
```
Cloister is a private ZK rollup on QoreChain, built around frame transactions. It is for settlement between parties that know each other: two firms swapping assets, a company paying its suppliers, an escrow that releases on a date. Members see the data. Everyone else sees only ciphertext, a validity proof and a post-quantum signature, and can still check that one specific transaction happened. It is live on qorechain-diana as the rollup "cloister": 12 batches verified by QoreChain.

Frame transactions, the core idea
An ordinary transaction is one signer doing one thing and paying for it. A Cloister transaction is an ordered list of frames, modelled on EIP-8141:
- VERIFY_SENDER: who starts it (signs, uses their nonce)
- VERIFY_PARTY: up to three co-signers; by signing, they let its actions debit their account
- VERIFY_PAYER: a sponsor who pays the fee
- GUARD and expiry: the batches in which it may run
- ACTION: transfer, transfer_from, withdraw, withdraw_from, register_key. Actions marked atomic all apply or none does.
Every signer signs the same hash of the whole transaction, once, with ML-DSA-87, however many legs it has.

Why frames
- No smart contracts. QoreChain verifies Groth16 proofs with four public inputs, so the rollup is a fixed-function circuit, not a VM. Frames give swaps, delivery-versus-payment, escrow and sponsored onboarding as data the circuit checks with fixed rules: no contract code to deploy, audit or exploit.
- Post-quantum signatures are big (4,627 bytes for ML-DSA-87), so each party signs once for every leg. A swap is one transaction with three signatures.
- Atomic legs need no escrow and carry no counterparty risk.
- Sponsored gas is part of the protocol. Users holding zero QOR on L1 were onboarded in batch 0 with the treasury paying.
- Time locks for free: "release from batch 100" and "refund until batch 100" are two ordinary transactions, and the circuit enforces the window.

How it works
- Transactions go through a relayer to the sequencer, which checks every signature and batches them. Each batch is sealed with ML-KEM-1024 to the members (the sequencer and a member watchtower). QoreChain refuses any post that is not a proper envelope for them.
- Every batch is proven with Groth16 over BLS12-381 (1.59 million constraints), verified by QoreChain and anchored with an ML-DSA-87 signature. The circuit enforces every frame rule that touches state. A skipped action must prove that a leg of its atomic group could not apply, so a sequencer cannot drop a valid action and keep the fee.
- Withdrawals are part of the proof, so a batch is final in the block that accepts it. There is no challenge window.
- Funds are fully reserved: supply can never exceed the L1 escrow, and the proof enforces it.

What anyone can check without trusting us
- A settlement receipt per batch, against live chain state (CLI and web page).
- A signed verdict from the member watchtower. It decrypts every batch, re-checks every signature and re-executes the rollup from genesis against the chain's state roots (12 of 12 on cloister), with alerts for stalls, key changes and disagreements.
- An inclusion proof (about 1 KB) that one transaction ran in a given batch, and which of its actions applied, revealing nothing else in the batch.

Evidence (PROOF.md lists every transaction hash). On cloister:
- a two-party atomic swap;
- a swap whose second leg could not apply (both legs skipped, the fee charged, accepted by the circuit);
- withdrawals paid on L1 (batch 4: final 8 s after the post, paid 14 s after it);
- a time-locked payment;
- in the live demo, two frame transactions in one batch.

How we cover the Protocol Builders requirements
- ML-DSA-signed batches: every batch carries an ML-DSA-87 anchor, and every transaction is signed with ML-DSA-87
- Withdrawal: a SHAKE-256 withdrawals tree bound into the proof, paid out on L1
- Verified settlement receipt: one per batch, checked against chain state, with a public verifier
- Watchtower: the member node above
- ML-KEM data protection: ML-KEM-1024 envelopes, enforced by the chain in private mode
- Threat model: THREAT_MODEL.md

What it does not do (LIMITS.md says more)
- Privacy is from outsiders, not from members.
- ML-DSA signatures are checked by the sequencer and the watchtower, not inside the circuit.
- There is one member watchtower so far, and the key comes from a single-party setup.
- Groth16 is not post-quantum; the chain's STARK settlement is paused.
- A withdrawal identical to one already paid is refused by the chain, and the sequencer does not stop it yet.
Next steps (docs/roadmap.md): smart contracts through a zkEVM once QoreChain can settle its proofs (zkEVM provers wrap to BN254, the chain verifies BLS12-381, and STARK settlement is paused), in-circuit hash-based signatures, a post-quantum proof, a multi-party setup and more sequencers.
```

**How it's made** (max 5000). Final version, 2 Dec.
```
What we're using
- The circuit is gnark (Go), Groth16 over BLS12-381. QoreChain stores the verifying key in gnark's format and checks four public inputs: prev_state_root, state_root, data_hash and withdrawals_root.
- The sequencer, relayer, wallet, watchtower, receipt verifier and explorer are TypeScript on @qorechain/rdk 0.9.0, with @qorechain/qoresign for ML-DSA-87 and @qorechain/pqc, @qorechain/qoreseal and the RDK's envelope helpers for ML-KEM-1024.
- Everything runs on the qorechain-diana testnet. cloister uses the defi profile, zk settlement, private mode and dedicated sequencing.

State and transactions
- Accounts live in a Poseidon2 sparse Merkle tree and hold QOR and a test USD. A batch holds up to four frame transactions, each with up to three actions and three co-signers.
- The frame format, state layout and inclusion proofs are written in spec/, with golden vectors that the Go circuit and the TypeScript code both test against.
- QoreChain fixes four public inputs, so the circuit commits each batch's transaction records (with a digest of what was signed), the batch counter and the time windows inside a reserved leaf of the state tree.

What was hard
- The verifying key locks after a rollup's first batch. We tested on throwaway dev rollups, stopped them for a refund, and created cloister only once the circuit was final.
- Fitting the chain's SHAKE-256 withdrawals tree into a BLS12-381 circuit: a hand-written bit-level Keccak, most of the 1.59 million constraints.
- Under-constrained circuits are the main risk. Removing each constraint in turn showed some tests passing for the wrong reason, so we wrote an adversarial witness builder. Now all 70 mutations are caught, and a fuzz test compares 1,500 random batches against an independent reference.
- ML-DSA-87 is far too costly to verify in this circuit (about 60 million constraints by our measurement), so the watchtowers verify it. docs/pq-auth.md prototypes a hash-based signature the circuit can verify.
- The chain refuses deposits into a private ZK rollup, so members are onboarded and funded by the operator.

We build this AI-natively. The two of us decide, plan and review, and Claude Code writes most of the code. AI_USAGE.md has the details, including the mistakes we caught.
```

**Cover image** (optional): 16:9, at least 1200×675, up to 5 MB, JPG/PNG/WebP. Skip it for now; one is generated from the name.

---

## Links and addresses

| Field | Value | When |
|---|---|---|
| Public GitHub repository | `https://github.com/SoarinSkySagar/cloister` | Now (push first; the repo must be public with an MIT/Apache licence. Already MIT) |
| Video (≤3 min, **required by the deadline**) | https://youtu.be/YbcXopTey6s | Done |
| Demo (not required by the rules) | https://explore.qore.network/tx/1B90CDC3F9ECBDF5524F08C50D4330414D13ADF81A2C1EF461206A6298BFC7BB (batch 11, proof verified on chain) | If the form asks |
| Testnet addresses (up to 5 `qor1…`, one per line) | operator `qor16qg03qnndz6zzgz02ezda5agyrjwcyh4m3eh77` · watchtower `qor1lyu0fnsxvxvwmhwnmuvrln9st4z70dap5mzkad` · alice `qor1plfn9jpxnavtxsrwe0sg6cls5z9amy8p3tg9nu` · carol `qor18c9v2zjpryj0ygpfu45y9l0wrecpuucv6tgs6p` | **Required: add before the deadline** |

---

## Kits and SDKs: tick only what the repo actually uses

They check your dependency files and mark matches as **verified**. Today's `package.json` has:

| Kit | Variant | Tick now? |
|---|---|---|
| RDK | TypeScript | ✅ |
| qorechain-pqc | TypeScript | ✅ |
| QoreSign | TypeScript | ✅ |
| QoreSeal | TypeScript | ✅ (installed; tick only if it's still used at submission) |
| RDK | TypeScript (CLI) | Only if we use `qorollup` in scripts |
| MCP + qore CLI | TypeScript (Node.js server) | Only if we add it to the workflow |
| QoreScan | CLI (npm wrapper) | Only if we publish a CBOM for the threat model |

## Network features: tick only what our testnet addresses actually do

They read the chain for your addresses and mark matches as **verified**.

| Feature | Tick? |
|---|---|
| Hybrid ML-DSA-87 transactions | ✅ (every native tx) |
| PQC key registration with proof of possession | ✅ if we register with PoP (planned) |
| QoreSeal and the encryption key registry | ✅ (ML-KEM-1024 key registration for members) |
| RDK rollup | ✅ |
| MCP server or qore CLI | Only if used |
| EVM window, Solidity PQC checks, smart accounts, AMM, fUSD/fETH/fBTC, IBC, Cross-VM, Sidechain/paychain, light node, Sign In With QoreChain, Asset Kit | ❌ not part of Cloister |

---

## Special awards

| Option | Choose |
|---|---|
| **AI-Native** | ✅ Tick it. `AI_USAGE.md` is already in the repo |
| **Quantum Campus** | Only if **both** members are enrolled students (proof is requested from jury-picked candidates) |
| **Regional** | Pick the country your team represents. You may be asked for proof of residence. It only pays out if the project wins no other prize, but there's no downside |

**Q-Day Drill:** it isn't on this form. After creating the project, register the drill account on the project page **before 17 Nov 23:59 UTC**. Use a fresh testnet account, never the creator.
