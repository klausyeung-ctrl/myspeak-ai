export function pickSupportedMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/aac',
    'audio/ogg;codecs=opus'
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported?.(type)) return type;
  }
  return '';
}

export class AudioRecorder {
  constructor() {
    this.stream = null;
    this.mediaRecorder = null;
    this.chunks = [];
    this.audioCtx = null;
    this.analyser = null;
    this.levelRaf = null;
    this.isRecording = false;
    this.startedAt = 0;
  }

  async start(onLevel) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('此瀏覽器不支援麥克風錄音功能，請使用最新版 Chrome 或 Safari，並確保在 HTTPS／localhost 環境開啟。');
    }

    this.chunks = [];
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
    } catch (err) {
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        throw new Error('未取得麥克風權限。請喺瀏覽器網址列／設定中允許麥克風存取後再試。');
      }
      throw new Error(`無法啟動麥克風：${err?.message || '未知錯誤'}`);
    }

    const mimeType = pickSupportedMimeType();
    const options = mimeType ? { mimeType } : undefined;
    this.mediaRecorder = new MediaRecorder(this.stream, options);
    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    // Live audio level meter
    if (typeof onLevel === 'function') {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.audioCtx = new AudioCtx();
        const source = this.audioCtx.createMediaStreamSource(this.stream);
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 256;
        source.connect(this.analyser);
        const data = new Uint8Array(this.analyser.frequencyBinCount);

        const tick = () => {
          if (!this.isRecording || !this.analyser) return;
          this.analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) sum += data[i];
          const avg = sum / data.length;
          onLevel(Math.min(1, avg / 90));
          this.levelRaf = requestAnimationFrame(tick);
        };
        this.isRecording = true;
        this.levelRaf = requestAnimationFrame(tick);
      } catch {
        this.isRecording = true;
      }
    } else {
      this.isRecording = true;
    }

    this.startedAt = Date.now();
    this.mediaRecorder.start(100);
  }

  stop() {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder || !this.isRecording) {
        reject(new Error('目前未在錄音中。'));
        return;
      }

      this.isRecording = false;
      if (this.levelRaf) {
        cancelAnimationFrame(this.levelRaf);
        this.levelRaf = null;
      }

      const recorder = this.mediaRecorder;
      const durationMs = Date.now() - this.startedAt;
      const mimeType = recorder.mimeType || 'audio/webm';

      recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: mimeType });
        this._cleanup();
        resolve({ blob, mimeType, durationMs });
      };
      recorder.onerror = (event) => {
        this._cleanup();
        reject(new Error(`錄音出錯：${event?.error?.message || '未知錯誤'}`));
      };

      try {
        recorder.stop();
      } catch (err) {
        this._cleanup();
        reject(err);
      }
    });
  }

  _cleanup() {
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
    this.mediaRecorder = null;
  }
}

function writeString(view, offset, str) {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeWav16kMono(audioBuffer) {
  const samples = audioBuffer.getChannelData(0);
  const sampleRate = 16000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(view, 36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export async function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('音訊轉碼 Base64 失敗'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Decodes browser-recorded audio (WebM/MP4/OGG) and resamples to
 * 16kHz 16-bit mono PCM WAV required by Azure Speech REST API.
 */
export async function blobToWav16k(blob) {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const decodeCtx = new AudioCtx();
  let decoded;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    decodeCtx.close().catch(() => {});
  }

  const targetRate = 16000;
  const targetLength = Math.max(1, Math.ceil(decoded.duration * targetRate));
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const offline = new OfflineCtx(1, targetLength, targetRate);

  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start(0);

  const rendered = await offline.startRendering();
  const wavBlob = encodeWav16kMono(rendered);
  const base64 = await blobToBase64(wavBlob);

  return { wavBlob, base64, duration: decoded.duration };
}

export class TTSPlayer {
  constructor() {
    this.speaking = false;
  }

  isSupported() {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  getEnglishVoices() {
    if (!this.isSupported()) return [];
    const voices = window.speechSynthesis.getVoices() || [];
    const en = voices.filter((v) => /^en(-|_)/i.test(v.lang));
    return en.sort((a, b) => {
      const prefA = /en[-_]US|en[-_]GB/i.test(a.lang) ? 0 : 1;
      const prefB = /en[-_]US|en[-_]GB/i.test(b.lang) ? 0 : 1;
      return prefA - prefB || a.name.localeCompare(b.name);
    });
  }

  stop() {
    if (!this.isSupported()) return;
    window.speechSynthesis.cancel();
    this.speaking = false;
  }

  speak(text, { rate = 0.92, voiceName = '', lang = 'en-US', onEnd } = {}) {
    if (!this.isSupported() || !text) {
      onEnd?.();
      return;
    }
    this.stop();

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    utter.rate = Math.max(0.6, Math.min(1.3, Number(rate) || 0.92));

    const voices = this.getEnglishVoices();
    const chosen =
      (voiceName && voices.find((v) => v.name === voiceName)) ||
      voices.find((v) => /Natural|Siri|Samantha|Google US English|Daniel/i.test(v.name)) ||
      voices.find((v) => /en[-_]US/i.test(v.lang)) ||
      voices[0];

    if (chosen) utter.voice = chosen;

    this.speaking = true;
    utter.onend = () => {
      this.speaking = false;
      onEnd?.();
    };
    utter.onerror = () => {
      this.speaking = false;
      onEnd?.();
    };

    window.speechSynthesis.speak(utter);
  }
}
