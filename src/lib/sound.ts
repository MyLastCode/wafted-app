import { AudioPlayer, createAudioPlayer } from "expo-audio";
import { getPreferences } from "./preferences";

// The optional spritz sound. Off by default (Settings → Sounds & haptics).
// The player is only created the first time it's needed.
let player: AudioPlayer | null = null;

export function playSpritz() {
  if (!getPreferences().spritzSound) return;
  try {
    if (!player) {
      player = createAudioPlayer(require("../../assets/sounds/spritz.wav"));
      player.volume = 0.6;
    }
    player.seekTo(0);
    player.play();
  } catch (error) {
    console.error("Couldn't play spritz sound:", error);
  }
}
