# Asteroids visual-oracle corpus

This corpus is independent rendered-screen evidence for the Asteroids RAM
decoder. It contains six deterministic three-frame ALE windows: opening TIA
flicker, player fire, vertical wrap, a scored asteroid split, life loss, and
respawn. Together they exercise projectile morphology, collisions, changing
object counts, screen seams, sprite multiplexing, occlusion by differently
colored sprites, disappearance, and reappearance.

`corpus.json` records the complete RAM and screen hash for every PNG, the
owner-agnostic visual candidates, the center-frame decoded scene, and the
agreement result. The test suite replays every recipe against the embedded ROM
and regenerates detection in memory. A changed PNG, RAM snapshot, candidate, or
missed decoded entity fails the test.

The overlays use red for ship candidates, cyan for unresolved bodies, and
yellow for unresolved projectiles. “Body” intentionally includes asteroids,
satellites, and UFOs; “projectile” intentionally does not imply player
ownership. Extra window candidates are retained rather than called false
positives because an object can wrap, move, appear, or disappear between the
center RAM sample and either neighboring rendered frame.

All cases use ALE mode 0, difficulty 0, frame skip 1, no sticky actions, and no
color averaging. Difficulty 0 is the normal cartridge setting and does not add
satellites, UFOs, or hostile fire. Those objects therefore cannot have an
honest visit fixture for the task this demo currently trains. The detector
accepts their 5x3 and 7x5 ROM morphology, but a real visit belongs in a separate
difficulty-3 corpus if that game contract is introduced.

Regenerate after building the demo package:

```sh
yarn build --filter=@neat-evolution/demo
yarn workspace @neat-evolution/demo asteroids:capture-visual-oracle
```

Review every `*-overlay.png` before accepting a generated corpus change.
