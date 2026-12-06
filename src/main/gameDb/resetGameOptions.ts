/**
 * New-match options for `resetGameForNewMatch`.
 *
 * Purpose: Names the choices from the new-game dialog in one place, so `resetGame.ts` stays small.
 * When to use: Import the type from here, or from `resetGame.ts`, which re-exports it.
 * Expected outcome: Type-only module; `resetGameForNewMatch` reads every field and applies the defaults each field names.
 * Exceptions: None.
 */
import type { BonusLevel } from '../../shared/bonusLevel';
import type { GameSize } from '../../shared/gameSize';
import type { AiOnlyBeatLimit } from '../../shared/aiOnlyBeatLimit';
import type { AiOnlyBattleMode } from '../../shared/aiOnlyBattles';
import type { VictoryRule } from '../../shared/victoryRules';
import type { NewGameSeatInput } from '../../shared/ipc/ordersTypes';

/**
 * New-match choices from the new-game dialog.
 *
 * Purpose: One named shape shared by the `gameDb` facade and this module.
 * When to use: `resetGameForNewMatch` callers.
 * Expected outcome: Every field is optional; see each field for its default.
 * Exceptions: None.
 */
export interface ResetGameForNewMatchOptions {
  /**
   * Whether fog of war is on.
   *
   * Contract: Anything but `false` means on.
   * When to use: The new-game dialog's Fog of war checkbox.
   * Expected outcome: Persisted as `fog_of_war_enabled`.
   * Exceptions: None.
   */
  readonly fogOfWarEnabled?: boolean;
  /**
   * Requested length of a city-hex match.
   *
   * Contract: Used only when `victoryRule` is `most_city_hexes_at_turn_limit`. A value outside `TURN_LIMIT_OPTIONS` (20, 30, 40, 50, and 100) becomes `DEFAULT_TURN_LIMIT` (50).
   * When to use: The new-game dialog's turn-limit control.
   * Expected outcome: Stored as `turn_limit`. Deathmatch stores no turn limit.
   * Exceptions: None.
   */
  readonly turnLimit?: number;
  /**
   * Requested win rule.
   *
   * Contract: Omitted or any value other than `most_city_hexes_at_turn_limit` stores Deathmatch.
   * When to use: The new-game dialog's Rule control.
   * Expected outcome: Stored as `victory_rule`.
   * Exceptions: None.
   */
  readonly victoryRule?: VictoryRule;
  /**
   * Requested AI-only battle choice.
   *
   * Contract: Omitted or unknown stores `balanced` (labeled Default). A known mode is stored as itself.
   * When to use: The new-game dialog's AI-only battles control, only when Start succeeds.
   * Expected outcome: Stored as `ai_only_battles`.
   * Exceptions: None.
   */
  readonly aiOnlyBattles?: AiOnlyBattleMode;
  /**
   * Requested choice for each kind of agreement.
   *
   * Contract: Omitted or malformed stores `limited` (labeled Default) for every kind.
   * When to use: The new-game dialog's Agreements controls, only when Start succeeds.
   * Expected outcome: Stored as `side_agreement_options`.
   * Exceptions: None.
   */
  readonly sideAgreementOptions?: unknown;
  /**
   * Requested cap on an AI-only battle.
   *
   * Contract: Null stores Unlimited. Omitted or unlisted stores 30. A listed number is stored as itself.
   * When to use: The new-game dialog's Beat limit control, only when Start succeeds.
   * Expected outcome: Stored as `ai_only_beat_limit`. Changing the select does not rewrite a match that is already running.
   * Exceptions: None.
   */
  readonly aiOnlyBeatLimit?: AiOnlyBeatLimit;
  /**
   * Whether observed playback opens with sight lines.
   *
   * Contract: Omitted or not a boolean stores on. Stored as `sight_cues`. Changing the box does not rewrite a match that is already running.
   * When to use: The new-game dialog's Sight cues checkbox, only when Start succeeds.
   * Expected outcome: Persisted as `sight_cues` (`'1'` or `'0'`).
   * Exceptions: None.
   */
  readonly sightCues?: boolean;
  /**
   * Whether sides may message each other and make agreements.
   *
   * Contract: Omitted or not a boolean stores on. Stored as `ai_messages`. Changing the box does not rewrite a match that is already running.
   * When to use: The new-game dialog's AI messages checkbox, only when Start succeeds.
   * Expected outcome: Persisted as `ai_messages` (`'1'` or `'0'`).
   * Exceptions: None.
   */
  readonly aiMessages?: boolean;
  /**
   * Match seed to store instead of a random one.
   *
   * Contract: A finite number is stored as `game_seed` before units are seeded. Omitted keeps the random seed.
   * When to use: When a start must repeat a doctrine draw. Combat uses the same stored seed.
   * Expected outcome: `seedGameSeedIfMissing` leaves the stored value in place. Each random commander draws from it.
   * Exceptions: None.
   */
  readonly gameSeed?: number;
  /**
   * Match size that scales unit caps.
   *
   * Contract: Parsed with `parseGameSize`; missing or invalid means Small.
   * When to use: The new-game dialog's size selector.
   * Expected outcome: Persisted as `game_size`.
   * Exceptions: None.
   */
  readonly gameSize?: GameSize;
  /**
   * How strong the origin bonus is.
   *
   * Contract: Parsed by `parseBonusLevel`; missing or unknown means off, so callers that predate the setting keep the old dice.
   * When to use: The new-game dialog's Origin bonus control.
   * Expected outcome: Persisted as `origin_bonus_enabled` and `origin_bonus_level`.
   * Exceptions: None.
   */
  readonly originBonusLevel?: BonusLevel;
  /**
   * How strong the terrain bonus is.
   *
   * Contract: Parsed by `parseBonusLevel`; missing or unknown means off, so callers that predate the setting keep the old dice.
   * When to use: The new-game dialog's Terrain bonus control.
   * Expected outcome: Persisted as `terrain_bonus_enabled` and `terrain_bonus_level`.
   * Exceptions: None.
   */
  readonly terrainBonusLevel?: BonusLevel;
  /**
   * How strong the weather bonus is.
   *
   * Contract: Parsed by `parseBonusLevel`; missing or unknown means off, so callers that predate the setting keep the old movement and dice.
   * When to use: The new-game dialog's Weather bonus control.
   * Expected outcome: Persisted as `weather_bonus_enabled` and `weather_bonus_level`.
   * Exceptions: None.
   */
  readonly weatherBonusLevel?: BonusLevel;
  /**
   * Calendar month of turn 1.
   *
   * Contract: Parsed by `parseStartMonth`. Missing or invalid means January.
   * When to use: The new-game dialog's start-month control.
   * Expected outcome: Persisted as `start_month`.
   * Exceptions: None.
   */
  readonly startMonth?: number;
  /**
   * How strong the tech bonus is.
   *
   * Contract: Parsed by `parseBonusLevel`; missing or unknown means off, so callers that predate the setting keep the old dice.
   * When to use: The new-game dialog's Tech control.
   * Expected outcome: Persisted as `tech_bonus_enabled` and `tech_bonus_level`.
   * Exceptions: None.
   */
  readonly techBonusLevel?: BonusLevel;
  /**
   * Map to start, or omitted for the global map.
   *
   * Contract: Missing or `global` keeps the world map. A catalog id starts that region.
   * When to use: The Regional tab's Start button.
   * Expected outcome: Persisted as `game_map_id` before hexes are seeded.
   * Exceptions: None.
   */
  readonly gameMapId?: string;
  /**
   * One entry per side, in row order.
   *
   * Contract: Each entry is a human or AI seat. Blank homes take the first free listed home.
   * When to use: A start that names two to four sides.
   * Expected outcome: Those sides are the roster. Absent builds one human seat and one AI seat.
   * Exceptions: None.
   */
  readonly seats?: readonly NewGameSeatInput[];
  /**
   * The name to store on the human seat.
   *
   * Contract: Omitted leaves that seat's nickname null. A present string is cleaned, and a blank or rejected value stores `Human`.
   * When to use: The `game:newGame` handler after it has chosen the stored row or the field text.
   * Expected outcome: The human seat of the new match carries that name. An AI nickname is stored only when that seat's payload name differs from its short home name.
   * Exceptions: None.
   */
  readonly humanNickname?: string;
}
