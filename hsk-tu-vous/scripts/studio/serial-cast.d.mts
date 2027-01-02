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
};
export const SERIAL_CAST: SerialCharacter[];
export const SERIAL_ALIASES: Record<string, string>;
export function isSerialHuman(id: string): boolean;
export function humanStyle(id: string): SerialCharacter | undefined;
export function independentSerial(story: unknown): boolean;
export function castForStory<T extends { id: string }>(
  story: unknown,
  lessonCast: T[],
): Array<T | SerialCharacter>;
export function humanHandY(y: number): number;
