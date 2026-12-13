import { mix, smooth } from './params.js';

// All timings are in seconds. Carry the remainder into the next event so
// slow frames don't gradually stretch the pauses or breathing cycles.
export class IdleMotion {
  constructor(random = Math.random) {
    this.random = random;
    this.sway = this.breath = 0;
    this.glanceTime = -2.2 - 2.6*random();
    this.target = null;
    this.release = 0;
    this.shiftTime = -3 - 4*random();
    this.shift = 0;
    this.breathTime = 0;
    this.untilSigh = this.normalBreaths();
    this.cycle = 3.6;
    this.blinkTime = -2 - 4*random();
    this.sinceBlink = 0;
    this.double = false;
    this.turning = false;
  }

  normalBreaths() {
    return 4 + Math.floor(4*this.random());
  }

  breathing(dt) {
    this.breathTime += dt;
    while (this.breathTime >= this.cycle) {
      this.breathTime -= this.cycle;
      if (!this.untilSigh) this.untilSigh = this.normalBreaths();
      else this.untilSigh--;
      this.cycle = this.untilSigh ? 3.3 + .8*this.random() : 5.2;
    }
    const t = this.breathTime;
    // A sigh starts at the same trough, lifts a little farther, then
    // lets the shoulders settle over a longer, uninterrupted exhale.
    const peak = this.untilSigh ? .44*this.cycle : 1.55;
    const fall = this.untilSigh ? peak : 1.85;
    return .05 + (this.untilSigh ? .78 : .95)*smooth(0,peak,t)*(1-smooth(fall,this.cycle,t));
  }

  glance(p, enabled, dt) {
    // Yield to the pointer, manual gaze, expressions and authored tracks.
    // Fade the current sample instead of finishing a saccade under them.
    if (!enabled && !this.target) {
      this.glanceTime = Math.min(this.glanceTime,-1.5);
      return;
    }
    if (!enabled || this.release) this.release += dt;
    else this.glanceTime += dt;
    const t = this.glanceTime;
    if (t < 0) return;
    if (!this.target) {
      this.target = {
        x: (this.random() < .5 ? -1 : 1) * (.32 + .32*this.random()),
        y: .42*this.random() - .16,
        hold: .65 + .7*this.random()
      };
    }
    const { x, y, hold } = this.target;
    const back = t - hold;
    if (back >= .5 || this.release >= .16) {
      this.glanceTime = -2.8 - 3.4*this.random() + Math.max(0,back-.5);
      this.target = null;
      this.release = 0;
      return;
    }
    const weight = 1-smooth(0,.16,this.release);
    // The eyes acquire the target, correct a small overshoot and lead
    // the return. The head catches up on a slower curve in each direction.
    const eyes = weight*(1.09*smooth(0,.085,t)-.09*smooth(.085,.19,t))*(1-smooth(0,.11,back));
    const head = weight*smooth(.075,.46,t)*(1-smooth(.065,.5,back));
    p.eyeBallX += x*eyes;
    p.eyeBallY += y*eyes;
    p.angleX += 5*x*head;
    p.angleY += 4*y*head;
  }

  frame(p, auto, playing, t, dt) {
    const ease = 1 - Math.exp(-dt*5);
    this.sway = mix(this.sway,+auto.idle,ease);
    this.breath = mix(this.breath,+auto.breath,ease);
    p.breath += this.breath*this.breathing(dt);
    this.glance(p,auto.idle && !auto.follow && !playing && !p.eyeBallX && !p.eyeBallY &&
      !p.eyeSmile && !p.wink && p.eyeOpenL > .5 && p.eyeOpenR > .5,dt);

    // Roll the shoulders onto one side, hold, then ease back. A small
    // counter-rotation keeps the head level above the moving torso.
    this.shiftTime += dt;
    if (this.shiftTime >= 0 && !this.shift) {
      this.shift = (this.random() < .5 ? -1 : 1)*(.65 + .35*this.random());
    }
    const s = this.shiftTime;
    const lean = this.shift*smooth(0,1.35,s)*(1-smooth(2.6,4.5,s));
    if (s >= 4.5) {
      this.shiftTime -= 4.5 + 4 + 5*this.random();
      this.shift = 0;
    }
    const idle = this.sway, sleepy = p.sleepy*Math.sin(.91*t);
    p.bodyAngleX += idle*(.92*Math.sin(t) + .38*Math.sin(1.72*t) + .8*lean);
    p.bodyAngleZ += idle*(.38*Math.sin(1.23*t) + .22*Math.sin(.53*t) + .72*lean) + sleepy*2;
    p.angleZ += idle*(.9*Math.sin(1.16*t) - .72*Math.sin(.57*t) - .5*lean) + sleepy*2.7;
    p.angleY += idle*.93*Math.sin(1.83*t) + p.sleepy*4;
  }

  blink(p, enabled, dt) {
    // Watch the combined yaw, including mouse follow and motion tracks.
    // Pull a pending blink forward only on entry into a turn, never on
    // every frame of a head shake or in the middle of a double blink.
    const turning = dt > 0 && Math.abs(p.angleX - (this.yaw ?? p.angleX)) > 7*dt;
    this.yaw = p.angleX;
    const onset = turning && !this.turning;
    if (dt) this.turning = turning;
    if (!enabled) {
      // Don't resume halfway through closing the eyes when re-enabled.
      if (this.blinkTime >= 0 || this.double) {
        this.blinkTime = -2 - 4*this.random();
        this.sinceBlink = 0;
        this.double = false;
      }
      return;
    }
    this.sinceBlink += dt;
    this.blinkTime += dt;
    if (onset && this.sinceBlink >= 2 && this.blinkTime > -2 && this.blinkTime < 0) {
      this.blinkTime = 0;
    }
    const t = this.blinkTime;
    if (t < 0) return;
    if (t >= .22) {
      this.double = !this.double && this.random() < .17;
      this.blinkTime = t - .22 - (this.double ? .105 : 2 + 4*this.random());
      this.sinceBlink = 0;
      return;
    }
    const open = 1 - smooth(0,.076,t)*(1-smooth(.092,.22,t));
    p.eyeOpenL *= open;
    p.eyeOpenR *= open;
  }
}
