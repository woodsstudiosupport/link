import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { makeWorker, verifyIdToken } from '../public/_worker.js';
const origin='https://linkstudio.pages.dev',issuer='https://formaaccount.pages.dev',client='forma-app-'+'a'.repeat(32);
const encode=new TextEncoder();
const sha=async value=>Buffer.from(await crypto.subtle.digest('SHA-256',encode.encode(value))).toString('base64url');
const pack=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
function context(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON;');sqlite.exec(readFileSync(new URL('../migrations/0001_link.sql',import.meta.url),'utf8'));
 const db={prepare(sql){return {bind(...args){const s=sqlite.prepare(sql);return {first:async()=>s.get(...args)??null,all:async()=>({results:s.all(...args)}),run:async()=>s.run(...args)}}}},async batch(items){sqlite.exec('BEGIN');try{const r=[];for(const item of items)r.push(await item.run());sqlite.exec('COMMIT');return r;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const env={LINK_DB:db,FORMA_CLIENT_ID:client,ASSETS:{fetch:async()=>new Response('public')}};
 async function addSession(raw,sub){await db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').bind(await sha(raw),sub,'Developer',Date.now()+1800000).run();}
 return {sqlite,db,env,addSession};
}
const browserToken='a'.repeat(43),otherToken='b'.repeat(43);
async function req(worker,env,path,method='GET',data,options={}){
 const headers={...(options.browser===false?{}:{Cookie:'__Host-link_session='+(options.cookie||browserToken),Origin:origin}),...options.headers};
 if(data!==undefined)headers['Content-Type']='application/json';
 return worker.fetch(new Request(origin+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data)}),env);
}
test('configuration fails closed; public assets still served',async()=>{
 const worker=makeWorker(),{env}=context();
 const r=await req(worker,{...env,FORMA_CLIENT_ID:''},'/api/status');assert.equal((await r.json()).forma,false);
 assert.equal((await req(worker,{...env,FORMA_CLIENT_ID:''},'/api/projects')).status,503);
 assert.equal(await (await req(worker,env,'/')).text(),'public');
 assert.equal((await req(worker,env,'/_worker.js')).status,404);
});
test('account-isolated projects, revision conflict, and delete',async()=>{
 const worker=makeWorker(),c=context();await c.addSession(browserToken,'sub-a');await c.addSession(otherToken,'sub-b');
 let response=await req(worker,c.env,'/api/projects','POST',{name:'Arduino test',kind:'native',code:'void setup(){}'});assert.equal(response.status,201);let p=await response.json();
 assert.equal((await (await req(worker,c.env,'/api/projects','GET',undefined,{cookie:otherToken})).json()).projects.length,0);
 assert.equal((await req(worker,c.env,'/api/projects/'+p.id,'GET',undefined,{cookie:otherToken})).status,404);
 assert.equal((await req(worker,c.env,'/api/projects/'+p.id,'PUT',{name:'B',kind:'native',code:'x',revision:1},{cookie:otherToken})).status,404);
 response=await req(worker,c.env,'/api/projects/'+p.id,'PUT',{name:'Changed',kind:'hosted',code:'export default ()=>{}',revision:1});assert.equal(response.status,200);assert.equal((await response.json()).revision,2);
 assert.equal((await req(worker,c.env,'/api/projects/'+p.id,'PUT',{name:'stale',kind:'native',code:'x',revision:1})).status,409);
 assert.equal((await req(worker,c.env,'/api/projects/'+p.id,'DELETE',{revision:2})).status,200);
 assert.equal((await req(worker,c.env,'/api/projects/'+p.id)).status,404);
});
test('pairing, scoped bearer, revocation, CSRF, and session expiry',async()=>{
 const worker=makeWorker(),c=context();await c.addSession(browserToken,'sub-a');
 assert.equal((await req(worker,c.env,'/api/device/pair','POST',{}, {headers:{Origin:'https://attacker.example'}})).status,403);
 const pair=await (await req(worker,c.env,'/api/device/pair','POST',{})).json();
 const claim=await req(worker,c.env,'/api/device/claim','POST',{code:pair.code,name:'Test PC'},{browser:false});assert.equal(claim.status,200);
 const pc=await claim.json(),opts={browser:false,headers:{Authorization:'Bearer '+pc.token}};
 assert.equal((await req(worker,c.env,'/api/device/claim','POST',{code:pair.code,name:'Replay'},{browser:false})).status,401);
 assert.equal((await req(worker,c.env,'/api/device/heartbeat','POST',{portCount:2},opts)).status,200);
 assert.equal((await req(worker,c.env,'/api/device/pair','POST',{},opts)).status,401);
 assert.equal((await req(worker,c.env,'/api/projects','GET',undefined,opts)).status,200);
 assert.equal((await (await req(worker,c.env,'/api/devices')).json()).devices[0].port_count,2);
 assert.equal((await req(worker,c.env,'/api/session/logout','POST',{})).status,200);
 assert.equal((await req(worker,c.env,'/api/projects','GET',undefined,opts)).status,401);
 assert.equal((await req(worker,c.env,'/api/projects')).status,401);
});
test('Forma authorization uses real S256, nonce, one-time cookie and signed ES256 identity',async()=>{
 const c=context(),keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);jwk.kid='test';jwk.alg='ES256';
 let nonce,challenge,exchange=0;
 async function sign(claims){let payload=pack({alg:'ES256',kid:'test'})+'.'+pack(claims);return payload+'.'+Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,encode.encode(payload))).toString('base64url');}
 const worker=makeWorker(async(url,opts)=>{
  if(url.endsWith('/token')){exchange++;assert.equal(await sha(opts.body.get('code_verifier')),challenge);assert.equal(opts.body.get('redirect_uri'),origin+'/auth/callback');const now=Math.floor(Date.now()/1000);return Response.json({token_type:'Bearer',access_token:'test-token',id_token:await sign({iss:issuer,aud:client,sub:'verified-sub',nonce,iat:now,exp:now+300})});}
  if(url.endsWith('/jwks'))return Response.json({keys:[jwk]});
  if(url.endsWith('/userinfo'))return Response.json({sub:'verified-sub',name:'Test Developer'});
  throw Error('Unexpected request');
 });
 const start=await req(worker,c.env,'/auth/login','GET',undefined,{browser:false});assert.equal(start.status,303);
 const url=new URL(start.headers.get('location'));assert.equal(url.origin,issuer);assert.equal(url.searchParams.get('code_challenge_method'),'S256');nonce=url.searchParams.get('nonce');challenge=url.searchParams.get('code_challenge');
 const cookie=start.headers.get('set-cookie').split(';')[0],state=url.searchParams.get('state');
 const path='/auth/callback?'+new URLSearchParams({state,iss:issuer,code:'c'.repeat(32)});
 const callback=await req(worker,c.env,path,'GET',undefined,{browser:false,headers:{Cookie:cookie}});assert.equal(callback.headers.get('location'),'/');assert.equal(exchange,1);
 const session=callback.headers.getSetCookie().find(p=>p.startsWith('__Host-link_session=')).split(';')[0];
 assert.equal((await (await req(worker,c.env,'/api/session','GET',undefined,{browser:false,headers:{Cookie:session}})).json()).displayName,'Test Developer');
 assert.match((await req(worker,c.env,path,'GET',undefined,{browser:false,headers:{Cookie:cookie}})).headers.get('location'),/failed/);assert.equal(exchange,1);
 const now=Math.floor(Date.now()/1000);const wrong=await sign({iss:issuer,aud:client,sub:'x',nonce:'wrong',iat:now,exp:now+300});
 await assert.rejects(verifyIdToken(wrong,{keys:[jwk]},client,nonce),/Invalid Forma/);
});
