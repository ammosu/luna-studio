import { clamp, mix, smooth, panels, vowels, defaults } from './params.js';
import { motionNames, expressionNames } from './motions.js';
import { icon } from './icons.js';
import { download, record } from './record.js';
import { connectPad, label, portraitPoses, zh } from './controls.js';
import { Camera } from './camera.js';
import { stageView } from './renderer.js';
import { broadcast, urlOptions } from './broadcast.js';
import { layout } from './layout.js';
import { frames, cropper, placeGuide, supersample } from './framing.js';

const $ = selector => document.querySelector(selector);
const pressed = (el, state) => el.setAttribute('aria-pressed', String(state));

function sliders(base) {
  const tablist = $('nav'), panel = $('#sliders');
  const tabs = Object.keys(panels);
  let current;
  function select(tab) {
    current = tab;
    for (const button of tablist.children) {
      const selected = button.dataset.tab === tab;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected) panel.setAttribute('aria-labelledby',button.id);
    }
    panel.replaceChildren();
    panel.scrollTop = 0;
    for (const [name, fields] of Object.entries(panels[tab])) {
      const section = document.createElement('section');
      section.innerHTML = `<h3>${label(name)}</h3>`;
      for (const [key,title,min,max,value,step,unit] of fields) {
        const row = document.createElement('div');
        row.className = 'control';
        row.title = key === 'mouthForm' ? 'A · I · U · E · O' : key;
        row.innerHTML = `<label for="${key}">${label(title)}</label>
          <input type="range" id="${key}" min="${min}" max="${max}" step="${step}" value="${base[key]}">
          <output for="${key}"></output>`;
        const input = row.querySelector('input');
        const output = row.querySelector('output');
        function update() {
          const v = base[key] = input.valueAsNumber;
          const percent = x => (x-min)/(max-min)*100 + '%';
          input.style.setProperty('--start',percent(Math.min(0,v)));
          input.style.setProperty('--end',percent(Math.max(0,v)));
          let display = v.toFixed(unit ? 1 : 2) + unit;
          if (key === 'mouthForm') display = vowels[Math.round(v)] + ' ' + v.toFixed(2);
          output.value = display;
          input.setAttribute('aria-valuetext',display);
        }
        input.oninput = update;
        input.ondblclick = () => { input.value = value; input.dispatchEvent(new Event('input')); };
        update();
        section.append(row);
      }
      panel.append(section);
    }
    if (tab === 'Face & gaze') {
      const pads = document.createElement('div');
      pads.className = 'pads';
      for (const [name,x,y] of [['Face direction','angleX','angleY'],['Gaze','eyeBallX','eyeBallY']]) {
        const group = document.createElement('div');
        group.innerHTML = `<h3>${label(name)}</h3>
          <button class="pad" aria-controls="${x} ${y}"><span aria-hidden="true"></span></button>`;
        const button = group.querySelector('button');
        button.title = `${name} · ${zh[name]} — Drag or use arrow keys, Home to center · 拖曳或按方向鍵，Home 置中`;
        connectPad(button,$('#'+x),$('#'+y));
        pads.append(group);
      }
      panel.prepend(pads);
    }
  }
  tabs.forEach((tab,i) => {
    const button = document.createElement('button');
    button.id = 'tab'+i;
    button.setAttribute('role','tab');
    button.setAttribute('aria-controls','sliders');
    button.dataset.tab = tab;
    button.innerHTML = label(tab);
    button.onclick = () => select(tab);
    button.onkeydown = e => {
      if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
      const next = tablist.children[(i + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length];
      next.focus();
      next.click();
    };
    tablist.append(button);
  });
  select(tabs[0]);
  return () => select(current);
}

