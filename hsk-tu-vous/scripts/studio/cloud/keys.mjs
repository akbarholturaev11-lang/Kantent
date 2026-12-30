// Identical key material in the GitHub producer and the Worker readback.
export const lanes = ["hsk-ai", "shop", "professional"];
export const issueKey = (lane, week) => ["private-ru-v2", lane, week];
export const speechKey = (job, profile) => [job.narration, profile];
export const packetKey = (job, voiceId) => [
  job.story,
  voiceId,
  job.product?.image,
  "v1",
];
export function weekOf(now) {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
