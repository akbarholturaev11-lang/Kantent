// OAuthProvider checks exact registered redirect URI (only loopback port can
// vary). This is an additional policy boundary, not a redirect matcher.
// The browser, not the Worker, follows the approved callback.
export function redirectKind(raw){
 if(typeof raw!=='string'||raw.length===0||raw.length>2048||/[^\x21-\x7e]|[\\*#]|%2a/i.test(raw))return null;
 const authority=/^(https?):\/\/([^/?#]+)(?=[/?]|$)/.exec(raw);
 if(!authority||/[@%]/.test(authority[2]))return null;
 let u;try{u=new URL(raw)}catch{return null}
 // Reject ambiguous spellings (encoded authority, IPv4 aliases, dot-segment
 // rewrites, case/port normalization). Bare origin is the implicit root.
 if(authority[2]!==u.host||(raw!==u.href&&raw!==u.origin)||u.username||u.password||u.hash||!u.hostname||u.hostname.endsWith('.'))return null;
 if(u.protocol==='https:')return 'https';
 if(u.protocol==='http:'&&(u.hostname==='127.0.0.1'||u.hostname==='[::1]'||u.hostname==='localhost'))return 'loopback';
 return null;
}
export function validPublicRegistration(m){
 if(!m||m.token_endpoint_auth_method!=='none'||m.jwks_uri||m.jwks||m.software_statement||
  !Array.isArray(m.redirect_uris)||m.redirect_uris.length<1||m.redirect_uris.length>4||new Set(m.redirect_uris).size!==m.redirect_uris.length)return false;
 if(m.application_type!==undefined&&!['native','web'].includes(m.application_type))return false;
 const kinds=m.redirect_uris.map(redirectKind);
 // Legacy clients may omit application_type; a declared web client may not
 // claim a cleartext callback. Literal loopback is preferred; exact localhost
 // is a compatibility exception, never a suffix or hostname pattern.
 return kinds.every(Boolean)&&(!kinds.includes('loopback')||m.application_type!=='web');
}
