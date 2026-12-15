import { Animator, expressionNames } from './motions.js';
import { clamp, defaults } from './params.js';

export const zh = {
  Normal:'自然', Smile:'微笑', Grin:'露齒笑', Wink:'眨單眼', Surprised:'驚訝', Sleepy:'想睡', 'Happy talk':'開心說話',
  Angry:'生氣', Shy:'害羞', Sad:'難過', Troubled:'困擾', Smug:'得意', Sparkle:'閃亮',
  Wave:'揮手', Greet:'問候', Welcome:'歡迎', Peace:'比 YA', Cheer:'加油', Idea:'靈光一閃', Nod:'點頭', 'Tilt head':'歪頭', Bow:'鞠躬',
  'Look around':'環顧', Bounce:'跳躍', 'Shake head':'搖頭',
  'Face & gaze':'臉部與視線', Body:'身體', Physics:'物理',
  'Head rotation':'頭部旋轉', 'Eyes & brows':'眼睛與眉毛', 'Mouth & cheeks':'嘴型與臉頰',
  Torso:'軀幹', Arms:'手臂', 'Hair & fabric':'頭髮與衣物',
  'Face direction':'臉部朝向', Gaze:'視線', Yaw:'左右轉', Pitch:'俯仰', Roll:'側傾',
  'Left eye':'左眼', 'Right eye':'右眼', 'Eye smile':'笑眼', 'Gaze X':'水平視線', 'Gaze Y':'垂直視線',
  'Brow height':'眉高', 'Mouth open':'張嘴', Vowel:'母音', Blush:'腮紅',
  'Body turn':'轉身', 'Body lean':'側傾', Breath:'呼吸', 'Left arm':'左臂', 'Right arm':'右臂',
  'Left elbow':'左肘', 'Right elbow':'右肘', Strength:'強度', Wind:'風力', Stiffness:'硬度'
};

export function label(name) {
  return `${name} <small lang="zh-Hant">${zh[name]}</small>`;
}

export function portraitPoses() {
  // Keep the preview clock, expression fade and idle random sequence independent.
  const preview = new Animator([],() => .5);
  // The thumbnail shows Happy talk's open mouth, not a random syllable.
  preview.chatter = false;
  const auto = { idle:false, blink:false, breath:false, follow:false };
  return expressionNames.map(name => {
    preview.reset();
    preview.select(name);
    return preview.frame(defaults,auto,null,.25);
  });
}

// Use the native range elements as the only path to the manual parameters.
// This also keeps fine adjustments, value formatting and reset in sync.
export function connectPad(button, x, y) {
  const axes = [x,y];
  function sync() {
    for (const [i,input] of axes.entries()) {
      // Keep neutral at the crosshair even when pitch has more room up.
      const value = input.valueAsNumber;
      const ratio = .5+.5*value/(value<0 ? -input.min : +input.max);
      button.style.setProperty(i ? '--y' : '--x',ratio*100+'%');
    }
    button.setAttribute('aria-label',button.title+' · '+axes.map(input => input.getAttribute('aria-valuetext')).join(', '));
  }
  for (const input of axes) input.addEventListener('input',sync);
  sync();
  function set(input, value) {
    const min = +input.min, step = +input.step;
    const steps = Math.round((clamp(value,min,+input.max)-min)/step);
    input.valueAsNumber = +(min + steps*step).toFixed(6);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function fromCenter(input,t) {
    set(input,t*(t<0 ? -input.min : +input.max));
  }
  function move(event) {
    const {left,top,width,height} = button.firstElementChild.getBoundingClientRect();
    if (!width || !height) return;
    fromCenter(x,2*(event.clientX-left)/width-1);
    fromCenter(y,2*(event.clientY-top)/height-1);
  }
  let pointer = null;
  button.onpointerdown = event => {
    if (button.disabled || event.button !== 0 || pointer !== null) return;
    pointer = event.pointerId;
    button.setPointerCapture(pointer);
    move(event);
  };
  button.onpointermove = event => {
    if (!button.disabled && event.pointerId === pointer) move(event);
  };
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = event => {
    if (event.pointerId === pointer) pointer = null;
  };
  function center() {
    for (const input of axes) set(input,defaults[input.id]);
  }
  button.ondblclick = center;
  button.onclick = event => { if (!event.detail) center(); }; // Keyboard or assistive click
  button.onkeydown = event => {
    if (event.key === 'Home') center();
    else {
      const dir = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1}[event.key];
      if (!dir) return;
      const input = event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? x : y;
      set(input,input.valueAsNumber + dir*input.step*(event.shiftKey ? 10 : 1));
    }
    event.preventDefault();
  };
}
