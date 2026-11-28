import { useCallback, useEffect, useRef, useState } from 'react';
import { blobToBase64, type EncodedAudio } from '../../lib/media';

// Web Speech API types are not in TypeScript's DOM lib.
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}
type SRCtor = new () => SpeechRecognitionLike;

function speechCtor(): SRCtor | undefined {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/**
 * Dictation into the composer. Uses on-device speech recognition when the browser has it;
 * otherwise records a short clip that Gemini listens to directly.
 */
export function useVoice(opts: { onTranscript: (text: string, final: boolean) => void; onAudio: (audio: EncodedAudio) => void }) {
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });

  const mode: 'speech' | 'record' | 'none' = speechCtor()
    ? 'speech'
    : typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
      ? 'record'
      : 'none';

  const stop = useCallback(() => {
    recRef.current?.stop();
    if (mediaRef.current?.state === 'recording') mediaRef.current.stop();
    window.clearTimeout(timerRef.current);
  }, []);

  const start = useCallback(async () => {
    const Ctor = speechCtor();
    if (Ctor) {
      const rec = new Ctor();
      rec.lang = 'es-PA';
      rec.interimResults = true;
      rec.continuous = false;
      rec.onresult = (e) => {
        let text = '';
        let final = false;
        for (let i = 0; i < e.results.length; i++) {
          text += e.results[i][0].transcript;
          final = e.results[i].isFinal;
        }
        optsRef.current.onTranscript(text.trim(), final);
      };
      rec.onend = () => setListening(false);
      rec.onerror = () => setListening(false);
      recRef.current = rec;
      setListening(true);
      rec.start();
      return;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
    const rec = new MediaRecorder(stream, { mimeType: type });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setListening(false);
      const blob = new Blob(chunks, { type });
      if (blob.size > 0) optsRef.current.onAudio({ base64: await blobToBase64(blob), mimeType: type.split(';')[0] });
    };
    mediaRef.current = rec;
    setListening(true);
    rec.start();
    timerRef.current = window.setTimeout(() => rec.state === 'recording' && rec.stop(), 30_000);
  }, []);

  useEffect(() => stop, [stop]);

  return { mode, listening, start, stop };
}
