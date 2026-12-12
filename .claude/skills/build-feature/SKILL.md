---
name: build-feature
description: Use when the user types /build-feature with a branch name and a capability description, to take a feature from execution plan through implementation, reviews, documentation, full test run, and pull request on a dedicated git branch.
argument-hint: <branch-name> <free-text description of the capability>
disable-model-invocation: true
---

# Build Feature

You are the orchestrator. Run a fixed sequence of ten prompts. Each prompt runs in a fresh subagent on a named model. You never do a run's work yourself. You prepare the branch, dispatch each run, pass its questions to the user, and report the results.

## Arguments

`$ARGUMENTS` holds both required arguments:

- **Branch name:** the first whitespace-separated token.
- **Capability:** everything after the first token, kept verbatim.

If either one is missing, ask the user for it and stop until you have both. Ask for a missing branch name as an open question in plain text, with no suggested name, because a name you propose is still an invented one. Never invent a branch name or a capability.

If `git check-ref-format --branch <branch>` fails, or the branch is `main` or the base branch that setup finds (`<base>`), ask the user for another name.

## Before the First Run

1. Run `git status --porcelain`. If the working tree is dirty, show the user the changed files and ask whether to stop, carry the changes onto the feature branch for the runs to commit, or leave them in place uncommitted. Never stash, reset, or discard them yourself. If the user chooses to leave them in place, keep the list of those files. Every preamble names them as files never to stage.
2. **Find the remote:** `<remote>` is `origin` if `git remote` lists it, otherwise the only remote listed. If there are several and none is `origin`, ask the user which one to push to. If there are none, tell the user and stop.
3. **Find the pull request tool** from the host in `git remote get-url <remote>`:
   - **GitHub** (`github.com`, or a host that `gh auth status --hostname <host>` reports): the tool is `gh`, and `<pr-create>` is `gh pr create --base <base>`.
   - **GitLab** (`gitlab.com`, or a host that `glab auth status --hostname <host>` reports): the tool is `glab`, and `<pr-create>` is `glab mr create --target-branch <base>`.
   - **Any other host, or the tool isn't installed:** there is no `<pr-create>`. Run 10 pushes and reports, and you tell the user to open the pull request by hand from `<branch>` into `<base>`.

   Run the tool's sign-in check (`gh auth status` or `glab auth status`). If it fails, tell the user now; they can sign in later, before run 10.
4. **Check that git can reach `<remote>`:** run `GIT_TERMINAL_PROMPT=0 git ls-remote --exit-code <remote> HEAD`. The variable makes git fail at once instead of waiting for a password. If it fails, the host is GitHub, and `gh auth status` succeeds, set `<git>` to `git -c credential.helper= -c 'credential.helper=!gh auth git-credential'` and repeat the check with it. That form borrows gh's sign-in for one command at a time and never changes git config. If it passes, use `<git>` for every fetch, ls-remote, pull, and push in this skill, and pass it to every run. If the retry fails too, or the first check fails on a host where this doesn't apply, tell the user now and stop, because the setup steps below need `<remote>`. When the first check passes, `<git>` is plain `git`.
5. **Find the base branch:** run `<git> ls-remote --symref <remote> HEAD` and take the branch name from the `ref: refs/heads/<name>` line. This reads the remote's current default branch, which a local `<remote>/HEAD` may not reflect. If that gives nothing, ask the user. Call the result `<base>`, and name it in your first status line. If the user names a different base, at setup or later, use theirs. Every comparison, guard, and PR in this skill uses `<base>`, never a hard-coded `main`.
6. Build `<slug>` from the whole branch name: lowercase, with each run of `/` or other non-alphanumeric characters replaced by `-`. For example, `feature/Unit-Veterancy` becomes `feature-unit-veterancy`.
7. Run `<git> fetch <remote>`. Then check whether the branch exists with `git rev-parse --verify --quiet refs/heads/<branch>` (local) and `<git> ls-remote --exit-code --heads <remote> <branch>` (remote).
8. **New branch:** from an up-to-date `<base>` (`git switch <base>`, then `<git> pull --ff-only`), run `git switch -c <branch>`. Set the plan path to `.spec/<YYYY-MM-DD>-<slug>-execution-plan.md`, using today's date.
9. **Existing branch:** follow **Resuming a Branch** instead of step 8.
10. Set the decisions log path to the plan path with `-execution-plan.md` replaced by `-decisions.md`.
11. **Deadline mode:** turn it on when the user's request says the work must be ready by a set time, such as a deadline, a demo, or a meeting, or when the user asks for it. Don't ask about it otherwise. When it's on, say so in your first status line, and ask the user once, in the same question round as any other setup question, whether to deploy the branch to a preview or ephemeral environment after implementation. See **Deadline Mode**.
12. Load SendMessage with ToolSearch (`select:SendMessage`) if it is deferred. The question relay needs it.
13. Create a todo for each run you will execute, from the starting run through run 10. Mark a run done with "skipped" when **Runs to Skip** applies.

