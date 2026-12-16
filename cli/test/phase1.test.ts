import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {FakeBand} from './fake-band';
import {Band} from '../src/session';
import {inspect} from '../src/package';
import {verifyRpk} from '../src/rpk/repack';
import {runInNewContext} from 'node:vm';

const pkg=await inspect('../TurnBand.rpk');
const skip=()=>{};
function fixture(options:Partial<ConstructorParameters<typeof FakeBand>[1]>={},wrong=false){
  const key=randomBytes(16);
  const mock=new FakeBand(key,{txWindow:3,chunkSize:512,ackDelayMs:3,...options});
  const band=new Band(mock.transport,wrong?randomBytes(16):key.slice().map(x=>x),options.noList?200:3000);
  return {mock,band};
}
test('RPK signatures, identity and version',()=>{
  assert.equal(pkg.id,'com.troy.turnband');
  assert.ok(pkg.cert);
  assert.equal(pkg.versionCode,2);
});
test('Modified RPK rejected',async()=>{
  const bytes=pkg.bytes.slice(); bytes[600]^=1;
  assert.equal((await verifyRpk(bytes)).ok,false);
});
test('SPP V2 simulation: auth, install, exact bytes, list, demo, remove',async()=>{
  const {band,mock}=fixture();
  try{
    await band.connect();
    assert.equal((await band.list()).length,0);
    const steps:number[]=[];
    assert.equal((await band.install(pkg,p=>steps.push(p))).update,false);
    assert.equal(steps.at(-1),100);
    assert.ok(mock.dataFrames>1);assert.equal(mock.received.type,64);
    assert.deepEqual(mock.received.rpk,pkg.bytes);
    assert.equal((await band.list())[0]?.id,pkg.id);
    assert.equal(await band.demo(skip,25),5);
    await band.uninstallTurn();
    assert.equal((await band.list()).length,0);
  } finally{await band.close();}
});
test('Wrong key stops before any transfer',async()=>{
  const {band,mock}=fixture({},true);
  try {await assert.rejects(band.connect(),/AuthKey/);assert.equal(mock.dataFrames,0);}
  finally {await band.close();}
});
test('NO_BOUND returned by device',async()=>{
  const {band,mock}=fixture({bound:{deviceId:'different'}});
  try {await assert.rejects(band.connect(),/NO_BOUND/);assert.equal(mock.dataFrames,0);}
  finally {await band.close();}
});
for (const [name,opt,err] of [
  ['No reply to app list',{noList:true},/20\/0/],
  ['Insufficient storage',{storage:{used:900000,total:1000000}},/20%/],
  ['Install refused',{reject:4},/Mã 4/],
  ['Band rejects signature',{result:2},/chữ ký/],
  ['Missing after transfer',{hide:true},/chưa thấy/],
] as const) test(name,async()=>{
  const {band,mock}=fixture(opt);
  try{
    await band.connect();await assert.rejects(band.install(pkg,skip),err);
    if(!('result' in opt || 'hide' in opt))assert.equal(mock.dataFrames,0);
  }finally{await band.close();}
});
function page(){
 const ux=readFileSync('../app/src/pages/index/index.ux','utf8');
 const js=readFileSync('../app/src/common/nav.js','utf8').replaceAll('export function','function');
 const code=ux.split('<script>')[1].split('</script>')[0].replace(/^import .*$/gm,'').replace('export default','page =');
 const acks:number[]=[];
 let buzz=0;
 const chan:any={send(o:any){assert.equal(typeof o.data,'object');acks.push(o.data.ack);o.success();}};
 const ctx:any={vibrator:{vibrate(){buzz++}},interconnect:{instance(){return chan}},setInterval,clearInterval};
 runInNewContext(js+'\n'+code,ctx);
 const p=Object.assign(ctx.page,ctx.page.private);p.onInit();
 return {p,chan,acks,buzz:()=>buzz};
}
test('Demo cycles, assets, accents, vibration and return',()=>{
 const {p,buzz}=page();p.onShow();
 try{
 for(let i=0;i<7;i++){p.tap();assert.equal(p.active,true);assert.ok(readFileSync('../app/src'+p.icon).length);}
 assert.equal(p.dir,'Đã đến');assert.equal(buzz(),3);p.tap();assert.equal(p.active,false);
 }finally{p.onDestroy();}
});
test('GPS message, ACK, mute, timeout, off route, finish and stop',()=>{
 const {p,chan,acks,buzz}=page();p.tap();
 const send=(turn:string,id:number,m=30)=>chan.onmessage({data:JSON.stringify({v:1,source:'gps',step:1,turn,id,m,road:'Lê Lợi',left:700,min:8})});
 send('right',1);send('right',2);
 assert.equal(p.status,'GPS');assert.equal(p.dir,'Rẽ phải');assert.equal(p.road1,'Lê Lợi');
 assert.equal(buzz(),1);assert.deepEqual(acks,[1,2]);p.tap();send('left',3);assert.equal(buzz(),1);
 p.liveAt-=20000;p.check();assert.equal(p.active,false);
 send('off',4);assert.equal(p.hint,'Lệch tuyến');send('finish',5);assert.equal(p.dir,'Đã đến');
 send('stop',6);assert.equal(p.active,false);send('right',7,-20);assert.equal(p.active,false);
 chan.onmessage({data:'bad'});assert.equal(acks.length,6);p.onDestroy();
});
for(const [receipt,expected] of [['wrapped',5],['silent',0],['mixed',1]] as const){
  test('Demo receipts: '+receipt,async()=>{
    const {band,mock}=fixture({receipt});
    mock.received.rpk=pkg.bytes;
    const lines:string[]=[];
    try{
      await band.connect();
      assert.equal(await band.demo(s=>lines.push(s),40),expected);
      assert.equal(lines.filter(x=>x.startsWith('TEST ')).length,5);
      assert.equal(lines.filter(x=>x.includes('ACK #')).length,expected);
      if(receipt==='mixed') {
        assert.ok(lines.some(x=>x.includes('ACK trùng')));
        assert.ok(!lines.some(x=>x.includes('not JSON')||x.includes('other.app')));
      }
    }finally{await band.close();}
  });
}
test('TEST status, send errors, stale callbacks and disconnect',()=>{
  const {p,chan}=page();
  const send=(id:number)=>chan.onmessage({data:JSON.stringify({v:1,source:'test',step:1,turn:'right',id,m:120,road:'Lê Lợi',left:880,min:10})});
  try{
    send(1);assert.equal(p.status,'TEST OK');
    let cb:any;
    chan.send=(o:any)=>{cb=o};
    send(2);assert.equal(p.status,'TEST RX');
    assert.equal(cb.data.v,1);assert.equal(cb.data.ack,2);
    const old=cb;
    send(3);cb.fail('timeout',204);old.success();
    assert.equal(p.status,'TEST E204');
    send(4);cb.fail({code:1006});assert.equal(p.status,'TEST E1006');
    chan.send=()=>{throw Error('send')};
    send(5);assert.equal(p.status,'TEST ERR');
    chan.onclose();assert.equal(p.active,false);assert.equal(p.status,'TEST ERR');
    p.tap();assert.equal(p.status,'DEMO 1/7');assert.equal(p.distance,'400 m');
  }finally{p.onDestroy();}
});
