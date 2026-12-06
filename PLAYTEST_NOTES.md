# Playtest notes — bugs and UX issues

Playtest date: 2026-12-06. The game was served with `python3 -m http.server` and
played in headless Chromium through Playwright, at 1280×800 and 390×844. I used
the same inputs a player has (clicks, the helm wheel, and WASD/QE/Space), not
the automation API.

Route played: start at Orvessa Quay, accept the urgent dispatch, buy Medicinal
Herbs, sail to Drazh Ovek and deliver, sell the herbs, accept two commissions,
sail to Kavren Quay and deliver, repair and buy provisions, sail back to Orvessa
Quay and deliver, collect quest rewards, then fight raiders twice using the
debug "Start raider encounter" button.

Severity: **High** means it breaks or blocks play. **Medium** means it misleads
the player or costs them resources. **Low** means it is cosmetic or polish.

---

## Bugs

### 1. Selling your whole stack with the "Aboard" filter on throws an error (Medium)

- **Steps:** Market → Goods → **Aboard** filter → pick a good → Sell → **Max** →
  confirm.
- **Result:** The sale goes through, but the page throws an error:
  `TypeError: Cannot read properties of null (reading 'focus') at tradeAtPort
(src/ui/panels.js:1136)`.
- **Cause:** After the sale the good is no longer aboard. The filtered list is
  empty and the order panel is not rendered, so
  `document.getElementById("orderQuantity")` returns `null`. The state is saved
  before the throw, so nothing is lost. But `tradeAtPort` never returns its plan,
  so `executeMarketOrder` and the automation `trade` command both receive an
  exception instead of a result. Lines 811, 855 and 889 call `.focus()` the same
  way without a null check.
- **Fix:** Use `document.getElementById("orderQuantity")?.focus()`, or move focus
  to the list or the filter when the order panel is gone.

### 2. The Passage panel lists destinations the "Next passage" dropdown won't offer (Medium)

- **Where:** Dock → Passage, compared with the **Next passage** select in the
  harbor footer.
- **Result:** At Orvessa Quay, Passage listed _Narthkel_ and _Mirelune_ as
  "✓ Ready to sail". At Kavren Quay it listed _Mirravel_. None of these appeared
  in the dropdown. At Kavren the dropdown offered only Drazh Ovek, Narthkel and
  Orvessa Quay. A goal in the ledger also points the player at Mirravel
  ("Petition … in Mirravel"), but the player can't plot a course there.
- **Cause:** `renderVoyageReadiness` (`src/ui/port-panels.js:~830`) fills its list
  with route neighbours (`nearbyDestinations`) and does not check exploration.
  `renderDepartureReadiness` (`src/app.js:~5662`) keeps only ports that pass
  `isWorldPointExplored` (plus the home port and the plotted destination).
- **Fix:** Pick one rule. Either filter the Passage list the same way, or let the
  dropdown include every port that Passage shows as ready.

### 3. Plotted courses cut across land corners and shoals and wear down the hull (Medium)

- **Steps:** Plot a course and steer the bearing the Plotted Course card shows
  ("steer N°"). I held the helm wheel on that bearing and updated it every 1.5 s.
- **Result:** On every passage the ship kept running into
  "Shallows ahead — the crew is dragging the bow toward open water" and
  "Shoal water — bear away from the coast". Speed fell to 1–2 knots each time,
  and the bearing jumped around (165° → 218° → 145° → 135° → 210°). Hull losses:
  - Orvessa → Drazh Ovek: 100% → 96%. Passage estimated "~8% wear" overall.
  - Drazh Ovek → Kavren Quay: 96% → 82% in one 2-day passage.
  - Kavren Quay → Orvessa Quay: 100% → 90%.

  In one screenshot the red dashed course line crosses the corner of the Mirravel
  Isles landmass and passes through a "WHISPERING SAND AHEAD · speed safe below
  2.3 knots" hazard.

- **Why it matters:** The player did what the UI said and still lost a lot of hull
  and repair money. Either the route should keep a margin from shoals, or the
  card should warn when the next leg crosses a hazard.

### 4. Voyage receipt arrival day doesn't match the HUD or the deadline check (Low)