## Resuming a Branch

1. Switch to the branch: `git switch <branch>`. If it exists only on `<remote>`, git creates a local branch that tracks it.
2. Find the plan with a glob for `.spec/**/*-<slug>-execution-plan.md`. The glob also finds a plan that run 10 has already archived. Reuse that path, and its date, rather than making a new one. If more than one file matches, ask the user which one. If none matches, the branch may have been renamed: look for plans the branch already has, both untracked ones and ones that `git diff --name-only <base>...HEAD` lists, matching `.spec/**/*-execution-plan.md`. If you find one, ask the user whether to reuse it. Otherwise use a new path, as in step 8 of **Before the First Run**.
3. Show the user `git log --oneline <base>..HEAD`, `git status --porcelain`, and whether the plan and decisions log exist. Suggest the first run that looks unfinished. Ask which run to start from, with your suggestion first, and start there. Runs before it are skipped.

## Renaming the Branch Mid-Sequence

If the user renames the feature branch while the sequence is running, wait until no run is active, then:

1. Check the new name as **Arguments** describes, and confirm it doesn't exist locally (`git rev-parse --verify --quiet refs/heads/<new>`) or on `<remote>` (`<git> ls-remote --exit-code --heads <remote> <new>`).
2. Run `git branch -m <old> <new>`. If the old branch was already pushed, tell the user the old remote branch stays until they delete it, and that run 10 pushes the new name.
3. Rebuild `<slug>`. If the plan and decisions log are both untracked, rename them with `mv` to the new slug's paths, keeping the original date. If either is tracked, leave both where they are and tell the user, because renaming a tracked decisions log makes the next commit list every earlier decision again.
4. Use the new name, and the plan and log paths you settled on, in every later preamble.

## The Run Sequence

Run these in order, one at a time. Start a run only after the previous one has finished and its questions are answered. A step with two runs repeats the same prompt, Opus first and Sonnet second, because the more capable model goes first.

| Run | Model    | Prompt                       | May commit |
|-----|----------|------------------------------|------------|
| 1   | `opus`   | Write the plan               | No         |
| 2   | `opus`   | Review the plan              | No         |
| 3   | `sonnet` | Review the plan              | No         |
| 4   | `sonnet` | Implement the plan           | Yes        |
| 5   | `sonnet` | Complete the plan            | Yes        |
| 6   | `opus`   | Review the changes           | No         |
| 7   | `sonnet` | Review the changes           | No         |
| 8   | `opus`   | Update the documentation     | No         |
| 9   | `opus`   | Final review and full tests  | No         |
| 10  | `opus`   | Commit, push, and open PR    | Yes        |

Dispatch each run with the Agent tool: `subagent_type: "general-purpose"`, `model` from the table, and a prompt made of the **Run Preamble** followed by that run's text from **Prompts**. This skill is the instruction that authorizes the Opus runs, even when your own model is cheaper.

Every run gets a fresh agent. Never send a later run's prompt to an earlier run's agent. The plan file, the decisions log, the branch, and its commits carry state between runs.

### Runs to Skip

Skip a run only for these reasons, and say which run you skipped and why in the status line:

- **Run 3:** skip when run 2 reports that it found no defects and made no changes to the plan.
- **Run 5:** skip when run 4 reports every in-scope phase, including optional phases, done and committed, with nothing deferred. Testing that the testing policy gives to run 9 doesn't count as unfinished.
- **Run 7:** skip when run 6 reports that it found no defects and made no changes.
- **Deadline mode:** always skip runs 3 and 7.

When you do dispatch run 5, add a line after its prompt text that lists run 4's unfinished items exactly as run 4 reported them. Never add work the testing policy gives to run 9, such as full test suites, end-to-end tests, or smoke tests.

