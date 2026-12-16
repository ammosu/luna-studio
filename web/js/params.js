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
// At this share, one gesture fully controls the forearm trajectory.
export const reachLock = .92;
// Body turn limit in degrees and travel of the spring roots in px.
export const torsoTurn = { limit:15, neck:26, bow:48, front:72 };
// ART-08 raises the nose 77 px, almost twice ART-03 at -10 degrees.
export const pitchMin = -20;

// Preserve the shallow gestures through Greet's .2. Above that, bend
// around the waist. The extra shortening grows with height squared so
// each successive band of the corset turns farther away from vertical.
export function torsoBend(p) {
  const extra = Math.max(0,p.bow-.2);
  const stretch = .115*p.bow - .07*extra*extra/(extra+.16) - .01*p.breath;
  const drape = clamp(extra/1.76);
  const depth = smooth(0,1,drape);
  // Ease into the fold once. A second full ease on the motion curve
  // stalls the head at either end and rushes through the middle.
  const bend = drape*drape*1.12/(drape+.12);
  function drop(y,dx=0,waist=1500) {
    const height = Math.max(0,waist-y);
    const dip = height*stretch;
    if (!depth || !height) return dip;
    // Finish the bend at the shoulder line (y=780). The collar recedes
    // behind the chin while the bib rolls forward already at the brooch
    // (y=835). Delaying this until the lower ruffles buries the stone.
    const h = Math.min(height/720,1);
    const bib = (1-smooth(65,290,Math.abs(dx)))*smooth(745,855,y)*(1-smooth(880,1210,y));
    // The sleeve cap is rigid above its joint at y=900. Match that
    // shallower slope at the outer ends of the collarbones.
    const cap = smooth(160,280,Math.abs(dx))*clamp((900-y)/130);
    // Finish rolling the seam up only below the jaw-to-neck blend.
    const rise = 32 + 13*clamp((y-718)/52);
    return dip + bend*(100*h*h + 24*bib - rise*cap);
  }
  // Release the duplicate neck on the face texture before the chin
  // starts to cross the lace. The hanging hair follows the same pivot.
  const jawCut = smooth(0,.09,drape);
  const travel = Math.max(0,drape-.09);
  // The top point of the gold setting sits 16 px above the blue stone.
  // Limit the head's advance as a unit, including the hanging hair and
  // its spring roots. At full depth this leaves 14 px above the point.
  const tuck = 115*travel*travel/(travel+.08);
  return {depth,approach:.065*depth,drop,tuck,jawCut,drape,stretch};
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
