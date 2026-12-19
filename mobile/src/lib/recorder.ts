// Запис голосу для швидкого додавання. Модуль мікрофона (expo-audio) нативний: у старій збірці його нема —
// тоді canRecord = false, і попап відкривається з клавіатурою (на ній є iOS-мікрофон для диктовки).
// Так одне оновлення по повітрю працює і на старій, і на новій збірці.
import { requireOptionalNativeModule } from 'expo';

type ExpoAudio = typeof import('expo-audio');
type Rec = { prepareToRecordAsync: () => Promise<void>; record: () => void; stop: () => Promise<void>; uri: string | null; release?: () => void };

let A: ExpoAudio | null = null;
try { if (requireOptionalNativeModule('ExpoAudio')) A = require('expo-audio') as ExpoAudio; } catch { A = null; }
export const canRecord = !!A;

let rec: Rec | null = null;

/** Почати запис. false — мікрофона в цій збірці нема. */
export async function startRec(): Promise<boolean> {
  if (!A) return false;
  if (rec) return true;
  const p = await A.requestRecordingPermissionsAsync();
  if (!p.granted) throw new Error('Нема доступу до мікрофона: Параметри iPhone → Client Ops → Мікрофон');
  await A.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
  // Мова, моно, AAC — файл маленький, вантажиться швидко.
  const r = new (A.AudioModule as unknown as { AudioRecorder: new (o: object) => Rec }).AudioRecorder({
    extension: '.m4a', sampleRate: 22050, numberOfChannels: 1, bitRate: 48000, isMeteringEnabled: false, outputFormat: 'aac ', audioQuality: 64,
  });
  await r.prepareToRecordAsync();
  r.record();
  rec = r;
  return true;
}

/** Зупинити і віддати шлях до файлу (null — запису не було). */
export async function stopRec(): Promise<string | null> {
  const r = rec;
  rec = null;
  if (!r) return null;
  try { await r.stop(); return r.uri; }
  finally { r.release?.(); A?.setAudioModeAsync({ allowsRecording: false }).catch(() => {}); }
}

export const cancelRec = () => { stopRec().catch(() => {}); };
