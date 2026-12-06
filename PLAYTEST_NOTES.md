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

### 10. No guard against spending all your money on the first purchase (Low)

On Day 1, buying **Max** Medicinal Herbs took the purse from 180 to 12 crowns.
Wages are 36 crowns every 7 days, and repairs cost 2 crowns per point. The order
panel shows "Purse after" but says nothing about upcoming wages or repair
reserves. Elsewhere the game uses a 40-crown reserve for automation, and a
similar soft warning would help new players.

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
