---
name: ensure
description: Use when the user types /ensure with a thing to check, optionally preceded by a comma-separated list of models, to have it checked and fixed by one fresh agent after another.
argument-hint: "[model,model,...] <thing to check>"
disable-model-invocation: true
---

# Ensure

You are the coordinator. Each model in a list gets one pass over the same thing, in order. A pass checks the thing and fixes what it finds. You prepare the brief, relay questions, and report.

## Arguments

`$ARGUMENTS`

**Models:** the text may start with a comma-separated list of model names: `opus`, `sonnet`, `haiku`, `fable`, or any other name the Agent tool's `model` parameter accepts. Ignore case, spaces after commas, and a colon after the list. The list is one name, or names joined by commas, and a word belongs to it only when it is the first word or the word before it ends in a comma, so `opus,sonnet opus pricing page` has the list `opus,sonnet` and the thing `opus pricing page`. Without a list, use `opus,sonnet`. A model may appear more than once, and each entry is one pass.

**Thing:** everything after the list, kept word for word.

| Typed | Passes | Thing |
|---|---|---|
| `/ensure the migration plan` | opus, sonnet | the migration plan |
| `/ensure sonnet README.md` | sonnet | README.md |
| `/ensure opus, opus, haiku: your last answer` | opus, opus, haiku | your last answer |

Ask the user, and start nothing, when the thing is missing, when you can't tell what it refers to, or when a listed name looks like a model but isn't one the Agent tool accepts. Never swap in another model.

## Prepare the Brief

A pass runs in a fresh agent that can't see this conversation, so "my stated needs" means nothing to it until you write the needs down.

1. **Locate the thing:** exact paths, a branch and its base, a URL, or a document. If it exists only in this conversation, such as an analysis or an answer, write it to a file in your scratchpad directory, or in a new folder under the system temp folder, and make that the thing.
2. **Collect the needs:** every request, correction, preference, limit and decision in this conversation that applies to the thing, quoted in the user's words, with later ones marked where they replace earlier ones. Add the instruction files that apply, such as CLAUDE.md. Mark anything you inferred as your own reading. If you find no stated need, say so in the brief.
3. **List the permissions:** what the user has allowed and forbidden for this work. A pass never gets more than you have. Unless the user already allowed it, that means no commits, pushes, publishing, messages, or deletion of anything the pass didn't create.
4. **Check for other work:** if another agent is changing the same files, wait for it to finish.
5. **Keep a starting copy:** when git can't show a pass's changes on their own, because the files aren't in git or already have uncommitted changes, copy them to that scratchpad or temp folder before each pass.

## Run the Passes

Run one pass at a time, with the Agent tool: `subagent_type: "general-purpose"`, `model` from the list, and this prompt. Start a fresh agent for every pass, and never do a pass yourself.

```text
Pass <N> of <total> over the same work. You can't see the user's conversation; everything you need from it is here.

Thing: <the thing, and where to find it>
The user's stated needs, in their words: <quotes>
Instructions that apply: <files>
Permissions: <allowed and forbidden>
Earlier passes: <none, or what each changed or proposed and why, and the user's answers to questions>. Check that work as critically as the rest. Don't undo a choice the user made.

Your task, in the user's words:
Ensure <thing> is complete, correct, consistent, current, and meets my stated needs. Ask any questions you need to ensure reliable execution of the plan and reliable, performant, and high-quality results.

- Complete: nothing that the needs call for is missing.
- Correct: check each claim, number, path and command against its source, or by running it. Don't judge from memory or from how it reads.
- Consistent: it agrees with itself and with everything that refers to it.
- Current: it matches the present state of the files, tools and facts it describes. Look up whatever may have changed.
- Meets the needs: go through the needs one by one.

Fix what you find, and change nothing that isn't wrong. If you can't edit the thing, give the exact change to make. Then check your fixes, with targeted tests where there are any. Keep temporary files out of the user's folders.

Questions: you can't reach the user. Look for the answer first. If a decision is really theirs, finish everything that doesn't depend on it, and end with a heading QUESTIONS: for each one a short title, the context they need, two to four options, and your recommended option first. You'll get the answers in a follow-up message.

When you are done, end with a heading REPORT: each problem found, with its evidence and fix; what you checked and found right; what you couldn't check, and why; and the files you changed. If nothing was wrong, say so. Don't invent problems.
```

When a pass returns:

- **QUESTIONS:** ask the user with AskUserQuestion, recommended option first. Don't answer for them. Send the answers to the same agent with SendMessage (load it with ToolSearch if needed), and wait for its REPORT. If that agent can't be resumed, start a fresh one on the same model with the answers. If nobody can answer, such as in a non-interactive run, give the next pass the questions as still open, and put them in your report.
- **REPORT:** read the changes yourself, with `git diff` or against the starting copy, and compare them with the needs. Tell the user in a line or two what the pass found, then start the next one. Run every listed pass, even when an earlier one found nothing.
- **Neither, or a failure:** say what happened, and ask whether to run that pass again, go on, or stop.

If you wrote the thing to a temporary file because it existed only in this conversation, give the user the corrected content in your final message.

## Report

End with one message that stands on its own:

- The verdict on the thing as it is now.
- What each pass found and changed, by model. Name anything a later pass reversed.
- What nobody could check, and what is left for the user.
- That the changes are uncommitted, when they are.
