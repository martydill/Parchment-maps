import { AMMUNITION, broadsideReadout, sideAngle } from "./core/broadside.js";

// The broadside duel drawn over the chart: each battery's firing arc, the
// smoke, flashes, splashes and splinters of the fight, shot in flight, and
// the raider's hull bar.
const BROADSIDE_PORT_COLOR = "rgba(176, 52, 38, 0.6)";
const BROADSIDE_STARBOARD_COLOR = "rgba(54, 128, 74, 0.6)";

export function createBroadsideRendering(ctx) {
  const { broadsideEffects, camera, nearestWrappedX, session } = ctx;

  function drawBroadsideArcs(c, z) {
    const player = session.broadside.player;
    const readout = broadsideReadout(session.broadside);
    const reach =
      AMMUNITION[player.ammo].range * (readout.weatherGauge ? 1.15 : 1);
    const x = nearestWrappedX(player.x, camera.x);
    for (const [side, color] of [
      ["port", BROADSIDE_PORT_COLOR],
      ["starboard", BROADSIDE_STARBOARD_COLOR],
    ]) {
      const center = sideAngle(player.angle, side);
      const ready = readout.player.ready[side];
      c.beginPath();
      c.moveTo(x, player.y);
      c.arc(x, player.y, reach, center - 0.42, center + 0.42);
      c.closePath();
      c.fillStyle = color.replace("0.6)", ready ? "0.1)" : "0.04)");
      c.fill();
      c.setLineDash(ready ? [] : [6 / z, 6 / z]);
      c.strokeStyle = color;
      c.lineWidth = (ready ? 1.6 : 1) / z;
      c.stroke();
      c.setLineDash([]);
    }
  }

  function drawBroadsideLayer(c, z) {
    if (!session.broadside) return;
    drawBroadsideArcs(c, z);
    for (const effect of broadsideEffects()) {
      const t = effect.age / effect.life;
      const x = nearestWrappedX(effect.x, camera.x);
      if (effect.type === "smoke") {
        c.beginPath();
        c.arc(x, effect.y, effect.size * (1 + t * 2.2), 0, Math.PI * 2);
        c.fillStyle = `rgba(226, 216, 196, ${0.5 * (1 - t)})`;
        c.fill();
      } else if (effect.type === "flash") {
        c.beginPath();
        c.arc(
          x + Math.cos(effect.angle) * 6,
          effect.y + Math.sin(effect.angle) * 6,
          6 * (1 - t) + 2,
          0,
          Math.PI * 2,
        );
        c.fillStyle = `rgba(255, 214, 120, ${1 - t})`;
        c.fill();
      } else if (effect.type === "splash") {
        c.beginPath();
        c.ellipse(x, effect.y, 3 + t * 11, 2 + t * 7, 0, 0, Math.PI * 2);
        c.strokeStyle = `rgba(240, 248, 250, ${0.85 * (1 - t)})`;
        c.lineWidth = 1.5 / z;
        c.stroke();
      } else if (effect.type === "hit") {
        for (let shard = 0; shard < 5; shard++) {
          const angle = shard * 1.256 + effect.x * 0.01;
          const reach = 4 + t * 14;
          c.fillStyle = `rgba(92, 54, 28, ${1 - t})`;
          c.fillRect(
            x + Math.cos(angle) * reach,
            effect.y + Math.sin(angle) * reach,
            2.4 / z + 1,
            2.4 / z + 1,
          );
        }
        c.beginPath();
        c.arc(x, effect.y, 4 + t * 8, 0, Math.PI * 2);
        c.fillStyle = `rgba(255, 170, 80, ${0.6 * (1 - t)})`;
        c.fill();
      }
    }
    for (const shot of session.broadside.shots) {
      const x = nearestWrappedX(shot.x, camera.x);
      const speed = Math.hypot(shot.vx, shot.vy) || 1;
      c.beginPath();
      c.moveTo(x, shot.y);
      c.lineTo(x - (shot.vx / speed) * 9, shot.y - (shot.vy / speed) * 9);
      c.strokeStyle = "rgba(40, 30, 22, 0.45)";
      c.lineWidth = 1.6;
      c.stroke();
      c.beginPath();
      c.arc(x, shot.y, shot.ammo === "grape" ? 1.6 : 2.4, 0, Math.PI * 2);
      c.fillStyle = "#1f1914";
      c.fill();
    }
    const enemy = session.broadside.enemy;
    const ex = nearestWrappedX(enemy.x, camera.x);
    const share = enemy.hull / enemy.maxHull;
    const width = 46 / z;
    c.fillStyle = "rgba(31, 18, 10, 0.75)";
    c.fillRect(ex - width / 2, enemy.y - 34 / z, width, 5 / z);
    c.fillStyle = share < 0.3 ? "#c0392b" : share < 0.6 ? "#d9a441" : "#7fae5a";
    c.fillRect(ex - width / 2, enemy.y - 34 / z, width * share, 5 / z);
    c.fillStyle = "#8c261b";
    c.font = `bold ${11 / z}px Georgia`;
    c.textAlign = "center";
    c.fillText(
      session.pendingCombat?.profile.label || "Raider",
      ex,
      enemy.y - 38 / z,
    );
  }

  return { drawBroadsideLayer };
}