## Deadline Mode

Deadline mode puts a working, pushed branch in front of the user as early as possible:

1. Skip runs 3 and 7 (see **Runs to Skip**).
2. As soon as the implementation runs finish cleanly (run 4, or run 5 when it runs), push the feature branch yourself with `<git> push -u <remote> <branch>`. Don't open a PR yet.
3. If the user said yes to a deployment at setup, dispatch a fresh `sonnet` agent with the **Deploy for Review** prompt. Give it the **Run Preamble** with the first line `You are the deploy step of a feature-building sequence in this repository.`, the stage `Deploy for review`, and no commit permission. If its report says the repository documents no deploy procedure, or the deploy failed, tell the user and continue with the runs.
4. Tell the user the branch is pushed, and give the deployment URL if there is one. Then continue with the remaining runs. Later commits reach `<remote>` when run 10 pushes.

## Questions From a Run

Every run is told to stop before changing anything if it has questions, and to return them under a `QUESTIONS` heading. When a run returns questions:

1. Ask the user. Use AskUserQuestion for questions with clear options, up to four per call. Keep the agent's recommended option first, marked "(Recommended)". Ask open-ended questions in plain text. If the run also lists calls it plans to make itself unless the user objects, put them all in one accept-or-change question rather than one question each.
2. Add one `User` row to the decisions log for each answer (see **Decisions Log**).
3. Resume the same agent with SendMessage. Send the answers, and tell it to proceed with the run. If the agent can't be resumed, dispatch a fresh agent for the same run on the same model. The decisions log now holds the answers.
4. Repeat until the agent returns its `REPORT` heading.

If a run returns neither heading, or the agent fails, treat that as a blocker (see **After Each Run**).

Do not answer a run's questions yourself, even when the answer looks obvious. The user chose to be asked.

## Decisions Log

The decisions log sits next to the plan, at the path set in **Before the First Run**. Every commit and the PR description list decisions from it, so it records each clarification or change of direction on the branch, whoever made it.

**What counts as a decision:**

- Each answer the user gives to a run's question.
- Each judgment call an agent makes on its own that clarifies the capability or the plan, or changes its direction. Examples: reading an ambiguous requirement one way, picking between options the plan left open, departing from the plan, dropping or deferring scope, or adding scope the plan didn't name.

Routine implementation detail the plan already settles is not a decision.

**Who writes rows:** you write a `User` row for each answer. Each run writes `Agent` rows for its own decisions, before it commits or reports. A run never writes `User` rows.

**Format:** a single Markdown table. Append rows only, and never edit or reorder earlier rows. If the file doesn't exist, create it with this header:

```markdown
# Decisions: <capability's first sentence, without its closing period>

| Stage | Source | Decision | Reason |
|-------|--------|----------|--------|
```

- **Stage:** the prompt name, from the run table, of the run that made the decision or asked the question, such as `Implement the plan`. Never a run number.
- **Source:** `User`, `Agent (opus)`, or `Agent (sonnet)`.
- **Decision:** what was decided, in one sentence that makes sense without the question.
- **Reason:** why, in one sentence. For a user answer, give the reason the user stated. If they gave none, write `User choice`.

Write any `|` inside a cell as `\|`, so it doesn't break the table.

Rule 12 keeps plan labels out of version control. So the log, commit messages, and the PR use no decision IDs, phase or step labels, or run numbers. Describe the work instead, for example "deferred the rank badge," not "deferred phase 3."

**New decisions for a commit** are the rows that `git diff HEAD -- <decisions log>` shows as added. If the file is untracked, every row is new. Stage the decisions log in every commit, so the next commit sees only its own new rows.

## Known Test Failures

Tests that already fail on `<base>` are listed in `.spec/known-test-failures.md`, unless the repository documents another place. Each entry gives the test, the symptom, and the date it was confirmed on `<base>`. Runs compare failures against this list instead of rebuilding `<base>` to check. Run 9 confirms a failure against `<base>` only when it isn't on the list, then adds it, and run 10 commits the change. Remove an entry when the test passes on `<base>` again.

## After Each Run

Read the run's `REPORT`. Give the user a short status line: the run number, the model, and what the run did. Then do one of the following:

