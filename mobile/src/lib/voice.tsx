// Enregistrement vocal en WAV (son brut 16 kHz, mono) : format lu par DeepSeek pour la transcription,
// et lu par l'application comme les anciens messages.
import { useRef, useState } from 'react';
import { AudioModule, setAudioModeAsync, useAudioStream } from 'expo-audio';

export function useVoiceRecorder() {
  const { stream } = useAudioStream({ sampleRate: 16000, channels: 1, encoding: 'int16' });
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const started = useRef(0);
  const timer = useRef<any>(null);

  async function start() {
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) return false;
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    await stream.start();
    await stream.startFileRecordingAsync({ format: 'wav' });
    started.current = Date.now();
    setSeconds(0);
    timer.current = setInterval(() => setSeconds((Date.now() - started.current) / 1000), 250);
    setRecording(true);
    return true;
  }

  // Renvoie le fichier et sa durée, ou null si l'enregistrement n'a pas pu se terminer
  async function stop(): Promise<{ uri: string; seconds: number } | null> {
    clearInterval(timer.current);
    setRecording(false);
    try {
      const r = await stream.stopFileRecordingAsync();
      return { uri: r.uri, seconds: r.duration || (Date.now() - started.current) / 1000 };
    } catch { return null; } finally {
      try { stream.stop(); } catch { /* déjà arrêté */ }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => undefined);
    }
  }
  return { start, stop, recording, seconds };
}
