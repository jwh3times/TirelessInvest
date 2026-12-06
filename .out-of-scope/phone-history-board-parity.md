# Phone History matching its design board point for point

On a phone, Lab › History keeps four things the Night Desk phone History board
(`B-Phone-History`, on the canvas linked from #134) does differently. The owner decided on
2026-12-06 to keep all four as the app has them. A request to change any of them back to the
board should start from the reasons below.

## Why this is out of scope

**Search stays a full-width box above the filters**, not an icon in the phone top bar. The top bar
is shared by every page (the app shell's `Layout` component), and its search button already opens
the ⌘K command palette (#151) on every page, which finds a saved run by name. A History search icon
there would either give that button a second meaning on one page or sit beside it as a second
search icon. That is a shell-wide design change, and History alone doesn't justify it.

**The filter row keeps its Universe select.** The redesign spec (#134, user story 57) asks for
filtering by strategy, universe and verdict, and desktop keeps all three. Dropping Universe on a
phone would take away a filter the spec promises, to save one control in a row that already
scrolls sideways.

**Cards keep the catalogue's full labels**, even where they wrap to two lines
("Trend following (moving average) · US sectors · risk 8" rather than
"Trend · Multi-asset · risk 5"). `GET /catalog` gives each strategy and universe one `label`, and
that label is the name everywhere else in the app. Short labels would be a second name for each,
added to the API and the catalogue and kept in step with the first, only to save a line on a
card.

**Delete stays in each card's ⋯ menu.** The board says "open a run to delete it", but the result
page has no Delete: the result page redesign (#142) shipped without one, and its spec never asked
for one. Removing Delete from the card menu would leave the selection bar's Delete, for runs
ticked with the same menu's Compare (cards have no checkbox), as the only way to delete a run on a
phone.

Any one of these can be revisited on its own merits, for example if the result page gains a Delete
or the top bar's search button changes what it does. But "the board shows it" is not reason enough.

## Prior requests

- #165: "History on a phone differs from its board: search, filter row, card labels, delete"