export function viewport(renderer, animator, director) {
  const canvas = renderer.canvas;
  const [w,h] = renderer.rig.canvas;
  const portraitHeight = renderer.rig.portrait[1];
  const {legs} = renderer.rig.byName;
  const limitY = y => clamp(y,portraitHeight/(2*renderer.zoom)-h,690);
  let drag = null, focus = null;
  function dragFocus(y,scale) {
    const center = portraitHeight/(2*renderer.zoom)-y;
    const span = canvas.clientHeight/scale;
    // ART-14 has 20 transparent rows below the sole. At 400% they can
    // take up 3% of the stage, so test the painted edge in source pixels.
    const feetInView = y < 0 && h-20-center <= .5*span+1e-6;
    const edge = feetInView || center >= h/2 ? h : 0;
    // Move the pivot from the inspected area to the approaching edge.
    const pivot = mix(edge,center,smooth(.52,.65,Math.abs(center-edge)/span));
    return {y:pivot, offset:(pivot+y)*renderer.zoom, zoom:renderer.zoom, feetInView};
  }
  function focusedPan() {
    // viewCenterY holds the crown fixed. Preserve zoom * (sourceY + panY)
    // from the drag, so a round trip restores the exact chosen framing.
    const x = renderer.pan[0];
    let y = focus.offset/renderer.zoom-focus.y;
    if (focus.feetInView && renderer.zoom > focus.zoom) {
      // The lower-right toolbar is outside the recorded canvas. Leave
      // room for it when the shoe crop reaches its screen columns.
      const stage = canvas.getBoundingClientRect();
      const tools = $('.zoom').getBoundingClientRect();
      const view = stageView(renderer.rig,stage.width,stage.height,renderer.zoom,null,renderer.handHold);
      const right = stage.left+stage.width/2+(legs.x+legs.w-view.x+x)*view.s;
      if (right > tools.left) {
        const floor = tools.top-stage.top-stage.height/2;
        y = Math.min(y,view.y+floor/view.s-h);
      }
    }
    return [x,limitY(y)];
  }
  function zoom(level) {
    renderer.zoom = clamp(Math.round(level*100)/100, .5, 4);
    if (renderer.zoom <= 1) {
      drag = null;
      focus = null;
      renderer.pan = [0,0];
      // Stepping back to fit should dismiss a held close-up just like Reset view.
      if (renderer.zoom === 1) director.reset(animator.expression);
    } else if (focus) renderer.pan = focusedPan();
    $('#zoom').textContent = Math.round(renderer.zoom*100) + '%';
    $('#out').disabled = renderer.zoom <= .5;
    $('#in').disabled = renderer.zoom >= 4;
    canvas.classList.toggle('zoomed',renderer.zoom > 1);
  }
  // A pinch can stop between button stops. Always land on 100% when
  // stepping back across the reset view in either direction.
  const stepOut = () => zoom((Math.ceil(renderer.zoom*4)-1)/4);
  const stepIn = () => zoom((Math.floor(renderer.zoom*4)+1)/4);
  $('#out').onclick = stepOut;
  $('#in').onclick = stepIn;
  const fit = () => zoom(1);
  $('#zoom').onclick = fit;
  let wheel = 0, lastWheel = 0;
  canvas.onwheel = e => {
    if (!e.deltaY) return;
    e.preventDefault();
    if (e.ctrlKey) {
      // Trackpad pinch is delivered as a stream of small Ctrl+wheel events.
      zoom(renderer.zoom*Math.exp(-e.deltaY/100));
      return;
    }
    if (e.timeStamp-lastWheel>180 || wheel*e.deltaY<0) wheel = 0;
    lastWheel = e.timeStamp;
    wheel += e.deltaY*(e.deltaMode === 1 ? 30 : e.deltaMode === 2 ? canvas.clientHeight : 1);
    if (Math.abs(wheel)>=60) {
      if (wheel>0) stepOut();
      else stepIn();
      wheel = 0;
    }
  };
  const touches = new Map();
  let pinch = null;
  function distance() {
    const [a,b] = touches.values();
    return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  }
  canvas.onpointerdown = e => {
    if (e.button !== 0) return;
    if (e.pointerType === 'touch') {
      if (touches.size >= 2) return;
      touches.set(e.pointerId,e);
      canvas.setPointerCapture(e.pointerId);
      if (touches.size === 2) {
        drag = null;
        pinch = {span:Math.max(1,distance()), zoom:renderer.zoom};
      } else if (renderer.zoom > 1) drag = e;
      return;
    }
    if (renderer.zoom <= 1 || drag || touches.size) return;
    canvas.setPointerCapture(e.pointerId);
    drag = e;
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = e => {
    if (touches.delete(e.pointerId) && pinch) {
      pinch = null;
      if (renderer.zoom > 1) drag = touches.values().next().value;
    }
    if (drag?.pointerId === e.pointerId) drag = null;
  };
  canvas.onpointermove = e => {
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId,e);
      if (pinch) {
        zoom(pinch.zoom*distance()/pinch.span);
        return;
      }
    }
    if (drag) {
      if (e.pointerId !== drag.pointerId) return;
      const [x,y] = renderer.pan;
      const scale = renderer.cssScale;
      // Client coordinates and cssScale use the same units on touch and high-DPI screens.
      const nextY = limitY(y+(e.clientY-drag.clientY)/scale);
      renderer.pan = [clamp(x+(e.clientX-drag.clientX)/scale,-w/2,w/2),nextY];
      drag = e;
      if (legs && nextY !== y) focus = dragFocus(nextY,scale);
      return;
    }
    const rect = canvas.getBoundingClientRect();
    animator.pointer = [2*(e.clientX - rect.left)/rect.width-1, 2*(e.clientY-rect.top)/rect.height-1];
  };
  canvas.onpointerleave = () => { animator.pointer = [0,0]; };
  function expand(on) {
    document.body.classList.toggle('expanded',on);
    const expandButton = $('#expand');
    pressed(expandButton,on);
    expandButton.innerHTML = icon(on ? 'collapse' : 'expand');
    expandButton.ariaLabel = expandButton.title = on ? 'Exit expanded stage · 收合舞台' : 'Expand stage · 展開舞台';
    for (const el of document.querySelectorAll('header,aside,.bar,.presets')) el.inert = on;
  }
  $('#expand').onclick = () => expand(!document.body.classList.contains('expanded'));
  document.addEventListener('keydown',e => { if (e.key === 'Escape') expand(false); });
  return {fit,zoom};
}

