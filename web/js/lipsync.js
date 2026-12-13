import { clamp, mix, vowels } from './params.js';

// Undo the analyser's logarithmic scale before comparing band energy.
// A shared gain change then cancels out of the ratios.
const minDb = -95;
const power = Float32Array.from({length:256}, (_,i) =>
  i ? 10 ** (minDb*(1-i/255)/10) : 0);

// Approximate the first two formants. Ignore bass below the first band
// and sibilance above the second. Index order matches the vowel slider.
export function vowel(spectrum, binHz) {
  let close = 0, middle = 0, open = 0, back = 0, central = 0, front = 0;
  for (let i=Math.ceil(210/binHz); i<spectrum.length && i*binHz<3100; i++) {
    const f = i*binHz;
    const energy = power[spectrum[i]];
    if (f < 430) close += energy;
    else if (f < 650) middle += energy;
    else if (f < 920) open += energy;
    else if (f < 1170) back += energy;
    else if (f < 1750) central += energy;
    else front += energy;
  }
  const first = close + middle + open;
  // A higher second resonance distinguishes I/E from U/O even when
  // the lower harmonics carry most of the energy.
  if (front > .035*first && front > .8*(back+central)) {
    return middle+open > .75*close ? 3 : 1;
  }
  if (close > 1.25*(middle+open)) return 2;
  if (middle > open && back >= .7*central) return 4;
  return 0; // A, also the neutral estimate for an empty spectrum
}

export class LipSync {
  level = 0;

  connect(source) {
    this.source = source;
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.minDecibels = minDb;
    this.analyser.maxDecibels = 0;
    this.analyser.smoothingTimeConstant = .35;
    this.source.connect(this.analyser);
    this.wave = new Float32Array(this.analyser.fftSize);
    this.spectrum = new Uint8Array(this.analyser.frequencyBinCount);
    this.reset();
  }
  reset() {
    this.level = this.open = this.form = this.target = this.held = 0;
    this.floor = .005;
    this.weights = null;
  }
  async start(onEnd) {
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.AudioContext) {
      throw new Error('Microphone input needs localhost or HTTPS and a browser with Web Audio.');
    }
    this.stop();
    const context = this.context = new AudioContext();
    try {
      await context.resume();
      if (context !== this.context) return;
      const stream = await navigator.mediaDevices.getUserMedia({audio:{noiseSuppression:true, echoCancellation:true}});
      // The page may have closed while the permission prompt was up.
      if (context !== this.context) return stream.getTracks().forEach(track => track.stop());
      this.stream = stream;
      this.connect(context.createMediaStreamSource(stream));
      stream.getAudioTracks()[0].onended = onEnd;
    } catch (error) {
      if (context !== this.context) return;
      this.stop();
      throw error;
    }
  }
  load(file, onError) {
    if (!globalThis.AudioContext) throw new Error('Audio playback needs Web Audio.');
    this.stop();
    try {
      const context = this.context = new AudioContext();
      const player = this.player = new Audio();
      player.onerror = () => {
        this.stop();
        onError(new Error('Cannot play this file. Try an MP3 or WAV recording.'));
      };
      // Stream long files from a local URL. Only the file is monitored
      // through the speakers. The second output feeds the WebM recorder.
      const output = context.createMediaStreamDestination();
      this.stream = output.stream;
      this.connect(context.createMediaElementSource(player));
      this.analyser.connect(context.destination);
      this.analyser.connect(output);
      player.onpause = player.onseeking = () => this.reset();
      player.src = URL.createObjectURL(file);
    } catch (error) {
      this.stop();
      throw error;
    }
  }
  async play() {
    const {player,context} = this;
    try {
      await Promise.all([context.resume(),player.play()]);
    } catch (error) {
      if (player !== this.player || error.name === 'AbortError') return;
      player.pause();
      throw error;
    }
  }
  stop() {
    if (this.player) {
      const player = this.player;
      player.onerror = player.onpause = player.onseeking = null;
      player.pause();
      if (player.src) URL.revokeObjectURL(player.src);
      player.removeAttribute('src');
      player.load();
      this.player = null;
    }
    this.stream?.getTracks().forEach(track => {
      track.onended = null;
      track.stop();
    });
    this.source?.disconnect();
    this.analyser?.disconnect();
    this.context?.close();
    this.source = this.analyser = this.stream = this.context = null;
    this.reset();
  }
  sample(dt) {
    if (!this.stream) return null;
    if (this.player && (this.player.paused || this.player.ended || this.player.seeking)) {
      this.reset();
      return null;
    }
    this.analyser.getFloatTimeDomainData(this.wave);
    let sum = 0;
    for (const x of this.wave) sum += x*x;
    const rms = Math.sqrt(sum / this.wave.length);
    // Meter the actual input before the speech gate, from -60 to 0 dBFS.
    const meter = clamp(1 + Math.log10(rms)/3);
    this.level = Math.max(meter,this.level*Math.exp(-dt*7));
    if (rms < this.floor*2.5) this.floor = mix(this.floor,rms,1-Math.exp(-dt*1.6));
    const level = Math.max(0,rms - (this.player ? .003 : Math.max(.009,this.floor*1.9)));
    if (level > .003) {
      this.analyser.getByteFrequencyData(this.spectrum);
      const guess = vowel(this.spectrum,this.context.sampleRate/this.analyser.fftSize);
      if (guess !== this.target) this.held = 0;
      this.target = guess;
      this.held += dt;
      // Start a fresh phrase on its own vowel. During sustained speech
      // require a stable estimate before changing drawings.
      if (this.open < .01) {
        this.form = guess;
        this.weights = null;
      } else if (this.held > .045) this.form = guess;
    } else this.held = 0;
    const targetOpen = clamp(Math.sqrt(level*10));
    this.open = mix(this.open,targetOpen,1-Math.exp(-dt/(targetOpen>this.open ? .036 : .098)));
    // Vowels are categories. Sliding from index 4 to 0 would flash E,
    // U and I on the way from O to A. Blend the drawings directly.
    const decay = Math.exp(-dt/.032);
    let remaining = 1;
    const weights = vowels.map((_,i) => {
      const weight = (this.weights?.[i] ?? 0)*decay;
      if (i===this.form || weight < .001) return 0;
      remaining -= weight;
      return weight;
    });
    weights[this.form] = remaining;
    this.weights = weights;
    return { open:this.open < .01 ? 0 : this.open, form:this.form, weights };
  }
}
