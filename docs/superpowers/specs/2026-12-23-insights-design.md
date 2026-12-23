# Insights: trend, weekdays and links

**Goal:** phase 6. After weeks of logging, the owner sees per category how it is going, on which weekday it often goes wrong, and what it goes together with. Nothing is claimed that is likely to be chance.

**Approved by the owner on 2026-12-23**, with a sketch: one page per category, opened from the calendar, everything built at once.

**Not included:** advice, an overall score, reasons per day (dropped earlier), archived categories, choosing a period, anything on the server.

## Approaches

- **Place.** (1) A page per category, opened from the month card in the calendar (chosen). (2) A tab of its own: easier to find, but the Ask page also gets one. (3) In the calendar: no extra screen, but a long page whose figures are not about the month shown.
- **Counting.** (1) On the device (chosen): it already holds the whole journal, unsent changes included, so this works offline and the server needs nothing new. (2) On the server: only useful once the Ask page needs the same figures.
- **When to claim something.** (1) A fixed difference with a small minimum, as in the draft of the Ask page. (2) The same with an exact test (chosen). Simulated over 90 days without any real link, (1) still reported one in about 20% of the cases with 3 categories and over 50% with 5; (2) in about 4% and 8%.

## Rules

- **Good, fair, bad:** a score under 40, 40 up to 60, and 60 or higher. A day without a log counts for nothing. Dates follow the calendar.
- **Trend:** the last 12 weeks from Monday, one mark per logged day. The last 4 weeks next to the 4 before, as numbers only, once both have 14 logs. No "better" or "worse": without any real change the share of good days still differs by 20 points in about 30% of the cases.
- **Weekdays:** the last 26 weeks, from 56 logs. A sentence only when one weekday, with at least 8 logs, has a share of bad days at least 30 points above the other days together.
- **Links:** the last 26 weeks. How often this category was bad after the other one was bad, next to after it was good, each with at least 10 days, and a difference of at least 25 points.
- Both claims also need a chance below 0.5% in a one-sided Fisher's exact test.
- **What comes before.** A `yesterday` category stored on D is the night that starts on D. So a `today` category on D is compared with D−1, for a night "the night before". A `yesterday` category on D is compared with a `today` category on D, "that day", and with another `yesterday` category on D−1.
- A link shows the days behind it; each opens that day. Under it: a link, not proof.
- Too little data is said as such, never shown as "nothing found".

## What to expect

A strong link (bad 60% of the time against 20%) is found after 3 months in about half of the cases and after 6 months in about 9 out of 10. A weak one may never be found. That is the price of not reporting chance.

The Ask page should use these same rules instead of the ones in its draft.