function clock(seconds) {
  return Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0');
}

let timeout;
function error(e) {
  $('#notice').textContent = e.message || String(e);
  $('#notice').hidden = false;
  clearTimeout(timeout);
  timeout = setTimeout(() => { $('#notice').hidden = true; },6000);
}

export function motionControls(timeline) {
  const capture = $('#capture'), replay = $('#replay'), time = $('#motionTime');
  const save = $('#exportMotion'), load = $('#importMotion'), file = $('#motionFile');
  const status = $('#status');
  let loading = false, lastMode, wasLoading;
  function sync() {
    const {mode,duration,position} = timeline;
    const ms = mode === 'live' ? duration : position;
    const display = clock(ms/1000)+'.'+(Math.floor(ms/100)%10);
    if (time.textContent !== display) time.textContent = display;
    if (lastMode === mode && wasLoading === loading) return;
    if (timeline.full && lastMode === 'record') error('Recording limit reached. Export this motion to keep it.');
    lastMode = mode;
    wasLoading = loading;
    const recording = mode === 'record', playing = mode === 'replay';
    capture.disabled = loading || playing;
    pressed(capture,recording);
    capture.lastElementChild.innerHTML = recording ? 'Stop motion<small lang="zh-Hant">停止錄製</small>' : 'Record motion<small lang="zh-Hant">錄製動作</small>';
    replay.disabled = loading || recording || !duration;
    replay.innerHTML = playing ? icon('stop')+'<span>Stop<small lang="zh-Hant">停止</small></span>' :
      icon('play')+'<span>Replay<small lang="zh-Hant">重播</small></span>';
    save.disabled = loading || recording || !duration;
    load.disabled = file.disabled = loading || mode !== 'live';
    status.dataset.mode = mode;
    status.lastElementChild.textContent = playing ? 'Replay · 重播' : recording ? 'Recording motion · 錄製中' : 'Live · 即時';
    for (const el of document.querySelectorAll('[data-auto], .presets button, #inspector nav button, #sliders button, #sliders input')) {
      el.disabled = playing;
    }
  }
  capture.onclick = () => {
    if (timeline.mode === 'record') {
      if (!timeline.stop()) error('Motion too short. Record for at least two frames.');
    } else timeline.record();
    sync();
  };
  replay.onclick = () => {
    if (timeline.mode === 'replay') timeline.stop();
    else timeline.replay();
    sync();
  };
  save.onclick = () => download(new Blob([timeline.exportJSON()],{type:'application/json'}),'json');
  load.onclick = () => file.click();
  file.onchange = async () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected || file.disabled) return;
    loading = true;
    sync();
    try { await timeline.importFile(selected); }
    catch (e) { error(e); }
    finally {
      loading = false;
      sync();
    }
  };
  sync();
  $('#timeline').inert = false;
  return sync;
}

