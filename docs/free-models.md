# Working with free and local models

For whoever hands out the work. It explains the rules in `AGENTS.md` and says how to write a task that a free model can finish.

## What this repository's history shows

Counted on December 25, 2026, over the 312 commits on `main` that aren't merges. Most don't name the model that wrote them, so this is about how work was cut up and checked, not about which model is better. "A fix" means a commit whose title starts with fix, repair or revert.

- **Big changes almost never land clean.** Of the features, refactors and speed-ups that touched one or two files, 11 of 30 needed a fix to one of those files within three days. With eleven or more files it was 40 of 45. Each single file fared about the same, near one in three, so size doesn't make the work sloppier. It makes a clean finish unlikely.
- **Guessing at CI is expensive.** On June 16, 28 commits went into one Lighthouse job. Several only lowered its limits.
- **Small checks were skipped.** Eleven commits did nothing but repair formatting or types.
- **Tests passed that proved nothing.** Later commits had to remove soft skips and false passes (`3c6a95a`, `808783c`).
- **A fault in one game was often in the others too,** and some fixes were made twice (`d389e55`, `c239d15`).
- **The seven small, supervised fixes since December 9 look better.** Each did one thing in one to three files, and none has needed a repair so far. That is a handful of patches over two weeks, so it's a hint, not proof.

In December 2026 a 3D game passed all its checks with the player's boat in the dark. The checks asked whether something was drawn, not whether somebody could play.

## What research says

- Repository guides didn't raise success rates in one study, and made runs over 20% more expensive. Files written by people helped a little, and files written by models tended to hurt. Agents do follow what a guide says, so every needless line costs something. The authors advise only what an agent needs and can't find in the README. [Evaluating AGENTS.md](https://arxiv.org/abs/2602.11988)
- The first repair helps most, and two rounds bring 76 to 95% of what repairing can bring. Wrong names and syntax are repaired far more often than wrong logic. [How Many Tries Does It Take?](https://arxiv.org/abs/2604.10508)
- Very small models (1.5 to 3 billion parameters) did better starting afresh than repairing their own failed answer. At 7 billion it was a tie. [Try Again, Don't Look Back](https://arxiv.org/abs/2607.26117)
- The more instructions at once, the more get dropped, and weaker models drop them sooner. [IFScale](https://arxiv.org/abs/2507.11538)

The first three are preprints or workshop papers, and none of them tested the models used here on games.

This guide was itself written by a model, from the history above. Shorten it when a line stops earning its place.

## Pictures and 3D models

Free models make these well as short scripts for Blender, outside this repository. On December 25, 2026, six of them each made twelve things that way, and the results were looked at with the labels hidden.

- **Helper functions made the difference, not advice.** Without helpers 12 of 35 looked wrong. With them it was 5 of 36. A page of tips changed nothing that could be seen, and more tips were no better.
- **Measuring finds the plain faults** (a part that floats, a face that flickers, the wrong size), and one or two repairs fix nearly all of them. It doesn't find the chest without gold. Somebody has to look.
- **Name every part that has to show, and give sizes in meters.** The supervising AI looked, not a person, so take the numbers as a hint.

The script, the model that wrote it and the license stay with every file. No money was spent on a picture or 3D model for this site: the models were free, or ran on a free monthly credit. The helper functions that the free models build with were written by the supervising one.

## How to write a task

- **One result, in one to three files, all named.** Paste or list the files the model has to see. Sidekicks' models work sealed off and see only the brief: no `AGENTS.md`, no skills.
- **Give numbers.** "The deck fills at least 60% of the height on a 440 by 956 screen" works. "Make it bigger" doesn't.
- **Write the check first.** It fails on today's version, and you know that it can pass. Join the conditions with "and", and measure what a player needs.
- **Say what must stay as it is.**
- **Try twice, then change the task.** Cut it smaller or start afresh. Don't send the same words a third time.
- **Look at the result yourself.** Passing the checks is the start.
