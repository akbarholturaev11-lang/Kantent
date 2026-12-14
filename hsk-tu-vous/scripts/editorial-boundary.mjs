export const nativeRequired = episode => episode?.date >= "2026-12-14" || Boolean(episode?.editorial);

// This migration has no standing approval to dispatch a new native package.
// Existing approval archives/ledger and provider receipt reconciliation are
// separate read paths. Never substitute an old multi-target preview here.
export function assertLegacyDispatch(episode) {
  if(nativeRequired(episode))throw Error("Native editorial package requires separate exact media approval; no shared dispatch");
}

// Legacy archives must stay independently readable, even in a historical
// checkout containing only scripts/content and no current writing skills.
export async function guardEditorialMedia(episode){
  if(nativeRequired(episode)||process.env.HSK_EDITORIAL_TARGET||episode.kind==="expert")
    return (await import("./editorial.mjs")).assertCurrentEditorial(episode);
}

export function assertLegacyArtifact(calendar,manifest){
  const matches=calendar.items.filter(item=>item.id===manifest.episodeId);
  if(matches.length!==1||!/^\d{4}-\d{2}-\d{2}$/.test(matches[0].date))
    throw Error("No unique calendar authority for this legacy artifact");
  assertLegacyDispatch(matches[0]);
}
