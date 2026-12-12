# Reference Matches

How to play and keep the three matches that the Godot port is checked against, and how to write the H3 golden files it is checked against too.

A reference match is a full-detail recording of a finished match. The port replays it and compares its own results with what this build did. This page is for the person who plays those matches. The recording format is in [match-recording.md](match-recording.md).

## Before You Start

- **Use the 3.10.3 build.** It is the version the port is pinned to. Earlier builds cannot write full-detail recordings. Version 3.10.3 plays by the same rules as 3.10.2 and sends the same prompts.
- **Turn the flag on.** Add `AGENT_WARS_RECORD_FULL_DETAIL=1` to the `.env` file in the game's working directory. The README's [See the Prompts](../README.md#see-the-prompts-and-everything-else) section says where that is on each system.
- **Leave the recorder on.** `AGENT_WARS_DISABLE_RECORDER` must not be set. The recorder is on by default.
- **Set the flag before the match starts, and keep it on every time you resume it.** A match that was played for a while with the flag off is rejected by the coverage check, because the early turns lack their detail.
- **Pick a nickname you're happy to have in a repository.** In Game Options, the Nickname field is stored in the match and so in its recording.
- **Expect larger saves, a pause, and real costs.** Saves and recordings grow a lot. The recording is written when the match ends, and writing a long one takes a while. Every commander calls its model on your key, so the matches cost what any other match with those models costs.
- **Treat the recording as private until you've read it.** With the flag on, it holds every prompt and reply the commanders exchanged. It holds no API keys.
- **Run the check from a copy of this repository.** The coverage command needs `npm install` and `npm run build:main` first. The packaged game doesn't include it.

## Three Matches

Between them, the three matches must show every mechanic below. A mechanic counts only in a match that passes the per-file checks, so a match that gets cut short and misses some of them still needs a replacement.

Use the smallest turn limit that leaves room for your list. The limit is available only under the victory rule **Most city hexes at turn limit**. The smallest value is 20. In at least one match, leave the four bonuses (**Origin bonus**, **Terrain bonus**, **Weather bonus**, **Tech bonus**) on **Default** or **High**, so that their rules are recorded as well. They start on Default.

### Match 1: Global

- **Map:** the **Global** tab.
- **Sides:** you and two or more commanders. Add them with **Add another opponent**.
- **Aim for:** sealift, airlift, ballistic missiles, and a battle that you fight yourself. Rules for each are in [how-to-play.md](how-to-play.md): [Sealift](how-to-play.md#sealift), [Airlift and Air Drops](how-to-play.md#airlift-and-air-drops), [Ballistic Missiles](how-to-play.md#ballistic-missiles), and [Battles](how-to-play.md#battles).

### Match 2: Western Europe

- **Map:** the **Regional** tab, with **Region** set to Western Europe.
- **Sides:** you and two or more commanders.
- **Aim for:** air strikes on a city, an airport, and a seaport, plus fortifications and mercenaries. See [Air Strikes](how-to-play.md#air-strikes), [Fortifications](how-to-play.md#fortifications), and [Credits and Hiring](how-to-play.md#credits-and-hiring).

### Match 3: Eastern Asia

- **Map:** the **Regional** tab, with **Region** set to Eastern Asia.
- **Sides:** check **Observe only: an AI commander plays every side**, then set three or more sides.
- **Options:** keep **AI-to-AI messages** checked, and leave the five agreement dropdowns on **Default** or higher, so that commanders can make agreements. Set **AI-only battles** to **Default**. This is the only setup that gives AI-only battles from the first turn. Set **Beat limit** to 20 to keep the recording small.
- **Aim for:** an AI-only battle, messages between commanders, and agreements. See [Agent-Only Games](how-to-play.md#agent-only-games).

## Finish the Match

A recording is written only when the match ends. Play to the turn limit, or, in a match where you are knocked out, choose **End game** in the dialog that appears. Quitting before then leaves no recording.

When the result screen shows, wait for the recording to be written before you close the game. A match with full detail can take a while. The file is in the `recordings` folder beside `autosaves` (see [Saving and Loading](how-to-play.md#saving-and-loading)), named `recording-<match id>-<playthrough id>.agentwars-recording`.

## Check the Recordings

From a copy of this repository, after `npm install` and `npm run build:main`:

```bash
npm run recording:coverage -- <file> [<file> ...]
```

Pass all three files at once. The command prints a report and exits with code 0 only when every file is complete and the three together cover every mechanic. The rules for a complete file and the evidence for each mechanic are in [match-recording.md](match-recording.md#coverage-for-the-godot-port).

- **A file is rejected** when it was recorded without full detail, did not start at turn 1, did not finish, or lacks the input, draws, views, or exchanges of some step. The report lists the reasons. A rejected file's mechanics don't count. Play that match again.
- **A mechanic is missing** when no accepted file shows it. The report names it. Play a short extra match that aims at it, set the same way as the match it belongs to, and check it with the others.
- **A file cannot be read** when it is cut off, is not a recording, or was written by a newer build. The report gives the reason. The other files are still checked.

## Where the Files Go

Copy the accepted files to `agent-wars-godot/reference/recordings/`, beside the `h3` folder of golden files. Don't commit a recording until you've read it, because it holds the prompts and replies of your commanders.

## H3 Golden Files

The golden files hold the answers of the 18 h3-js functions that `src/` imports (`H3_FUNCTION_NAMES`, `scripts/golden-data/h3GoldenCases.cjs`), so the port can prove that its own hex library agrees. They don't depend on the matches. Write them again only when the pinned version or the h3-js version changes.

From a copy of this repository, after `npm install` and `npm run generated:extract`:

```bash
npm run golden:h3 -- ../agent-wars-godot/reference/h3
```

- **Files.** The command writes one `<functionName>.jsonl.gz` per function, with one case per line, and a `manifest.json` with the h3-js version, the app version, and each file's case count and SHA-256.
- **Cases.** They cover the global map, Western Europe, and Eastern Asia at their strategic and battle resolutions, plus pentagons and points near the poles and the 180° meridian.
- **Failing calls.** A call that throws is stored with its h3-js error code, because the game's fallback code depends on which calls fail.
- **Repeatable output.** Two runs of the same version give the same manifest. The files hold no timestamps and no random values.

`h3GoldenCases.test.cjs` fails when `src/` imports an h3-js function that the list lacks.
