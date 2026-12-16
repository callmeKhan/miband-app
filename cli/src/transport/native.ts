import { spawn,execFileSync } from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {deferred} from '../protocol/link';
import type {ByteTransport} from './types';

const helper=fileURLToPath(new URL('../../native/build/band-spp',import.meta.url));
export function checkMac(){
  if(process.platform!=='darwin') throw Error('Lệnh Bluetooth cần macOS.');
  if(!existsSync(helper)) throw Error('Chưa có helper native. Chạy bash band setup.');
}
export function devices(){
  checkMac();
  const data=execFileSync(helper,[],{input:'{"op":"list"}\n',encoding:'utf8',timeout:30000});
  return data.trim().split('\n').filter(Boolean).map(s=>JSON.parse(s)).filter(x=>x.event==='band');
}
export async function openSpp(address?:string):Promise<ByteTransport> {
  checkMac();
  const child=spawn(helper,[],{stdio:['pipe','pipe','inherit']});
  const ready=deferred();
  let pending:ReturnType<typeof deferred<void>>|undefined;
  let mtu=128,done=false,opened=false;
  const send=(msg:object)=>child.stdin.write(JSON.stringify(msg)+'\n');
  function stop(err:Error) {
    if(done) return;
    done=true;
    ready.reject(err);
    pending?.reject(err);
    if(child.stdin.writable) child.stdin.end('{"op":"close"}\n');
    setTimeout(()=>{if(child.exitCode===null)child.kill();},2500).unref();
    if(opened) wire.onClose();
  }
  const wire:ByteTransport={
    label:'macOS RFCOMM', onData:()=>{},onClose:()=>{},
    async write(bytes){
      for(let i=0;i<bytes.length;i+=mtu) {
        if(done) throw Error('RFCOMM đã đóng.');
        const w=pending=deferred();
        const timer=setTimeout(()=>stop(Error('Quá hạn ghi Bluetooth.')),12000);
        try {
          send({op:'write',base64:Buffer.from(bytes.subarray(i,i+mtu)).toString('base64')});
          await w.promise;
        } finally {clearTimeout(timer);pending=undefined;}
      }
    },
    async close(){stop(Error('Đóng phiên.'))}
  };
  const timer=setTimeout(()=>stop(Error('Không mở được RFCOMM 5 trong 50 giây.')),50000);
  child.on('error',stop);
  child.stdin.on('error',stop);
  child.on('exit',()=>stop(Error('Helper đã thoát. Kiểm tra quyền Bluetooth trên Mac.')));
  const lines=createInterface({input:child.stdout});
  lines.on('line',s=>{
    if(done) return;
    try {
      const m=JSON.parse(s);
      switch(m.event) {
        case 'ready':
          if(!(m.maxWrite>0 && m.maxWrite<=65535)) throw Error('MTU không hợp lệ.');
          mtu=m.maxWrite;opened=true;ready.resolve();break;
        case 'data':wire.onData(Buffer.from(m.base64,'base64'));break;
        case 'written':pending?.resolve();break;
        case 'disconnected':case 'timeout':stop(Error('Bluetooth: '+m.event));break;
        case 'error':stop(Error(m.phase==='target'?'Không xác định được đúng một Band 10. Xem devices hoặc thêm --address.':'Bluetooth '+m.phase+' ('+m.code+')'));break;
      }
    }catch(e){stop(e as Error);}
  });
  send({op:'connect',address,channel:5});
  try {await ready.promise;return wire;} finally {clearTimeout(timer);}
}
