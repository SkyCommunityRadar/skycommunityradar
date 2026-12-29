/** Same text as the server (lib/conflicts.py PHONE_ATC_MSG). */
export const PHONE_ATC_MSG = "Le contrôle ATC se fait sur ordinateur ou tablette : il n'est pas disponible sur téléphone.";
/** Same text as the server (PHONE_TRAINING_MSG): both trainings, pilot and ATC. */
export const PHONE_TRAINING_MSG = "La formation se fait sur ordinateur ou tablette : elle n'est pas disponible sur téléphone.";
/** Why this mode cannot be used on a phone (null = it can). */
export const phoneBlock = (mode: string) => (mode === "pilote" || !isPhone() ? null : mode === "atc" ? PHONE_ATC_MSG : PHONE_TRAINING_MSG);

/** A phone (not a tablet): « Mobile » browser, or a small touch screen (iPhone set to « site pour ordinateur »).
 * ATC control and the trainings are not available on it; they are on tablets and computers. */
export function isPhone(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPad/i.test(ua)) return false;
  if (/iPhone|iPod|Windows Phone|Mobi/i.test(ua)) return true;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches;
  return !!coarse && Math.min(window.screen.width, window.screen.height) < 600;
}
