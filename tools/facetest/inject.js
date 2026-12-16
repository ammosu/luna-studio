// Feeds a video file to the app as its webcam, logs tracking and records
// a side-by-side composite (mirrored source | avatar stage).
(() => {
  const ft = window.__ft = { raw: [], out: [], ready: false };
  navigator.mediaDevices.getUserMedia = async () => {
    const v = ft.src = document.createElement('video');
    v.src = '/facetest/source.webm'; v.muted = true; v.playsInline = true;
    await v.play();
    return v.captureStream();
  };
  addEventListener('load', async () => {
    const [{ Camera }, { FaceFilter }, { ArmFilter }] = await Promise.all([import('/js/camera.js'), import('/js/tracking.js'), import('/js/arm-tracking.js')]);
    ft.arms = []; ft.view = [];
    const { Renderer, stageView } = await import('/js/renderer.js');
    const draw = Renderer.prototype.draw;
    Renderer.prototype.draw = function (...args) {
      const r = draw.apply(this, args);
      if (ft.t0 !== undefined) {
        const v = stageView(this.rig, this.canvas.width, this.canvas.height, this.zoom, this.shot, this.handHold);
        ft.view.push({ t: ft.src.currentTime, x: v.x, y: v.y, s: v.s });
      }
      return r;
    };
    const acceptArms = ArmFilter.prototype.accept;
    ArmFilter.prototype.accept = function (arms, now) {
      if (ft.t0 !== undefined) ft.arms.push({ t: ft.src.currentTime, now, arms });
      return acceptArms.call(this, arms, now);
    };
    const accept = FaceFilter.prototype.accept;
    FaceFilter.prototype.accept = function (face, now) {
      if (ft.t0 !== undefined) ft.raw.push({ t: ft.src.currentTime, now, face });
      return accept.call(this, face, now);
    };
    // SLOW_MS simulates a slower PC: at most one detection per SLOW_MS.
    const send = Camera.prototype.send;
    Camera.prototype.send = function (session, now, lane = session) {
      if (lane !== session) return send.call(this, session, now, lane);
      if (window.__slowMs && now - (ft.lastSend ?? -1e9) < window.__slowMs) return;
      ft.lastSend = now;
      return send.call(this, session, now);
    };
    const sample = Camera.prototype.sample;
    Camera.prototype.sample = function (now, dt) {
      const r = sample.call(this, now, dt);
      if (this.session?.ready) ft.ready = true;
      if (ft.t0 !== undefined) {
        ft.out.push({ t: ft.src.currentTime, now, status: this.status, face: r && { ...r, vowelWeights: undefined } });
        ft.last = r;
      }
      return r;
    };
  });
  ft.go = async () => {
    const src = ft.src, stage = document.getElementById('stage');
    src.pause(); src.currentTime = 0;
    await new Promise(r => src.onseeked = r);
    const W = 1280, H = 720, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 8e6 });
    const chunks = []; rec.ondataavailable = e => chunks.push(e.data);
    const fmt = (k, v) => `${k} ${v === undefined ? '-' : v.toFixed(2)}`;
    const draw = () => {
      if (ft.done) return;
      g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
      // source, mirrored like the app's preview, cover-fit into the left half
      const sw = src.videoWidth, sh = src.videoHeight, s = Math.max(640 / sw, H / sh);
      g.save(); g.beginPath(); g.rect(0, 0, 640, H); g.clip();
      g.translate(640, 0); g.scale(-1, 1);
      g.drawImage(src, (640 - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s); g.restore();
      // stage, contain-fit into the right half (same task as the render)
      const cw = stage.width, ch = stage.height, k = Math.max(640 / cw, H / ch);  // cover
      g.save(); g.beginPath(); g.rect(640, 0, 640, H); g.clip();
      g.drawImage(stage, 640 + (640 - cw * k) / 2, (H - ch * k) / 2, cw * k, ch * k); g.restore();
      const f = ft.last || {};
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, H - 76, W, 76);
      g.fillStyle = '#fff'; g.font = '17px monospace';
      g.fillText(`t ${src.currentTime.toFixed(2)}s  ` + [fmt('yawX', f.angleX), fmt('pitchY', f.angleY), fmt('rollZ', f.angleZ), fmt('w', f.weight)].join('  '), 12, H - 54);
      g.fillText([fmt('eyeL', f.eyeOpenL), fmt('eyeR', f.eyeOpenR), fmt('gazeX', f.eyeBallX), fmt('gazeY', f.eyeBallY), fmt('brow', f.browY), fmt('mouth', f.mouthOpen), fmt('smile', f.smile)].join('  '), 12, H - 32);
      const arm = a => a ? `${a.state.padEnd(6)} arm ${a.arm.toFixed(0)} elbow ${a.elbow.toFixed(0)} tilt ${a.tilt.toFixed(0)}` : '-';
      g.fillText(`armL ${arm(f.arms?.L)}   armR ${arm(f.arms?.R)}`, 12, H - 10);
      requestAnimationFrame(draw);
    };
    ft.t0 = performance.now();
    rec.start(500);
    requestAnimationFrame(draw);
    await src.play();
    await new Promise(r => src.onended = r);
    await new Promise(r => setTimeout(r, 400));
    ft.done = true;
    await new Promise(r => { rec.onstop = r; rec.stop(); });
    const blob = new Blob(chunks, { type: 'video/webm' });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(bin);
  };
})();
