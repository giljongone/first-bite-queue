# Business model

All prices are starting assumptions to test after launch.

## Revenue streams
| Stream | Form | Price (*assumption*) | Payer | Role |
|---|---|---|---|---|
| Sponsored First Bite | Per episode | Set by the creator (current sponsorship rates are not public) | Brand | **Main revenue** |
| First Bite request fee | One-off, refunded if declined | $49 | Brand | Filters serious requests |
| Soo Club | Monthly | $4.99 | Fan | Recurring base |
| Pin my suggestion | One-off | $2.99 | Fan | Guarantees review, **not** selection |

## Rules that protect trust
- **Money never adds weight to a vote.** The queue is never for sale; Club members get more suggestions, not heavier votes.
- **Sponsored slots are labelled automatically** (“Sponsored / #ad”) on the verdict card and video link (US FTC endorsement disclosure).
- **The creator keeps her existing sponsorship income.** The platform only handles new tasting slots that come from fan demand; brands she already works with can keep dealing with her directly.
- **The creator can decline any brand**, and the request fee is refunded automatically.

## Why brands pay
Today a sponsor guesses. Here a brand sees, before paying, how many fans asked for its category in the last 30 days, whether that demand is growing, how fans rated similar dishes, and where fans say they can’t get it. After the episode it gets a report (votes, card views, video clicks, shares).

## Unit economics (illustrative)
Monthly revenue ≈ (sponsored episodes × sponsorship price) + (members × $4.99) + ($49 × accepted brand requests). Declined requests are refunded, so they add nothing.
Example with *assumptions*: 2 sponsored episodes × $1,500 + 1,000 members (about 2% of 50K monthly active fans) × $4.99 ≈ **$8,000 / month**. Hosting on Render for this scale is a small fraction of that (web, Postgres, Workflows and a cron job).

The hackathon reward is a share of net revenue for 24 months, so the model is built around brand revenue that exists only because the fan data exists.

## Costs
Render web service, Render Postgres, Render Workflows runs (pay per run), a cron job, Web Push (free), and payment-provider fees once a real provider (Extriver PG or Stripe) replaces the demo’s test-mode provider.

## Growth
1. Soo mentions the queue at the end of a Short: “vote for what I eat next”.
2. Weekly picks notify every fan who asked or voted, which brings them back.
3. Bite Along turns watchers into participants (“Soo ★4.5 · Fans ★3.6”), and the comparison card is shareable.
4. The same product works for other “first time trying” creators; the demand board becomes more valuable to brands with each creator.

## Risks
| Risk | Response |
|---|---|
| The creator does not want to film from a queue | Start with a lighter promise, such as one fan pick a month |
| Fans don’t pay | Brand revenue is the main line; Club is a bonus |
| Fake ratings | Self-reported label, one rating per account, no money or rank attached |
| Brand-safety concerns about comment fights | No comment threads in the product, creator veto on brands, reporting |