export function cameraControls() {
  const button = $('#camera'), panel = $('#cameraPanel'), status = $('#cameraStatus');
  const neutral = $('#neutral'), off = $('#cameraOff');
  const labels = {
    starting:'Starting · 啟動中', searching:'Find face · 尋找臉部', tracking:'Tracking · 追蹤中'
  };
  let feedback;
  const camera = new Camera($('#preview'),state => {
    clearTimeout(feedback);
    pressed(button,state !== 'off');
    panel.hidden = state === 'off';
    status.textContent = labels[state] || '';
    status.dataset.state = state;
    $('#cameraCard').dataset.state = state;
    neutral.disabled = state !== 'tracking';
  },error);
  button.onclick = () => camera.session ? camera.stop() : camera.start();
  off.onclick = () => {
    camera.stop();
    if (!document.body.classList.contains('expanded')) button.focus();
  };
  neutral.onclick = () => {
    camera.calibrate();
    status.textContent = 'Calibrated · 已校正';
    clearTimeout(feedback);
    feedback = setTimeout(() => { status.textContent = labels.tracking; },1000);
  };
  const arms = $('#trackArms');
  arms.onclick = () => {
    camera.arms = !camera.arms;
    pressed(arms,camera.arms);
  };
  window.addEventListener('pagehide',() => camera.stop());
  return camera;
}

function media(renderer, audio) {
  const canvas = renderer.canvas;
  const micButton = $('#mic'), recordButton = $('#record');
  const choose = $('#chooseAudio'), input = $('#audioFile'), remove = $('#removeAudio');
  const player = $('#player'), play = $('#play'), seek = $('#seek'), elapsed = $('#elapsed');
  const meter = $('#level'), filename = $('#filename');
  let stopRecording, timer, crop = null;
  // Video frame: shown as a guide in Record mode, applied to the WebM.
  const stage = $('.stage'), guide = $('#frameGuide');
  let frame = 'stage';
  try { if (localStorage.getItem('luna.frame') in frames) frame = localStorage.getItem('luna.frame'); } catch {}
  const frameButtons = [...document.querySelectorAll('#frame [data-frame]')];
  const showGuide = () => {
    const aspect = document.documentElement.dataset.mode === 'record' ? frames[frame] : null;
    // Luna is framed inside the guide, so the stage shows what gets recorded.
    renderer.frameAspect = aspect;
    placeGuide(guide, stage, aspect);
    guide.lastElementChild.textContent = frame;
  };
  const chooseFrame = value => {
    frame = value;
    for (const b of frameButtons) b.setAttribute('aria-checked', String(b.dataset.frame === frame));
    try { localStorage.setItem('luna.frame', frame); } catch {}
    showGuide();
  };
  frameButtons.forEach(b => {
    b.onclick = () => { if (!stopRecording) chooseFrame(b.dataset.frame); };
  });
  chooseFrame(frame);
  new ResizeObserver(showGuide).observe(stage);
  new MutationObserver(showGuide).observe(document.documentElement, {attributeFilter:['data-mode']});
  function sources(pending = false) {
    const locked = pending || !!stopRecording;
    micButton.disabled = choose.disabled = input.disabled = remove.disabled = locked;
    recordButton.disabled = pending;
    pressed(micButton,!!audio.stream && !audio.player);
    player.hidden = !audio.player;
    meter.hidden = !audio.stream;
    if (!audio.player) filename.textContent = filename.title = '';
  }
  function disconnect(e) {
    stopRecording?.();
    audio.stop();
    sources();
    if (e) error(e);
  }
  micButton.onclick = async () => {
    if (audio.stream && !audio.player) return disconnect();
    try {
      const pending = audio.start(() => disconnect());
      sources(true);
      await pending;
    } catch (e) { error(e); }
    finally { sources(); }
  };
  choose.onclick = () => input.click();
  input.onchange = () => {
    const file = input.files[0];
    input.value = '';
    if (!file || input.disabled) return;
    try {
      audio.load(file,disconnect);
      filename.textContent = filename.title = file.name;
      sources();
      play.focus();
    } catch (e) { disconnect(e); }
  };
  remove.onclick = () => { disconnect(); choose.focus(); };
  play.onclick = () => {
    if (audio.player.paused) audio.play().catch(error);
    else audio.player.pause();
  };
  seek.oninput = () => {
    audio.player.currentTime = seek.valueAsNumber;
  };
  const label = recordButton.lastElementChild;
  function finish() {
    clearInterval(timer);
    label.innerHTML = 'Record WebM<small lang="zh-Hant">錄影</small>';
    stopRecording = null;
    crop = null;
    renderer.supersample = 1;
    for (const b of frameButtons) b.disabled = false;
    sources();
    pressed(recordButton,false);
  }
  recordButton.onclick = () => {
    if (stopRecording) {
      recordButton.disabled = true;
      stopRecording();
      return;
    }
    try {
      const aspect = document.documentElement.dataset.mode === 'record' ? frames[frame] : null;
      renderer.supersample = supersample(canvas.clientWidth, canvas.clientHeight, devicePixelRatio || 1, aspect);
      crop = aspect ? cropper(canvas, aspect) : null;
      stopRecording = record(crop ? crop.canvas : canvas,audio.stream,finish,error);
      for (const b of frameButtons) b.disabled = true;
      sources();
      pressed(recordButton,true);
      const start = Date.now();
      const tick = () => {
        label.innerHTML = 'Stop ' + clock((Date.now()-start)/1000) + '<small lang="zh-Hant">停止錄影</small>';
      };
      tick();
      timer = setInterval(tick,500);
    } catch (e) { error(e); }
  };
  window.addEventListener('pagehide',() => disconnect());
  let lastDb, lastAction, lastTime, lastDuration;
  return () => {
    crop?.copy();
    if (!audio.stream) return;
    const db = Math.round(audio.level*60)-60;
    if (db !== lastDb) {
      meter.setAttribute('aria-valuenow',db);
      meter.style.setProperty('--level',(db+60)/60*100+'%');
      lastDb = db;
    }
    if (!audio.player) return;
    const {paused,currentTime,duration} = audio.player;
    const action = paused ? 'Play' : 'Pause';
    if (action !== lastAction) {
      play.innerHTML = icon(action.toLowerCase());
      lastAction = action;
      play.ariaLabel = play.title = paused ? 'Play · 播放' : 'Pause · 暫停';
    }
    const durationChanged = !Object.is(lastDuration,duration);
    if (lastTime===currentTime && !durationChanged) return;
    lastTime = currentTime;
    lastDuration = duration;
    const ready = Number.isFinite(duration) && duration > 0;
    const time = clock(currentTime)+' / '+(ready ? clock(duration) : '–:––');
    if (elapsed.textContent !== time) {
      elapsed.textContent = time;
      seek.setAttribute('aria-valuetext',time);
    }
    if (durationChanged) {
      seek.disabled = !ready;
      seek.max = ready ? duration : 1;
    }
    seek.valueAsNumber = currentTime;
    seek.style.setProperty('--end',ready ? currentTime/duration*100+'%' : '0%');
  };
}

