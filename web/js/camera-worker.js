import { FaceLandmarker, FilesetResolver } from '../vendor/mediapipe/vision_bundle.mjs';
import { readFace } from './tracking.js';

// One worker per camera session. Only compact measurements leave the worker.
const local = file => new URL('../vendor/mediapipe/'+file,import.meta.url).href;
try {
  const files = await FilesetResolver.forVisionTasks(local('wasm'),true);
  const detector = await FaceLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:local('face_landmarker.task')},
    runningMode:'VIDEO', numFaces:1,
    outputFaceBlendshapes:true, outputFacialTransformationMatrixes:true
  });
  self.onmessage = ({data:{frame,now}}) => {
    try {
      const face = readFace(detector.detectForVideo(frame,now));
      self.postMessage({face,now});
    } catch {
      self.postMessage({error:'Face tracking failed · 臉部追蹤失敗'});
    } finally {
      frame.close();
    }
  };
  self.postMessage({ready:true});
} catch {
  self.postMessage({error:'Could not load the local face tracker · 無法載入本機臉部追蹤模型'});
}
