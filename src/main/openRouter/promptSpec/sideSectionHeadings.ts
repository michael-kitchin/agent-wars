/**
 * Titles of the orders situation sections that concern other sides.
 *
 * Purpose: The section builders for side records and broadcasts share these titles with the tests that check heading outlines. They live apart from `sectionHeadings.ts`, which is at its size limit.
 * When to use: `topLevelHeading` in the orders situation text, beside `SECTION_TITLE_MESSAGES`.
 * Expected outcome: Plain titles without ATX hashes.
 * Exceptions: None.
 */

/**
 * Title of the section that shows each other side's combat record while nobody can exchange messages.
 *
 * Purpose: With no messages, the orders situation still shows the game's own count of what each side destroyed.
 * When to use: `topLevelHeading` in the orders messages block, in place of the Messages section.
 * Expected outcome: H1 from the builder.
 * Exceptions: None.
 */
export const SECTION_TITLE_SIDE_RECORDS = 'Side Records' as const;

/**
 * Title of the section that shows each AI commander's recent propaganda.
 *
 * Purpose: A commander reads its own broadcasts and its rivals' before the messages section.
 * When to use: `topLevelHeading` in the orders prompt, and the second-level heading in the talk prompt.
 * Expected outcome: H1 in the orders prompt and H2 in the talk prompt.
 * Exceptions: None.
 */
export const SECTION_TITLE_BROADCASTS = 'Broadcasts' as const;
