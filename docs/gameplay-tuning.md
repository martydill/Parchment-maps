# Gameplay improvements from automated voyages

Four seeded merchant voyages ran for 20 simulation minutes each. They completed
291 port calls and 125 commissions without a failed commission or autopilot stall.
Each started with 120 crowns and the merchant cutter.

| Seed     | Final day | Final crowns | Morale | Fatigue in every crew group |
| -------- | --------: | -----------: | -----: | --------------------------: |
| baseline |       119 |       23,854 |      1 |                         100 |
| north    |       123 |       27,231 |      0 |                         100 |
| south    |       123 |       26,073 |   0.21 |                         100 |
| west     |       123 |       26,058 |      2 |                         100 |

These are tuning signals. The original policy knew every market price, always
attempted to flee combat, restocked and repaired automatically, and did not choose
shore leave, upgrades, or story objectives. Its outcomes should not be treated as
the expected experience of a new player. No economy or crew penalties were changed
as part of these changes; the implemented improvements below make the existing
choices easier to find and provide a realistic comparison policy.

## Implemented

- A sea HUD crew warning and a departure readiness control link to Dock → Passage.
  Warnings trigger below 35 morale or above 60 crew-weighted fatigue.
- Shore leave previews its crown/day cost, resulting morale and fatigue, wages due,
  and imminent commission deadlines. The player and automation share one action.
- Automation defaults to remembered market prices and rests at most once per
  visit when its reserve and delivery estimates allow. `--knowledge all --rest off`
  preserves the previous benchmark policy.
- Harbor suggestions surface actionable iron-shortage and convoy-law milestones,
  or an affordable ship with its benefit and tradeoff. Existing commissions remain
  visible. Ship suggestions retain a 60-crown operating reserve.
- An arrival receipt updates with cargo sales and upkeep, and the ledger retains
  the latest 12 receipts alongside dated market notes. Cargo cost enters the profit
  calculation when sold or lost, so buying unsold inventory is not counted as a loss.
  Old saves start with empty receipts and price memory.

A matched 600-second `baseline` run produced these outcomes:

| Market knowledge | Rest | Final day | Crowns | Morale | Fatigue | Rest days | Failed commissions |
| ---------------- | ---- | --------: | -----: | -----: | ------: | --------: | -----------------: |
| Remembered       | Off  |        60 |  8,123 |      0 |     100 |         0 |                  0 |
| Remembered       | On   |        66 | 10,060 |   48.4 |    52.7 |         7 |                  0 |
| All markets      | Off  |        58 | 11,217 |   22.6 |     100 |         0 |                  0 |
| All markets      | On   |        65 | 11,178 |   73.2 |    38.7 |         7 |                  0 |

This single-seed comparison supports making rest discoverable before increasing
penalties. Rest consumes game days, and its weather and wage effects change the
subsequent voyage sequence, so these are policy outcomes rather than isolated
causal estimates. Compare more seeds before tuning prices or crew rules.

## Follow-up experiments

Repeat the four policy configurations across more seeds and longer voyages. Track
wealth, realized profit per voyage, time in crew warning states, missed deadlines,
and the number of viable trade routes. Rest should remain useful without becoming
mandatory after every short passage.

Maximum fatigue with high loyalty and no injuries contributes 30.25 mutiny
pressure, below the incident threshold of 35; morale does not enter that
calculation. The first benchmark shows healthier crews with the existing recovery
rules, so increased penalties need stronger evidence.

If profits remain excessive under remembered prices, compare one change at a time:
stronger local price response to repeat trades, faster NPC competition on popular
routes, or operating costs that scale with larger vessels and fleets. Preserve
profitable beginner routes and affordable recovery for a struggling starter ship.

A future benchmark can pursue one upgrade and one story milestone to measure
whether those investments improve capability and whether milestone guidance is
useful while carrying commissions. The implemented harbor suggestions provide the
player-facing path; the merchant policy still focuses on trading and deliveries.

## One calendar day is one day and night

The sun and the calendar share a single clock. A day lasts 24 simulated seconds
and holds two 12-second watches: the day watch runs from dawn to dusk and the
night watch from dusk to dawn, so the day number turns over at sunrise. The sun
only moves while the ship is underway, exactly as the calendar does; docking
finishes the current watch, so ships tie up at dusk or dawn.

Every system was tuned when a day lasted one 12-second watch. To keep the pace
of play per minute unchanged:

- Voyage wages, provisions, wear, morale and crew workload are charged per
  watch, with the original formulas. Markets, industry, spoilage, warehouse
  aging and the wind advance once per watch.
- Weekly wages fall due every seven days and cover fourteen watches, so a
  week's pay (and the morale it buys or costs) doubles. A day of shore leave is
  two watches ashore: twice the cost and twice the recovery.
- Durations counted in days were halved, rounding up (`watchesToDays`):
  seasons (12 days), crises, faction wars, world events, rival schemes, officer
  requests and specialist events, obligations, rumors, permits (15 days), port
  bans (10), expeditions and their aftermaths, intelligence reports, offer
  refreshes, and storm cooldowns. Faction-war fronts drift twice as far per
  day, with noise scaled by √2 to keep the spread of outcomes.
- Commission deadlines are reckoned in watches (the passage estimate plus three
  watches of slack, two for urgent dispatches) and rounded up to a whole day.
  Late deliveries are paid for one day past the deadline.

Eight seeded 600-second `step` runs compared the previous and joined calendars
(remembered prices, rest on):

| Metric (mean of 8 seeds) | 12-second days | 24-second days |
| ------------------------ | -------------: | -------------: |
| Final day                |           73.6 |           37.5 |
| Crowns                   |         13,076 |         12,549 |
| Commissions completed    |           39.1 |           38.0 |
| Failed commissions       |              0 |              0 |
| Voyages                  |           50.5 |           48.6 |
| Combats                  |            4.6 |            4.4 |
| Rest days                |            7.9 |            4.5 |
| Final crew fatigue       |             47 |             33 |

The calendar runs at exactly half its former pace. Earnings, deliveries,
voyages and combats stay within the spread between seeds (individual seeds
moved between +17% and −15% in crowns). Shore leave is the deliberate change:
each day ashore is twice as long and restores twice as much, so the merchant
rests about half as often.

## Trade over commissions, and a quiet start

Playtesting found that one-day commissions paid far more than speculative
trade, so cargo choices barely mattered, and that a new captain met officer
favors, a market emergency, a world event and customs inspections on the
first or second day.

- Market quotes are no longer drawn toward base value (`TRADE_PROFIT_SCALE`
  0.7 → 1) and the half spread narrows from 12% to 8%. Buying where a good is
  plentiful and selling where it is scarce pays about three quarters more; an
  immediate round trip in one harbor still loses about the same.
- Delivery commissions pay about 40% less: 16 crowns base, 0.025 per unit of
  distance, 3 per hold unit, 14 for a courier pouch. Survey commissions keep
  their posted rewards.
- Until the captain has made three deliveries or reached day 6, whichever
  comes first, officers ask no favors, the iron emergency waits, and customs
  waive inspection. The world-event schedule starts on day 6 instead of day 2.

Three seeded 600-second `step` runs (remembered prices, rest on):

| Seed    | Crowns before | Crowns after | Trade profit / commissions, last 12 voyages |
| ------- | ------------: | -----------: | ------------------------------------------: |
| alpha   |        12,186 |        9,559 |               2,250 / 2,193 → 2,905 / 1,188 |
| bravo   |         6,732 |        3,937 |                 1,592 / 1,264 → 3,086 / 682 |
| charlie |         6,973 |        6,172 |                   1,196 / 1,605 → 978 / 949 |

No commission failed in either set. Trade now carries most of the profit, and
the slower accumulation leaves ship purchases a goal for longer.

## Crowns stay scarce into the late game

Two seeded 900-second `step` runs (remembered prices, rest on) showed how fast
a steady trader accumulates crowns. The merchant policy buys no ships or
industry, so this is income before any of those purchases:

| Seed     | Day 10 | Day 20 | Day 30 | Day 40 | Day 50 | Final (day) |
| -------- | -----: | -----: | -----: | -----: | -----: | ----------: |
| baseline |  2,408 |  3,993 |  6,980 |  8,589 | 11,626 | 12,840 (59) |
| north    |    998 |  3,058 |  4,703 |  8,298 | 10,031 |  8,795 (58) |

Income settles near 200 crowns a day after the first week, so the first new
hull (2,340 crowns) was in reach by about day 12 and every legacy reserve and
industry level soon after. Prices were raised so that money remains a goal:

- `SHIP_PRICE_MULTIPLIER` 3 → 7. Ships now cost 5,460 (sloop) to 8,820
  (brig) crowns, about a month of steady trading for the first one. Fleet
  commissions follow the same scale.
