// Discrete graphics quality tiers, the render scalars each tier implies, and
// the rolling-frame-time detector that picks a tier in "auto" mode. Pure data
// and transitions: DOM, canvas, and storage stay in the callers.

export const GRAPHICS_SETTINGS = ["auto", "low", "medium", "high"];
export const QUALITY_TIERS = ["low", "medium", "high"];

// One profile per tier. Callers treat them as read-only; every field is a
// plain number or a plain options object so profiles can be shared freely.
// "high" reproduces the historical fixed-effect rendering exactly. The WebGL
// compositor is a separate preference, independent of the tier.
export const GRAPHICS_PROFILES = {
  low: {
    tier: "low",
    resolutionScale: 0.75,
    detail: 0.6,
    particleScale: 0.45,
    maskScale: 0.3,
    grainAlpha: 0,
    // These transparent composites are especially costly with software Canvas.
    // The baked chart, animated surface, vessels, fog, and weather remain live.
    ambientEffects: false,
    surfaceScale: 0.5,
    // Live paper relief (fibers, creases, raised ink, gilt) is off on low.
    paperRelief: 0,
    lightning: { intervalScale: 2.6, segments: 5, branches: 1, glow: false },
  },
  medium: {
    tier: "medium",
    resolutionScale: 0.85,
    detail: 0.75,
    particleScale: 0.7,
    maskScale: 0.4,
    grainAlpha: 0.17,
    ambientEffects: true,
    surfaceScale: 0.75,
    paperRelief: 0.7,
    lightning: { intervalScale: 1.7, segments: 10, branches: 3, glow: false },
  },
  high: {
    tier: "high",
    resolutionScale: 1,
    detail: 1,
    particleScale: 1,
    maskScale: 0.5,
    grainAlpha: 0.28,
    ambientEffects: true,
    surfaceScale: 1,
    paperRelief: 1,
    lightning: { intervalScale: 1, segments: 16, branches: 5, glow: true },
  },
};

// Stored preferences may be absent, user-edited, or from an older build.
export function normalizeGraphicsSetting(value) {
  const key = typeof value === "string" ? value.trim().toLowerCase() : "";
  return GRAPHICS_SETTINGS.includes(key) ? key : "auto";
}

// Missing preferences (including older saves) leave adaptive resolution off.
export function normalizeAdaptiveResolution(value) {
  return value === true || value === "true";
}

// The WebGL compositor (bloom, grain, grade, shimmer) is opt-in and
// independent of the quality tier; missing or malformed preferences leave it
// off so older saves and weaker devices keep the plain Canvas 2D frame.
export function normalizeWebglEffects(value) {
  return value === true || value === "true";
}

// What the game assumes about a device before it has timed a single frame.
// Phones bake the 4800x3200 chart at reduced resolution (the full sheet costs
// ~60 MB of canvas memory and many seconds of main-thread painting on a phone)
// and start Auto on a lighter tier; the detector still climbs back up when the
// device proves fast. Tablets get a middle profile. A browser that reports
// very little memory is treated as a phone whatever its pointer or screen.
export const DEVICE_STARTUP_PROFILES = {
  phone: { device: "phone", chartScale: 0.6, initialTier: "low" },
  tablet: { device: "tablet", chartScale: 0.8, initialTier: "medium" },
  desktop: { device: "desktop", chartScale: 1, initialTier: "high" },
};

export function deviceStartupProfile({
  coarsePointer = false,
  finePointer = true,
  screenWidth,
  screenHeight,
  deviceMemory,
} = {}) {
  const memory = Number.isFinite(deviceMemory) ? deviceMemory : Infinity;
  if (memory <= 2) return DEVICE_STARTUP_PROFILES.phone;
  const sides = [screenWidth, screenHeight].filter(
    (side) => Number.isFinite(side) && side > 0,
  );
  const shortSide = sides.length === 2 ? Math.min(...sides) : Infinity;
  // Touch-only screens: phones are narrow in both orientations, tablets are
  // not. A touch laptop also reports a fine pointer and keeps full detail.
  const touchOnly = coarsePointer === true && finePointer !== true;
  if (touchOnly && shortSide < 600) return DEVICE_STARTUP_PROFILES.phone;
  if (touchOnly || memory <= 4) return DEVICE_STARTUP_PROFILES.tablet;
  return DEVICE_STARTUP_PROFILES.desktop;
}

// The chart is baked once at startup. An explicit High setting asks for the
// full-resolution sheet even on a phone; every other setting uses the
// device's default scale.
export function chartBakeScale(setting, profile) {
  if (normalizeGraphicsSetting(setting) === "high") return 1;
  const scale = profile?.chartScale;
  return Number.isFinite(scale) && scale > 0 && scale <= 1 ? scale : 1;
}

