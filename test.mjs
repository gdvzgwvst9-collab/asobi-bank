import assert from 'node:assert/strict';
import {newRoom,join,start,transact,validMoney,validAmount,MAX,MIN} from './game.js';
let r=newRoom('bank','test','G',10000,'銀行係');
assert.deepEqual(r.players.bank,{name:'銀行係',money:10000});
assert.throws(()=>start(r,'bank'));
r=join(r,'a','A');r=join(r,'b','B');
assert.throws(()=>transact(r,'a','send',['b'],1));
assert.throws(()=>start(r,'a'));
r=start(r,'bank');assert.throws(()=>join(r,'d','D'));
let before=r;
r=transact(r,'bank','send',['a'],15000);
assert.equal(before.players.bank.money,10000);
assert.equal(r.players.bank.money,-5000);assert.equal(r.players.a.money,25000);
r=transact(r,'a','send',['bank'],1000);
assert.equal(r.players.a.money,24000);assert.equal(r.players.bank.money,-4000);
r=transact(r,'bank','give',['a','b'],1000);
assert.deepEqual(Object.values(r.players).map(p=>p.money),[-4000,25000,11000]);
r=transact(r,'bank','give',['bank'],1000);
assert.equal(r.players.bank.money,-3000);
r=transact(r,'bank','take',['b','bank'],15000);
assert.equal(r.players.b.money,-4000);assert.equal(r.players.bank.money,-18000);
for(const f of [
 ()=>transact(r,'a','give',['b'],1),
 ()=>transact(r,'a','take',['b'],1),
 ()=>transact(r,'a','send',['a'],1),
 ()=>transact(r,'bank','send',['bank'],1),
 ()=>transact(r,'a','send',['b','bank'],1),
 ()=>transact(r,'a','send',['z'],1),
 ()=>transact(r,'a','send',['b'],0),
 ()=>transact(r,'a','send',['b'],-1),
 ()=>transact(r,'a','send',['b'],0.5),
 ()=>transact(r,'bank','give',['a','a'],1),
 ()=>transact(r,'bank','give',['a'],MAX),
 ()=>transact(r,'bank','take',['b'],MAX),
 ()=>transact(r,'bank','send',['a'],MAX)
])assert.throws(f);
assert.equal(validMoney(MIN),true);assert.equal(validAmount(MIN),false);
for(let i=0;i<50;i++)r=transact(r,'bank','give',['a'],1);
assert.equal(r.history.length,40);
let full=newRoom('bank','','G',-1,'Bank');
for(let i=0;i<11;i++)full=join(full,'p'+i,'P'+i);
assert.throws(()=>join(full,'x','X'));full=start(full,'bank');
full=transact(full,'bank','give',Object.keys(full.players),3);
assert.equal(Object.values(full.players).every(p=>p.money===2),true);
console.log('All game logic tests passed');
