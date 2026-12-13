export function download(blob, extension) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'Luna-' + new Date().toISOString().replace(/[:.]/g,'-') + '.' + extension;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href),30000);
}

export function record(canvas,audio,finish,fail) {
  if (!window.MediaRecorder || !canvas.captureStream || !MediaRecorder.isTypeSupported('video/webm')) {
    throw new Error('WebM recording is unavailable in this browser. Try a current Chromium or Firefox browser.');
  }
  const stream = canvas.captureStream(60);
  const cleanup = () => stream.getTracks().forEach(track => track.stop());
  try {
    if (audio) stream.addTrack(audio.getAudioTracks()[0].clone());
    const recorder = new MediaRecorder(stream,{mimeType:'video/webm',videoBitsPerSecond:8000000});
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = e => fail(e.error);
    recorder.onstop = () => {
      cleanup();
      finish();
      if (!chunks.length) return fail(new Error('No frames were recorded. Try recording a longer clip.'));
      download(new Blob(chunks,{type:'video/webm'}),'webm');
    };
    recorder.start(1000);
    return () => { if (recorder.state !== 'inactive') recorder.stop(); };
  } catch (error) {
    cleanup();
    throw error;
  }
}