// A fixed setting names its tier directly; "auto" defers to the detector.
export function resolveQualityTier(setting, detectedTier = "high") {
  if (setting === "low" || setting === "medium" || setting === "high")
    return setting;
  return QUALITY_TIERS.includes(detectedTier) ? detectedTier : "high";
}

export function graphicsQualityProfile(setting, detectedTier) {
  return GRAPHICS_PROFILES[resolveQualityTier(setting, detectedTier)];
}

// Watches averaged frame intervals and steps the tier along low → medium →
// high. Windows mirror createRenderQuality: ~1s of samples with the single
// longest frame discarded, so one hitch or a suspended tab never moves the
// tier. Changes are rare by design — a cooldown separates them and raising
// requires a sustained healthy soak. `headroom` (0..1) reports how much
// resolution the continuous controller still allows: a device that only holds
// its frame budget by dropping most pixels is heavier than its frame times
// alone suggest, so sustained heavy compensation also steps the tier down.
export function createAutoQualityTier({
  slowMs = 18.5,
  fastMs = 15,
  compensateWindows = 6,
  raiseSoakWindows = 8,
  cooldownWindows = 4,
  initialTier = "high",
} = {}) {
  let tier = QUALITY_TIERS.includes(initialTier) ? initialTier : "high";
  let elapsed = 0;
  let frames = 0;
  let longestFrame = 0;
  let slowRun = 0;
  let compensatedRun = 0;
  let healthyRun = 0;
  let quietWindows = cooldownWindows;

  function closeWindow(average, headroom) {
    quietWindows++;
    if (average > slowMs) {
      slowRun++;
      compensatedRun = 0;
      healthyRun = 0;
    } else if (average <= fastMs && headroom >= 0.97) {
      healthyRun++;
      slowRun = 0;
      compensatedRun = 0;
    } else if (headroom < 0.7) {
      compensatedRun++;
      slowRun = 0;
      healthyRun = 0;
    } else {
      slowRun = 0;
      compensatedRun = 0;
      healthyRun = 0;
    }
    if (quietWindows < cooldownWindows) return false;
    const previous = tier;
    if ((slowRun >= 1 || compensatedRun >= compensateWindows) && tier !== "low")
      tier = QUALITY_TIERS[Math.max(0, QUALITY_TIERS.indexOf(tier) - 1)];
    else if (healthyRun >= raiseSoakWindows && tier !== "high")
      tier =
        QUALITY_TIERS[
          Math.min(QUALITY_TIERS.length - 1, QUALITY_TIERS.indexOf(tier) + 1)
        ];
    if (tier === previous) return false;
    quietWindows = 0;
    slowRun = 0;
    compensatedRun = 0;
    healthyRun = 0;
    return true;
  }

  return {
    get tier() {
      return tier;
    },
    // Clears unfinished samples without losing the selected tier.
    reset() {
      elapsed = 0;
      frames = 0;
      longestFrame = 0;
      slowRun = 0;
      compensatedRun = 0;
      healthyRun = 0;
    },
    sample(frameMs, headroom = 1) {
      if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 1000) {
        this.reset();
        return false;
      }
      elapsed += frameMs;
      frames++;
      longestFrame = Math.max(longestFrame, frameMs);
      if (elapsed < 1000 || frames < 2) return false;
      const average = (elapsed - longestFrame) / (frames - 1);
      elapsed = 0;
      frames = 0;
      longestFrame = 0;
      const allowed = Number.isFinite(headroom)
        ? Math.max(0, Math.min(1, headroom))
        : 1;
      return closeWindow(average, allowed);
    },
  };
}

/**
 * The settings menu's line under the quality picker: what the chosen tier
 * does, a note when WebGL effects are on but cannot run, and what reduced
 * motion holds still.
 */
export function graphicsStatusText({
  setting,
  tierLabel = "High",
  ambientEffects,
  webglEffects,
  webglSupported,
  reducedMotion,
}) {
  const summary =
    setting === "auto"
      ? `Auto — detected ${tierLabel} from frame pacing.`
      : ambientEffects
        ? `${tierLabel} — resolution, ocean detail, particles, haze, and storm flashes scale with this tier.`
        : `${tierLabel} — reduced resolution and ocean detail; decorative shadows, underwater detail, glitter, caustics, and depth blur are disabled.`;
  // Only mention the WebGL toggle when it cannot take effect.
  const compositing =
    webglEffects && !webglSupported
      ? " WebGL is unavailable, so bloom and grading are skipped."
      : "";
  return reducedMotion
    ? `${summary}${compositing} Reduced motion keeps flashes and drifting weather still.`
    : `${summary}${compositing}`;
}
