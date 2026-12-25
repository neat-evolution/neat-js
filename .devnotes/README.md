# Project notes

Why the code is the way it is, and what is left to do. How to use a package is in that package's
README. How to build, test and commit is in [development.md](../development.md).

- [board.md](board.md): open work, in order.
- [notes/package-map.md](notes/package-map.md): what each package does and what it imports.
- [decisions/](decisions/): one file per decision that shaped the code.

| Decision | In one line |
| --- | --- |
| [Lifetime learning removed](decisions/lifetime-learning.md) | Networks used to train while they were being scored. It was tested and taken out. |
| [Seeded randomness](decisions/seeded-randomness.md) | Every random draw comes from a generator that is passed in. |
| [Evaluation schedules](decisions/evaluation-schedules.md) | A schedule decides who is evaluated together, and results are applied only when complete. |
| [One worker runtime](decisions/worker-runtime.md) | One package owns workers, where there used to be three. |
| [Telemetry](decisions/telemetry.md) | Metrics are sent to a sink. The library does not compute statistics. |
| [Gaussian formula](decisions/gaussian-formula.md) | The curve is narrower than before, so older saved genomes behave differently. |
| [Manual releases](decisions/manual-releases.md) | Merging to `main` publishes nothing. |

## Keeping this useful

- The code is the authority. When a note disagrees with it, fix the note.
- A decision file says what was chosen, why, and what it costs. If a decision is reversed, say so
  in its file and link to the new one.
- Give numbers with their sample size and what they do not show.
- Remove an item from the board when it is done.
- Markdown only. Raw research, transcripts, papers and run output do not belong here. Personal
  scratch files go in `.operator/`, which git ignores.
