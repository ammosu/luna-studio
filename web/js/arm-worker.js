import { PoseLandmarker, FilesetResolver } from '../vendor/mediapipe/vision_bundle.mjs';
import { readArms } from './arm-tracking.js';

// Arms run beside the face worker on another core, so a slower pose
// model never holds back the face. Only compact measurements leave.
const local = file => new URL('../vendor/mediapipe/'+file,import.meta.url).href;
try {
  const files = await FilesetResolver.forVisionTasks(local('wasm'),true);
  const detector = await PoseLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:local('pose_landmarker_lite.task')},
    runningMode:'VIDEO', numPoses:1
  });
  self.onmessage = ({data:{frame,now}}) => {
    let arms = null;
    try {
      arms = readArms(detector.detectForVideo(frame,now),frame.width/frame.height);
    } catch {} finally {
      frame.close();
    }
    self.postMessage({arms,now});
  };
  self.postMessage({ready:true});
} catch {
  self.postMessage({failed:true});
}
