/**
 * Payload types of the `game:newGame` channel.
 *
 * Purpose: Holds the shapes the new-game screen sends when it starts a match, so `ordersTypes.ts` stays small.
 * When to use: Import from here, or from `ordersTypes.ts`, which re-exports these types.
 * Expected outcome: Type-only module; it adds nothing at run time.
 * Exceptions: None.
 */
import type { BonusLevel } from '../bonusLevel';
import type { GameSize } from '../gameSize';
import type { ProviderSortChoice } from '../openRouterProviderSort';
import type { DoctrineChoice, SeatKind } from '../seatRoster';
import type { AiOnlyBattleMode } from '../aiOnlyBattles';
import type { SideAgreementOptions } from '../sideAgreementOptions';
import type { VictoryRule } from '../victoryRules';

/**
 * The model and doctrine for one AI side on a new match.
 *
 * Purpose: The human side has no commander. Each AI side may name one.
 * When to use: A seat entry on `game:newGame`.
 * Expected outcome: A missing commander means standing orders and Balanced.
 * Exceptions: None.
 */
export interface NewGameCommanderInput {
  /**
   * Model id, or null for standing orders only.
   *
   * Contract: Null skips the model. A string is stored on the seat.
   * When to use: When the screen has chosen a model.
   * Expected outcome: Stored as `model_id`.
   * Exceptions: None.
   */
  readonly modelId: string | null;
  /**
   * Reasoning effort, or null for the model default.
   *
   * Contract: Null means the model default.
   * When to use: When the screen has chosen an effort.
   * Expected outcome: Stored as `reasoning_effort`.
   * Exceptions: None.
   */
  readonly reasoningEffort: string | null;
  /**
   * How OpenRouter picks a host for this commander.
   *
   * Contract: One of `PROVIDER_SORT_CHOICES`. A missing stored value is read as `throughput` before it reaches this object.
   * When to use: The provider control and the new-game payload.
   * Expected outcome: Stored as `provider_sort`.
   * Exceptions: None.
   */
  readonly providerSort: ProviderSortChoice;
  /**
   * Doctrine the human picked, including Random.
   *
   * Contract: One of `DOCTRINE_CHOICES`. Random is a choice, not a prompt block.
   * When to use: The doctrine control for this side.
   * Expected outcome: Stored as `doctrine_choice`. Random plays Balanced until a draw replaces it.
   * Exceptions: None.
   */
  readonly doctrineChoice: DoctrineChoice;
  /**
   * The name shown for this AI side.
   *
   * Contract: Empty means the short home name. This string is not sent to the model.
   * When to use: The commander popover and the seat payload.
   * Expected outcome: Copied onto the seat payload. Empty, or a value that only repeats the short home name, stores null on the seat.
   * Exceptions: None.
   */
  readonly nickname: string;
  /**
   * OpenRouter key for this opponent.
   *
   * Contract: Optional. Missing and blank mean this opponent has no key. A string is trimmed before it is stored.
   * When to use: The commander popover and the new-game start payload.
   * Expected outcome: Stored with that AI seat. It is not written into logs.
   * Exceptions: None.
   */
  readonly apiKey?: string;
}

/**
 * One side of a new match, in the order the screen listed it.
 *
 * Purpose: A match starts from this list when the screen sends one. The older home fields are ignored then.
 * When to use: `seats` on `game:newGame`.
 * Expected outcome: Two to four entries. At most one has kind `HUMAN_SEAT_ID`.
 * Exceptions: None.
 */
