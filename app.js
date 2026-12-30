import {config} from './firebase-config.js';
import {MAX,MIN,MAX_PLAYERS,validMoney,validAmount,compatible,newRoom,join,start,transact} from './game.js?v=0.4.0';
const VERSION='0.4.0';
const app=document.querySelector('#app'), status=document.querySelector('#status');
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n).toLocaleString('ja-JP');
let room,uid,onlineUid,code,db,fs,unsub,local=false,mode='send',busy=false,frame,shown=null,screen='home';
let selected=[],amount='1000',activeSession=0;
const msg=(s,ok=false)=>{status.textContent=s;status.classList.toggle('ok',ok)};
const randomCode=()=>String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
function err(e){return e.code==='permission-denied'?'アクセスできません。ルーム番号・参加状態・Firestoreルールを確認してください。':e.code==='unavailable'?'通信できません。接続を確認してください。':e.message||String(e)}
async function connect(){
 if(db){uid=onlineUid;return;}
 if(!config.apiKey)throw Error('firebase-config.js を設定してください。');
 const base='https://www.gstatic.com/firebasejs/11.10.0/';
 const [a,auth,f]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
 const instance=a.getApps().length?a.getApp():a.initializeApp(config);
 const au=auth.getAuth(instance);
 await au.authStateReady();
 const user=au.currentUser||(await auth.signInAnonymously(au)).user;
 uid=user.uid;onlineUid=uid;fs=f;db=f.getFirestore(instance);
}
function saveRoom(){if(!local)try{localStorage.setItem('asobi-room-v3',code)}catch{}}
function lastRoom(){try{return localStorage.getItem('asobi-room-v3')||''}catch{return ''}}
function cleanup(){if(unsub)unsub();unsub=null;activeSession++;cancelAnimationFrame(frame);shown=null;selected=[];amount='1000';mode='send';}
function home(){
 if(busy)return;cleanup();screen='home';msg('');
 app.innerHTML='<section><button id="create">ルームを作る</button><button id="join" class="secondary">ルームに参加する</button><button id="demo" class="secondary">デモで遊ぶ</button>'+(/^\d{6}$/.test(lastRoom())?'<button id="resume" class="secondary">前のルームに戻る</button>':'')+'</section><section><button id="updateApp" class="secondary update">アップデート</button><p class="version">ver. '+VERSION+'</p></section>';
 $('create').onclick=()=>setup(false);$('demo').onclick=()=>setup(true);$('join').onclick=joinForm;if($('resume'))$('resume').onclick=resume;
 $('updateApp').onclick=()=>guarded(checkUpdate);
}
function newerVersion(candidate,current){
 const a=candidate.split('.').map(Number),b=current.split('.').map(Number);
 for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i];}return false;
}
async function checkUpdate(){
 const response=await fetch('./version.json?t='+Date.now(),{cache:'no-store'});
 if(!response.ok)throw Error('アップデート情報を取得できません（version.json を確認してください）');
 const data=await response.json();
 if(typeof data.version!=='string'||!/^\d+\.\d+\.\d+$/.test(data.version))throw Error('アップデート情報が正しくありません');
 if(!newerVersion(data.version,VERSION)){msg('現在は最新版（ver. '+VERSION+'）です',true);return;}
 msg('最新版 ver. '+data.version+' を読み込みます',true);
 const url=new URL(location.href);url.searchParams.set('v',data.version);url.searchParams.set('update',String(Date.now()));location.replace(url.href);
}
async function guarded(fn){
 if(busy)return;busy=true;
 const buttons=[...app.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);msg('');
 try{await fn()}catch(e){msg(err(e))}
 finally{busy=false;buttons.forEach(b=>b.disabled=false);if(screen==='room'&&room&&$('exit'))$('exit').disabled=false;}
}
function setup(demo){
 local=demo;screen='setup';msg('');
 app.innerHTML='<section><h2>ルーム設定</h2><label>ゲーム名（任意）</label><input id="title" maxlength="40"><label>銀行係のプレイヤー名</label><input id="bankName" maxlength="24" value="銀行係"><label>通貨単位</label><input id="unit" maxlength="12" value="G"><label>初期所持金</label><input id="initial" type="number" min="-1000000000" max="1000000000" value="10000"><button id="go">作成する</button><button class="secondary" id="back">戻る</button></section>';
 $('back').onclick=home;$('go').onclick=()=>guarded(async()=>{
 const initial=Number($('initial').value),unit=$('unit').value.trim(),title=$('title').value.trim(),bankName=$('bankName').value.trim();
 if(!unit||!bankName||!$('initial').value.trim()||!validMoney(initial))throw Error('通貨単位と初期所持金を確認してください');
 if(local){uid='bank';code='DEMO';room=newRoom(uid,title,unit,initial,bankName);render();return;}
 await connect();
 const data=newRoom(uid,title,unit,initial,bankName);
 for(let i=0;i<12;i++){
  const candidate=randomCode(),ref=fs.doc(db,'rooms',candidate);
  try{
   await fs.runTransaction(db,async t=>{if((await t.get(ref)).exists())throw Error('collision');t.set(ref,data);});
   code=candidate;room=data;saveRoom();listen();render();return;
  }catch(e){if(e.message!=='collision'&&e.code!=='permission-denied')throw e;}
 }
 throw Error('ルーム作成に失敗しました。匿名認証・Firestoreルールを確認してください。');
 });
}
function joinForm(){
 local=false;screen='join';msg('');app.innerHTML='<section><h2>ルームに参加する</h2><label>6桁のルーム番号</label><input id="code" inputmode="numeric" maxlength="6"><label>名前</label><input id="name" maxlength="24"><button id="go">参加する</button><button id="back" class="secondary">戻る</button></section>';
 $('back').onclick=home;$('go').onclick=()=>guarded(async()=>{
  const c=$('code').value.trim(),name=$('name').value.trim();
  if(!/^\d{6}$/.test(c)||!name)throw Error('番号と名前を確認してください');
  await connect();const ref=fs.doc(db,'rooms',c);
  room=await fs.runTransaction(db,async t=>{
   const s=await t.get(ref);if(!s.exists())throw Error('ルームがありません');
   const old=s.data(),next=join(old,uid,name);if(next!==old)t.set(ref,next);return next;
  });
  code=c;saveRoom();listen();render();
 });
}
function resume(){return guarded(async()=>{
 local=false;await connect();const c=lastRoom();if(!/^\d{6}$/.test(c))throw Error('前のルームがありません');
 const s=await fs.getDoc(fs.doc(db,'rooms',c));if(!s.exists())throw Error('前のルームがありません');
 const r=s.data();if(!compatible(r))throw Error('旧バージョンのルームです。新しいルームを作成してください。');if(!Object.hasOwn(r.players,uid))throw Error('前の参加情報がありません');
 code=c;room=r;listen();render();
})}
function listen(){
 if(unsub)unsub();const session=++activeSession;
 unsub=fs.onSnapshot(fs.doc(db,'rooms',code),s=>{
  if(session!==activeSession)return;if(!s.exists()){msg('ルームがありません');return;}
  const r=s.data();if(!compatible(r)){msg('旧バージョンのルームです。新しいルームを作成してください。');return;}if(!Object.hasOwn(r.players,uid)){msg('参加情報を確認できません');return;}
  if(room&&r.revision<room.revision)return;
  room=r;render();
 },e=>{if(session===activeSession)msg(err(e))});
}
async function update(fn){
 if(local){room=fn(room);render();return}
 const ref=fs.doc(db,'rooms',code);
 const next=await fs.runTransaction(db,async t=>{
  const s=await t.get(ref);if(!s.exists())throw Error('ルームがありません');
  const old=s.data(),r=fn(old);if(r!==old)t.set(ref,r);return r;
 });
 if(!room||room.revision<=next.revision){room=next;render()}
}
function render(){
 screen='room';const bank=uid===room.bank,players=Object.entries(room.players),me=room.players[uid];
 if(!compatible(room)||!me)return msg('参加情報を確認できません。新しいルームを作成してください。');
 const bankAction=bank&&mode!=='send',kind=bankAction?mode:'send';
 const balance=me.money,unit=esc(room.unit),old=shown===null?balance:shown;cancelAnimationFrame(frame);
 const name=id=>room.players[id]?.name||'プレイヤー';
 const displayName=id=>name(id)+(id===room.bank?'（銀行係）':'')+(id===uid?'・自分':'');
 const eligible=players.filter(([id])=>bankAction||id!==uid);
 selected=selected.filter(id=>eligible.some(([key])=>key===id));
 const history=room.history.map(h=>{
  const label=h.type==='give'?'支給':h.type==='take'?'没収':'送金',targets=h.targets.map(name).join('、');
  const detail=h.type==='take'?targets+' → 銀行':h.type==='give'?'銀行 → '+targets:name(h.actor)+' → '+targets;
  return '<div class="line"><span>'+label+'<small>'+esc(detail)+'</small></span><b>'+fmt(h.amount*h.targets.length)+' '+unit+'</b></div>';
 }).join('');
 let html='<section><small>'+esc(room.title||'ゲームルーム')+' ／ '+esc(code)+'</small><h2>'+esc(me.name)+'</h2>'+(bank?'<p class="role-note">銀行係 ＋ プレイヤー</p>':'');
 if(local)html+='<label>デモ：操作する役割</label><select id="role">'+players.map(([id,p])=>'<option value="'+esc(id)+'">'+esc(p.name)+(id===room.bank?'（銀行係）':'')+'</option>').join('')+'</select>';
 html+='</section>';
 if(!room.started){
  html+='<section><h2>参加者 '+players.length+'人</h2>'+players.map(([id])=>'<p>'+esc(displayName(id))+'</p>').join('')+(bank?'<button class="secondary" id="copy">ルーム番号をコピー</button>':'')+(local&&bank?'<button id="add">テスト参加者を追加</button>':'')+(bank?'<button id="start">ゲーム開始</button>':'銀行係の開始を待っています')+'</section>';
 }else{
  const labels={send:'自分のお金を送る',give:'銀行からお金をあげる',take:'銀行が没収する'};
  const note=kind==='give'?'銀行から支給します。自分の所持金は使いません。':kind==='take'?'選んだ相手から銀行へ回収します。':'自分の所持金から相手へ送ります。';
  const modeText={send:'送金',give:'あげる',take:'没収する'};
  html+='<section class="balance"><small>あなたの所持金</small><strong id="balance" class="'+(old<0?'negative':'')+'">'+fmt(old)+' '+unit+'</strong></section><section><h2>'+ (bank?'お金の操作':'お金を送る') +'</h2>'+
   (bank?'<div class="mode-buttons" role="group" aria-label="操作を選択">'+['send','give','take'].map(m=>'<button type="button" data-mode="'+m+'" class="'+(kind===m?'active':'')+'" aria-pressed="'+(kind===m)+'">'+modeText[m]+'</button>').join('')+'</div><p class="mode-note">'+note+'</p>':'')+
   '<label>'+(kind==='give'?'支給する相手':kind==='take'?'没収する相手':'送金する相手')+'</label>'+(bankAction?'<button id="all" class="secondary">全員選択／解除</button>':'')+
   eligible.map(([id,p])=>'<label class="line"><span>'+esc(displayName(id))+' <small class="'+(p.money<0?'negative':'')+'">'+fmt(p.money)+' '+unit+'</small></span><input type="'+(bankAction?'checkbox':'radio')+'" name="target" value="'+esc(id)+'" '+(selected.includes(id)?'checked':'')+'></label>').join('')+
   '<label>金額（'+(bankAction?'1人あたり':'送金額')+'）</label><input id="amount" inputmode="numeric" type="number" min="1" max="'+MAX+'" value="'+esc(amount)+'"><button id="send" class="'+(kind==='take'?'danger':'')+'">'+labels[kind]+'</button></section>';
 }
 html+='<section><h2>所持金ランキング</h2>'+[...players].sort((a,b)=>b[1].money-a[1].money).map(([id,p])=>'<div class="line"><span>'+esc(displayName(id))+'</span><b class="'+(p.money<0?'negative':'')+'">'+fmt(p.money)+' '+unit+'</b></div>').join('')+'</section><section><h2>取引履歴</h2>'+(history||'まだありません')+'</section><button id="exit" class="secondary">ホームに戻る</button>';
 app.innerHTML=html;
 $('exit').onclick=home;
 if($('role')){$('role').value=uid;$('role').onchange=e=>{if(busy){e.target.value=uid;return;}uid=e.target.value;shown=null;selected=[];mode='send';render()}};
 if($('copy'))$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(code);msg('コピーしました',true)}catch{msg('ルーム番号：'+code)}};
 if($('add'))$('add').onclick=()=>guarded(async()=>{if(players.length>=MAX_PLAYERS)throw Error('参加人数の上限です');await update(r=>join(r,'p'+players.length,'プレイヤー'+players.length))});
 if($('start'))$('start').onclick=()=>guarded(()=>update(r=>start(r,uid)));
 document.querySelectorAll('[data-mode]').forEach(el=>el.onclick=()=>{if(busy)return;mode=el.dataset.mode;selected=[];msg('');render()});
 if($('all'))$('all').onclick=()=>{if(busy)return;selected=selected.length===eligible.length?[]:eligible.map(([id])=>id);document.querySelectorAll('[name=target]').forEach(el=>{el.checked=selected.includes(el.value)})};
 if($('amount'))$('amount').oninput=e=>amount=e.target.value;
 document.querySelectorAll('[name=target]').forEach(el=>el.onchange=()=>selected=[...document.querySelectorAll('[name=target]:checked')].map(x=>x.value));
 if($('send'))$('send').onclick=()=>guarded(async()=>{
  const targets=[...selected],a=Number(amount),actor=uid,type=kind;
  if(!amount.trim()||!targets.length||!validAmount(a))throw Error('相手と金額を確認してください');
  await update(r=>transact(r,actor,type,targets,a));
  selected=[];document.querySelectorAll('[name=target]').forEach(el=>el.checked=false);msg('取引完了',true);
 });
 if($('balance')){
  if(old!==balance){
   const t=performance.now();
   const tick=now=>{const k=Math.min(1,(now-t)/500);shown=Math.round(old+(balance-old)*(1-(1-k)**3));if($('balance')){$('balance').textContent=fmt(shown)+' '+room.unit;$('balance').classList.toggle('negative',shown<0)}if(k<1)frame=requestAnimationFrame(tick)};
   frame=requestAnimationFrame(tick);
  }else shown=balance;
 }else shown=balance;
}
home();
