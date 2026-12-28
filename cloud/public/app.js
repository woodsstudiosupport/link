const $=id=>document.getElementById(id);
let session=null, active=null, dirty=false, loading=false;
const setStatus=s=>$('status').textContent=s;
async function api(path,method='GET',body){
 const r=await fetch(path,{method,headers:body!==undefined?{'Content-Type':'application/json'}:{},body:body!==undefined?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});
 let data;try{data=await r.json();}catch{throw new Error('Server response unavailable.');}
 if(!r.ok){if(r.status===401&&session){session=null;showWelcome('Your session expired. Sign in again to continue. Unsaved code remains in this tab.');}throw new Error(data.error||'Request failed');}return data;
}
function showWelcome(message){$('welcome').hidden=false;$('workspace').hidden=true;$('signout').hidden=true;if(message)setStatus(message);}
function updateEditor(){
 const ready=!!active&&!loading;
 for(const id of ['name','kind','code','save','export'])$(id).disabled=!ready;$('delete').disabled=!ready||!active.id;
 $('revision').textContent=active?(active.id?'Revision '+active.revision:'Unsaved project')+(dirty?' · unsaved changes':''):'';
}
function setProject(project){active=project;dirty=false;$('name').value=project?.name||'';$('kind').value=project?.kind||'native';$('code').value=project?.code||'';$('editor-title').textContent=project?.name||'Select a project';updateEditor();}
const canDiscard=()=>!dirty||confirm('Discard unsaved edits?');
function make(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
async function refreshProjects(){
 const data=await api('/api/projects');$('projects').replaceChildren();
 for(const p of data.projects){const b=make('button',undefined,'project-item');b.setAttribute('aria-current',String(p.id===active?.id));b.append(make('b',p.name),make('small',p.kind==='native'?'INO':'JS'));b.onclick=()=>action(async()=>{if(canDiscard()){setProject(await api('/api/projects/'+p.id));await refreshProjects();}});$('projects').append(b);}
 if(!data.projects.length)$('projects').append(make('p','No saved projects yet.','subtle'));
}
async function refreshDevices(){
 const data=await api('/api/devices');$('devices').replaceChildren();
 for(const d of data.devices){const row=make('div',undefined,'device-row'),info=make('div');info.append(make('b',d.name),make('small',(Date.now()-d.last_seen<90000?'Online':'Not recently seen')+' · '+d.port_count+' serial port(s)'));const b=make('button','Disconnect','secondary');b.onclick=()=>action(async()=>{if(confirm('Disconnect this PC?')){await api('/api/devices/'+d.id,'DELETE');await refreshDevices();}});row.append(info,b);$('devices').append(row);}
 if(!data.devices.length)$('devices').append(make('p','No PCs paired.','subtle'));
}
async function action(f){if(loading)return;loading=true;updateEditor();try{setStatus('');await f();}catch(e){setStatus(e.message);}finally{loading=false;updateEditor();}}
for(const id of ['name','kind','code'])$(id).addEventListener('input',()=>{if(active){dirty=true;updateEditor();}});
$('new').onclick=()=>action(async()=>{if(!canDiscard())return;setProject({name:'Untitled project',kind:'native',code:'void setup() {\n}\n\nvoid loop() {\n}\n'});dirty=true;updateEditor();});
$('save').onclick=()=>action(async()=>{const data={name:$('name').value,kind:$('kind').value,code:$('code').value};let result;if(active.id)result=await api('/api/projects/'+active.id,'PUT',{...data,revision:active.revision});else result=await api('/api/projects','POST',data);setProject({...result,code:data.code});await refreshProjects();setStatus('Project saved.');});
$('delete').onclick=()=>action(async()=>{if(!active?.id||!confirm('Permanently delete this cloud project? Local files will not be affected.'))return;await api('/api/projects/'+active.id,'DELETE',{revision:active.revision});setProject(null);await refreshProjects();setStatus('Project deleted.');});
$('export').onclick=()=>{const name=($('name').value.replace(/[^A-Za-z0-9_-]+/g,'_').slice(0,60)||'LinkProject')+($('kind').value==='native'?'.ino':'.mjs');const u=URL.createObjectURL(new Blob([$('code').value],{type:'text/plain'}));const a=make('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
$('pair').onclick=()=>action(async()=>{const result=await api('/api/device/pair','POST',{});$('pair-code').textContent=result.code;$('pair-dialog').showModal();});
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('pair-code').textContent);$('copy').textContent='Copied';}catch{setStatus('Select and copy the pairing code manually.');}};
$('pair-dialog').addEventListener('close',()=>{$('pair-code').textContent='';$('copy').textContent='Copy code';if(session)action(refreshDevices);});
$('refresh').onclick=()=>action(async()=>{await refreshProjects();await refreshDevices();});
$('signout').onclick=()=>action(async()=>{if(!canDiscard())return;await api('/api/session/logout','POST',{});session=null;setProject(null);showWelcome('Signed out. Paired PCs disconnected.');});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
(async()=>{
 try{
 const status=await api('/api/status');
 $('readiness').textContent=status.forma?'Sign in with your Forma Account. No additional account is needed.':'Link Cloud is being configured. Forma sign-in will appear when the service is ready.';
 if(status.forma){$('login').classList.remove('disabled');$('login').removeAttribute('aria-disabled');}else return;
 if(new URL(location.href).searchParams.get('auth')==='failed'){setStatus('Forma sign-in was declined, expired or could not be verified. Please try again.');history.replaceState(null,'','/');}
 try{session=await api('/api/session');}catch{return;}
 $('welcome').hidden=true;$('workspace').hidden=false;$('signout').hidden=false;
 $('greeting').textContent='Welcome, '+session.displayName;
 $('session-note').textContent='Session expires '+new Date(session.expiresAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})+' · projects are private to your Forma account';
 await refreshProjects();await refreshDevices();
 }catch(e){$('readiness').textContent='Service unavailable. Please try again later.';setStatus(e.message);}
})();
