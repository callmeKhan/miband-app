// AGPL-3.0-or-later. RPK transfer adapted from ptrinh/miband-hack, see NOTICE.md.
import {AuthSession, accountErrorName} from './core/auth';
import {encodeCommand,decodeCommand,type Command} from './core/proto';
import {concat,u16le,u32le,equals} from './core/bytes';
import {crc32} from './core/checksum';
import {md5} from './core/crypto';
import {StreamLink} from './protocol/stream-link';
import {deferred} from './protocol/link';
import type {ByteTransport} from './transport/types';
import type {Package} from './package';

export class Band {
  private link: StreamLink;
  private ready = deferred();
  private waiters = new Map<string,ReturnType<typeof deferred<Command>>>();
  private ended = false;
  private seen = new Set<number>();
  private sent = 0;
  private trace?: (line:string)=>void;
  private target?:{id:string,sha:Uint8Array};
  private connected = false;
  constructor(transport:ByteTransport, private key:Uint8Array, private timeout=15000) {
    this.link = new StreamLink(transport,'detect');
    this.link.onReadyForAuth = () => this.ready.resolve();
    this.ready.promise.catch(()=>{});
    this.link.onClose = () => this.abort(Error('Kết nối Bluetooth bị ngắt.'));
    this.link.onCommand = bytes => {
      let c: Command;
      try { c=decodeCommand(bytes); } catch { return; }
      if(this.target && c.type===20){
        if(c.subtype===6 && c.rpk?.rpkDel?.id===this.target.id)
          void this.status(1).catch(()=>{});
        const prefix='RX 20/'+(c.subtype ?? '?')+' · ';
        this.trace?.(prefix+this.readReceipt(c));
      }
      this.waiters.get(c.type+'/'+(c.subtype ?? 0))?.resolve(c);
    };
  }
  private readReceipt(c:Command):string {
    const m=c.rpk?.messageContent;
    if(!m) return 'không có tin nhắn'+(c.status==null?'':' · mã '+c.status);
    if(c.subtype!==9 && c.subtype!==8) return 'loại tin nhắn khác';
    if(!this.target || m.app?.id!==this.target.id) return 'thiếu hoặc sai package';
    if(!m.app.sha?.length || !equals(m.app.sha,this.target.sha)) return 'thiếu hoặc sai fingerprint';
    if(!m.content?.length || m.content.length>512) return 'độ dài phản hồi không hợp lệ';
    try {
      let data=JSON.parse(new TextDecoder().decode(m.content));
      // Older apps may have sent an already serialized JSON string.
      const wrapped=typeof data==='string';
      if(wrapped) data=JSON.parse(data);
      if(data?.v!==1 || !Number.isSafeInteger(data.ack) || data.ack<1 || data.ack>this.sent)
        return 'không khớp chỉ dẫn đã gửi';
      if(this.seen.has(data.ack)) return 'ACK trùng #'+data.ack;
      this.seen.add(data.ack);
      return 'ACK #'+data.ack+(wrapped?' · JSON lồng':'');
    } catch {return 'không đọc được JSON ('+m.content.length+' byte)';}
  }
  private abort(e:Error) {
    this.ended=true;
    this.ready.reject(e);
    for(const w of this.waiters.values()) w.reject(e);
  }
  async close() {
    this.abort(Error('Đã đóng kết nối.'));
    this.key.fill(0);
    await this.link.close();
  }
  private async exchange(c:Command, label:string, ms=this.timeout, send?:()=>Promise<void>) {
    if(this.ended) throw Error('Mất kết nối.');
    const id=c.type+'/'+c.subtype;
    const w=deferred<Command>();
    this.waiters.set(id,w);
    const timer=setTimeout(()=>w.reject(Error('Không có phản hồi cho '+label+' ('+id+').')),ms);
    try {
      const task=send ? send() : this.link.sendCommand(encodeCommand(c),c.type===1);
      const [r]=await Promise.all([w.promise,task]);
      if(r.status || r.auth?.errorCode) throw Error(label+' — '+(r.auth?.errorCode?accountErrorName(r.auth.errorCode):'status '+r.status));
      return r;
    } finally { clearTimeout(timer);this.waiters.delete(id); }
  }
  async connect() {
    const timer=setTimeout(()=>this.ready.reject(Error('Không thương lượng được phiên Bluetooth.')),15000);
    try { await Promise.all([this.link.start(),this.ready.promise]); } finally {clearTimeout(timer);}
    const auth=new AuthSession(this.key);
    this.link.auth=auth;
    const challenge=(await this.exchange(auth.buildNonceCommand({id:'nonce'}),'AUTH_VERIFY',35000)).auth?.deviceVerify;
    if(challenge?.nonce?.length!==16 || challenge.hmac?.length!==32) throw Error('Band không trả về yêu cầu xác thực hợp lệ.');
    const ok=await this.exchange(auth.handleWatchNonce(challenge.nonce,challenge.hmac),'AUTH_CONFIRM');
    if(ok.auth?.authStep4?.unknown1===false) throw Error('Band từ chối xác thực.');
    auth.encryptionInitialized=true;
    this.link.onAuthSuccess();
    const info=(await this.exchange({type:2,subtype:2},'thông tin thiết bị')).system?.deviceInfo;
    if(!info) throw Error('Không đọc được thông tin thiết bị.');
    this.connected=true;
    return {model:info.model,firmware:info.firmware};
  }
  async list() {
    if(!this.connected) throw Error('Chưa kết nối.');
    const r=await this.exchange({type:20,subtype:0},'danh sách app RPK');
    if(!r.rpk?.rpkList) throw Error('Band chưa trả về danh sách app hợp lệ.');
    return r.rpk.rpkList.rpkInfo ?? [];
  }
  async install(pkg:Package, progress:(n:number)=>void) {
    const before=await this.list();
    const st=(await this.exchange({type:2,subtype:62},'dung lượng')).system?.storageInfo;
    const total=Number(st?.total), used=Number(st?.used ?? 0);
    if(!(total>0 && used>=0 && used+pkg.bytes.length+pkg.expanded<total*0.8))
      throw Error('Không xác nhận được dung lượng trống dự phòng 20%. Đã dừng trước khi truyền.');
    const bytes=pkg.bytes;
    const prep=await this.exchange({type:20,subtype:1,rpk:{rpkInfo:{id:pkg.id,unknown2:pkg.versionCode,size:bytes.length}}},'chuẩn bị cài RPK');
    const start=prep.rpk?.rpkInstallStart;
    if(!start || start.cmd) throw Error('Band từ chối chuẩn bị cài RPK. Mã '+(start?.cmd ?? '?'));
    const hash=md5(bytes);
    const up=await this.exchange({type:22,subtype:0,dataUpload:{dataUploadRequest:{type:64,md5sum:hash,size:bytes.length}}},'chuẩn bị truyền');
    const ack=up.dataUpload?.dataUploadAck;
    if(!ack || ack.errno || (ack.md5sum?.length && !equals(ack.md5sum,hash))) throw Error('Band không chấp nhận truyền file. Mã '+(ack?.errno ?? '?'));
    const resume=ack.resumePosition ?? 0;
    const size=(ack.chunkSize || 2048)-6;
    if(size<16 || size>65529 || resume>bytes.length) throw Error('Thông số truyền không hợp lệ.');
    const body=concat(new Uint8Array([0,64]),hash,u32le(bytes.length),bytes.subarray(resume));
    const data=concat(body,u32le(crc32(body)));
    const parts=Math.ceil(data.length/size);
    if(parts>65535) throw Error('Quá nhiều gói.');
    // Listen before the last write to also handle a reply in the same event loop tick.
    const result=await this.exchange({type:20,subtype:2},'xác nhận cài đặt',90000,async()=>{
      for(let i=0;i<parts;i++) {
        if(this.ended) throw Error('Kết nối bị ngắt khi truyền.');
        await this.link.sendData(concat(u16le(parts),u16le(i+1),data.subarray(i*size,(i+1)*size)));
        progress(Math.round(100*(i+1)/parts));
      }
    });
    const code=result.rpk?.rpkInstallResult?.code;
    if(code) throw Error('Band báo cài đặt thất bại. Mã '+code+(code===2?' (chữ ký)':''));
    const update=before.some(a=>a.id===pkg.id);
    if(update && !result.rpk?.rpkInstallResult) throw Error('Không có trạng thái cập nhật rõ ràng. Kiểm tra phiên bản trên Band.');
    for(let i=0;i<3;i++){
      if(i) await new Promise(r=>setTimeout(r,850));
      if((await this.list()).some(a=>a.id===pkg.id)) return {update};
    }
    throw Error('Đã gửi xong nhưng chưa thấy package trong danh sách. Kiểm tra trên Band trước khi thử lại.');
  }
  private async status(status:number){
    if(!this.target)return;
    await this.link.sendCommand(encodeCommand({type:20,subtype:7,rpk:{phoneState:{app:this.target,status}}}),false);
  }
  async demo(log:(s:string)=>void,delay=3400){
    const id='com.troy.turnband';
    const app=(await this.list()).find(a=>a.id===id);
    if(!app?.sha?.length)throw Error('Không tìm thấy TurnBand hoặc thiếu fingerprint.');
    this.target={id,sha:app.sha};
    this.seen.clear();
    this.sent=0;
    this.trace=log;
    try {
      await this.status(1);
      await new Promise(r=>setTimeout(r,Math.min(2000,delay)));
      const rows=[
        ['straight',320,'Nguyễn Huệ',1200,14],
        ['right',120,'Lê Lợi',880,10],
        ['right',30,'Lê Lợi',790,9],
        ['left',35,'Nam Kỳ Khởi Nghĩa',240,3],
        ['finish',0,'Điểm đến mẫu',0,0]
      ];
      let acks=0;
      for(const [index,[turn,m,road,left,min]] of rows.entries()){
        if(this.ended)throw Error('Kết nối bị ngắt.');
        const cue={v:1,source:'test',id:index+1,step:index===2?1:index,turn,m,road,left,min};
        this.sent=cue.id;
        const content=new TextEncoder().encode(JSON.stringify(cue));
        await this.link.sendCommand(encodeCommand({type:20,subtype:8,rpk:{messageContent:{app:this.target,content}}}),false);
        log('TEST '+cue.id+' · '+turn+' · '+m+' m · '+road);
        await new Promise(r=>setTimeout(r,delay));
      }
      for(let i=1;i<=rows.length;i++)if(this.seen.has(i))acks++;
      await this.status(2);
      return acks;
    } finally {
      this.target=undefined;
      this.trace=undefined;
    }
  }
  async uninstallTurn() {
    const id='com.troy.turnband';
    const app=(await this.list()).find(a=>a.id===id);
    if(!app) throw Error('Chưa tìm thấy TurnBand.');
    await this.link.sendCommand(encodeCommand({type:20,subtype:3,rpk:{rpkDel:{id,sha:app.sha}}}),false);
    for(let i=0;i<4;i++){
      await new Promise(r=>setTimeout(r,1200));
      if(!(await this.list()).some(a=>a.id===id)) return;
    }
    throw Error('Band vẫn liệt kê TurnBand.');
  }
}
