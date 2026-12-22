import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

let player: AudioPlayer | null = null;

/** Set on every play (cheap), so a mode left over from an earlier session can't stick. */
const setMode = () =>
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch((err) => {
    console.warn('[joey] audio mode failed', err);
  });

function ensurePlayer(): AudioPlayer {
  if (!player) {
    player = createAudioPlayer(require('../../assets/sounds/milestone.wav'));
    player.volume = 1;
  }
  return player;
}

/** Loads the chime ahead of time (call when the milestone sheet opens), so it plays instantly on save. */
export function preloadMilestoneSound() {
  try {
    ensurePlayer();
  } catch (err) {
    console.warn('[joey] milestone sound preload failed', err);
  }
}

/**
 * The milestone "ta-da" (assets/sounds/milestone.wav, an original synthesized chime).
 * Follows the phone's silent mode, like other iPhone apps. Callers skip it in Night Mode or when
 * "Celebration sounds" (More) is off. Mixes with other audio, so it never stops someone's music or
 * white noise. Failures are ignored: a sound must never block logging.
 */
export async function playMilestoneSound() {
  try {
    const p = ensurePlayer();
    await setMode();
    await p.seekTo(0);
    p.play();
  } catch (err) {
    console.warn('[joey] milestone sound failed', err);
  }
}
