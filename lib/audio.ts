import type { GameEvent } from './game';

type Sound = 'land-wood' | 'land-paper' | 'land-ceramic' | 'boost' | 'pull' | 'clear';
const sounds: Sound[] = ['land-wood', 'land-paper', 'land-ceramic', 'boost', 'pull', 'clear'];
const buffers = new Map<Sound, Promise<AudioBuffer | null>>();
let audio: AudioContext | undefined;

function buffer(sound: Sound) {
  if (!audio) return Promise.resolve(null);
  const existing = buffers.get(sound);
  if (existing) return existing;
  const context = audio;
  const pending = fetch(`/audio/${sound}.mp3`)
    .then((result) => result.ok ? result.arrayBuffer() : Promise.reject(new Error('Sound unavailable')))
    .then((bytes) => context.decodeAudioData(bytes))
    .catch(() => null);
  buffers.set(sound, pending);
  return pending;
}

export function unlockAudio() {
  if (typeof window === 'undefined') return;
  const Audio = window.AudioContext;
  if (!Audio) return;
  try {
    audio ??= new Audio();
    void audio.resume().catch(() => undefined);
    for (const sound of sounds) void buffer(sound);
  } catch {
    // Audio remains optional when the browser blocks playback.
  }
}

export function playGameEvents(events: GameEvent[]) {
  const context = audio;
  if (context?.state !== 'running') return;
  for (const event of events) {
    if (event.type === 'respawn') continue;
    const sound: Sound = event.type === 'land' ? `land-${event.material ?? 'wood'}` : event.type;
    void buffer(sound).then((sample) => {
      if (!sample || context.state !== 'running') return;
      const source = context.createBufferSource();
      const gain = context.createGain();
      gain.gain.value = event.type === 'land' ? 0.25 : 0.53;
      source.buffer = sample;
      source.connect(gain).connect(context.destination);
      source.start();
    });
  }
}
