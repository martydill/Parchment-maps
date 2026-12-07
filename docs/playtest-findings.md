# Playtest findings — 2026-12-07

One play session in headless Chromium (1280×800 plus a 390×844 phone
viewport), on a fresh save (map seed `j1sani-154lqal`). I played from the
intro through about Day 12: commissions, trading, a customs seizure, running
out of stores, recovery at Drazh Ovek, deliveries to Thrymmor and Mirelune,
save/load, a broadside duel (started from `?debug`), repairs, ledger quests,
the chart and port atlas, and a shore expedition. The browser console showed
no JavaScript errors or page errors during the whole session.

Findings are listed by severity. "Repro" gives the steps I used. "Where" points
to the code involved, where I found it.

---

## Bugs

### 1. A duel that starts on land lets the player's ship sail straight across land

- **What happened:** I started a raider duel (Debug → Start raider encounter)
  just after casting off from Mirelune. The duel opened with my cutter drawn on
  the Thrymm Spire peninsula, and the notice read "Shoal water — bear away from
  the coast". I touched no keys. The ship carried on at the duel's default 85%
  power and crossed the peninsula onto open water: the HUD went from 23° to 70°
  longitude.
- **Likely cause:** in `steerShip` (`src/core/broadside.js:303`), a ship whose
  position is not open water counts as `stranded`, and a stranded ship takes
  every step, including steps further over land:
  `if (stranded || isOpen(nx, ny)) { ship.x = nx; ... }`. The intent is to let
  it work free, but nothing makes it head toward the sea, so it can cross a
  whole landmass. While it is stranded, only allow steps that reach open water
  or get closer to it. Another option is to run it through
  `recoverFromShallows` before the duel starts.
- **Why the ship starts on land:** the sailing collision code probes the hull
  centre and the bow only. Just after casting off, the hull can sit partly on
  the coast polygon (screenshots near Mirelune and Thrymmor show the hull drawn
  over the shore). A raid that starts at that moment begins with the ship
  stranded.
- **Repro:** `?debug`, dock at Mirelune, cast off, then right away open Debug →
  Start raider encounter → Engage. Keep your hands off the helm.

### 2. Notices and toasts draw over modal dialogs and the controls under them

The `#message` notice (`z-index: 55`) and similar banners sit above the
content of open panels:

- The **"At anchor. Steer toward open water…"** notice is drawn on top of the
  open Ship's Register (Officers tab) and covers the officer's request text.
- **"Three harbor lights complete. +25 crowns."** is drawn over the Ledger's
  Goals list after you collect a reward.
- **The market receipt banner** ("Purchased 14 Crown Grain…") covers the
  **"Inspect 14 cargo lots →"** link in the order panel. With
  `elementFromPoint` on that link's centre, the hit is `.market-receipt`, so the
  link cannot be clicked until the banner goes away. This is the one link you
  need right after the banner warns that a lot is counterfeit.
