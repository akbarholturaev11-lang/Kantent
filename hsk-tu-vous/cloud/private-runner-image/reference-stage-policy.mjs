// One allowlist for the build-time private staging helper and image manifest verifier.
export const SOURCE_REVISION="7a594c92e4e16d5ad056b58297da35a607328e49";
export const ARCHIVE_REVISION="ec6afce3cc5255449b31fd53db58bdc82e830613";
export const REQUIRED_SOURCE_FILES=["package.json","package-lock.json","scripts/render-episode.mjs"];
export const MAX_ASSET_COUNT=20000;
export const MAX_ASSET_BYTES=2*1024**3;
export function approvedRelativePath(p){
 if(typeof p!=="string"||p.length===0||p.length>380||p.includes("\\")||/[\x00-\x1f\x7f]/.test(p)||p.startsWith("/"))return false;
 if(!/^(?:src|scripts|content|public)(?:\/|$)/.test(p)&&!["package.json","package-lock.json","remotion.config.ts","tsconfig.json","eslint.config.mjs"].includes(p))return false;
 if(p.split("/").some(x=>!x||x==="."||x===".."||x.startsWith(".")))return false;
 if(/(^|\/)(?:node_modules|review|out)(?:\/|$)|(^|\/)public\/generated(?:\/|$)|\.(?:mp4|mov|webm|mkv|avi|pem|key|p12)$/i.test(p))return false;
 // The approved archive contains short existing SFX. No music, voice cache or
 // generated/private user video is a permitted reference image asset.
 if(/\.(?:wav|mp3|m4a|ogg|opus|flac|aac|aiff|wma)$/i.test(p)&&!/^public\/sfx\/[^]+\.wav$/i.test(p))return false;
 return true;
}

