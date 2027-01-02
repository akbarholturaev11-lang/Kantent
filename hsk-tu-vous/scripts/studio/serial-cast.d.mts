export type SerialCharacterVoice = {
  status: "approved";
  lockedForSeason: true;
  voiceName: string;
  title: string;
  provider: string;
  ttsModel: string;
  reference: string;
  approvedAt: string;
  ownerDecision: string;
};
export type SerialCharacter = {
  id: string;
  kind: "human";
  role: string;
  skin: string;
  hair: string;
  hairStyle: "short" | "long" | "side-part" | "cropped";
  jacket: string;
  shirt: string;
  trousers: string;
  shoes: string;
  apron?: boolean;
  voice: SerialCharacterVoice;
};
export const SERIAL_CAST: SerialCharacter[];
export const SERIAL_ALIASES: Record<string, string>;
export const SERIAL_VOICE_POLICY: Record<string, unknown>;
export function isSerialHuman(id: string): boolean;
export function humanStyle(id: string): SerialCharacter | undefined;
export function serialVoiceFor(id: string): SerialCharacterVoice;
export function independentSerial(story: unknown): boolean;
export function castForStory<T extends { id: string }>(
  story: unknown,
  lessonCast: T[],
): Array<T | SerialCharacter>;
export function humanHandY(y: number): number;