- Industry levels cost `300 + 250 × level`: 300, 550 and 800 crowns, or 1,650
  to develop one chain (previously 90, 160 and 230).
- The Trade Magnate reserve rises from 900 to 10,000 crowns.
- `FITTING_PRICE_MULTIPLIER` doubles ship fittings to 210–480 crowns, so a
  full refit of all seven slots is a few thousand crowns rather than a few
  days of income. Starter fittings stay free, and owned fittings still refit
  at no charge.
- The "Tools of the trade" quest, which asks for two industry levels (850
  crowns), pays 250 crowns instead of 90.

Fleet vessels now record the hull price they were bought at, and decommission
refunds 40% of that price. Vessels from older saves carry no record, so they
are valued at the earlier ×3 price rather than refunded at the new one.

## Markets answer their own prices

Each market used to gain its production and lose its consumption every watch,
whatever its stock. Any good a port used faster than it made fell to nothing
and stayed there, and the bare shelves drained labor and drove unrest in every
harbor. Now stock pushes back (`src/core/economy.js`, `src/core/regional.js`):

- Supply and demand move with stock ÷ target to the power `PRICE_RESPONSE`
  (0.35), up and down respectively. Coasting craft bring up to one unit a watch
  of any good below 45% of its target.
- Workshops leave 60% of an input's target in the market, and remelt their own
  product only when no other input is to be had.
- Labor and unrest react only to goods the exchange lists, below 12% of target.
  Labor recovers to 110% at most, and growth stops at 250,000 people.
- Event, crisis, and law amounts are not softened, and the scenario's shortage
  port stays cut off until its law passes.

A world run for 60 days with merchants and events but no captain, counting
listed goods:

| Day 61               | Before | After |
| -------------------- | -----: | ----: |
| Sold out             |    84% |    0% |
| In shortage          |    91% |   17% |
| Average unrest       |    100 |     0 |
| Collapsed industries |     25 |     0 |

Merchant-policy voyages of 700 seconds (17 to 20 days), before and after:

| Seed  | Crowns before | Crowns after |
| ----- | ------------: | -----------: |
| alpha |         9,574 |        5,351 |
| bravo |         7,482 |        3,202 |
| c2    |         6,795 |        4,103 |
| c4    |         7,702 |        5,740 |

That is about 415 crowns a day before and 250 after. The new rate is closer to
the 200 crowns a day the prices above were set for. A higher `PRICE_RESPONSE`
evens out prices between ports and cuts income further.

Discovery routes now carry the daily amount the captain is told. They had moved
it every watch, six times as much.

## A large fortune draws trouble

Raising prices only delays the point where crowns stop mattering, so a large
fortune now causes problems that cost crowns to fix (`src/core/fortune.js`).
The captain's fortune is crowns in hand plus 40% of each fleet hull's price.
Pressure rises from 0 at 2,500 crowns to 1 at 20,000, through five tiers
(Modest, Noted, Prosperous, Envied, Legendary). Climbing a tier is announced.

- **Rivals.** The daily scheme roll threshold rises by up to 30 points, and a
  rival keeps scheming until its relationship reaches 15 + 25 × pressure
  rather than 15. Warm houses that once left the captain alone grow envious.
- **Fleet pirates.** Exposure on each fleet leg is multiplied by
  1 + 1.5 × pressure, and from pressure 0.5 every raider is one rank
  stronger, so a defense that once held now gives way.
- **War and trading posts.** While a war is fought over a harbor, an
  ungarrisoned trading post there is sacked on 4% of days, plus up to 12%
  more as the front pushes toward it, doubled at full pressure. A sacked post
  pays nothing and loses half the lots in its warehouse until it is rebuilt
  for 960 crowns. A garrison costs 18 crowns a day, charged only while the war
  lasts.
- **Harbor works upkeep.** Each day: lighthouse 8, dredged harbor 6, each
  raised level 5, trading post 4, shipyard 14. Upkeep is listed on voyage
  receipts. When the purse cannot cover it, the shortfall becomes arrears and
  funded lighthouses and shipyards stand idle until it is paid. Trading posts
  keep paying, and dredged channels stay deep.

Saves made before these changes start at the Modest tier with no arrears, and
their trading posts start standing and ungarrisoned. These are first-pass
numbers. Tune them from longer voyages that buy works and fleet vessels; the
merchant policy does neither yet.
