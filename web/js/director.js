// Cinematic camera. Picks a shot from what the avatar is doing and eases the
// framing toward it with critically damped springs, so a new expression gets
// a push-in to the face, arm gestures an upper-body shot and head motions a
// chest-up shot. The wide shot is the reset portrait.
// Output is applied by the renderer on top of its fitted framing, only while
// the manual zoom is at 100%.

// zoom multiplies the fitted scale; aim blends the view centre from the
// fitted centre (0) to the face (1); drop lowers the aim point below the face
// centre, in canvas pixels, so a medium shot keeps the shoulders in frame.
export const shots = {
  wide:   { zoom: 1,    aim: 0,   drop: 0 },
  // Head to hips, with room above the crown for a raised hand.
  upper:  { zoom: 1.45, aim: .7,  drop: 336 },
  medium: { zoom: 1.5,  aim: .85, drop: 230 },
  close:  { zoom: 2.7,  aim: 1,   drop: 70 }
};

// Gestures and the bow read best from the hips up. Leave Bounce at reset.
const armMotions = new Set(['Wave','Greet','Welcome','Peace','Cheer','Idea','Bow']);
const wideMotions = new Set(['Bounce']);
const headMotions = new Set(['Nod','Tilt head','Look around','Shake head']);
// A small extra kick on the push-in for the louder faces.
const accents = { Surprised: .1, Angry: .08, Sparkle: .08, Wink: .05 };

export const closeHold = 3.2;   // seconds a new expression keeps its close-up
const talkDelay = 1.2;          // seconds of speech before the slow push-in

function spring(state, target, omega, dt) {
  // Exact step of a critically damped spring, stable for any dt.
  const x = state.x - target, e = Math.exp(-omega*dt);
  const v = state.v;
  state.x = target + (x + (v + omega*x)*dt)*e;
  state.v = (v - omega*(v + omega*x)*dt)*e;
}

export class Director {
  constructor() { this.reset(); }
  reset(expression = 'Normal') {
    this.time = 0;
    this.zoom = { x: 1, v: 0 };
    this.upper = { x: 0, v: 0 };
    this.open = { x: 0, v: 0 };
    this.aim = { x: 0, v: 0 };
    this.drop = { x: 0, v: 0 };
    this.fx = null;
    this.fy = null;
    this.expression = expression;
    this.motion = null;
    this.closeUntil = -1;
    this.talking = 0;
    this.quiet = 0;
    this.shot = 'wide';
  }
  // state: { expression, motion, talking (bool) }. face: [x,y] canvas pixels.
  // Returns null when there is nothing to apply.
  frame(dt, on, state, face) {
    this.time += dt;
    if (!on) {
      // Ease back out instead of cutting when the toggle goes off.
      this.target('wide');
    } else {
      if (state.expression !== this.expression) {
        this.expression = state.expression;
        if (state.expression === 'Normal') this.closeUntil = -1;
        else {
          this.closeUntil = this.time + closeHold;
          this.zoom.v += accents[state.expression] ?? 0;
        }
      }
      if (state.motion !== this.motion) this.motion = state.motion;
      // Syllable gaps must not count as silence; a pause of .8 s does.
      if (state.talking) { this.talking += dt; this.quiet = 0; }
      else if ((this.quiet += dt) > .8) this.talking = 0;
      this.target(this.pick());
    }
    const goal = shots[this.shot];
    // The ordinary slow release from a close-up can hide most of the
    // first wave. Clear the hands by the first wrist reversal, keeping
    // the spring's current velocity when an expression is interrupted.
    const upper = this.shot === 'upper';
    const omega = goal.zoom >= this.zoom.x ? 4.2 : upper ? 14 : 2.4;
    spring(this.zoom, goal.zoom, omega, dt);
    // Ease the space reserved for gestures with the lens. Welcome also
    // needs room below the waist for the two downward pointing palms.
    spring(this.upper, upper ? 1 : 0, omega, dt);
    spring(this.open, upper && this.motion === 'Welcome' ? 1 : 0, omega, dt);
    spring(this.aim, goal.aim, omega, dt);
    spring(this.drop, goal.drop, omega, dt);
    if (face) {
      // Follow the face loosely so the head still visibly moves in frame.
      if (this.fx === null) [this.fx, this.fy] = face;
      const k = 1 - Math.exp(-3*dt);
      this.fx += (face[0]-this.fx)*k;
      this.fy += (face[1]-this.fy)*k;
    }
    if (this.fx === null || (Math.abs(this.zoom.x-1) < 1e-4 && Math.abs(this.aim.x) < 1e-4)) return null;
    // A slow hand-held drift, only inside a tighter shot.
    const amount = Math.min(1, Math.max(0, (this.zoom.x-1)/.5));
    const t = this.time;
    return {
      zoom: this.zoom.x * (1 + .012*amount*Math.sin(.53*t)),
      upper: this.upper.x,
      open: this.open.x,
      aim: this.aim.x,
      x: this.fx + 7*amount*Math.sin(.37*t + 1.3),
      y: this.fy + this.drop.x + 5*amount*Math.sin(.29*t)
    };
  }
  target(name) { this.shot = name; }
  pick() {
    if (this.motion && wideMotions.has(this.motion)) return 'wide';
    if (this.motion && armMotions.has(this.motion)) return 'upper';
    if (this.time < this.closeUntil) return this.expression === 'Happy talk' ? 'medium' : 'close';
    if (this.motion && headMotions.has(this.motion)) return 'medium';
    if (this.talking > talkDelay) return 'medium';
    return 'wide';
  }
}