- **Continue** when the run finished its work. Check **Runs to Skip** before dispatching the next run.
- **Stop and ask** when the report names a blocker, failing tests the run could not fix, a failed push or PR, or a commit to a branch other than the feature branch. Also stop and ask when in-scope work is unfinished. The exception is optional phases that run 4 leaves for run 5. Offer to re-run the step, continue anyway, or stop.

Do not pause for approval between runs that finished cleanly. The user only wants to be interrupted for questions and blockers.

A run that stops while its own background commands are still running may send interim completion notices. Don't act on them. Wait for its `REPORT`.

## Commit and Push Permission

`.cursor/rules/11-no-commit-or-push.mdc` forbids commits, pushes, and pull requests. When the user invokes this skill, they give explicit permission for these actions only:

- Runs 4 and 5 may commit to the feature branch.
- In deadline mode, you may push the feature branch to `<remote>` after the implementation runs, without opening a PR. If the user said yes to a deployment at setup, the deploy step may start the repository's documented deploy for that pushed branch.
- Run 10 may archive the plan and decisions log with `git mv`, commit, push the feature branch to `<remote>`, and open the pull request with `<pr-create>` when there is one.

That permission never covers `<base>`, `main`, or any other branch, force pushes, merges, rebases, or history rewrites. Runs 1 through 3 and 6 through 9 leave their changes uncommitted, and run 10 commits them. Rule 11 still applies outside this skill.

## Run Preamble

Put this text at the top of every run's prompt. Fill in the placeholders, and keep the line for the run's commit permission that matches the table. Run 10 gets the third line when there is a `<pr-create>`, and the fourth when there isn't. Leave out the "Never stage" line when there are no files to list, and the "Git commands that reach <remote>" line when `<git>` is plain `git`.

```text
You are run <N> of 10 in a feature-building sequence in this repository.

Feature branch: <branch>   (verify with `git branch --show-current` before you change anything; stop and report if it differs)
Base branch: <base>. Compare against it wherever your task says to compare the branch.
Capability: <capability, verbatim>
Execution plan: <plan path>
Stage: <the run's prompt name from the run table>
Decisions log: <plan path with -execution-plan.md replaced by -decisions.md>. Read it if it exists. User rows are binding. Agent rows are earlier agents' calls. Follow them unless they are wrong, and log any reversal as a new row.
Never stage: <files the user chose to leave in place uncommitted>.
Git commands that reach <remote>: use `<git>` in place of `git` for fetch, ls-remote, pull, and push. It borrows gh's sign-in for that one command. Never change git config.

Logging decisions: when you make a judgment call that clarifies the capability or the plan, or changes its direction, append a row to the decisions log before you commit or report. Count as decisions: reading an ambiguous requirement one way, choosing between options the plan left open, departing from the plan, and dropping, deferring, or adding scope. Routine detail the plan already settles is not a decision. Create the file if it is missing, with the heading `# Decisions: <capability's first sentence, without its closing period>`, a blank line, then the table header `| Stage | Source | Decision | Reason |` and its separator row. Stage is the stage above. Source is `Agent (<your model: opus or sonnet>)`. Each decision and reason is one sentence. Write any `|` inside a cell as `\|`. Append rows only, never edit earlier rows, and never add `User` rows.

No plan labels in version control (rule 12): commit messages, the PR, the decisions log, code, and doc/ never name plan phases, steps, run numbers, or decision IDs. Describe the work instead. The plan file itself may use its own labels.

"My stated needs" and "my rules" mean the capability above, the decisions log, CLAUDE.md, AGENTS.md, every rule file in .cursor/rules/, and the testing policy and isolation rules below.

Testing policy: every stage before "Final review and full tests" runs targeted tests only. That means the tests that cover the code you changed, plus fast checks such as compiling, typecheck, and lint. Don't run a baseline, a full test suite, end-to-end tests, or smoke tests in those stages, and don't plan any for the implementation phases. The "Final review and full tests" stage runs every suite. Tests that already fail on the base branch are listed in `.spec/known-test-failures.md` (or the place the repository documents), when that file exists. Compare failures against that list instead of rebuilding the base branch to check. Wait for your own background commands to finish, or stop them, before you report.

Isolation: if you start containers, databases, or servers, keep them apart from the developer's own: use separate names (such as a separate Docker Compose project name), non-default ports, and your own data, and never stop, change, or reuse the developer's containers, volumes, or databases. Tear yours down before you report. Put temporary files in your scratchpad directory if you have one, otherwise in a new directory under the system temp folder, and never in the repository.