export interface NewGameSeatInput {
  /**
   * Whether this side is the human or an AI.
   *
   * Contract: `HUMAN_SEAT_ID` or `'ai'`. At most one human.
   * When to use: Every seat entry.
   * Expected outcome: The human entry becomes the human seat. AI entries become AI seats in row order.
   * Exceptions: None.
   */
  readonly kind: SeatKind;
  /**
   * Home on the global map, a UN subregion name.
   *
   * Contract: Ignored on a regional map. A missing or unknown name takes the first listed region that an earlier row did not take.
   * When to use: Global matches.
   * Expected outcome: Stored as that seat's `homeRegion` when the name is listed.
   * Exceptions: None.
   */
  readonly homeRegion?: string;
  /**
   * Home on a regional map, a side group id.
   *
   * Contract: Ignored on the global map. A missing id takes the first installed group that an earlier row did not take.
   * When to use: Regional matches.
   * Expected outcome: The group's display name becomes `homeRegion`.
   * Exceptions: None.
   */
  readonly sideGroupId?: string;
  /**
   * The AI seat's nickname.
   *
   * Contract: Ignored on a human seat. Empty, missing, or a value that only repeats the short home name stores null after the home is resolved.
   * When to use: The seat payload from the new-game screen.
   * Expected outcome: A custom name is stored on that AI seat. Null shows the resolved home's short name.
   * Exceptions: None.
   */
  readonly nickname?: string;
  /**
   * This AI side's model and doctrine.
   *
   * Contract: Optional. Ignored on a human seat.
   * When to use: When this side should not stay on the Balanced standing-orders commander.
   * Expected outcome: Stored on that AI seat.
   * Exceptions: None.
   */
  readonly commander?: NewGameCommanderInput;
}

/** The choices of the new-game screen, sent once when the player starts a match.
 * Purpose: One payload carries the map, the seats, and every setting of a new match.
 * When to use: `game:newGame`.
 * Expected outcome: The main process starts the match from these values.
 * Exceptions: None. */
