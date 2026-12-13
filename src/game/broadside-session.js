// The broadside duel as it runs at sea: opening it from the combat panel or a
// save, the captain's queued orders, each step of the fight with its smoke,
// flashes and screen shake, the camera framing both ships, and settling the
// outcome through the combat rules. The duel HUD and its drawing read the
// state kept here; DOM and Canvas work stays with the caller.
import {
  AMMUNITION,
  broadsideReadout,
  broadsideResult,
  createBroadsideState,
  nearestOpenWater,
  openingEnemyStation,
  restoreBroadsideState,
  stepBroadside,
} from "../core/broadside.js";
import { clamp, wrappedDelta } from "../core/math.js";
import {
  createNoticeGates,
  fireNoticeGate,
  tickNoticeGate,
} from "../core/notices.js";
import { combatEnemyProfile } from "../core/operations.js";
import { segmentClear } from "../core/navfield.js";
import { SHIP_BOW_CLEARANCE } from "../core/sailing.js";
import {
  specialistCombatBonus,
  specialistPower,
  specialistsAboard,
} from "../core/specialists.js";

// Effects older than this many are dropped, oldest first.
export const MAX_BROADSIDE_EFFECTS = 160;

export function createBroadsideSession(ctx) {
  const {
    WORLD,
    announceBroadside,
    applyCombatResult,
    camera,
    combatCargoValue,
    currentWeather,
    duelView,
    encounterTitleShowing,
    game,
    // Hit-stop and shake for a ball striking the player's hull.
    onImpact,
    playCue,
    raiderOpenWater,
    raiderRouteToward,
    reducedMotion,
    revealCurrentView,
    seaField,
    session,
    ship,
    showMessage,
    visibility,
  } = ctx;
  let effects = [];
  let shake = 0;
  const orders = { fire: null, ammo: null, strike: false };

  function clearOrders() {
    Object.assign(orders, { fire: null, ammo: null, strike: false });
  }

  function resetEffects() {
    effects = [];
    shake = 0;
  }

  /** Starts a duel from the pending encounter; returns the enemy profile. */
  function beginBroadside() {
    const raider = game.seaRaid.raider;
    const { profile, stats, encounter, seed } = session.pendingCombat;
    // Just after casting off the hull can overlap the coast. Float her onto
    // the nearest open water first, so the duel never opens with the ship
    // ashore.
    const afloat = nearestOpenWater(ship.x, ship.y, raiderOpenWater);
    if (afloat && afloat.distance > 0) {
      ship.x = afloat.x;
      ship.y = afloat.y;
    }
    const enemy = openingEnemyStation({
      player: ship,
      enemy: raider
        ? { x: raider.x, y: raider.y, angle: raider.angle }
        : { x: ship.x + 220, y: ship.y, angle: Math.PI },
      worldWidth: WORLD.w,
      isOpen: raiderOpenWater,
      clearPath: (from, to) =>
        segmentClear(seaField, from.x, from.y, to.x, to.y),
    });
    const weather = currentWeather();
    session.broadside = createBroadsideState({
      seed,
      windAngle: game.windAngle,
      roughness: weather.roughness,
      worldWidth: WORLD.w,
      strength: encounter.attackStrength,
      profile,
      playerStats: {
        ...stats,
        defense: stats.defense + specialistCombatBonus(specialistsAboard(game)),
      },
      morale: game.operations.morale,
      components: game.operations.components,
      gunnery: specialistPower(specialistsAboard(game), "gunner"),
      player: { x: ship.x, y: ship.y, angle: ship.angle },
      enemy,
    });
    session.broadside.player.speed = Math.min(
      ship.speed * 0.6,
      session.broadside.player.maxSpeed,
    );
    return profile;
  }

  // The duel's own state is the save's record of the fight, so a reload
  // resumes it rather than reopening the flee and parley choices.
  function rememberBroadside() {
    if (!session.broadside || !session.pendingCombat) {
      game.seaRaid.duel = null;
      return;
    }
    const { encounter, stats, seed } = session.pendingCombat;
    game.seaRaid.duel = {
      state: session.broadside,
      attackStrength: encounter.attackStrength,
      seed,
      stats,
    };
  }

  /** Restores a saved duel; returns its enemy profile, or null if none. */
  function restoreSavedBroadside() {
    const saved = game.seaRaid.duel;
    game.seaRaid.duel = null;
    const state = saved && restoreBroadsideState(saved.state, WORLD.w);
    if (!state) return null;
    const encounter = {
      encountered: true,
      attackStrength: state.strength,
      seed: saved.seed,
    };
    session.pendingCombat = {
      encounter,
      stats: saved.stats,
      profile: combatEnemyProfile(saved.seed, state.strength),
      seed: saved.seed,
    };
    session.broadside = state;
    game.seaRaid.raider ||= {
      x: state.enemy.x,
      y: state.enemy.y,
      angle: state.enemy.angle,
      seed: saved.seed,
      attackStrength: state.strength,
      mode: "chase",
    };
    ship.anchored = false;
    return session.pendingCombat.profile;
  }

  /** Clears the last duel's smoke and orders, and places both ships. */
  function enterBroadside() {
    resetEffects();
    clearOrders();
    syncBroadsideWorld();
  }

  function syncBroadsideWorld() {
    const { player, enemy } = session.broadside;
    ship.x = player.x;
    ship.y = player.y;
    ship.angle = player.angle;
    ship.speed = player.speed;
    if (game.seaRaid.raider)
      Object.assign(game.seaRaid.raider, {
        x: enemy.x,
        y: enemy.y,
        angle: enemy.angle,
        speed: enemy.speed,
        mode: "chase",
      });
  }

  function queueBroadsideFire(side) {
    if (session.broadside) orders.fire = side;
  }

  function strikeColors() {
    if (session.broadside) orders.strike = true;
  }

  /** Loads a kind of shot; returns false outside a duel or for unknown shot. */
  function selectBroadsideAmmo(ammo) {
    if (!session.broadside || !AMMUNITION[ammo]) return false;
    orders.ammo = ammo;
    session.broadside.player.ammo = ammo;
    return true;
  }

  function addBroadsideFx(effect) {
    effects.push({ age: 0, ...effect });
    if (effects.length > MAX_BROADSIDE_EFFECTS)
      effects.splice(0, effects.length - MAX_BROADSIDE_EFFECTS);
  }

  function handleBroadsideEvents(events) {
    for (const event of events) {
      if (event.type === "broadside") {
        const vessel = session.broadside[event.owner];
        const forward = {
          x: Math.cos(vessel.angle),
          y: Math.sin(vessel.angle),
        };
        for (let gun = 0; gun < event.guns; gun++) {
          const along =
            event.guns === 1 ? 0 : (gun / (event.guns - 1) - 0.5) * 26;
          const x = event.x + forward.x * along + Math.cos(event.angle) * 12;
          const y = event.y + forward.y * along + Math.sin(event.angle) * 12;
          addBroadsideFx({
            type: "flash",
            x,
            y,
            angle: event.angle,
            life: 0.18,
          });
          addBroadsideFx({
            type: "smoke",
            x,
            y,
            vx: Math.cos(event.angle) * 22 + Math.cos(game.windAngle) * 16,
            vy: Math.sin(event.angle) * 22 + Math.sin(game.windAngle) * 16,
            size: 7 + (gun % 3) * 2,
            life: 2.6 + (gun % 2) * 0.6,
          });
        }
        shake = Math.max(shake, event.owner === "player" ? 0.55 : 0.3);
        playCue("cannon");
      } else if (event.type === "hit") {
        addBroadsideFx({
          type: "hit",
          x: event.x,
          y: event.y,
          life: 0.7,
          ammo: event.ammo,
        });
        if (event.owner === "enemy") {
          shake = Math.max(shake, 0.8);
          // A few frames of hit-stop sell the weight of a ball striking home.
          onImpact(0, 0.07);
        }
      } else if (event.type === "splash") {
        addBroadsideFx({ type: "splash", x: event.x, y: event.y, life: 0.9 });
      } else if (event.type === "grapple") {
        showMessage(
          "GRAPNELS · the ships are locked together. Repel boarders!",
          3,
        );
        announceBroadside("Grappled. Boarding fight under way.");
      } else if (event.type === "cutFree") {
        showMessage("Grapnels cut · the ships drift apart.", 2);
        announceBroadside("Cut free. The ships are no longer grappled.");
      } else if (event.type === "aground") {
        const gates = (session.noticeGates ??= createNoticeGates());
        const shoal = fireNoticeGate(gates.shoal, !encounterTitleShowing());
        gates.shoal = shoal.gate;
        if (shoal.show)
          showMessage("Shoal water — bear away from the coast.", 1.8);
      }
    }
  }

  /**
   * One frame of the duel under the helm's input: the fight, its effects,
   * the camera framing both ships, and the wake. Returns the duel readout.
   */
  function stepDuel(dt, helm) {
    const gates = (session.noticeGates ??= createNoticeGates());
    gates.shoal = tickNoticeGate(gates.shoal, dt);
    const command = {
      active: helm.active,
      desiredAngle: helm.active
        ? helm.desiredAngle
        : session.broadside.player.angle,
      power: helm.active ? helm.power : 0.85,
      fire: orders.fire,
      ammo: orders.ammo,
      strike: orders.strike,
    };
    clearOrders();
    const { events } = stepBroadside(session.broadside, command, dt, {
      worldWidth: WORLD.w,
      isOpen: raiderOpenWater,
      // A raider pinned in a bay is routed round the land toward the player.
      routeToward: raiderRouteToward,
      clearPath: (from, to) =>
        segmentClear(seaField, from.x, from.y, to.x, to.y),
      // The player's hull meets the coast at the bow, as on the open chart.
      bowClearance: SHIP_BOW_CLEARANCE,
    });
    syncBroadsideWorld();
    handleBroadsideEvents(events);
    for (const effect of effects) {
      effect.age += dt;
      if (effect.vx) {
        effect.x += effect.vx * dt;
        effect.y += effect.vy * dt;
        effect.vx *= Math.pow(0.4, dt);
        effect.vy *= Math.pow(0.4, dt);
      }
    }
    effects = effects.filter((effect) => effect.age < effect.life);
    shake = Math.max(0, shake - dt * 2.4);
    const readout = broadsideReadout(session.broadside);
    frameDuel(readout, dt);
    visibility.revealCooldown -= dt;
    if (visibility.revealCooldown <= 0) {
      revealCurrentView();
      visibility.revealCooldown = 0.12;
    }
    ship.trail.unshift({
      x: ship.x - Math.cos(ship.angle) * 20,
      y: ship.y - Math.sin(ship.angle) * 20,
    });
    if (ship.trail.length > 28) ship.trail.pop();
    return readout;
  }

  // Ease the camera to the midpoint of the two ships, zoomed out far enough
  // to keep both in view but never closer than the captain's own zoom.
  function frameDuel(readout, dt) {
    const view = duelView();
    const midX =
      ship.x + wrappedDelta(session.broadside.enemy.x, ship.x, WORLD.w) / 2;
    const midY = (ship.y + session.broadside.enemy.y) / 2;
    const fitZoom =
      (Math.min(view.width, view.height) * 0.36) /
      Math.max(120, readout.distance / 2 + 70);
    const targetZoom = clamp(
      Math.min(view.zoom, fitZoom),
      view.minZoom,
      view.maxZoom,
    );
    const follow = Math.min(1, dt * 3.5);
    camera.x += (midX - camera.x) * follow;
    camera.y += (midY - camera.y) * follow;
    camera.zoom += (targetZoom - camera.zoom) * follow;
  }

  /**
   * Ends the duel through the combat rules; returns the aftermath and a line
   * on the captain's gunnery.
   */
  function settleBroadside() {
    const state = session.broadside;
    const result = broadsideResult(state, {
      coins: game.coins,
      cargoValue: combatCargoValue(),
      components: game.operations.components,
    });
    const action = state.outcome === "surrendered" ? "surrender" : "fight";
    session.broadside = null;
    game.seaRaid.duel = null;
    resetEffects();
    const aftermath = applyCombatResult(action, result);
    const accuracy = Math.round(result.accuracy * 100);
    const tally = !state.tally.playerShotsFired
      ? " Your guns never fired."
      : state.tally.playerHits
        ? ` ${accuracy}% of your shot struck home.`
        : " None of your shot struck home.";
    return { aftermath, tally };
  }

  function broadsideShakeOffset(time) {
    if (!session.broadside || reducedMotion.matches || shake <= 0)
      return { x: 0, y: 0 };
    const strength = shake * shake * 7;
    return {
      x: Math.sin(time * 0.071) * strength,
      y: Math.cos(time * 0.093) * strength,
    };
  }

  return {
    beginBroadside,
    broadsideEffects: () => effects,
    broadsideShakeOffset,
    enterBroadside,
    handleBroadsideEvents,
    queueBroadsideFire,
    rememberBroadside,
    restoreSavedBroadside,
    selectBroadsideAmmo,
    settleBroadside,
    stepDuel,
    strikeColors,
    syncBroadsideWorld,
  };
}