- **Delivery and port-news toasts in harbor** cover the **Purse** readout at
  the top right, at the moment the purse changes ("Urgent dispatch to Thrymmor
  delivered. Earned 92 crowns" hides "92 crowns").

### 3. The idle ship drifts and the calendar keeps running, and there is no pause

- The HUD shows **"0.0 knots"**, yet the ship drifts about 1° of longitude
  every 8 s with no input (I sampled every 3 s and every 8 s).
- The voyage clock advances while the ship drifts (Day 7 → Day 8 with nobody
  at the helm). Wages are paid, stores are eaten, and deadlines pass.
- Outside debug mode there is no pause, so stepping away from the keyboard
  costs contracts and morale. In my session, two commissions expired and the
  crew hit 1 morale and 100% mutiny pressure while I was reading the screen.
- **Suggestions:** show the real drift speed. Also consider pausing, or at
  least stopping the clock, when the window loses focus or the menu is open.
  `update()` already has `debugPaused`, so that plumbing exists.

### 4. The chart and the port atlas give different distances for the same passage

At anchor beside Orvessa Quay, the plotted-course card read **"SE · Drazh Ovek
· 16 leagues by route"**. The Drazh Ovek atlas page read **"From Orvessa Quay
· 24 leagues · 5 provisions"**. Both claim to be measured along a navigable
route:

- The course card uses `routeGuidance(planCourse(...))`
  (`src/app.js:5185`, `src/ui/panels.js:404`).
- The atlas uses `max(passagePlanner distance, trade-lane distance)` in
  `portVoyageEstimate` (`src/app.js:5546`).

Players plan stores from these numbers, so a 50% gap matters.

### 5. Chart labels collide, and some ports lose their names

- On the world chart, the **"You"** tag sits on top of Thrymmor's marker, and
  Thrymmor has no name label.
- Later, **Mirelune's marker has no label**, and the **"Orvessa Quay"** label
  is drawn over Mirelune's marker. Rival-sighting flag labels overlap as well
  ("…day" is clipped, and "Nacre · 3d" is ghosted).
- The label-placement pass appears to drop a port's label instead of moving
  it.

---

## UX issues

### 6. Hull-critical warning sends you to the wrong place

In harbor the footer reads **"Hull critical · she may founder at sea; visit the
shipyard"**. Repairs are under **Dock → Systems** ("Repair N points") and
**Dock → Passage** ("Repair weakest systems"). The Shipyard tab only sells
vessels and fittings.

### 7. Closing a port atlas opened from the chart also closes the chart

Chart → click a port → **Close Atlas** takes you back to open sea instead of
the chart. Comparing several ports means reopening the chart every time.

### 8. Market order panel defaults to "Buy" when buying isn't possible

At Drazh Ovek, Crown Grain had **0 local stock** and 2 lots aboard. Selecting
it opened in **Buy** mode with the error "Not enough stock in this market."
When local stock is 0 and the player holds the good, default to **Sell**.

### 9. Quantity validation messages are inconsistent

With 18 free hold, entering `999` shows "Choose a quantity from 1 to 18.", but
entering `25` shows "Not enough room in the hold." The input's `max` attribute
is `70`, so the spinner can step well past anything you can buy.

### 10. Shore-expedition defaults can strand an active delivery

The expedition dialog pre-selects **Expedition** (2 days, 5 provisions) even
when that uses every provision aboard and an urgent delivery is under way. It
should default to an approach the current stores can afford with the active
route still covered, or warn about the deadline.

### 11. Placeholder-style generated names reach the player

Shore sites show names like **"Outer Islet 33 Headland"**, built from
`` `Outer Islet ${index}` `` in `src/world-data.js:1159`. The number reads like
a debug index.

### 12. Phone layout: the HUD covers about half the sea view

At 390×844 the status card, objective card and plotted-course card stack to
about 390 px, nearly half the screen. The ship and the water ahead are pushed
to the lower half. Consider collapsing the objective and course cards into
one, or making them collapsible on narrow screens.

### 13. Port atlas illustrations look unfinished

The atlas town dioramas float in the sky with no ground under them, and the
trees hang in the air apart from the town (Narthkel, Drazh Ovek). The
**Kavren Quay** one looks broken: the town is a tall curved stack standing on
end.

### 14. Delivery confirmations can be replaced before you see them

On arrival at Mirelune, a "PORT NEWS: Kavren Quay is suffering a shortage…"
toast showed instead of the delivery confirmation. The only sign that the
delivery paid was the "Voyage result" line.

### 15. Minor copy issues

- Survey contract: **"Nearest matching site: ~1 leagues SW"** (`src/app.js:3326`).
  It should say "league" when the distance is 1. The same template is used in
  `src/ui/panels.js:404` and in the atlas text at `src/app.js:5925`.
- The combat aftermath box is titled **"What you lost"** but also lists gains
  ("Prize salvage +8").
- The ledger goal reads "Buy cheap Nacre Pearls … then sell **it** in Kavren
  Quay" ("them").
- The expedition result says "Aftermath: Captain Rusk Flint: Dockside talk
  carries news…". The double colon reads awkwardly.
- The HUD weather says **"Bright"** at night, and **"Clear"** while the screen
  is heavily fogged or dark. These may be technically right, but they read as
  contradictions.
- The objective card ("Open the chart to check your course") repeats the
  plotted-course card right below it, which already gives the heading.

---

## Things that worked well

- No console errors or page errors during the whole session.
- Focus is trapped correctly in the port dialog. Tab cycles through the panel
  only, and the arrow keys still steer when a HUD button has focus.
- Every icon-only and arrow button has an `aria-label`.
- Save → change state → Load restored the day, purse, hull and position.
- The broadside duel, boarding, aftermath report, shore-leave recovery,
  provisioning, repairs and quest-reward collection all worked from start to
  finish.
- The voyage receipt explained a confusing loss (customs seizure, fines,
  wages), and its numbers add up.

---

# Session 2 — 2026-12-07

A second session, again in headless Chromium at desktop and phone sizes. I
covered the fleet (commission, routes, lay up), the ledger, fittings and
workshops, scripted encounters (surrender, flee, parley, duel), reloads and
storage resets, port-tab keyboard navigation, touch steering, and rapid
repeated clicks. The console showed no errors this time either.

## Bugs

### 16. Clearing storage on a running page loads the old save onto a new world

- **What happened:** with the game open, I cleared `localStorage` and
  reloaded. `pagehide` saved the running game again, but the world seed was
  not saved with it, so a new seed was generated. The old save then loaded
  onto the new map. The ship started at its old coordinates, (1427, 1210),
  far from the new home port and possibly on land. The objective read "Return
  to Orvessa Quay" on Day 1. The intro-seen flag was also written back, so
  the intro did not play.
- **Where:** the world seed comes from its own key, `parchment-maps-map-seed`
  (`src/app.js:732-735`). `loadGameState` then sets `game.mapSeed = mapSeed`
  (`src/app.js:4667`). The save's own `savedMapSeed` (`src/app.js:4786`) is
  used only to decide whether to remap older saves. It is never compared
  with the world seed.
- **Suggested fix:** prefer the save's map seed when there is one, or start a
  new game when the two seeds differ.
- **Repro:** play a while, then run `localStorage.clear()` in the console and
  reload.

### 17. A fleet ship loads its full cargo when the purse can't pay for it

- **What happened:** with 22 crowns, I laid up a fleet cutter and assigned it
  a route. It loaded 12 iron (120 crowns) and the purse went to 0. Later,
  during normal fleet trading, a ship bought 12 silk (447 crowns) while the
  purse held 312. Selling that nearly free cargo took the purse from 0 to 333.
- **Where:** `loadDepartureCargo` (`src/core/fleet.js:605`) does
  `game.coins = Math.max(0, coins - cost)`. It clamps the purse to 0 and still
  loads every unit. Fleet provisions (`:669`) and fleet repairs (`:810`) clamp
  the same way, so they are free when the purse is empty.
- **Suggested fix:** buy only the units the purse can cover, or skip the
  load.

### 18. A rapid second click on Buy places a second order

After an order goes through, the confirm button stays enabled and resets to
"Buy 1". A quick second click buys 1 more unit, and the receipt shows only
that last order.

- **Repro:** in a market, set Quantity to 3 and click the confirm button
  twice quickly. The button read "Buy 3 · 21 crowns", then "Buy 1 · 7
  crowns". The purse went from 231 to 203 (28 crowns) and cargo from 7 to 11.
  The receipt read "Purchased 1 Crown Grain · 7 crowns". This first showed up
  as 5 + 1 units with a real double click.
- **Where:** `#confirmOrder` in `src/ui/panels.js:972`. Consider disabling it
  briefly after an order, or keeping the chosen quantity.

### 19. Assigning a route teleports the fleet ship and spends coins silently

- `assignRoute` (`src/core/fleet.js:401`) sets the ship's origin to the
  route's first port, wherever the ship actually is. A cutter at Orvessa
  Quay was at Drazh Ovek on Day 1 and had already bought that port's cargo.
- That purchase (108 crowns) took coins from the player's purse with no
  notice. Fleet trading has no budget cap, so it can drain the purse to 0
  while the player is buying their own cargo.

### 20. Laying up a fleet ship throws its cargo away

`clearFleetRoute` (`src/core/fleet.js:423`) discards the cargo aboard. Laying
up a ship that had just loaded 108 crowns of iron gave no warning and no
refund.

### 21. A generated fleet route loops back on itself

The Drazh Ovek → Orvessa Quay route goes north to the map edge (y ≈ 85) and
back down through the same points ((1085, 595) to (1085, 615) twice). The
route measures 3,499 px, much longer than the direct passage, so the ship
takes much longer to arrive and spends more on provisions.

### 22. The port header purse goes stale after ledger actions

After fleet actions in the Ledger, the port header still showed 130 crowns
while the real purse was 22. It updated only after switching tabs.

## UX issues

### 23. A fleet cutter costs only 50 crowns

The cutter's class cost is 0 because it is the starting ship. Commissioning
one for the fleet costs only the 50-crown fitting fee (`src/core/fleet.js:300`).
A whole trading ship that cheap is very likely unintended.

### 24. Fleet route menus list ports you haven't found

The route-template and custom-route selects list all 25 ports. The departure
select shows only the 3 the player has discovered. This gives away the map
and lets fleet ships trade at ports the captain has never seen.

### 25. Ledger messages stay up and some read oddly

- "No known sea lane between Orvessa Quay and Orvessa Quay" stays on screen
  after later actions. When both ports are the same, it should just ask for
  two different ports.
- "Track" on a quest has no "Untrack". The button just disappears.

### 26. Advice that doesn't fit the ship

The counterfeit-goods warning tells you to use a concealed locker. The
starting cutter shows "Concealed locker 0/0", so it has none.

### 27. Fitting and workshop numbers use raw units

- Fittings list "+22 top speed" (the HUD shows knots) and "-0.18 storm
  resistance".
- A disabled "Buy 300" fitting button gives no reason.
- Workshops show "34.41 in market", while the goods list shows whole numbers.

### 28. Encounter wording doesn't match the situation

- With 0 crowns, the parley option was "Offer payment" in one encounter and
  "Risk ship damage" in another.
- With an empty purse, surrender says the raiders "took a small purse", and
  flee says they "plundered the strongbox".
- The duel report says "0% of your shot struck home" when no shot was fired
  in range. It should say that no shot was fired.

### 29. Phone chart labels still overlap

At 390×844, the Velquorin label sits under Orvessa Quay's marker
("Vel●rin"), the "You" pin sits beside a port marker, and a rival flag label
("Nacre · today") is cut off at the screen edge. At this size the explored
area is very small on the chart.

## Worked well in session 2

- New Game works. Focus is trapped in the intro, and clicks behind it are
  blocked.
- A broadside duel picks up where it left off after a reload.
- Strike colors and Flee each show an aftermath report.
- Arrow, Home and End keys move between the port tabs.
- Clicking Accept Commission three times accepted it only once.
- The touch joystick steers the ship.
