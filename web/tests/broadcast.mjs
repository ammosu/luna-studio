import assert from 'node:assert/strict';
import { urlOptions, hotkeys, backdrops } from '../js/broadcast.js';
import { expressionNames, motionNames } from '../js/motions.js';

// URL options.
assert.deepEqual(urlOptions(''), {obs:false,bg:null,camera:false,mic:false,arms:null,zoom:null});
assert.deepEqual(urlOptions('?obs'), {obs:true,bg:'transparent',camera:false,mic:false,arms:null,zoom:null});
assert.equal(urlOptions('?obs&bg=green').bg, 'green');
assert.equal(urlOptions('?obs&bg=nope').bg, 'transparent', 'an unknown backdrop falls back');
assert.equal(urlOptions('?bg=observatory').bg, 'observatory', 'bg works outside the OBS view');
assert.equal(urlOptions('?obs=0').obs, false);
assert.equal(urlOptions('?obs=0').bg, null);
assert.equal(urlOptions('?camera&mic=1').camera, true);
assert.equal(urlOptions('?camera&mic=1').mic, true);
assert.equal(urlOptions('?arms=0').arms, false);
assert.equal(urlOptions('?arms').arms, true);
assert.equal(urlOptions('?zoom=1.6').zoom, 1.5, 'zoom snaps to the button steps');
assert.equal(urlOptions('?zoom=9').zoom, null);
assert.equal(urlOptions('?zoom=abc').zoom, null);
assert.equal(urlOptions('?obs&bg=room').bg, 'room');
assert.deepEqual(backdrops.slice(0,3), ['transparent','green','sky'], 'B starts with the keying backdrops');
const {backdropFiles} = await import('../js/ui.js');
assert.deepEqual(backdrops.slice(3), Object.keys(backdropFiles), 'every painted backdrop is on B');

// Hotkeys: every preset has a key, and nothing fires while typing.
assert.ok(expressionNames.length <= 13 && motionNames.length <= 12, 'add keys before adding presets');
const calls = [];
const handle = hotkeys({
  expression: i => (calls.push(['expression',i]), true),
  motion: i => (calls.push(['motion',i]), true),
  press: selector => (calls.push(['press',selector]), true),
  view: () => calls.push(['view']),
  help: () => calls.push(['help']),
  backdrop: () => calls.push(['backdrop'])
});
const key = (code, extra = {}) => {
  let prevented = false;
  const handled = handle({code, target:null, preventDefault:() => { prevented = true; }, ...extra});
  return {handled, prevented};
};
calls.length = 0;
assert.deepEqual(key('Backquote'), {handled:true,prevented:true});
key('Digit1'); key('Digit0'); key('Equal');
key('KeyQ'); key('BracketRight');
key('KeyV'); key('KeyB'); key('Slash');
key('KeyC'); key('KeyH');
assert.deepEqual(calls, [
  ['expression',0],['expression',1],['expression',10],['expression',12],
  ['motion',0],['motion',11],['view'],['backdrop'],['help'],
  ['press','#camera'],['press','#trackArms']
]);
calls.length = 0;
assert.deepEqual(key('KeyQ',{ctrlKey:true}), {handled:false,prevented:false}, 'browser shortcuts pass through');
assert.equal(key('KeyQ',{repeat:true}).handled, false, 'holding a key plays one motion');
assert.equal(key('KeyQ',{shiftKey:true}).handled, true, 'Shift does not change the key');
assert.equal(key('Digit1',{target:{closest:() => ({})}}).handled, false, 'typing in a field is ignored');
assert.equal(key('KeyK').handled, false);
assert.equal(key('Space').handled, false, 'Space still presses the focused button');
assert.deepEqual(calls, [['motion',0]]);
// A disabled preset (during a replay) is not handled, so the key does its default.
const off = hotkeys({expression:() => false, motion:() => false, press:() => false,
  view() {}, help() {}, backdrop() {}});
let prevented = false;
off({code:'Digit1', target:null, preventDefault:() => { prevented = true; }});
assert.equal(prevented, false);

console.log('broadcast tests passed');
