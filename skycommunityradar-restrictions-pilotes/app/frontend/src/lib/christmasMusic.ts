import track from "@/assets/carol-of-the-bells.mp3";

// Christmas music of the login page: "Carol of the Bells", orchestral version by White_Records, free to use under the
// Pixabay Content License (https://pixabay.com/music/christmas-carol-of-the-bells-orchestral-christmas-background-music-for-video-171392/).

const VOLUME = 0.45;

export type Music = { resume: () => void; stop: () => void };

/** Plays the track again and again once the browser accepts sound: at once, or at a `resume` called from a click.
 * Nothing is downloaded before that. `onPlay` tells when it is really heard. */
export function startMusic(onPlay: () => void): Music {
  const audio = new Audio();
  audio.preload = "none";
  audio.loop = true;
  audio.volume = VOLUME;
  audio.src = track;
  let stopped = false;
  const resume = () => {
    if (!stopped && !document.hidden && audio.paused) audio.play().then(() => !stopped && onPlay()).catch(() => undefined);
  };
  const hidden = () => (document.hidden ? audio.pause() : resume()); // silent while another tab is in front
  document.addEventListener("visibilitychange", hidden);
  resume();
  return {
    resume,
    stop: () => {
      stopped = true;
      document.removeEventListener("visibilitychange", hidden);
      const fade = window.setInterval(() => {
        audio.volume = Math.max(0, audio.volume - VOLUME / 10);
        if (audio.volume > 0.01 && !audio.paused && fades++ < 12) return;
        window.clearInterval(fade);
        audio.pause();
        audio.removeAttribute("src");
      }, 40);
      let fades = 0; // a phone may ignore the volume: it stops all the same
    },
  };
}
