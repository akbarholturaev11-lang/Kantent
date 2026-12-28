// Short-lived redacted DCR diagnostics. Only fixed reason, UTC minute and
// capped count are stored. No request content, URL, headers, client ID or IP.
const NOW="CAST(unixepoch('subsec')*1000 AS INTEGER)";
const REASONS=new Set([
 'metadata_missing','auth_method_missing','auth_method_secret_basic','auth_method_secret_post','auth_method_private_key','auth_method_other',
 'external_client_metadata','redirect_count_or_duplicate','application_type_invalid','redirect_unsafe','web_http_loopback',
 'register_origin_rejected','preflight_origin_rejected','discovery_origin_rejected','mcp_origin_rejected',
 'window_closed','window_closed_at_callback','body_timeout','body_too_large','body_read_failed','body_type_rejected',
 'deadline','provider_rejected_before_callback','provider_rejected_after_callback','rate_or_window_rejected','worker_error',
 'preflight_ok','preflight_rejected','discovery_ok','discovery_rejected','registered'
]);
export function diagnosticRoute(url,method,foreignOrigin){
 if(url.pathname==='/oauth/register')return method==='POST'?'register':method==='OPTIONS'?'preflight':null;
 if((url.pathname==='/.well-known/oauth-authorization-server'||url.pathname==='/.well-known/oauth-protected-resource/mcp')&&['GET','HEAD','OPTIONS'].includes(method))return 'discovery';
 if(url.pathname==='/mcp'&&foreignOrigin)return 'mcp';
 return null;
}
// Use database time, and only record while the owner-open window is active or
// within the short post-expiry grace (to identify an expiry race).
export function diagnosticWindow(db,deadline){
 return db.prepare(`SELECT CASE WHEN dcr_until_ms>${NOW} AND ?>${NOW} THEN 1 ELSE 0 END AS registration_open,
 CASE WHEN dcr_until_ms>0 AND dcr_until_ms>${NOW}-60000 THEN 1 ELSE 0 END AS diagnostic_open
 FROM kantent_owner WHERE id='kantent_owner' AND active=1`).bind(deadline).first();
}
export function recordDcrDiagnostic(db,reason){
 if(!REASONS.has(reason))return Promise.resolve();
 return db.prepare(`INSERT INTO kantent_auth_rate(subject,window,count)
 SELECT ?,CAST(unixepoch('now')/60 AS INTEGER),1 WHERE EXISTS(SELECT 1 FROM kantent_owner
 WHERE id='kantent_owner' AND active=1 AND dcr_until_ms>0 AND dcr_until_ms>${NOW}-60000)
 ON CONFLICT(subject,window) DO UPDATE SET count=count+1 WHERE count<40`).bind('diag:dcr:'+reason).run();
}
