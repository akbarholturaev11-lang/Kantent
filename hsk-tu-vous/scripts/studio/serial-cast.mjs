// The serial's people and the lesson's mascots are different creative scopes.
// This module is browser/Worker safe; appearance and locked season voices stay
// in one canonical source file.
import registry from "../../content/studio/serial-characters.json" with { type: "json" };
export const SERIAL_CAST = registry.characters;
export const SERIAL_ALIASES = registry.legacyRoleAliases;
export const SERIAL_VOICE_POLICY = registry.voicePolicy;
export const isSerialHuman = (id) => SERIAL_CAST.some((c) => c.id === id);
export const humanStyle = (id) => SERIAL_CAST.find((c) => c.id === id);
export function serialVoiceFor(id) {
  const person = humanStyle(id);
  const voice = person?.voice;
  if (
    !voice ||
    voice.status !== "approved" ||
    voice.lockedForSeason !== true ||
    !voice.voiceName ||
    voice.ttsModel !== "fish-audio/s3-pro:free"
  ) {
    throw new Error("missing locked approved serial voice for " + id);
  }
  return voice;
}
export const independentSerial = (story) =>
  story?.direction === "professional" &&
  /^expert-serial-\d{3}$/.test(story.id ?? "") &&
  story.presentation === registry.profile;
export function castForStory(story, lessonCast) {
  return independentSerial(story) ? SERIAL_CAST : lessonCast;
}
export function humanHandY(y) {
  const control = [0, 36, 60, 72, 83, 88, 104],
    body = [0, 30, 62, 90, 120, 125, 174];
  let i = 0;
  while (i < control.length - 2 && y > control[i + 1]) i++;
  return (
    body[i] +
    ((y - control[i]) / (control[i + 1] - control[i])) * (body[i + 1] - body[i])
  );
}
