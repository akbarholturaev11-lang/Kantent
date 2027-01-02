// One immutable current runtime policy list shared by packaging and snapshots.
// Operational owner state must never overwrite these release-fingerprinted files.
export const CURRENT_STATIC_SOURCE_FILES=Object.freeze([
 'content/languages.json','content/skill-catalog.json','content/visual-system.json',
 'content/semantic-visual-system.json','content/semantic-shot-intents.json',
 'content/creative-formats.json','content/characters/hsk-ai-characters.json',
 'content/studio/serial-characters.json',
 'content/live-event-scenes.json','content/meaning-visuals.json','content/visual-variety.json',
 'content/sound-design.json','content/sound-library.json',
]);
const pinned=new Set(CURRENT_STATIC_SOURCE_FILES);
export const isPinnedCurrentSourceFile=path=>pinned.has(path);
