// Link Cloud Pages advanced-mode worker. No Forma passwords, provider access
// tokens, or client secrets are retained. All storage is isolated by Forma sub.
const ORIGIN='https://linkscloud.pages.dev';
const ISSUER='https://formaaccount.pages.dev';
const CALLBACK=ORIGIN+'/auth/callback';
const SESSION_MS=30*60*1000, PAIR_MS=5*60*1000, LIMIT=32768;
const encoder=new TextEncoder(), decoder=new TextDecoder();
const ID=/^[a-f0-9-]{36}$/, OPAQUE=/^[A-Za-z0-9_-]{32,128}$/;
const clientValid=x=>typeof x==='string'&&/^forma-app-[a-f0-9]{32}$/.test(x);
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
function unb64(s){if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error('Invalid encoding'); return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),x=>x.charCodeAt(0));}
const random=(n=32)=>b64(crypto.getRandomValues(new Uint8Array(n)));
const hash=async s=>b64(await crypto.subtle.digest('SHA-256',encoder.encode(s)));
const eq=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&[...a].reduce((result,c,i)=>result|(c.charCodeAt(0)^b.charCodeAt(i)),0)===0;
const secureHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
function reply(body,status=200,extra={}){return Response.json(body,{status,headers:{...secureHeaders,...extra}});}
function fail(status,error){return reply({error},status);}
function redirect(location,cookies=[]){const headers=new Headers({...secureHeaders,Location:location});for(const c of cookies)headers.append('Set-Cookie',c);return new Response(null,{status:303,headers});}
const cookie=(name,value,seconds)=>name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds;
const clear=name=>cookie(name,'',0);
function getCookie(request,name){const fields=(request.headers.get('Cookie')||'').split(';').map(c=>c.trim());const vals=fields.filter(x=>x.startsWith(name+'=')).map(x=>x.slice(name.length+1));return vals.length===1&&OPAQUE.test(vals[0])?vals[0]:null;}
function bad(message,status=400){const e=new Error(message);e.status=status;throw e;}
async function body(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))bad('Expected JSON',415);
 const reader=request.body?.getReader();if(!reader)bad('Missing body');let size=0,parts=[];
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>LIMIT*3){await reader.cancel();bad('Request too large',413);}parts.push(value);}
 const bytes=new Uint8Array(size);let off=0;for(const p of parts){bytes.set(p,off);off+=p.byteLength;}let data;try{data=JSON.parse(decoder.decode(bytes));}catch{bad('Invalid JSON');}
 if(!data||typeof data!=='object'||Array.isArray(data))bad('Invalid JSON');return data;
}
function exact(data,keys){if(Object.keys(data).sort().join(',')!==[...keys].sort().join(','))bad('Unexpected fields');}
const textValue=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max&&!/[\u0000-\u001f\u007f]/.test(s);
function projectFields(d){if(!textValue(d.name,80)||!['native','hosted'].includes(d.kind)||typeof d.code!=='string'||encoder.encode(d.code).length>LIMIT)bad('Name, type or code is invalid');return [d.name.trim(),d.kind,d.code];}
const q=(db,sql,...args)=>db.prepare(sql).bind(...args);
async function clean(db,now){await db.batch([q(db,'DELETE FROM login_transactions WHERE expires_at<=?',now),q(db,'DELETE FROM pair_codes WHERE expires_at<=? OR session_hash IN (SELECT id_hash FROM sessions WHERE expires_at<=?)',now,now),q(db,'DELETE FROM devices WHERE session_hash IN (SELECT id_hash FROM sessions WHERE expires_at<=?)',now),q(db,'DELETE FROM sessions WHERE expires_at<=?',now)]);}
async function principal(request,db,{browserOnly=false}={}){
 const auth=request.headers.get('Authorization'), raw=getCookie(request,'__Host-link_session'), now=Date.now();
 if(auth){
  if(browserOnly||raw||!auth.startsWith('Bearer ')||!OPAQUE.test(auth.slice(7)))bad('Authentication required',401);
  const row=await q(db,'SELECT s.*,d.id AS device_id FROM devices d JOIN sessions s ON s.id_hash=d.session_hash WHERE d.token_hash=? AND s.expires_at>?',await hash(auth.slice(7)),now).first();
  if(!row)bad('Pairing expired. Sign in again.',401);return row;
 }
 if(!raw)bad('Sign in with Forma first',401);
 const row=await q(db,'SELECT * FROM sessions WHERE id_hash=? AND expires_at>?',await hash(raw),now).first();
 if(!row)bad('Sign-in expired. Sign in again.',401);return row;
}
async function fetchJson(fetcher,url,options={}){
 const result=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(15000),...options});
 if(!result.ok)bad('Forma could not complete sign-in',502);
 return result.json();
}
export async function verifyIdToken(token,keys,clientId,nonce,now=Date.now()){
 if(typeof token!=='string'||token.length>16000)bad('Invalid identity token',401);
 try{
  const parts=token.split('.');if(parts.length!==3)throw Error();
  const header=JSON.parse(decoder.decode(unb64(parts[0]))),claims=JSON.parse(decoder.decode(unb64(parts[1])));
  if(header.alg!=='ES256'||typeof header.kid!=='string'||header.crit!==undefined)throw Error();
  const candidates=keys.keys?.filter(k=>k.kid===header.kid&&k.kty==='EC'&&k.crv==='P-256'&&(!k.alg||k.alg==='ES256')&&(!k.use||k.use==='sig'))||[];
  if(candidates.length!==1)throw Error();
  const key=await crypto.subtle.importKey('jwk',candidates[0],{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,unb64(parts[2]),encoder.encode(parts[0]+'.'+parts[1])))throw Error();
  const t=Math.floor(now/1000), audiences=Array.isArray(claims.aud)?claims.aud:[claims.aud];
  if(claims.iss!==ISSUER||!audiences.includes(clientId)||(audiences.length>1&&claims.azp!==clientId)||(claims.azp!==undefined&&claims.azp!==clientId)||!eq(claims.nonce,nonce)||typeof claims.sub!=='string'||!claims.sub.length||claims.sub.length>256||!Number.isInteger(claims.exp)||!Number.isInteger(claims.iat)||claims.exp<=t||claims.iat>t+30||claims.iat<t-330||(claims.nbf!==undefined&&(!Number.isInteger(claims.nbf)||claims.nbf>t+30)))throw Error();
  return claims;
 }catch{bad('Invalid Forma identity token',401);}
}
export function makeWorker(fetcher=fetch){return {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname,method=request.method,db=env.LINK_DB;
 try{
  if(url.origin!==ORIGIN)return fail(421,'Use the official Link Studio hostname');
  // Public assets and policy remain reachable during setup.
  if(path==='/_worker.js'||path.startsWith('/_worker.js/'))return fail(404,'Not found');
  if(!path.startsWith('/api/')&&!path.startsWith('/auth/')){
   const asset=await env.ASSETS.fetch(request);
   const headers=new Headers(asset.headers);for(const [k,v] of Object.entries(secureHeaders))headers.set(k,v);
   return new Response(asset.body,{status:asset.status,headers});
  }
  if(path==='/api/status'&&method==='GET'){
   let storage=false;try{if(db){await q(db,'SELECT id_hash FROM sessions LIMIT 1').first();storage=true;}}catch{}
   return reply({service:'Link Cloud',version:'0.2.0-alpha.1',storage,forma:storage&&clientValid(env.FORMA_CLIENT_ID)});
  }
  if(!db||!clientValid(env.FORMA_CLIENT_ID))return fail(503,'Link Cloud is awaiting database and Forma registration');
  if(!['GET','POST','PUT','DELETE'].includes(method))return fail(405,'Method not allowed');
  const origin=request.headers.get('Origin');
  if(method!=='GET'&&origin!==ORIGIN){
    // Native calls send no Origin and only use a pairing code or scoped bearer.
    if(origin||(!request.headers.get('Authorization')&&path!=='/api/device/claim'))return fail(403,'Invalid request origin');
  }
  const now=Date.now();
  if(method==='GET'&&path==='/auth/login'){
   await clean(db,now);
   const id=random(),state=random(),nonce=random(),verifier=random();
   await q(db,'INSERT INTO login_transactions VALUES(?,?,?,?,?)',await hash(id),state,nonce,verifier,now+PAIR_MS).run();
   const auth=new URL(ISSUER+'/api/auth/oauth2/authorize');
   auth.search=new URLSearchParams({client_id:env.FORMA_CLIENT_ID,redirect_uri:CALLBACK,response_type:'code',scope:'openid profile',state,nonce,code_challenge:await hash(verifier),code_challenge_method:'S256'});
   return redirect(auth.href,[cookie('__Host-link_oauth',id,300)]);
  }
  if(method==='GET'&&path==='/auth/callback'){
   const id=getCookie(request,'__Host-link_oauth'),params=url.searchParams;
   if(!id)return redirect('/?auth=failed',[clear('__Host-link_oauth')]);
   // Atomically consume the transaction even on a denied/invalid callback.
   const transaction=await q(db,'DELETE FROM login_transactions WHERE id_hash=? AND expires_at>? RETURNING *',await hash(id),now).first();
   if(!transaction||params.has('error')||params.getAll('state').length!==1||!eq(params.get('state'),transaction.state)||params.getAll('iss').length!==1||params.get('iss')!==ISSUER||params.getAll('code').length!==1||!/^[A-Za-z0-9_-]{16,256}$/.test(params.get('code')||''))return redirect('/?auth=failed',[clear('__Host-link_oauth')]);
   try{
    const tokens=await fetchJson(fetcher,ISSUER+'/api/auth/oauth2/token',{method:'POST',body:new URLSearchParams({grant_type:'authorization_code',client_id:env.FORMA_CLIENT_ID,redirect_uri:CALLBACK,code:params.get('code'),code_verifier:transaction.verifier})});
    if(tokens.token_type!=='Bearer'||typeof tokens.access_token!=='string'||tokens.refresh_token)bad('Invalid token',401);
    const keys=await fetchJson(fetcher,ISSUER+'/api/auth/jwks');
    const claims=await verifyIdToken(tokens.id_token,keys,env.FORMA_CLIENT_ID,transaction.nonce);
    const profile=await fetchJson(fetcher,ISSUER+'/api/auth/oauth2/userinfo',{headers:{Authorization:'Bearer '+tokens.access_token}});
    if(profile.sub!==claims.sub)bad('Forma subject mismatch',401);
    const raw=random(),display=textValue(profile.name,100)?profile.name.trim():'Forma developer';
    const old=getCookie(request,'__Host-link_session');
    if(old){const oldHash=await hash(old);await db.batch([q(db,'DELETE FROM pair_codes WHERE session_hash=?',oldHash),q(db,'DELETE FROM devices WHERE session_hash=?',oldHash),q(db,'DELETE FROM sessions WHERE id_hash=?',oldHash)]);}
    await q(db,'INSERT INTO sessions VALUES(?,?,?,?)',await hash(raw),claims.sub,display,now+SESSION_MS).run();
    return redirect('/',[clear('__Host-link_oauth'),cookie('__Host-link_session',raw,SESSION_MS/1000)]);
   }catch{return redirect('/?auth=failed',[clear('__Host-link_oauth')]);}
  }
  if(path==='/api/device/claim'&&method==='POST'){
   const d=await body(request);exact(d,['code','name']);if(!OPAQUE.test(d.code||'')||!textValue(d.name,64))bad('Invalid code or name');
   const code=await q(db,'DELETE FROM pair_codes WHERE code_hash=? AND expires_at>? AND session_hash IN (SELECT id_hash FROM sessions WHERE expires_at>?) RETURNING session_hash',await hash(d.code),now,now).first();
   if(!code)bad('Pairing code expired or already used',401);
   const token=random(),id=crypto.randomUUID(),tokenHash=await hash(token);
   const session=await q(db,'SELECT * FROM sessions WHERE id_hash=? AND expires_at>?',code.session_hash,now).first();
   if(!session)bad('Sign-in expired',401);
   const inserted=await q(db,'INSERT INTO devices(id,token_hash,session_hash,name,last_seen) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM sessions WHERE id_hash=? AND expires_at>?) AND (SELECT count(*) FROM devices WHERE session_hash=?)<8 RETURNING id',id,tokenHash,code.session_hash,d.name.trim(),now,code.session_hash,now,code.session_hash).first();
   if(!inserted)bad('Device limit reached or session expired',409);
   return reply({token,id,displayName:session.display_name,expiresAt:session.expires_at});
  }
  const p=await principal(request,db,{browserOnly:path==='/api/session/logout'||path==='/api/device/pair'||path==='/api/devices'||path.startsWith('/api/devices/')});
  if(path==='/api/session'&&method==='GET')return reply({displayName:p.display_name,expiresAt:p.expires_at,device:!!p.device_id});
  if(path==='/api/session/logout'&&method==='POST'){
   exact(await body(request),[]);
   await db.batch([q(db,'DELETE FROM pair_codes WHERE session_hash=?',p.id_hash),q(db,'DELETE FROM devices WHERE session_hash=?',p.id_hash),q(db,'DELETE FROM sessions WHERE id_hash=?',p.id_hash)]);
   return reply({ok:true},200,{'Set-Cookie':clear('__Host-link_session')});
  }
  if(path==='/api/device/pair'&&method==='POST'){
   exact(await body(request),[]);const code=random(24),expiresAt=Math.min(now+PAIR_MS,p.expires_at);
   await db.batch([q(db,'DELETE FROM pair_codes WHERE session_hash=?',p.id_hash),q(db,'INSERT INTO pair_codes VALUES(?,?,?)',await hash(code),p.id_hash,expiresAt)]);
   return reply({code,expiresAt},201);
  }
  if(path==='/api/devices'&&method==='GET'){
   const {results}=await q(db,'SELECT id,name,last_seen,port_count FROM devices WHERE session_hash=? ORDER BY last_seen DESC',p.id_hash).all();
   return reply({devices:results});
  }
  if(path.startsWith('/api/devices/')&&method==='DELETE'){
   const id=path.split('/').pop();if(!ID.test(id))bad('Invalid device');
   await q(db,'DELETE FROM devices WHERE id=? AND session_hash=?',id,p.id_hash).run();return reply({ok:true});
  }
  if(path==='/api/device/disconnect'&&method==='POST'&&p.device_id){
   exact(await body(request),[]);await q(db,'DELETE FROM devices WHERE id=? AND session_hash=?',p.device_id,p.id_hash).run();return reply({ok:true});
  }
  if(path==='/api/device/heartbeat'&&method==='POST'&&p.device_id){
   const d=await body(request);exact(d,['portCount']);if(!Number.isInteger(d.portCount)||d.portCount<0||d.portCount>64)bad('Invalid port count');
   await q(db,'UPDATE devices SET last_seen=?,port_count=? WHERE id=? AND session_hash=?',now,d.portCount,p.device_id,p.id_hash).run();return reply({ok:true,expiresAt:p.expires_at});
  }
  if(path==='/api/projects'&&method==='GET'){
   const {results}=await q(db,'SELECT id,name,kind,revision,updated_at FROM projects WHERE subject=? ORDER BY updated_at DESC LIMIT 50',p.subject).all();return reply({projects:results});
  }
  if(path==='/api/projects'&&method==='POST'){
   const d=await body(request);exact(d,['name','kind','code']);const fields=projectFields(d),id=crypto.randomUUID();
   const row=await q(db,'INSERT INTO projects(id,subject,name,kind,code,updated_at) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM projects WHERE subject=?)<50 RETURNING id,name,kind,revision,updated_at',id,p.subject,...fields,now,p.subject).first();
   if(!row)bad('Project limit reached',409);return reply(row,201);
  }
  if(path.startsWith('/api/projects/')){
   const id=path.split('/').pop();if(!ID.test(id))bad('Invalid project');
   if(method==='GET'){
    const row=await q(db,'SELECT id,name,kind,code,revision,updated_at FROM projects WHERE id=? AND subject=?',id,p.subject).first();return row?reply(row):fail(404,'Project not found');
   }
   if(method==='PUT'){
    const d=await body(request);exact(d,['name','kind','code','revision']);if(!Number.isInteger(d.revision)||d.revision<1)bad('Invalid revision');
    const row=await q(db,'UPDATE projects SET name=?,kind=?,code=?,revision=revision+1,updated_at=? WHERE id=? AND subject=? AND revision=? RETURNING id,name,kind,revision,updated_at',...projectFields(d),now,id,p.subject,d.revision).first();
    if(!row){const exists=await q(db,'SELECT id FROM projects WHERE id=? AND subject=?',id,p.subject).first();return fail(exists?409:404,exists?'Project changed elsewhere. Reload before saving.':'Project not found');}return reply(row);
   }
   if(method==='DELETE'){
    const d=await body(request);exact(d,['revision']);if(!Number.isInteger(d.revision)||d.revision<1)bad('Invalid revision');
    const deleted=await q(db,'DELETE FROM projects WHERE id=? AND subject=? AND revision=? RETURNING id',id,p.subject,d.revision).first();return deleted?reply({ok:true}):fail(409,'Project missing or changed. Reload first.');
   }
  }
  return fail(404,'Not found');
 }catch(e){return fail(Number.isInteger(e.status)?e.status:500,e.status?e.message:'Link Cloud could not complete the request');}
}}}
export default makeWorker();
