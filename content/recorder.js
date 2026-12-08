/**
 * recorder.js — Records the learner's attempt so they can hear themselves.
 *
 * The microphone is opened only while the learner is speaking and released
 * right after. Only the latest attempt is kept, in memory, as a blob URL; it
 * is dropped when a new attempt starts or the session moves on. Nothing is
 * saved or uploaded.
 */

const ShadowRecorder = (() => {
  let stream = null;
  let recorder = null;
  let chunks = [];
  let url = null;
  let audio = null;
  // Bumped by discard() so a start() still waiting for the microphone knows
  // it was cancelled and releases it instead of recording.
  let generation = 0;
  let starting = null;
  // Resolver of a stop() waiting for the recorder to flush; discard() settles it.
  let pendingStop = null;

  function isSupported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  }

  /** Start recording a new attempt. Resolves true if recording started. */
  function start() {
    discard();
    if (!isSupported()) return Promise.resolve(false);
    const gen = generation;
    starting = (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        if (gen !== generation) {
          s.getTracks().forEach((t) => t.stop());
          return false;
        }
        stream = s;
        chunks = [];
        recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size) chunks.push(e.data);
        };
        recorder.start();
        return true;
      } catch (err) {
        console.warn('[ShadowTalk] Recording unavailable:', err);
        releaseMic();
        return false;
      }
    })();
    return starting;
  }

  /** Stop recording. Resolves true if there is a recording to play. */
  async function stop() {
    if (starting) await starting;
    starting = null;
    const rec = recorder;
    if (!rec || rec.state === 'inactive') {
      releaseMic();
      return !!url;
    }
    return new Promise((resolve) => {
      pendingStop = resolve;
      rec.onstop = () => {
        pendingStop = null;
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        chunks = [];
        releaseMic();
        if (url) URL.revokeObjectURL(url);
        url = blob.size ? URL.createObjectURL(blob) : null;
        resolve(!!url);
      };
      rec.stop();
    });
  }

  function releaseMic() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    recorder = null;
  }

  /** Play the latest recording. Resolves when it ends (or can't play). */
  function play() {
    stopPlayback();
    if (!url) return Promise.resolve();
    return new Promise((resolve) => {
      const a = new Audio(url);
      audio = a;
      const done = () => {
        if (audio === a) audio = null;
        resolve();
      };
      a.onended = done;
      a.onerror = done;
      a.onpause = done;
      a.play().catch(done);
    });
  }

  function stopPlayback() {
    if (audio) {
      const a = audio;
      audio = null;
      a.pause();
    }
  }

  /** Drop the recording (and any recording in progress), releasing the mic. */
  function discard() {
    generation++;
    starting = null;
    if (pendingStop) {
      pendingStop(false);
      pendingStop = null;
    }
    stopPlayback();
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null;
      try { recorder.stop(); } catch (e) {}
    }
    chunks = [];
    releaseMic();
    if (url) {
      URL.revokeObjectURL(url);
      url = null;
    }
  }

  function hasRecording() {
    return !!url;
  }

  return { isSupported, start, stop, play, stopPlayback, discard, hasRecording };
})();