Commit permission for this run: <one of>
  - None. Leave your changes uncommitted. Rule 11 applies in full.
  - You may commit to the feature branch only, as the prompt directs. This overrides rule 11 for this branch only. Never commit to <base> or main, never push, never force, merge, or rebase.
  - You may commit to the feature branch, push it to <remote>, and open one PR to <base> with `<pr-create>`. This overrides rule 11 for these actions only. Never push <base> or main, never force push, never merge the PR.
  - You may commit to the feature branch and push it to <remote>. No pull request tool is available, so don't open a pull request; put the description you would have used in your report. This overrides rule 11 for these actions only. Never push <base> or main, and never force push.

Decisions in every commit (when you may commit): stage the decisions log in every commit. End each commit message with a `Decisions:` section that lists the rows that `git diff HEAD -- <decisions log>` shows as added, one bullet each, formatted as `- [<Source>] <Decision> (<Reason>)`. If nothing is new, write `Decisions: none new.` Put the section before the co-author trailer.

Archiving (when you may open the PR): collect the new decision rows for your final commit message first. Then move the plan and the decisions log with `git mv` into `.spec/completed/<YYYY-MM>/`, using the year and month from the plan's file-name date. An untracked plan needs `git add` before `git mv`. Create the folder if needed. Commit the move with your other remaining changes, and link the archived paths in the PR.

Decisions in the PR (when you may open the PR): the PR description gets a `## Decisions` section with every row from the decisions log, as a Markdown table with the columns Stage, Source, Decision, and Reason. If the log has no rows, write "No clarifications or changes of direction."

How to ask questions: you cannot ask the user directly. Wherever your task says to ask questions, use this protocol. Investigate first. If you have questions, make no changes. Reply with a heading `QUESTIONS`, then a numbered list. Give each question a short title, the context the user needs, two to four options, and your recommended option first. Then stop. Your answers will arrive in a follow-up message. If you have no questions, do the work.

When you finish, reply with a heading `REPORT` that covers what you did, files changed, commits made (hash and subject), decisions you logged, tests run and their results, and anything left unfinished or blocked, with the reason.

Your task:
```

## Prompts

Substitute `<capability>` with the capability text, `<plan>` with the plan path, `<branch>` with the feature branch, and `<base>` with the base branch. Send the text exactly as written otherwise.

### Run 1: Write the Plan

```text
Please create an execution plan markdown document at <plan> to implement `<capability>`. This capability is to be implemented by a lower-quality coding agent than yourself, and should be planned in committable, reviewable phases organized for maximum reliability and clarity. Each phase should be independently verifiable or at least verifiable with previously completed phases. Also ensure that the generated code will be reliable and understandable for future developers. Before you get started, ask any questions you need to ensure reliable execution of the plan and reliable and high-quality results.

Verify each phase with targeted tests only, as the testing policy above describes. Don't plan a baseline run, full test suites, end-to-end tests, or smoke tests; a later final-review stage runs every suite. Don't plan a separate execution log, because each run's report and the decisions log are the record.
```

### Runs 2 and 3: Review the Plan

```text
Ensure the plan at <plan> is complete, correct, consistent, unlikely to cause regressions with other reasonable input and circumstances, addresses my stated needs, and otherwise complies with my rules. Before you get started, ask any questions you need to ensure reliable execution of the plan and reliable and high-quality results.
```

### Run 4: Implement the Plan

```text
Implement all in-scope phases of the execution plan at <plan> in order with the recommended options, or at least as much of the plan as you can without intervention. After each phase, commit to the feature branch with a description that explains why the commit exists, the benefits it provides, why it represents the best choices, how to verify and/or test it, and any surprises or gotchas. Before you start, ask any questions you need to in order to execute more reliably or deliver more reliable or higher-quality results. Targeted testing only, at this point.
```

### Run 5: Complete the Plan

```text
Complete all in-scope phases of the execution plan at <plan> (including optional phases) in order with the recommended options, or at least as much of the plan as you can without intervention. After each phase, commit to the feature branch with a description that explains why the commit exists, the benefits it provides, why it represents the best choices, how to verify and/or test it, and any surprises or gotchas. Before you start, ask any questions you need to in order to execute more reliably or deliver more reliable or higher-quality results. Targeted testing only, at this point.
```

### Runs 6 and 7: Review the Changes

```text
Ensure the changes made on this branch (compare against <base>) are complete, correct, consistent, unlikely to cause regressions with other reasonable input and circumstances, address my stated needs, are reliable and understandable for future developers, and comply with my rules. Before you get started, ask any questions you need to in order to ensure reliable and high-quality results. Targeted testing only, at this point.
```

### Run 8: Update the Documentation

```text
Review all files added or changed on this branch (compare against <base>, including uncommitted changes) and the code and content within and update doc/ to capture any spec-level changes, as needed. Ensure all changed markdown is readable for humans and agents, with reasonable paragraph breaks and correct heading text and levels.
```

### Run 9: Final Review and Full Tests

```text
Ensure all files added or changed on this branch (compare against <base>, including uncommitted changes) and the code and content within are complete, correct, consistent, unlikely to cause regressions with other reasonable input and circumstances, address my stated needs, are reliable and understandable for future developers, and comply with my rules. Before you get started, ask any questions you need to in order to ensure reliable and high-quality results. This includes execution of all automated tests (backend, frontend, integration, smoke, etc.) and resolution of any issues that arise.

