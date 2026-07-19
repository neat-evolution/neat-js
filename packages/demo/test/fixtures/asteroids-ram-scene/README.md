# Asteroids RAM scene validation

These fixtures bind `ram-egocentric-v3` to the real ALE Asteroids renderer.
They are evidence for the observation decoder, not training data.

The deterministic trace uses ALE mode 0, difficulty 0, seed 1234, frame skip 1,
no sticky actions, and no color averaging. Thirty no-ops are followed by FIRE
and another 32 no-ops. Atari's TIA multiplexes the player and asteroid sprites:
frame 61
contains the asteroid sprites while frame 62 contains the ship. The composite
therefore represents the complete scene described by the adjacent RAM states.
Frame 63 establishes the next rendered asteroid positions and independently
checks the relative-velocity features.

The overlay was reviewed against the composite on 2026-07-18:

- the red box and cross mark the decoded ship;
- cyan boxes and crosses mark every decoded active asteroid;
- all four asteroid centers coincide with rendered sprite centers;
- the ship center coincides with the rendered ship center;
- zero-filled and high-bit-set asteroid slots do not produce phantom inputs.

`trace.json` records the seed, actions, rewards, lives, complete RAM, screen
hashes, decoded entities, and resulting 92-value observations. The test suite
also repeats the capture against the embedded ROM and compares RAM-derived
centers to independently segmented sprite colors. This is intentionally not a
synthetic test built from the decoder's own constants.

Additional deterministic regression traces exercise the right-turn heading
sign, a real vertical wrap (including the split boundary sprite), a scored
asteroid split with medium-size children, player-missile coordinates and
motion, a life loss, and the subsequent respawn. They also prove that an absent
ship produces a zero egocentric observation and that velocity restarts without
a teleport spike after respawn.

## Proof boundary

This validates every field currently emitted by `ram-egocentric-v3`: ship
velocity; asteroid proximity, bearing, relative velocity, and size; and both
player-missile slots with presence, proximity, bearing, and relative velocity.
It does not prove that 92 values are a complete Markov state for Asteroids. The
schema does not currently encode hostile projectiles, satellites/UFOs, lives,
or score as a policy input. Those omissions must remain explicit when
interpreting learning results; success or failure cannot yet be attributed
solely to NEAT or PPO.

The byte annotations are pinned to AtariARI, while the packed TIA coordinate,
presence, size, missile, and orientation rules are pinned to OCAtari. The game
state machine and satellite/UFO sprite distinction are documented by the linked
Computer Archeology disassembly. The exact source SHAs and URLs are recorded in
`trace.json`.

Regenerate after building the demo package:

```sh
yarn workspace @neat-evolution/demo build
yarn workspace @neat-evolution/demo asteroids:capture-inputs
```

Any fixture change requires reviewing `frame-61-62-overlay.png` again. A green
test alone is insufficient because a decoder and an expectation generated from
the same mistaken formula can agree with each other.
