import { FaceFilter, faceHold } from './tracking.js';

function release(stream) {
  for (const track of stream.getTracks()) {
    track.onended = null;
    track.stop();
  }
}

export class Camera {
  constructor(video, onState, report) {
    this.video = video;
    this.onState = onState;
    this.report = report;
  }
  state(value) {
    if (this.status === value) return;
    this.status = value;
    this.onState(value);
  }
  stop() {
    const session = this.session;
    if (!session) return;
    this.session = null;
    session.worker?.terminate();
    if (session.stream) release(session.stream);
    this.video.srcObject = null;
    this.state('off');
  }
  fail(session,message) {
    if (session !== this.session) return;
    this.stop();
    this.report(message);
  }
  async start() {
    if (this.session) return;
    if (!navigator.mediaDevices?.getUserMedia || !globalThis.Worker || !globalThis.createImageBitmap) {
      this.report('Camera needs localhost or HTTPS and a supported browser · 請使用本機或 HTTPS 及支援的瀏覽器');
      return;
    }
    const session = this.session = {filter:new FaceFilter(),last:-Infinity};
    this.state('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:30}}, audio:false
      });
      // The user can switch off or start over while permission is pending.
      if (this.session !== session) return release(stream);
      session.stream = stream;
      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState === 'ended') throw new Error();
      track.onended = () => this.fail(session,'Camera disconnected · 鏡頭已中斷');
      this.video.srcObject = stream;
      await this.video.play();
      if (this.session !== session) return;
      const worker = session.worker = new Worker(new URL('./camera-worker.js',import.meta.url),{type:'module'});
      worker.onerror = () => this.fail(session,'Camera worker unavailable · 無法啟動臉部追蹤');
      worker.onmessage = ({data}) => {
        if (this.session !== session) return;
        if (data.error) return this.fail(session,data.error);
        if (data.ready) {
          session.ready = true;
          this.state('searching');
        } else {
          session.busy = false;
          session.filter.accept(data.face,data.now);
        }
      };
    } catch (e) {
      this.fail(session,e.name === 'NotAllowedError' ? 'Camera permission denied · 未取得鏡頭權限' :
        'Unable to start camera · 無法開啟鏡頭');
    }
  }
  calibrate() {
    if (this.status === 'tracking') this.session.filter.calibrate();
  }
  async send(session,now) {
    session.busy = true;
    session.last = now;
    session.time = this.video.currentTime;
    let frame;
    try {
      frame = await createImageBitmap(this.video);
      if (this.session !== session) return frame.close();
      session.worker.postMessage({frame,now},[frame]);
    } catch {
      frame?.close();
      this.fail(session,'Could not read camera frame · 無法讀取鏡頭畫面');
    }
  }
  sample(now,dt) {
    const s = this.session;
    if (!s?.ready) return null;
    // Never queue work behind an inference. Skip duplicated video frames.
    if (!s.busy && now-s.last >= 32 && this.video.readyState >= 2 && this.video.currentTime !== s.time) {
      this.send(s,now);
    }
    this.state(now-s.filter.lastSeen < faceHold ? 'tracking' : 'searching');
    return s.filter.sample(now,dt);
  }
}
