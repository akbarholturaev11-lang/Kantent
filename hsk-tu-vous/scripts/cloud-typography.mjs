/** Opt-in, review-only typography contract. No production default or cue changes. */
export const CLOUD_TYPOGRAPHY = "cloud-ofl-review-v1";
export const CLOUD_LATIN = '"Inter Variable","Noto Sans SC Variable",sans-serif';
export const CLOUD_HANZI = '"Noto Sans SC Variable","Inter Variable",sans-serif';
export const CJK = /[㐀-鿿]/u;
export function validateTypographyProfile(profile, motionVersion = 1, hasDraft = false) {
  if (profile === undefined) return;
  if (profile !== CLOUD_TYPOGRAPHY || motionVersion !== 3 || hasDraft)
    throw Error("Cloud typography is an explicit live-event review profile, not an approved production or reusable draft");
}
const pack = (widths, size, width, pairs = []) => {
  const pair = new Set(pairs);
  let line = 0, used = 0;
  const rows = [];
  for (let i = 0; i < widths.length; i++) {
    const joined = pair.has(i);
    const item = widths[i] + (joined ? size * .26 + widths[i+1] : 0);
    if (item > width + .001) throw Error("Cloud headline token exceeds safe width; editorial review required");
    if (used && used + size*.26 + item > width + .001) { line++; used = 0; }
    used += (used ? size*.26 : 0) + item;
    rows.push(line);
    if (joined) { rows.push(line); i++; }
  }
  return rows;
};
/** Measured width guard; unchanged unless a standalone em/en dash actually wraps.
 * Each token keeps its original frame and highlight. Never shrink >10% or split a pair.
 */
export function fitHeadlineDash(tokens, baseSize, safeWidth, measure, {maxLines, lineHeight, room}) {
  const widths = (size) => tokens.map(t=>measure(t,size));
  const first = widths(baseSize);
  const rows = pack(first,baseSize,safeWidth);
  const orphans = tokens.flatMap((t,i)=>i>0 && !t.icon && /^[—–]$/u.test(t.text) && rows[i] !== rows[i-1] ? [i] : []);
  const assertHeight = (r,size) => {
    const lines = (r.at(-1) ?? 0)+1;
    if (lines>maxLines || lines*size*lineHeight + (lines-1)*size*.14 > room)
      throw Error("Cloud measured headline exceeds safe height; editorial review required");
  };
  if (!orphans.length) { assertHeight(rows,baseSize); return {size:baseSize,pairs:[]}; }
  if (orphans.some(i=>tokens[i-1].icon || /^[—–]$/u.test(tokens[i-1].text)))
    throw Error("Cloud orphan dash has no preceding word; editorial review required");
  let factor = 1;
  // Only the row prefix that actually contained the previous word. Do not
  // shrink a multi-line headline based on unrelated preceding lines.
  for (const i of orphans) {
    const start = rows.findIndex(r=>r===rows[i-1]);
    const prefix = first.slice(start,i+1).reduce((a,b)=>a+b,0)+(i-start)*baseSize*.26;
    factor=Math.min(factor,(safeWidth-4)/prefix);
  }
  if (factor<.90) throw Error("Cloud orphan dash requires more than 10% shrink; editorial review required");
  const size = Math.floor(baseSize*factor*100)/100, pairs=orphans.map(i=>i-1);
  const finalRows=pack(widths(size),size,safeWidth,pairs);
  assertHeight(finalRows,size);
  // Never introduce a fresh orphan from a different standalone dash.
  if(tokens.some((t,i)=>i>0&&!t.icon&&/^[—–]$/u.test(t.text)&&finalRows[i]!==finalRows[i-1]))
    throw Error("Cloud orphan dash remains; editorial review required");
  return {size,pairs};
}
/** Fail closed on absent CSS/font faces or failed load rather than silently fall back.
 * The actual plan text additionally loads all matching unicode-range subsets.
 */
export async function loadCloudFonts(fonts, planText) {
  if (!fonts?.load || !fonts.check || typeof planText!=="string") throw Error("Cloud typography font API missing");
  const latin = "Способ дорога Tajik Oʻzbek zhè shì shénme? HSK AI —";
  const hanzi = "这是什么？怎么去火车站";
  for (const [family,sample] of [['Inter Variable',latin],['Noto Sans SC Variable',hanzi]]) {
    for(const weight of [600,650,700,800,900]) {
      const query=`${weight} 78px "${family}"`;
      const faces=await fonts.load(query,sample+planText);
      if (!faces.length || faces.some(f=>f.status!=="loaded" || f.family.replaceAll('"','')!==family) || !fonts.check(query,sample))
        throw Error("Cloud typography pinned font face unavailable: "+family);
    }
  }
  await fonts.ready;
}
export function collectTypographyText(plan) {
  const strings = new Set();
  const visit = value=>{
    if(typeof value==="string") strings.add(value);
    else if(Array.isArray(value)) value.forEach(visit);
    else if(value && typeof value==="object") Object.values(value).forEach(visit);
  };
  visit(plan);
  const text=[...strings].join(" ");
  if(text.length>500000)throw Error("Cloud typography review text exceeds bounded preflight");
  return text;
}
/** Browser DOM widths, using the same typography, padding and letter spacing
 * as actual Headline; no screenshots or private files, no system fonts.
 */
export function createCloudHeadlineMeasure(doc) {
  const container=doc.createElement("div");
  Object.assign(container.style,{position:"fixed",visibility:"hidden",pointerEvents:"none",left:"-10000px",top:"0",width:"max-content"});
  doc.body.append(container);
  return {
    measure(token,size) {
      if(token.icon)return size*1.25;
      const item=doc.createElement("span");
      const hanzi=CJK.test(token.text);
      Object.assign(item.style,{display:"inline-block",fontFamily:hanzi?CLOUD_HANZI:CLOUD_LATIN,fontWeight:hanzi?"700":"800",fontSize:size+"px",letterSpacing:hanzi?"0":"-.025em",whiteSpace:"nowrap",padding:token.highlight?`0 ${size*.16}px`:"0"});
      item.textContent=token.text;container.append(item);
      const width=item.getBoundingClientRect().width;item.remove();
      if (!Number.isFinite(width)||width<0)throw Error("Invalid cloud headline measurement");
      return width;
    },
    dispose(){container.remove();}
  };
}
