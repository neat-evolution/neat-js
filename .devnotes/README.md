# Project notes

What is being worked on, and what is left to do. These are plain Markdown files, so anyone can read
them, search them and change them in the same pull request as the code.

```text
board.md                 every open ticket on one page
tracks/<track>.md        one long-running area of work: what it covers and what is next
projects/<NN>-<slug>/    a question or plan that takes several tickets, in its README.md
tickets/open/<id>.md     work to do, one file per ticket
tickets/parked/<id>.md   work that waits for something, with what it waits for
tickets/closed/<id>.md   finished or dropped work (moved here, never deleted)
log/<YYYY-MM-DD>.md      what happened that day, in short lines
```

A folder is made when it first has something in it.

Other things have their own place:

- Why the code is the way it is: [docs/decisions/](../docs/decisions/README.md).
- How the packages fit together: [docs/package-map.md](../docs/package-map.md).
- How to use a package: that package's README.
- How to set up, commit and release: [development.md](../development.md).

## Tracks

| Track | What it covers |
| --- | --- |
| [session](tracks/session.md) | running an evolution in an app: sessions, evaluation, workers |
| [algorithms](tracks/algorithms.md) | the five algorithms, what they are built on, and the demos that test them |
| [repo](tracks/repo.md) | build, checks, releases and these notes |

A track is an area of work, not a person. Anyone may pick up any ticket.

## Tickets

A ticket's id is `YYMMDD-<track>-<slug>`, with the day it was filed. The file looks like this:

```markdown
---
title: One line
status: open | parked | closed
track: session | algorithms | repo
created: YYYY-MM-DD
updated: YYYY-MM-DD
---

Why this exists and what is known.

## Done when

- [ ] A result someone can check.

## Log

- YYYY-MM-DD: what happened, or what was decided and by whom.
```

- Look for an existing ticket before filing a new one.
- A ticket describes a problem. Check that it is still true before starting on it.
- A parked ticket has a line `Reopen: <condition>.` that says what brings it back.
- The last log line of a closed ticket says how it ended: completed, cancelled and why, or replaced
  by another ticket.
- When a ticket opens, closes or is parked, update `board.md` and the track in the same commit.

## Keeping this useful

- The code is the authority. When a note disagrees with it, fix the note.
- Markdown only. Raw research, transcripts, papers and run output do not belong here. Files you want
  to show an agent go in `.operator/`, and scratch files go in `.local/`. Git ignores both.
