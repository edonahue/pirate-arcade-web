// Race Chase: the rule numbers for one boat on the course.
//
// Units: meters and seconds. s is the distance along the course,
// x is across: 0 is the middle, right is positive.

export const TUNING = {
  half: 22,
  hullWidth: 2.4,
  hullLength: 5.5,
  base: 28,
  boost: 38,
  wind: 100,
  drain: 20,
  refill: 10,
  relock: 25,
  side: 18,
  smooth: 0.12,
  stun: 0.8,
  stunSteer: 0.55,
  stunSpeed: 0.45,
  hitWind: 30,
  gustSpeed: 1.15,
  gustDrain: 0.5,
  gapFast: 5,
  gapClean: 10,
  fastFor: 60,
  fastSpeed: 1.2,
  draftLength: 12,
  draftSide: 2.5,
  draftDrain: 0.75,
  length: 1280,
  lead: 8,
  lean: 60,
} as const;
