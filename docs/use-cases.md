# Use cases and example briefs

These walkthroughs show what a pairing session looks like from start to finish. You only ever type the short request at the top. Claude writes the brief to Astra, but seeing a good brief helps you understand what Astra is working from and why a vague request gets a vague answer.

← [Back to the README](../README.md)

- [1. Critique a plan before building](#1-critique-a-plan-before-building)
- [2. Blind ideation, then cross-critique](#2-blind-ideation-then-cross-critique)
- [3. Review an ML pipeline](#3-review-an-ml-pipeline)
- [4. Delegate a build and review the diff](#4-delegate-a-build-and-review-the-diff)
- [5. Dual research on a disagreement](#5-dual-research-on-a-disagreement)
- [When not to pair](#when-not-to-pair)
- [Tips for good results](#tips-for-good-results)

---

## 1. Critique a plan before building

**You say:**
> Pair on this at check. I want to add offline mode to my notes app using IndexedDB and a sync queue. Critique the plan before we start.

**Claude** drafts the plan, then sends Astra a `critique` brief:

```text
Goal: offline mode for a React notes app. Users can create, edit and delete notes with
no connection, and everything syncs when they're back online with no data loss.
Acceptance: airplane-mode edits survive a reload; conflicting edits on two devices are never
silently dropped.
Constraints: one developer, two weekends; backend is a REST API we control; no CRDT library.
Plan: cache notes in IndexedDB; queue mutations in an outbox table; on reconnect replay the
outbox in order; last-write-wins on conflicts using updatedAt timestamps.
Alternatives I rejected and why: a CRDT library (too heavy for the timeline); service-worker
background sync only (unreliable on iOS Safari).
First question: is this the right approach at all? What would a strong expert in offline-first
apps do differently?
Files to read (relative to cwd): src/api/notes.ts, src/store/notesSlice.ts
```

**Astra** returns a verdict, for example *proceed with changes*, and flags that last-write-wins on client clocks silently drops edits when device clocks drift. It suggests server-assigned versions with a conflict copy instead.

**You get a pair card:**

> **Pair · plan critique · check**
>
> **Astra:** Client timestamps make last-write-wins lose data under clock skew; use server version numbers and keep a conflict copy. *(high)*
>
> **Claude:** Agree, and it costs about half a day. Rest of the plan holds.
>
> **Agreed:** switch to server versions plus a "conflicted copy" note.
>
> **Open · Your call:** show conflicts as a banner or merge them silently into one note. I'd show the banner.

---

## 2. Blind ideation, then cross-critique

**You say:**
> Duet on ideas to get the first 100 users for my habit-tracking app. Full precision.

1. Claude sends an `ideate` brief with the goal, audience, budget and what's been tried. It leaves out its own ideas on purpose.
2. While Astra works, Claude writes and commits to its own 6–10 ideas.
3. Claude continues the same Astra session (`continue_job`) with its list and asks for the strongest idea on it, the fatal flaw in each, and what both lists missed. Claude does the same to Astra's list.
4. You get one merged list ranked by value against cost, Astra's top two kept visible with its reasoning, and a "rejected but interesting" pile.

**Why blind matters:** if Astra sees Claude's ideas first, it anchors on them and you get variations of one list instead of two independent ones.

---

## 3. Review an ML pipeline

**You say:**
> Ask Astra to review `~/projects/churn-model`. I'm about to put the AUC in a report.

**Claude** sends a `review` brief with `cwd` set to the project:

```text
Goal of the work: predict 90-day churn; reported test AUC is 0.91.
What changed: new feature engineering in features.py and a new train/test split in split.py.
Where to look: features.py, split.py, train.py, results/metrics.json
Check especially: leakage (are any features computed using data after the prediction date?),
whether the split is by customer or by row, whether the baseline is fair, and whether 0.91
supports the claim "the model is ready to ship".
Out of scope: code style.
```

**Astra** reads the files (read-only) and reports findings with severity, location and evidence. A typical high-severity catch is a feature like "number of support tickets" computed over the whole history, including after the churn date. **Claude** verifies each finding itself before telling you, and only then suggests a fix.

---

## 4. Delegate a build and review the diff

**You say:**
> Have Astra migrate the test suite from Jest to Vitest. All tests must pass.

1. Claude checks that the repo has **no uncommitted changes**. If you have work in progress, it asks before committing or stashing anything.
2. Claude sends a `build` brief with the plan, acceptance criteria (`npm test` passes, no tests deleted or skipped), the commands to run, and files not to touch.
3. Astra works in Codex's workspace-write sandbox. You can say "open the monitor" to watch it live.
4. When it finishes, Claude runs `pair_git_diff`, checks the change against the criteria, reruns the tests, and reports what changed and what still needs a look.
5. You decide whether to commit. If you don't like it, `git checkout .` undoes everything.

---

## 5. Dual research on a disagreement

Claude and Astra disagree about whether a library still supports a feature. Neither model's memory counts as a source, so:

1. Both research independently: Claude with web search, Astra in `research` mode.
2. Claude compares the two source lists and resolves the question from the sources, preferring official docs and changelogs over blog posts.
3. If the sources conflict or the question is really a judgment call, it becomes a numbered decision for you, with each position in one line and Claude's recommendation.

---

## When not to pair

Pairing costs time and Codex usage, so skip it (say "solo") for:

- small edits, renames and quick scripts
- explaining code or concepts
- anything where you'd ignore a second opinion anyway

Raise it to **full** when work is expensive to redo, goes public, goes into a paper or an application, or touches data other people rely on.

---

## Tips for good results

- **Say the level.** "Pair at check" or "full precision" tells Claude how much cross-checking you want.
- **Point at real files.** Astra only sees the brief and the folder it's given (`cwd`). Name the project folder, never your whole home folder.
- **Keep secrets out.** Never paste API keys or `.env` contents into a request that might become a brief.
- **Ask about other people's data.** If a repo contains a collaborator's, employer's or client's unpublished code or data, Claude will ask before sending it to OpenAI. Check with them first.
- **Use the live window for long jobs.** "Open the Astra monitor" shows exactly what Astra is doing.
- **Find old runs.** Every run is in `~/.codex-pair/runs/<time>-<mode>-<id>/`, and the pair card always names the job id.
