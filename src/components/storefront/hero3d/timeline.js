export function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Computes synchronized animation weights for the 3-act 320vh hero scroll film:
 * - Act I   (0.00 - 0.35): Ivory porcelain scallop opens on caustic water; hero copy fades by 0.32
 * - Act II  (0.35 - 0.68): Scallop dissolves, sky shifts to dusk horizon, camera orbits flacon
 * - Act III (0.68 - 1.00): Camera dives below y = 0 into emerald water with light rays & spotlight card
 *
 * @param {number} rawProgress
 */
export function evaluateHeroTimeline(rawProgress) {
  const progress = clamp01(rawProgress);

  const actOneProgress = clamp01(progress / 0.35);
  const actTwoProgress = clamp01((progress - 0.35) / 0.33);
  const actThreeProgress = clamp01((progress - 0.68) / 0.32);

  // Scallop hinges open during Act I, then settles and dissolves smoothly in Act II
  const shellOpenT = smoothstep(0.02, 0.34, progress);
  const shellVisibilityT = 1 - smoothstep(0.32, 0.54, progress);

  // Hero typography & CTAs fade out cleanly by 0.32 before Act II orbit
  const heroCopyOpacity = 1 - smoothstep(0.12, 0.32, progress);
  const scrollCueOpacity = 1 - smoothstep(0.01, 0.1, progress);

  // Flacon rises gently out of the opening shell in Act I and stabilizes for orbit/dive
  const bottleRevealT = smoothstep(0.04, 0.35, progress);

  // Atmosphere shifts: warm studio cream -> champagne dusk horizon -> underwater emerald
  const duskT = smoothstep(0.31, 0.6, progress);
  const underwaterT = smoothstep(0.68, 0.88, progress);

  // Camera dive crosses surface y = 0 smoothly around 0.68 - 0.86
  const diveT = smoothstep(0.66, 0.88, progress);

  // Frosted glass product spotlight card rises cleanly at 0.82 - 1.00
  const spotlightCardT = smoothstep(0.82, 0.96, progress);

  return {
    progress,
    actOneProgress,
    actTwoProgress,
    actThreeProgress,
    shellOpenT,
    shellVisibilityT,
    heroCopyOpacity,
    scrollCueOpacity,
    bottleRevealT,
    duskT,
    underwaterT,
    diveT,
    spotlightCardT,
  };
}