- **Result:** The HUD showed _Spring · Day 5_ when I reached Orvessa Quay, and the
  Day 5 commission paid out as on time. The voyage receipt says
  "Departed Day 4 · Arrived **Day 6**".
- **Cause:** In `dockAtPort` (`src/app.js:~8847`), `arrivalDay` is read before
  `settleClockAtDocking()` and is used for the deadline. `arriveVoyageReceipt(…,
game.day)` (line ~8975) runs after the clock has moved forward. Pass
  `arrivalDay` to the receipt, or label the value as the day the ship cleared
  port.

### 5. The after-action report and the HUD disagree on hull (Low; one unconfirmed case)

- While the "Boarded and plundered" report is open, the HUD behind it still shows
  the hull from before the fight. For example, the report said "now 46%" while
  the HUD showed "Hull 78%". The HUD updates only after you close the report.
  After that the HUD showed 45% while the report and the save said 46%, so the
  two round differently. Earlier, at port, the HUD said 78% while the save held 79.
- **Not reproduced:** In one earlier duel the report said
  "Hull −26%, now 64%" (from 90%). After a reload the save had hull **79**,
  rigging 25 (report said 23) and weapons 86 (report said 78), while the coin loss
  had been saved. That duel was resumed from a pending encounter after a reload.
  I tried the same path again and the values matched, so I couldn't reproduce
  it. It may be worth checking whether a saved `seaRaid.duel` can carry an old
  component snapshot.

### 6. Losing a boarding fight doesn't affect the crew (Low, may be intended)

- In the broadside HUD the player's CREW meter fell to 0% ("Hand to hand on deck")
  before the ship was boarded and plundered. Afterwards the Ship's Register still
  shows all 14 crew aboard with **0 injured**, and the report lists no crew losses
  (only morale). If the CREW meter only measures resistance to boarding, its
  label suggests casualties that never happen.

### 7. A ship marked "Unarmed merchantman" is said to have guns (Low)

- The Ship's Register lists **Defensive armament: Unarmed merchantman**. The
  combat prompt says "Engage — Outgunned · **5 guns** to their 6", and the
  broadside duel fires full port and starboard batteries.
- Defense also differs between screens: "defense 0.5" in the register and
  "Defense bonus +0.0" in the combat panel.

---

## UX issues

### 8. No warning when commission deadlines conflict (Medium)