export function studio(renderer, animator, springs, audio, timeline, director) {
  const base = {...defaults};
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const initial = { blink:animate, breath:animate, idle:animate, follow:false, cinema:animate, effects:true };
  const auto = { ...initial };
  const ui = { base, auto, debug:false };
  for (const el of document.querySelectorAll('[data-icon]')) {
    el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon));
  }
  const refresh = sliders(base);
  const {fit:resetView,zoom} = viewport(renderer, animator, director);
  ui.zoom = zoom;
  ui.camera = cameraControls();
  const syncAudio = media(renderer,audio);
  for (const button of document.querySelectorAll('[data-auto]')) {
    const key = button.dataset.auto;
    pressed(button,auto[key]);
    button.onclick = () => {
      auto[key] = !auto[key];
      pressed(button,auto[key]);
    };
  }
  function presets(selector,names,action,faces) {
    const buttons = names.map((name,i) => {
      const button = document.createElement('button');
      // snap.py reads the English textContent as a stable preset/file name.
      button.setAttribute('aria-label',name+' · '+zh[name]);
      button.innerHTML = `<span class="preset-name">${name}<small lang="zh-Hant" data-zh="${zh[name]}"></small></span>`;
      if (faces) {
        const portrait = document.createElement('span');
        portrait.className = 'portrait';
        portrait.append(faces[i]);
        if (name === 'Happy talk') portrait.insertAdjacentHTML('beforeend',icon('voice'));
        button.prepend(portrait);
      } else button.insertAdjacentHTML('afterbegin',icon(name));
      button.onclick = () => action(name);
      $(selector).append(button);
      return button;
    });
    let last;
    return active => {
      if (active === last) return;
      buttons.forEach((button,i) => pressed(button,active === names[i]));
      last = active;
    };
  }
  const expressions = presets('#expressions',expressionNames,name => animator.select(name),renderer.portraits(portraitPoses()));
  const motions = presets('#motions',motionNames,name => animator.play(name));
  // Auto show: an unattended performance. A motion every few seconds and
  // an occasional change of expression that returns to Normal on its own.
  const show = { on:false, timer:0, face:0 };
  const pick = list => list[Math.floor(Math.random()*list.length)];
  const showStep = () => {
    if (!show.on) return;
    if (timeline.mode !== 'replay' && !animator.motion) {
      let name = pick(motionNames);
      if (name === show.last) name = pick(motionNames);
      show.last = name;
      animator.play(name);
      clearTimeout(show.face);
      // Greet, Welcome and Peace bring their own smile.
      if (!['Greet','Welcome','Peace','Cheer'].includes(name) && Math.random() < .45) {
        animator.select(pick(expressionNames.filter(e => e !== 'Normal' && e !== 'Happy talk')));
        show.face = setTimeout(() => show.on && animator.select('Normal'),2600+1800*Math.random());
      }
    }
    show.timer = setTimeout(showStep,3400+2600*Math.random());
  };
  $('#autoShow').onclick = () => {
    show.on = !show.on;
    pressed($('#autoShow'),show.on);
    clearTimeout(show.timer);
    clearTimeout(show.face);
    if (show.on) show.timer = setTimeout(showStep,400);
    else animator.select('Normal');
  };
  const syncMotion = motionControls(timeline);
  ui.backdrop = backdropControls(renderer);
  ui.sync = () => {
    expressions(animator.expression);
    motions(animator.motion);
    syncAudio();
    syncMotion();
  };
  $('#debug').onclick = () => { ui.debug = !ui.debug; pressed($('#debug'),ui.debug); };
  // Mannequin: off, over the drawing, alone.
  const mannequin = mode => {
    renderer.mannequin = mode;
    const button = $('#mannequin');
    pressed(button,mode>0);
    button.title = ['Mannequin: off · 白模：關','Mannequin over the drawing · 白模：疊加','Mannequin alone · 白模：單獨'][mode];
  };
  $('#mannequin').onclick = () => mannequin(((renderer.mannequin || 0)+1)%3);
  mannequin(urlOptions().mannequin);
  $('#reset').onclick = () => {
    ui.camera.stop();
    if (timeline.mode === 'replay') timeline.stop();
    Object.assign(base,defaults);
    Object.assign(auto,initial);
    for (const button of document.querySelectorAll('[data-auto]')) pressed(button,auto[button.dataset.auto]);
    if (ui.debug) $('#debug').click();
    mannequin(0);
    animator.reset();
    springs.reset();
    resetView();
    refresh();
  };
  layout();
  broadcast(ui);
  return ui;
}

