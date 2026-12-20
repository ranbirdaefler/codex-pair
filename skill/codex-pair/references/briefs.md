# Brief templates

Astra sees only the brief and the files under `cwd`. The bridge adds Astra's role card and ground rules automatically, so the brief covers only the task. Fill in the angle-bracket parts and delete lines that don't apply.

## consult: second opinion
```
Question: <one sentence>
Context: <project, what's known, what's been decided and why>
My current view (challenge it): <Claude's answer in 2-4 lines>
What I need back: <agree/disagree with reasons; what I'm missing; confidence>
```

## ideate: independent ideas (never include Claude's ideas)
```
Goal: <what we want and why it matters>
Constraints: <time, compute, data, skills, budget, ethics>
Already tried or ruled out: <list, with why>
A good idea here: <what success looks like; how we'd judge it>
Audience/user: <who it's for>
```
Cross-critique follow-up (continue_job):
```
Here is Claude's independent list: <ideas>.
1. Which idea on Claude's list is strongest, and why?
2. The fatal flaw in each of Claude's ideas, one line each.
3. What did both lists miss?
4. Re-rank your top 3 in light of this.
```

## critique: attack a plan before building
```
Goal: <outcome and acceptance criteria>
Constraints: <deadlines, compute, data access, must-not-break>
Plan: <steps, architecture, data, evaluation>
Alternatives I rejected and why: <list>
First question: is this the right approach at all? What would a strong expert in <field> do differently?
Files to read (relative to cwd): <paths>
```

## review: check finished work (read-only)
```
Goal of the work: <what it was meant to achieve>
What changed: <summary; or "see git diff in this repo">
Where to look: <paths, notebooks, results files>
Check especially: <for ML/data: leakage, splits, baselines, metrics, statistics, whether the result supports the claim; for code: correctness, edge cases, security>
Out of scope: <what not to comment on>
```

## research: uncertainty or precedent
```
Question: <precise question>
Why we're asking: <decision it feeds; what we'd do differently depending on the answer>
Kind: <fact check | precedent | human-judgment options>
Prefer sources like: <papers, official docs, guidelines (e.g. FDA, NIH, journal policies), well-used repos>
Recency: <e.g. "2025 or later" for fast-moving topics>
Return: the precedent brief format, every claim linked.
```
For biomedical questions, Claude also searches PubMed and bioRxiv itself, and the two source lists are compared.

## build: implement (workspace-write, clean git repo)
```
Task: <what to build>
Plan to follow: <steps; link the plan file if one exists>
Acceptance criteria: <tests that must pass; outputs that must exist; metrics>
Run to verify: <commands>
Do not touch: <files, folders, configs>
Do not: install global packages, change credentials, push, or delete data.
Report: files changed, how verified, what's unfinished or uncertain, what Claude should check.
```

## Effort guide
- low: trivial lookups
- medium (default for reading modes): most critiques, reviews, research, ideation
- high (default for build): normal implementation
- xhigh / max: hard debugging, tricky algorithms, deep design questions. These are slower and guess more on facts.
- persistent: long autonomous builds only, at full precision, with the user's go-ahead
