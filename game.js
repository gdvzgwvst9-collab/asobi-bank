export const MAX=1000000000;
export const MIN=-MAX;
export const MAX_PLAYERS=12;
export const MAX_HISTORY=40;
export const validMoney=n=>Number.isSafeInteger(n)&&n>=MIN&&n<=MAX;
export const validAmount=n=>Number.isSafeInteger(n)&&n>0&&n<=MAX;
const validName=name=>typeof name==='string'&&name.trim().length>0&&name.length<=24;
const clone=r=>JSON.parse(JSON.stringify(r));
export const compatible=r=>!!r?.players&&Object.hasOwn(r.players,r.bank);
function requireCompatible(r){if(!compatible(r))throw Error('旧バージョンのルームです。新しいルームを作成してください。');}
export function newRoom(bank,title,unit,initial,bankName){
 if(!bank||typeof title!=='string'||title.length>40||typeof unit!=='string'||!unit.trim()||unit.length>12||!validMoney(initial)||!validName(bankName))throw Error('設定を確認してください');
 return {bank,title,unit,initial,started:false,players:{[bank]:{name:bankName,money:initial}},history:[],revision:0};
}
export function join(r,actor,name){
 requireCompatible(r);
 if(Object.hasOwn(r.players,actor))return r;
 if(r.started)throw Error('ゲーム開始後は新規参加できません');
 if(Object.keys(r.players).length>=MAX_PLAYERS)throw Error('参加人数の上限に達しました');
 if(!validName(name))throw Error('名前を確認してください');
 const n=clone(r);n.players[actor]={name,money:r.initial};n.revision++;return n;
}
export function start(r,actor){
 requireCompatible(r);
 if(actor!==r.bank)throw Error('銀行係のみ開始できます');
 if(r.started)return r;
 if(Object.keys(r.players).length<2)throw Error('もう1人以上の参加者が必要です');
 return {...r,started:true,revision:r.revision+1};
}
export function transact(r,actor,type,targets,amount){
 requireCompatible(r);
 if(!r.started)throw Error('ゲーム開始前です');
 if(!validAmount(amount))throw Error('金額は1以上10億以下の整数を入力してください');
 const sending=type==='send',bankOperation=type==='give'||type==='take';
 if(!(sending&&Object.hasOwn(r.players,actor))&&!(bankOperation&&actor===r.bank))throw Error('操作権限がありません');
 if(!Array.isArray(targets)||targets.length<1||targets.length>MAX_PLAYERS||new Set(targets).size!==targets.length||(sending&&targets.length!==1))throw Error('相手を選択してください');
 if(targets.some(id=>!Object.hasOwn(r.players,id)||(sending&&id===actor)))throw Error('相手を確認してください');
 const n=clone(r);
 if(sending){
  n.players[actor].money-=amount;
  if(!validMoney(n.players[actor].money))throw Error('所持金が下限（−10億）を超えます');
 }
 for(const id of targets){
  n.players[id].money+=type==='take'?-amount:amount;
  if(!validMoney(n.players[id].money))throw Error('所持金が上限または下限（±10億）を超えます');
 }
 n.history=[{actor,type,targets:[...targets],amount},...r.history].slice(0,MAX_HISTORY);
 n.revision++;return n;
}
