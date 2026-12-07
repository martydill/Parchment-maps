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
