// Scoped V2 metrics list; never turn missing, stale or partial provider data into zero.
export async function readV2PostMetrics(request,{accountId,platform,fromDate,toDate,maxPages=10}){
 if(!/^[a-f0-9]{24}$/.test(accountId)||!platform||!/^\d{4}-\d{2}-\d{2}$/.test(fromDate)||!/^\d{4}-\d{2}-\d{2}$/.test(toDate)||fromDate>toDate||!Number.isInteger(maxPages)||maxPages<1||maxPages>20)throw Error("Invalid V2 metrics scope");
 const rows=[],ids=new Set(),cursors=new Set();let cursor;
 for(let page=0;page<maxPages;page++){
  const q=new URLSearchParams({accountId,fromDate,toDate,limit:"100",origin:"all",granularity:"total",sort:"published-desc"});
  if(cursor)q.set("cursor",cursor);
  const p=await request("/metrics/posts?"+q);
  if(!Array.isArray(p?.data)||typeof p.pagination?.hasMore!=="boolean"||p.meta?.entity!=="posts"||p.meta.granularity!=="total"||p.meta.fromDate!==fromDate||p.meta.toDate!==toDate||p.meta.stale!==false||!Array.isArray(p.meta.missingIds)||p.meta.missingIds.length||p.meta.analyticsOff?.length)throw Error("V2 analytics incomplete or stale");
  for(const row of p.data){
   const id=row?.postId??row?.externalPostId??row?.platformPostId;
   if(row?.accountId!==accountId||row?.platform!==platform||typeof id!=="string"||!id||ids.has(id)||!["synced","pending","unavailable"].includes(row.syncStatus))throw Error("V2 analytics account scope or duplicate row");
   ids.add(id);rows.push(row);
  }
  if(!p.pagination.hasMore){if(p.pagination.nextCursor!==null)throw Error("V2 analytics cursor inconsistent");return rows;}
  cursor=p.pagination.nextCursor;
  if(typeof cursor!=="string"||!cursor||cursors.has(cursor))throw Error("V2 analytics cursor missing or repeated");
  cursors.add(cursor);
 }
 throw Error("V2 analytics page budget exhausted");
}
