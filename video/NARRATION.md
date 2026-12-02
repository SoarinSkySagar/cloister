# Demo video: narration script

The video (`video/out/cloister-demo.mp4`, 2:57, 1920x1080, no audio) carries its story in on-screen captions. To add a voice-over, read each line at its time; it fits at a calm pace. The same lines are in `cloister-demo.srt`.

| Time | Line |
|---|---|
| 0:00 | Cloister: a private ZK rollup on QoreChain, with frame transactions, sponsored gas and post-quantum signatures. |
| 0:09 | Built for counterparties who settle with each other. |
| 0:13 | Members see the data; the public sees ciphertext and a proof. |
| 0:20 | A frame transaction is a list of frames: who verifies, who pays, then the actions. |
| 0:26 | One sighash covers every frame, so each party signs once with ML-DSA-87, however many legs there are. |
| 0:32 | Atomic legs apply all or none: a swap with no escrow contract. Verify frames never change state. |
| 0:37 | A sponsor pays the gas, so users need no L1 QOR. Every frame is decoded in our explorer. |
| 0:43 | A GUARD frame can also lock a transaction until a chosen batch, enforced in the circuit. |
| 0:49 | The sequencer batches frame transactions: up to 4 per batch, 3 actions and 3 co-signers each. |
| 0:54 | The batch is sealed with ML-KEM-1024 to the members; the chain refuses anything that is not a proper envelope. |
| 0:58 | One post and one proof per batch: about 0.8M gas to verify, whatever the batch holds. |
| 1:04 | A relayer forwards transactions and is repaid inside the rollup, from each fee. |
| 1:10 | A Groth16 circuit proves every rule of the ledger for the whole batch. |
| 1:15 | QoreChain checks the proof against four public inputs and stores the new state root. |
| 1:23 | On the live rollup: posted, verified and final in 8 seconds; the withdrawal was paid on L1 14 seconds after the post. |
| 1:30 | Optimistic rollups wait an hour or more to be safe. A validity proof is final when the chain accepts it. |
| 1:37 | On the live rollup, carol co-signed a swap she could not fund. |
| 1:42 | Both legs were skipped and the fee was charged, and the circuit proved one leg could not apply. A sequencer cannot censor a valid action and keep the fee. |
| 1:49 | Each record carries a digest of what was signed. A 1 KB inclusion proof ties it to the chain's state root. |
| 1:56 | Show it your signed transaction: VALID. Show it any other: INVALID. |
| 2:04 | A member watchtower decrypts each batch and checks the hash link and every ML-DSA-87 signature. |
| 2:11 | It re-executes every batch from genesis: all 8 replayed roots equal the roots on chain. |
| 2:17 | It signs a verdict per batch, and raises alerts for stalls, gaps and any change of the verification key. |
| 2:23 | Anyone can verify the settlement receipts against live chain state, with no keys. |
| 2:30 | Every circuit rule has a test that fails without it, and random batches are checked against an independent reference. |
| 2:38 | And we say what it is not: LIMITS.md and THREAT_MODEL.md list every gap. |
| 2:47 | Cloister: frame transactions, batched, sealed, proven and watched. Live on QoreChain. |

## Music

The soundtrack is original, synthesised by `video/music.py` (Python standard library only, no samples or third-party audio): 96 BPM ambient electronic in D minor, arranged to the scene boundaries (pad on the title, the arpeggio and bass enter with frame transactions, drums with batching, a breakdown on the skipped swap, risers into batching and the watchtower, a quiet outro).

```bash
python3 video/music.py                                    # -> video/out/music.wav
ffmpeg -y -i video/out/cloister-demo-silent.mp4 -i video/out/music.wav -map 0:v -map 1:a -c:v copy \
  -af "highpass=f=30,loudnorm=I=-16:TP=-1.5:LRA=11" -ar 48000 -c:a aac -b:a 192k -shortest -movflags +faststart video/out/cloister-demo.mp4
```

To add a recorded voice-over (`voice.m4a`, up to 2:57) on top of the music, ducking the music under the voice:

```bash
ffmpeg -i video/out/cloister-demo.mp4 -i voice.m4a -filter_complex \
  "[1:a]asplit[v][sc];[0:a][sc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[m];[m][v]amix=inputs=2:duration=first:normalize=0[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k video/out/cloister-demo-voice.mp4
```

Re-render the video: `node video/render.mjs` writes the silent `video/out/cloister-demo.mp4`; rename it to `cloister-demo-silent.mp4` and run the music commands above (scenes in `video/scenes.html`, real screenshots of the explorer in `video/shots/`, taken with `video/shoot.mjs`).
