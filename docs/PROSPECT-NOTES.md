# Prospect notes: professional format

Marco, Dec 30, 2026. Every prospect note input from now on follows this
format. It applies to Iggy, the bots, and any sync that writes note details.

## Rules

- Summary first: two or three short lines. Who, what hurts, why now.
- One fact per line under Evidence. Observed facts only, never guesses.
- One Next step: single action, named owner, real date.
- Dates listed newest first. Source stated for every fact, with the date checked.
- Short lines beat a wall of text. No paragraph longer than three lines.
- Empty sections stay empty. Guidance placeholders are never saved as content.
- Existing unstructured notes are preserved as "Earlier note" and are never
  rewritten or deleted by a format change.

## Sections

Summary, Context, Evidence, Offer, Next step, Dates, Source,
Exact send script, Follow-up, Objections, Success check.

Stored as markdown headings in the existing `item_note` text
(`src/prospect-note.ts`). The edit form shows live format warnings
(missing Summary, Next step, or Source; wall-of-text sections).
Warnings guide, they never block saving and never edit the text.

## Example (fictional)

## Summary
Independent bakery in Orlando. Online ordering is phone-only.
Owner wants fewer missed orders.

## Evidence
- Website lists phone orders only.
- Menu page has no order button.
- 4.8 stars, 212 reviews (Google, Dec 30, 2026).

## Next step
Marco sends the intro email by Jan 2, 2027. Iggy drafts it first.

## Dates
- Dec 30, 2026: site checked.
- Jan 2, 2027: intro due.

## Source
Website and Google listing, checked Dec 30, 2026.

## CEO-scannable formatting (Marco, Dec 31, 2026)

Marco reads fast and does not have all day. Every input note/detail must scan
in about 10 seconds:

- **Bold the key fact** first: `**Leak:** ordering is phone-only.`
- Bullets (`- `) for unordered facts. One fact per line.
- Numbers (`1. `) only for ordered steps, in the order they happen.
- Headings (`## Summary`) separate sections; never bury a decision mid-paragraph.
- Label lines (`Owner: ...`) render with a bold label automatically.
- Existing unstructured notes display structured (bold labels, sentence
  bullets for walls) without rewriting the stored text.
- No paragraph over three lines. No line over about 160 characters.

### Example (fictional)

## Summary
- **Leak:** online ordering is phone-only.
- **Why now:** owner wants fewer missed orders.

## Evidence
- **Ordering:** phone only on the website.
- **Proof:** 4.8 stars, 212 reviews (Google, Dec 30, 2026).

## Next step
1. Iggy drafts the intro email.
2. Marco approves and sends by Jan 2, 2027.