export interface NewGameIpcPayload {
  /** Whether the new match hides what a side cannot see.
   * Contract: Omitted means on.
   * When to use: The new-game screen's Fog of war checkbox.
   * Expected outcome: Persisted as `game_config.fog_of_war_enabled`.
   * Exceptions: None. */
fogOfWarEnabled?: boolean;
    /**
   * How large the new match is.
   * Contract: New-match size that scales unit caps. Main parses with `parseGameSize`; omitted means Small.
   * When to use: `game:newGame` from the new-game dialog dropdown.
   * Expected outcome: Persist as `game_config.game_size` before unit seeding.
   * Exceptions: None; invalid values become Small.
   */
gameSize?: GameSize;
    /**
   * How strong the new match's origin bonus is.
   *
   * Contract: A missing or unknown field means off; the new-game dialog always sends an explicit level.
   * When to use: `game:newGame` from the new-game dialog's Origin bonus control.
   * Expected outcome: Persisted as `game_config.origin_bonus_enabled` and `game_config.origin_bonus_level`.
   * Exceptions: None.
   */
originBonusLevel?: BonusLevel;
    /**
   * How strong the new match's terrain bonus is.
   *
   * Contract: A missing or unknown field means off; the new-game dialog always sends an explicit level.
   * When to use: `game:newGame` from the new-game dialog's Terrain bonus control.
   * Expected outcome: Persisted as `game_config.terrain_bonus_enabled` and `game_config.terrain_bonus_level`.
   * Exceptions: None.
   */
terrainBonusLevel?: BonusLevel;
    /**
   * How strong the new match's weather bonus is.
   *
   * Contract: A missing or unknown field means off; the new-game dialog always sends an explicit level.
   * When to use: `game:newGame` from the new-game dialog's Weather bonus control.
   * Expected outcome: Persisted as `game_config.weather_bonus_enabled` and `game_config.weather_bonus_level`.
   * Exceptions: None.
   */
weatherBonusLevel?: BonusLevel;
    /**
   * Calendar month of turn 1, 1 for January through 12 for December.
   *
   * Contract: A missing or invalid field means January.
   * When to use: `game:newGame` from the start-month control.
   * Expected outcome: Persisted as `game_config.start_month`.
   * Exceptions: None.
   */
startMonth?: number;
    /**
   * How strong the new match's tech bonus is.
   *
   * Contract: A missing or unknown field means off; the new-game dialog always sends an explicit level.
   * When to use: `game:newGame` from the new-game dialog's Tech control.
   * Expected outcome: Persisted as `game_config.tech_bonus_enabled` and `game_config.tech_bonus_level`.
   * Exceptions: None.
   */
techBonusLevel?: BonusLevel;
    /**
   * Map to start.
   *
   * Contract: Omitted or `global` starts the world map. A regional id starts that pack.
   * When to use: The Regional tab's Start button.
   * Expected outcome: Main persists `game_map_id` and seeds that footprint.
   * Exceptions: None.
   */
gameMapId?: string;
    /**
   * Requested length of a city-hex match.
   *
   * Contract: Used only when `victoryRule` is `most_city_hexes_at_turn_limit`. A value outside `TURN_LIMIT_OPTIONS` (20, 30, 40, 50, and 100) becomes `DEFAULT_TURN_LIMIT` (50).
   * When to use: The new-game dialog's turn-limit control.
   * Expected outcome: Stored as `turn_limit`. Deathmatch ignores it.
   * Exceptions: None.
   */
turnLimit?: number;
    /**
   * Requested win rule.
   *
   * Contract: Omitted means Deathmatch. `most_city_hexes_at_turn_limit` stores a listed turn limit.
   * When to use: The new-game dialog's Rule control.
   * Expected outcome: Stored as `victory_rule`.
   * Exceptions: None.
   */
victoryRule?: VictoryRule;
    /**
   * Requested AI-only battle choice.
   *
   * Contract: Omitted or unknown stores `balanced` (labeled Default). One of balanced, unbalanced, random, or none otherwise.
   * When to use: The new-game dialog's AI-only battles control.
   * Expected outcome: Stored as `ai_only_battles`. Changing the select does not rewrite a match that is already running.
   * Exceptions: None.
   */
aiOnlyBattles?: AiOnlyBattleMode;
    /**
   * Requested cap on an AI-only battle.
   *
   * Contract: Null means Unlimited. Omitted or unlisted stores 30. Stored as `ai_only_beat_limit`. Changing the select does not rewrite a match that is already running.
   * When to use: The new-game dialog's Beat limit control, only when Start succeeds.
   * Expected outcome: `null` or one of 20, 30, 40, and 50 on the start payload.
   * Exceptions: None.
   */
aiOnlyBeatLimit?: number | null;
  /** How freely each kind of agreement may be used.
   * Contract: Omitted or malformed stores Default for every kind. Stored as `side_agreement_options`.
   * When to use: The new-game screen's Agreements dropdowns.
   * Expected outcome: One allowance per kind.
   * Exceptions: None. */
sideAgreementOptions?: SideAgreementOptions;
    /**
   * Whether observed playback opens with sight lines.
   *
   * Contract: Omitted or not a boolean stores on. Stored as `sight_cues`. Changing the box does not rewrite a match that is already running.
   * When to use: The new-game dialog's Sight cues checkbox, only when Start succeeds.
   * Expected outcome: `true` or `false` on the start payload.
   * Exceptions: None.
   */
sightCues?: boolean;
  /**
   * Whether sides may message each other and make agreements.
   *
   * Contract: Omitted or not a boolean stores on. Stored as `ai_messages`. Changing the box does not rewrite a match that is already running.
   * When to use: The new-game dialog's AI messages checkbox.
   * Expected outcome: `true` or `false` on the start payload.
   * Exceptions: None.
   */
  aiMessages?: boolean;
  /**
   * The Game Options field's current text.
   *
   * Contract: Missing means the stored row. Present is cleaned again before the human seat is stored.
   * When to use: The Start click.
   * Expected outcome: The next match's human seat uses this name. A match already running is unchanged.
   * Exceptions: None.
   */
  humanNickname?: string;
    /**
   * One entry per side, in row order.
   *
   * Contract: Each entry is a human or AI seat. Blank homes take the first free listed home.
   * When to use: A start that names two to four sides.
   * Expected outcome: Those sides are the roster. Absent builds one human seat and one AI seat.
   * Exceptions: None.
   */
seats?: readonly NewGameSeatInput[];
}