Treat a failure listed in the known test failures file as pre-existing without rechecking it. For a failure that isn't listed and that you believe isn't caused by this branch, confirm it against <base>, then add it to that file.
```

### Deploy for Review

Used only in deadline mode, after the user said yes to a deployment at setup.

```text
Deploy the pushed feature branch <branch> to a preview or ephemeral environment, following the procedure this repository documents. Look for it in the README files, doc/, runbooks, scripts, and CI workflow definitions. Create only what that procedure calls for. If the repository documents no such procedure, or it needs input you can't find, change nothing and say so. Report the environment's URL, how long it lasts, and how to tear it down.
```

### Run 10: Commit, Push, and Open the PR

```text
Commit and push all remaining changes to the feature branch and create a PR to the repo's <base> branch. Ensure the PR description explains why the PR exists, the benefits it provides, why it represents the best choices, how to verify and/or test it, and any surprises or gotchas.
```

## When the Sequence Ends

Tell the user the PR URL from run 10's report (or, with no pull request tool, that they need to open one from `<branch>` into `<base>`), the commits on the branch (`git log --oneline <base>..HEAD`), any runs you skipped and why, and any unfinished items or deviations from the runs' reports. Do not merge the PR.

## Common Mistakes

| Mistake | Correct behavior |
|---------|------------------|
| Doing a run's work in the orchestrator because it looks small | Dispatch every run to a fresh subagent on its model |
| Answering a run's questions for the user | Ask the user, log the answer, and resume the agent |
| Suggesting a branch name when the user gave none | Ask an open question with no suggested name |
| Assuming the base branch is `main` | Find `<base>` once at setup and use it everywhere |
| Retrying a failed fetch or push with ad hoc credential tricks | Check sign-in once at setup and use `<git>` for every remote command |
| Running Sonnet before Opus on a shared step | Opus first, then Sonnet |
| Running a Sonnet review after an Opus review that found nothing | Skip it, and say so in the status line |
| Running run 5 after run 4 finished everything | Skip it, and say so in the status line |
| Adding full test suites, end-to-end, or smoke tests to an earlier run's prompt | Leave them to run 9, as the testing policy says |
| Rebuilding the base branch to check a known failure | Compare against the known test failures file |
| Holding every push until run 10 when the user has a deadline | Use deadline mode: push, and deploy if asked, right after implementation |
| Committing in a review or documentation run | Only runs 4, 5, and 10 commit |
| Pausing for approval after a clean run | Continue. Pause only for questions or blockers |
| Leaving the decisions log out of later prompts | Every preamble names it, and every run reads it |
| Logging only user answers | Runs also log their own clarifications and changes of direction as `Agent` rows |
| Committing without the decisions log, or without a `Decisions:` section | Stage the log in every commit, and list its new rows (or `none new`) |
| Using decision IDs, phase labels, or run numbers in commits or the PR | Describe the work, and use the stage name and source (rule 12) |
| Making a new dated plan when resuming a branch | Reuse the branch's existing plan and decisions log |
| Renaming the branch while a run is active, or renaming a tracked decisions log | Rename between runs, and move the plan files only while both are untracked |
| Leaving the plan in the `.spec` root | Run 10 moves both files to `.spec/completed/<YYYY-MM>/` |
