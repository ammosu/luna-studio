import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { LipSync, vowel } from '../js/lipsync.js';
import { vowels } from '../js/params.js';

// Synthetic pairs of resonances, in slider order. Add a louder fundamental
// and a high hiss which should not decide the vowel.
const peaks = [[760,1270],[310,2400],[350,970],[520,2090],[510,1010]];
function spectrum(index, binHz, gain) {
  const data = new Uint8Array(1024);
  const [first,second] = peaks[index];
  for (const [hz,height] of [[115,16],[first,0],[second,-24],[3800,8]]) {
    const center = Math.round(hz/binHz);
    for (let dx=-2;dx<=2;dx++) data[center+dx] = gain+height-12*dx*dx;
  }
  return data;
}
for (const rate of [32000,44100,48000,96000]) {
  for (const gain of [110,165,220]) for (const i of peaks.keys()) {
    const hz = rate/2048;
    assert.equal(vowel(spectrum(i,hz,gain),hz),i,[rate,gain,vowels[i]].join(' '));
  }
}
assert.equal(vowel(new Uint8Array(1024),25),0);

// Exercise real file URL ownership and the Web Audio routing without a
// sound device. A microphone must never be monitored through the speakers.
function stream() {
  const track = {stop() { this.stopped = true; }};
  return {track, getTracks:()=>[track], getAudioTracks:()=>[track]};
}
class Node {
  outputs = [];
  connect(node) { this.outputs.push(node); }
  disconnect() { this.outputs = []; }
}
class Context {
  sampleRate = 48000;
  destination = new Node();
  resume() { this.running = true; }
  close() { this.closed = true; }
  createAnalyser() {
    return Object.assign(new Node(),{
      frequencyBinCount:1024,
      getFloatTimeDomainData(data) { data.fill(this.rms ?? .1); },
      getByteFrequencyData(data) { data.set(spectrum(4,48000/2048,200)); }
    });
  }
  createMediaStreamDestination() { return {stream:stream()}; }
  createMediaElementSource(player) { return Object.assign(new Node(),{player}); }
  createMediaStreamSource(input) { return Object.assign(new Node(),{input}); }
}
class Player {
  paused = true;
  play() { this.paused = this.ended = false; }
  pause() { this.paused = true; this.onpause?.(); }
  removeAttribute(name) { delete this[name]; }
  load() {}
}

const audio = new LipSync();
const file = new Blob(['local'],{type:'audio/wav'});
const microphone = stream();
const old = [globalThis.AudioContext, globalThis.Audio, navigator.mediaDevices];
try {
  globalThis.AudioContext = Context;
  globalThis.Audio = Player;
  navigator.mediaDevices = {getUserMedia:async () => microphone};
  audio.load(file,assert.fail);
  const {player,context,analyser,source,stream:output} = audio;
  const url = player.src;
  assert.ok(resolveObjectURL(url));
  assert.equal(source.player,player);
  assert.deepEqual(source.outputs,[analyser]);
  assert.equal(analyser.outputs[0],context.destination);
  assert.equal(analyser.outputs[1].stream,output);
  assert.equal(audio.sample(.02),null);
  await audio.play();
  assert.ok(context.running);
  for (let i=0;i<30;i++) audio.sample(.02);
  assert.equal(audio.form,4);
  assert.ok(audio.open>.95 && Math.abs(audio.level-2/3)<.001);
  analyser.rms = 0;
  for (let i=0;i<30;i++) audio.sample(.02);
  assert.equal(audio.sample(.02).open,0);
  assert.ok(audio.level<.01);
  analyser.rms = .07;
  for (const state of ['seeking','ended','paused']) {
    assert.ok(audio.sample(.02).open>0);
    player[state] = true;
    assert.equal(audio.sample(.02),null);
    assert.equal(audio.level,0);
    player[state] = false;
  }
  await audio.start(assert.fail);
  assert.equal(resolveObjectURL(url),undefined);
  assert.ok(player.paused && context.closed && output.track.stopped);
  assert.equal(analyser.outputs.length,0);
  assert.equal(audio.source.input,microphone);
  assert.equal(audio.analyser.outputs.length,0);
  assert.ok(audio.sample(.02).open>0);
  let failure;
  audio.load(file,e => { failure = e; });
  assert.ok(microphone.track.stopped);
  const broken = audio.player.src;
  audio.player.onerror();
  assert.match(failure.message,/Cannot play/);
  assert.equal(resolveObjectURL(broken),undefined);
  assert.equal(audio.sample(.02),null);

  // Permission can arrive after navigation or a source change.
  const late = stream();
  let allow;
  navigator.mediaDevices.getUserMedia = () => new Promise(resolve => { allow = resolve; });
  const pending = audio.start(assert.fail);
  await Promise.resolve();
  audio.load(file,assert.fail);
  allow(late);
  await pending;
  assert.ok(late.track.stopped && audio.player);
  audio.stop();
  assert.equal(audio.level,0);
} finally {
  audio.stop();
  [globalThis.AudioContext,globalThis.Audio,navigator.mediaDevices] = old;
}
console.log('Passed 60 vowel spectra, meter, playback, audio routing, errors and source cleanup.');