At Drazh Ovek I accepted _Urgent dispatch to Kavren Quay_ (due Day 5, about 2 days
away) and then _Cargo commission to Orvessa Quay_ (due Day 5, shown as "Est. 1
day"). You can't make both on time, because Kavren → Orvessa is another 2 days.
The second commission was accepted without any warning. The only hint appeared
later, as "Deadline warning: Cargo commission to Orvessa Quay" inside the
shore-leave text. Meanwhile the same Passage list showed "Orvessa Quay … arrive
Day 6 … ✓ Ready to sail" for a delivery due Day 5. A warning when you accept,
or a ⚠ on that Passage row, would help.

### 9. Passage arrival estimates are pessimistic (Low)

Passage said "Orvessa Quay 2d · arrive Day 6". The ship actually tied up on
Day 5. Combined with #8, the panel was predicting a late delivery that never
happened.

### 10. The low-purse warning is easy to miss (Low, corrected in round 2)

On Day 1, buying **Max** Medicinal Herbs took the purse from 180 to 12 crowns.
In round 2 I found that the order panel does warn about this ("Leaves only 7
crowns for stores, repairs and wages"), so my first-round description of "no
guard" was wrong. The warning is a single line of small text under the confirm
button, though, and it doesn't name the next wage date. Repairs have no similar
warning: the "Repair 48 points · 96 crowns" button would have left 1 crown with
36 crowns of wages due the next day.

### 11. The Sell tab is available when you have none of the good (Low)

When nothing is aboard, the Sell button in the order panel is still enabled. The
Aboard filter also opens in **Buy** mode, even though it lists only goods you
are carrying, so **Sell** would be the more likely default there.

### 12. Labels overlap ships and other labels (Low)

- The current port label (for example "Orvessa Quay" or "Kavren Quay") is drawn
  on top of the player's ship while it is docked or anchored, hiding the hull.
- The "SEA OF WHISPERS" region label was drawn over the "Night Heron" merchant
  label near Kavren Quay, which made it read "Ni ht Heron".
- The "Narthkel" port tag is clipped at the left edge of the screen.
- The decorative compass rose is drawn over land and region names (Mirravel
  Isles, Kavrensward).
- In the raider cinematic, the "HOSTILE SAIL ENCOUNTER / Desperate pirates" title
  is drawn over the player's ship.

### 13. Faction detail text runs under the faction shield (Low)

Council → Factions & law: in the detail pane on the right, the first lines
("Current law · Local. The Ivory Crown currently…") run underneath the shield
icon in the top-right corner. The text needs right padding or the icon needs to
float.

### 14. Stray chevrons on cards (Low)

The selected Crew card ("Deck crew") and the selected Shipyard vessel card show a
small "›" chevron partway down the card, over the portrait or artwork area.

### 15. Pagination controls appear when there is only one page (Low)

Lists with a single page (contracts "3 entries · 1 / 1", the Aboard list
"1 goods · 1 / 1") still show the ← / → pager. Also, "1 goods" should be "1 good".

### 16. The HUD visibility line wraps in bad weather (Low)

In rain squalls the third HUD line ("Rain squalls · 7.1 km sight · all hands
scrambling · 80° longitude") wraps to two lines at 1280px. This makes the card
taller and pushes the course cards down. In rain and mist the chart also gets
dark grey and hard to read.

### 17. Raiders spawned on land (Low, debug only)

"Start raider encounter" placed the raider on the coast next to Orvessa Quay
(it was drawn over land). The player's ship was also drawn over a small island
in the opening frames of the duel. This may only affect the debug spawner, but
if normal raids use the same placement it would show in real play.

---

## Round 2 findings

I continued the same voyage to Day 10. Round 2 covered reloading, the chart and
town atlas, repairs when money is tight, shore leave, officer requests, survey
commissions and rumor leads, the Game Menu, input validation, ship renaming,
phone layouts in portrait and landscape, and touch steering.

### 18. Reloading while docked can erase the explored chart (High, data loss)

- **Steps:** Explore several ports, dock, and reload the page. Close or refresh the
  tab within about 5 seconds.
- **Result:** The chart permanently loses everything except the area currently
  in view. On my save, the four other ports and their coastlines disappeared,
  and the saved `exploredMap` shrank from 53,290 to 19,990 characters in one
  reload. They don't come back.
- **Cause (instrumented):** `loadGameState` calls `restoreExploredMap`
  (`src/app.js:4529`), which decodes the saved fog PNG with an asynchronous
  `Image` load. The image finished loading about 3.2 s after page load.
  Restoring a docked game calls `openPort`, which calls `saveGameState`
  (`src/app.js:9056`) at about 2.7 s, before the image has loaded.
  `explorationSampler.snapshot()` therefore saves a mask containing only the
  current view. The 5‑second autosave would correct it if the tab stayed open,
  but closing or reloading before then keeps the damaged map.
- **Fix:** Don't save until the fog restore has finished: wait for the image to
  load, or keep the saved data URL until it has been applied. Or decode the mask
  before the game becomes interactive.
- **Round 3 addition:** The same wipe also removes visited ports from the Next
  passage list, because the list only offers explored ports. After a wipe, the
  Narthkel dropdown offered only Orvessa Quay, while the Passage panel still
  listed other ports.

### 19. After a reload the Next‑passage dropdown is empty (Medium)

This has the same root cause as #18. While the fog image is still loading,
`isWorldPointExplored` returns false for every port, so after reloading in harbor
the **Next passage** select offers only "Choose a destination". Nothing
re‑renders the harbor screen when the image loads, so the dropdown stays empty
until some other action triggers a re-render (granting shore leave did it for
me). This probably also explains why, on Day 1, the dropdown offered only the
contract's destination while Mirravel was clearly visible on screen.

### 20. Officer promises can't be fulfilled (High, blocks a feature)

- **Steps:** Accept Eira Voss's request ("A course for home", to Narthkel, due
  Day 12) under Ship → Officers → **Promise to help**. Sail to Narthkel and dock.
- **Result:** The game says "An officer's promise can be fulfilled here · Open
  Officers in the harbor". The harbor screen has no Officers section. The only
  officer link in the harbor ("Assign fleet routes & officers →") is inside the
  Shipyard fleet tab and opens the fleet ledger. The Ship's Register, which holds
  the officer cards, can't be opened while docked because the harbor dialog makes
  the HUD inert. After **Cast Off**, the register shows only
  "Plot course · Narthkel" and no Fulfill button.
- **Cause:** `renderOfficerCards` (`src/ui/officer-ambitions.js:96`) shows the
  `Fulfill promise` button only when `portName` equals the destination.
  `portName` comes from `currentPort`, which is cleared on cast‑off, and
  `openShipRegister` is reachable only from the HUD. Accepted promises
  therefore always expire and cost −12 loyalty.
- **Fix:** Add an Officers view to the harbor (for example under Dock → Crew), or
  let the register open over the harbor screen.

### 21. The officer request shows the commission's unadjusted reward (Low)

The request card says "Commission competing for your time: Narthkel by Day 11,
worth **47** crowns". The Guildhall, the ledger and the course card all say
**50**, and the delivery paid 50. `renderOfficerCards` reads `contract.reward`
directly, but everywhere else uses `contractRewardFor()` (`src/app.js:3238`),
which adds faction standing and specialist bonuses. The card also calls that
commission "competing" even though it goes to the same port as the request.

### 22. Shore leave doesn't mention the wages it pays (Low)

When I granted one day of shore leave on Day 7, the message said "Shore leave
restored the crew · 22 crowns · 1 day", but the purse fell from 97 to 39 crowns
(−58). The extra 36 crowns were the weekly wages that came due when the day
advanced to Day 8. The receipt lists both, but at the moment the player clicks,
the wages are a surprise. The button or its preview should mention that wages
come due during the leave.

### 23. Survey commissions don't say where to look (Medium)

The survey commission "Find a safer Mirravel passage" (due Day 11, 2 days away)
says only "Find matching discoveries and choose 'Share with faction'.
0/1 sites recorded". Neither the Guildhall detail, the course card ("REVIEW
SURVEY →", which opens the ledger) nor the chart says which sites count or
where they might be. A 14‑crown rumor lead bought in the same Guildhall pointed
"southwest of Narthkel". Its search circle was drawn in the far south‑west of
the chart, dozens of leagues away and unreachable before the deadline. The
circle also uses the red dashed "Known event" style rather than the "Shore
survey" legend symbol.

### 24. Buying a rumor lead isn't confirmed in the list (Low)

After **Buy lead**, the Rumors list looks unchanged: the same "Buy a rumor lead ·
14 crowns" entry is still selected and enabled. The only confirmation is a
toast. The lead appears in Ledger → Reports → Discoveries, but nothing points
the player there.

### 25. The quantity error states the wrong limit (Low)

With 39 crowns, the Crown Grain order showed "Choose a quantity from 1 to 16"
for an empty or invalid quantity, but only 3 were affordable (Max picks 3).
Typing 999 also changes the disabled button to read "Buy 999 · — crowns".
Validation itself works: 0, negative, decimal and empty values are all
rejected, and Enter doesn't submit them.

### 26. Small text glitches

- A ship name ending in "." shows a doubled full stop in the rename toast
  ("She sails now as … window..").
- The town atlas opened from the chart has a close button labeled
  **"Close Ledger"**.
- Voyage receipts mix a hyphen and a minus sign: the total reads "-258 crowns"
  while the line items read "−36".
- On a phone screen, the "BREAKING PORT NEWS" toast covers the port name in the
  harbor header.
- The chart shows an unlabeled green "Current course" ring in open water after
  the course has been cleared. In the chart's dense north‑east cluster, the
  Narthkel and Mirravel labels each sit next to the other's marker.
- The tracked goal "Exploit Mirravel's Ship Timber shortage" tells the player to
  buy in **Velquorin**, which isn't on the chart and isn't in any destination
  list. The goal can't be acted on.

### Checked and working in round 2

- Ship names are sanitized: `<img onerror>` and `<b>` markup were stripped to
  plain text in the register, the combat panel and the broadside HUD, and the
  name is limited to 28 characters.
- Partial repairs work. When the purse can't cover a full repair, the button
  offers as many points as you can afford.
- Save, Hall of Fame (empty state), the new‑game confirmation and cancel, the
  graphics quality and WebGL toggles, and closing panels with Escape all work.
- A sweep of every harbor tab, sub‑tab and list item, plus every ledger and
  register tab, found no `NaN`, `undefined` or `[object Object]` text, and no
  page errors apart from #1.
- Touch steering with the helm wheel and touch taps on the HUD work. Fresh
  loads in phone portrait and landscape put the HUD, wheel and Dock button in
  sensible places.

---

## Round 3 findings

Round 3 covered the warehouse, contraband and customs, the four responses to a
raider (flee, engage, parley, surrender), the sea monster, shore expeditions,
passage plans, workshops and harbor works, and shipwreck. I tested most of these
from copies of a fresh save so that each result started from the same state.

### 27. Warehouse actions aren't saved (Medium)

- **Steps:** Lease the Orvessa Quay warehouse (60 crowns), then reload within
  5 seconds.
- **Result:** The warehouse is unleased again and the purse is back to 152
  crowns. The purchase made just before the lease was saved.
- **Cause:** The lease handler in `renderWarehouse`
  (`src/ui/port-panels.js:64`) updates `game.coins`, adds news and re‑renders
  without calling `saveGameState`. The **Store** and **Load** buttons work the
  same way. Market trades save immediately, so the player expects the same here.
  Lots moved between the hold and the warehouse can also be lost or duplicated
  between autosaves.
- **Fix:** Call `saveGameState()` after a lease, store or load, as the market
  does.

### 28. The HUD shows a stale hull when the ship sinks (Medium)

The HUD read **Hull 35%** when the wreck screen appeared ("The Vaelith Kest has
foundered · Raiders holed her below the waterline"). The save showed hull 0.
`FOUNDER_HULL` is 0, so the last duel took the hull from 86% to 0 and the HUD
wasn't refreshed before the wreck panel opened. To the player, the ship sinks
at 35% with no warning. There was also no report of that last duel, so the
player never sees the damage that sank the ship. After a reload, the wreck
screen correctly returns and the HUD shows Hull 0%.

### 29. Escaping a duel gives no damage report (Medium)

- **Steps:** Use debug combat to start broadside duels near the world edge
  (debug raider strength 3, "Boarding brutes").
- **Result:** Over several duels the hull fell from 99% to 52%, then to 9%. A
  duel that ends with the range opened shows only a toast ("BROADSIDE · You
  opened the range and left the raider behind. Crew morale +2."). It shows no
  after‑action report, even after the ship lost 43–47% of its hull. Near the
  edge, the "The chart ends here…" warning replaced that toast within a second,
  so the outcome was never visible. Ledger news records only "Sea encounter:
  escaped".
- **Also:** With no input at all, the raider never closed. The range grew from
  242 to 561 over about 60 seconds, and the duel ended as an escape. Holding
  still is therefore a safe way out of every duel, at least near the edge.
  During the duel, the duel HUD showed hull 10% while the main HUD showed 9%.
- **Cause:** `announceCombatAftermath` (`src/app.js:9512`) opens the report only
  when `aftermath.report` is set, and escapes don't set it.
- **Fix:** Show the report whenever the duel cost hull, rigging or crew,
  whatever the outcome.

### 30. The surrender text says cargo was taken when it wasn't (Low)

After **Surrender** with 4 lots aboard, the report said "You struck your
colors. The raiders took a share of the cargo and spared the crew and the
strongbox." The hold still held 4/18, and the report's "What you lost" list
had only fittings −4% and morale −4. The text in `src/core/operations.js:673`
depends only on whether the hold is laden. Whether cargo is actually taken
depends on a separate `cargoLossRisk` roll, so the text should be chosen after
that roll.

Flee and parley produced consistent results. Parley shows only a toast; flee
and surrender open a full report.

### 31. Counterfeit goods give no warning at purchase (Low)

A lot bought in the Orvessa Quay Lantern Market came aboard as **Counterfeit**
(`src/core/cargo.js:67`, about 1 in 17 special lots). This appears only as a
tag on the cargo card after purchase. The order panel gave no warning, and the
game never explains that counterfeit goods sell for 18% less
(`cargo.js:325`), or whether customs can seize them. The Customs tab's "Forge
next manifest" service is well explained, but nothing links it to the
counterfeit lot.

### 32. Shore expeditions: several problems (Medium)

I chose **Expedition** ("2 days · 5 provisions · 100% reward potential") at the
Drowned Observatory ("Rising tide, unstable chambers") with 14 provisions on
Day 1.

- **Cost:** The expedition ended on Day 5 with 3 provisions left. That is 4
  days and 11 provisions, not the 2 days and 5 provisions shown. One day came
  from bad weather mentioned only in the news. The rest isn't explained
  anywhere.
- **Result:** The only feedback was a toast ("EXPEDITION FAILED · landing area
  charted"). There was no report panel, even though 2 crew were injured and
  morale fell from 75 to 68.
- **Contradictory text:** The news said "Hazard: The listed hazards caused no
  lasting trouble" in the same paragraph that reported 2 injuries and a day
  stranded.
- **Duplicate news:** The aftermath appears twice, inside "Shore expedition:
  Drowned Observatory" and again as a separate "Expedition aftermath" entry.
- **No odds:** The approach choices show reward potential but not the chance of
  failure or injury.
- **No retry:** After the failed attempt, the Explore button never returns for
  that site. The site detector skips any site with a record
  (`if (game.exploration.sites[site.id]) continue;`, about `src/app.js:8337`),
  so one failure closes the site for good.

### 33. Passage plan percentages are misleading (Low)

The plan cards in Dock → Passage show per‑day multipliers, such as "95% stores"
for Fast passage and "118% stores" for Cautious soundings. The estimate also
changes the number of days, so the actual totals differ a lot from the label:

| Plan               | Label       | Narthkel          | Drazh Ovek         |
| ------------------ | ----------- | ----------------- | ------------------ |
| Balanced passage   | 100% stores | 2d · 7 provisions | 3d · 13 provisions |
| Fast passage       | 95% stores  | 1d · 4 (57%)      | 2d · 8 (62%)       |
| Cautious soundings | 118% stores | 2d · 10 (143%)    | 4d · 20 (154%)     |
| Hard rationing     | 62% stores  | 2d · 4 (57%)      | 3d · 8 (62%)       |

With these labels, Fast passage looks almost as hungry as Balanced passage,
but it actually uses about the same stores as Hard rationing, without the
morale cost. The label should show the total for the whole voyage, or say
"per day".

### 34. A sea notice is drawn over the monster cinematic (Low)

During the sea monster's cinematic ("From the depths · The deepwater
leviathan"), the ordinary notice "Shallows ahead — the crew is dragging the bow
toward open water." was drawn on top of the cinematic's title. Sea notices
should be held back while a cinematic is showing.

### Checked and working in round 3

- Prohibited goods (Storm Amber at Orvessa Quay) can't be bought. The order
  button is disabled with "Prohibited by this jurisdiction."
- Workshops and harbor works render correctly and show their costs and
  effects.
- After a shipwreck, the voyage is recorded in the Hall of Fame. Reloading
  keeps the wreck screen, and **Begin a New Voyage** starts cleanly.
- No page errors appeared during any round 3 session.

---

## Things that worked well

- No console errors or page errors apart from #1, across about 15 sessions.
- Saving and resuming are solid. A pending combat survived a browser close and
  resumed correctly.
- The harbor screens (city plan, ship systems, crew, shipyard) are polished and
  easy to read. The voyage receipt clearly breaks down where the money went.
- Keyboard steering, the drag wheel and the broadside controls (Q/E/Space, 1–3)
  all responded. The combat report holds focus on its heading so held keys
  don't dismiss it.
- The phone layout (390×844) keeps the HUD, helm wheel and Dock button usable.
