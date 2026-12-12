/**
 * The opt-in switch for full-detail recording.
 *
 * Purpose: Full detail stores the state before each resolution, every draw, every commander's view, and every model exchange. That makes large files that hold prompts, so it is off unless asked for.
 * When to use: Before recording any full-detail event. The flag is read on every call, so a match can be resumed with it on.
 * Expected outcome: True when `AGENT_WARS_RECORD_FULL_DETAIL` is `1`, `true`, `yes`, or `on`.
 * Exceptions: None.
 */

import { isEnvFlagEnabled } from '../envFlag';

/**
 * Reports whether full-detail recording was asked for.
 *
 * Purpose: One place decides, and it must not import the recorder, which imports this file.
 * When to use: The match-start payload, the resolution wrapper, the view recorder, and the consult exchange log.
 * Expected outcome: False when the flag is unset or false.
 * Exceptions: None.
 */
export function isFullDetailRequested(): boolean {
  return isEnvFlagEnabled('AGENT_WARS_RECORD_FULL_DETAIL');
}
