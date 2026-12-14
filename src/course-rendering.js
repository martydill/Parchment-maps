// The plotted course is the player's route, so it is drawn to stand apart
// from the chart's decorative rhumb lines: a pale parchment halo under a
// heavier vermilion dash, at a constant screen width.
export const COURSE_HALO_STYLE = "rgba(255, 244, 214, .72)";
export const COURSE_LINE_STYLE = "rgba(164, 52, 34, .92)";
export const COURSE_HALO_WIDTH = 4.5;
export const COURSE_LINE_WIDTH = 2.25;

export function drawCourseLine(
  c,
  points,
  { sx = 1, sy = 1, zoom = 1, offsets = [0] } = {},
) {
  if (points.length < 2) return;
  c.save();
  c.lineCap = "round";
  c.lineJoin = "round";
  c.beginPath();
  for (const offset of offsets) {
    points.forEach(([x, y], index) => {
      if (index === 0) c.moveTo((x + offset) * sx, y * sy);
      else c.lineTo((x + offset) * sx, y * sy);
    });
  }
  c.setLineDash([]);
  c.strokeStyle = COURSE_HALO_STYLE;
  c.lineWidth = COURSE_HALO_WIDTH / zoom;
  c.stroke();
  c.setLineDash([9 / zoom, 6 / zoom]);
  c.strokeStyle = COURSE_LINE_STYLE;
  c.lineWidth = COURSE_LINE_WIDTH / zoom;
  c.stroke();
  c.restore();
}

// A chevron on a ring around the ship pointing along the plotted course's
// next leg, so the captain can steer by eye without reading a bearing. It
// turns from vermilion to sea-green when the bow is on course.
export const COURSE_ARROW_RADIUS = 50;
export const COURSE_ARROW_ON_STYLE = "rgba(46, 112, 84, .95)";

export function drawCourseArrow(
  c,
  x,
  y,
  angle,
  { zoom = 1, onCourse = false, alpha = 1 } = {},
) {
  if (!Number.isFinite(angle)) return;
  const radius = COURSE_ARROW_RADIUS / zoom;
  const size = 11 / zoom;
  c.save();
  c.globalAlpha *= alpha;
  c.translate(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
  c.rotate(angle);
  c.beginPath();
  c.moveTo(size, 0);
  c.lineTo(-size * 0.7, -size * 0.85);
  c.lineTo(-size * 0.25, 0);
  c.lineTo(-size * 0.7, size * 0.85);
  c.closePath();
  c.lineJoin = "round";
  c.lineWidth = 3.5 / zoom;
  c.strokeStyle = COURSE_HALO_STYLE;
  c.stroke();
  c.fillStyle = onCourse ? COURSE_ARROW_ON_STYLE : COURSE_LINE_STYLE;
  c.fill();
  c.restore();
}
