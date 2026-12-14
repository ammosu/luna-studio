export const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(x, hi));
export const mix = (a, b, t) => a + (b - a) * t;
export function smooth(a, b, x) {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
}
export const vowels = ['A', 'I', 'U', 'E', 'O'];
// The order is also used by optional faceWeights in motion files.
export const paintedFaces = ['Angry','Shy','Sad','Troubled','Smug','Sparkle'];
export const armLimits = { arm: 35, elbow: 42, wrist: 18 };
// Body turn limit in degrees and travel of the two spring roots in px.
export const torsoTurn = { limit:15, neck:26, bow:48 };
// ART-08 raises the nose 77 px, almost twice ART-03 at -10 degrees.
export const pitchMin = -20;

// The motion track describes effort, not a vertical scale. Preserve the
// shallow nods through Greet's .2, then ease into a shorter projected
// distance from the waist to the shoulders (about 11% at full depth).
export function torsoBend(p) {
  const extra = Math.max(0,p.bow-.2);
  const stretch = .115*p.bow - .07*extra*extra/(extra+.16) - .01*p.breath;
  const depth = smooth(.2,1.96,p.bow);
  function drop(y,dx=0,waist=1500) {
    const dip = Math.max(0,waist-y)*stretch;
    if (!depth || y>=1448) return dip;
    // Keep the lace band and gem tall. The shoulders recede on either
    // side of the jewel and the fold runs out above the skirt.
    const front = 1-.85*smooth(95,290,Math.abs(dx))*smooth(720,875,y);
    return dip + depth*.10*clamp(y-790,0,110)*front*(1-smooth(990,1448,y));
  }
  return {depth,approach:.065*depth,drop};
}

// Key, display name, min, max, neutral, step, unit
const angle = (key, label, limit = 12, min = -limit) => [key, label, min, limit, 0, .1, '°'];
const unit = (key, label, value = 0, min = 0, max = 1) => [key, label, min, max, value, .01, ''];
export const panels = {
  'Face & gaze': {
    'Head rotation': [angle('angleX', 'Yaw'), angle('angleY', 'Pitch', 12, pitchMin), angle('angleZ', 'Roll')],
    'Eyes & brows': [
      unit('eyeOpenL', 'Left eye', 1, 0, 1.2), unit('eyeOpenR', 'Right eye', 1, 0, 1.2),
      unit('eyeSmile', 'Eye smile'), unit('eyeBallX', 'Gaze X', 0, -1),
      unit('eyeBallY', 'Gaze Y', 0, -1), unit('browY', 'Brow height', 0, -1)
    ],
    'Mouth & cheeks': [
      unit('mouthOpen', 'Mouth open'), ['mouthForm', 'Vowel', 0, 4, 0, .01, ''],
      unit('cheek', 'Blush')
    ]
  },
  Body: {
    Torso: [angle('bodyAngleX', 'Body turn', torsoTurn.limit), angle('bodyAngleZ', 'Body lean', 8), unit('breath', 'Breath')],
    Arms: [
      ['armL', 'Left arm', 0, armLimits.arm, 0, .1, '°'], ['armR', 'Right arm', 0, armLimits.arm, 0, .1, '°'],
      ['elbowL', 'Left elbow', 0, armLimits.elbow, 0, .1, '°'], ['elbowR', 'Right elbow', 0, armLimits.elbow, 0, .1, '°']
    ]
  },
  Physics: {
    'Hair & fabric': [unit('physics', 'Strength', 1, 0, 2), unit('wind', 'Wind'),
      unit('stiffness', 'Stiffness', .5)]
  }
};
export const controls = Object.values(panels).flatMap(groups => Object.values(groups).flat());
export const defaults = Object.fromEntries(controls.map(([key,,,,value]) => [key, value]));
