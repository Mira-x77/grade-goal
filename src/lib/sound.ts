/**
 * Tiny one-shot notification sound.
 *
 * The same audio element is reused so rapid events don't stack players.
 * It is unlocked on the first user gesture, which is what mobile browsers
 * require before allowing playback later (e.g. when a download finishes).
 */

const SOUND_URL = `${import.meta.env.BASE_URL}sounds/notification.mp3`;

// A short silent WAV used only to satisfy mobile autoplay rules on the
// first gesture. It is a separate element so it can never mute or pause
// the real notification sound.
const SILENT_WAV =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

let audio: HTMLAudioElement | null = null;
let unlocked = false;
let unlocking = false;

function getAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    return null;
  }
  if (!audio) {
    audio = new Audio(SOUND_URL);
    audio.preload = "auto";
    audio.volume = 0.7;
  }
  return audio;
}

/** Call from a user gesture once to satisfy mobile autoplay rules. */
export function unlockNotificationSound(): void {
  if (unlocked || unlocking) return;
  if (typeof window === "undefined" || typeof Audio === "undefined") return;
  unlocking = true;

  try {
    const el = new Audio(SILENT_WAV);
    el.volume = 0;
    const playback = el.play();
    if (playback && typeof playback.then === "function") {
      playback
        .then(() => {
          unlocked = true;
        })
        .catch(() => {
          /* keep trying on the next gesture */
        })
        .finally(() => {
          unlocking = false;
        });
    } else {
      unlocked = true;
      unlocking = false;
    }
  } catch {
    unlocking = false;
  }
}

/** Play the notification sound. Safe to call at any time. */
export function playNotificationSound(): void {
  const el = getAudio();
  if (!el) return;
  try {
    el.currentTime = 0;
    const playback = el.play();
    if (playback && typeof playback.catch === "function") {
      playback.catch(() => {
        /* autoplay blocked or audio unavailable — ignore */
      });
    }
  } catch {
    /* audio unavailable — ignore */
  }
}