// Background menu. Painted scenes load on first use; the choice of a built-in
// background is remembered, an uploaded picture only for this visit.
export const backdropFiles = {
  library: 'assets/bg_library.jpg', observatory: 'assets/bg_observatory.jpg', garden: 'assets/bg_garden.jpg',
  room: 'assets/bg_room.jpg', rooftop: 'assets/bg_rooftop.jpg'
};
function backdropControls(renderer) {
  const select = $('#backdrop'), file = $('#backdropFile');
  let current = 'sky', custom = null;
  const load = src => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not load the background image.'));
    image.src = src;
  });
  // remember: false for URL options and the OBS view, which are per visit.
  async function choose(kind, remember = !document.documentElement.classList.contains('obs')) {
    try {
      if (kind === 'custom') {
        if (!custom) return file.click();
        renderer.setBackdrop('custom', custom);
      } else {
        renderer.setBackdrop(kind, backdropFiles[kind] ? await load(backdropFiles[kind]) : null);
        if (remember) try { localStorage.setItem('luna.backdrop', kind); } catch {}
      }
      current = kind;
      $('.stage').dataset.backdrop = kind;
    } catch (e) {
      console.error(e);
    }
    select.value = current;
  }
  select.onchange = () => {
    // Picking Upload again replaces the uploaded picture.
    if (select.value === 'custom') { select.value = current; file.click(); }
    else choose(select.value);
  };
  file.onchange = async () => {
    const picked = file.files[0];
    file.value = '';
    if (!picked) return;
    const url = URL.createObjectURL(picked);
    try {
      custom = await load(url);
      choose('custom');
    } catch (e) { console.error(e); }
    finally { URL.revokeObjectURL(url); }
  };
  let saved = 'sky';
  try { saved = localStorage.getItem('luna.backdrop') || 'sky'; } catch {}
  // A bg= URL option wins over the remembered choice without replacing it.
  const requested = urlOptions().bg;
  if (requested) choose(requested,false);
  else if (saved !== 'sky' && saved in backdropFiles || saved === 'green' || saved === 'transparent') choose(saved);
  return { choose, current: () => current };
}
