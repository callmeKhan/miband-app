import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
import {Band} from './session';
import {inspect} from './package';
import {parseAuthKey} from './core/auth';
import {devices,checkMac,openSpp} from './transport/native';

const help = `TurnBand • macOS • Bluetooth Classic
  bash band setup
  bash band selftest
  bash band inspect TurnBand.rpk
  bash band devices                    Liệt kê Band đã ghép với Mac
  bash band demo                       Gửi chỉ dẫn TEST tới TurnBand đang mở
  bash band list                       Xác thực và đọc danh sách ứng dụng
  bash band install TurnBand.rpk       Cài mới hoặc cập nhật
  bash band uninstall com.troy.turnband
Tùy chọn cho demo, list, install, uninstall: --address AA:BB:CC:DD:EE:FF
AuthKey nhập ẩn trên máy. Không đưa khóa vào dòng lệnh.`;
async function confirm(question:string){
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try {return (await rl.question(question+' [y/N] ')).trim().toLowerCase()==='y';}
  finally {rl.close();}
}
function readKey(){
  if(!process.stdin.isTTY) throw Error('Hãy chạy trực tiếp trong Terminal.');
  const raw=execFileSync('/bin/bash',['-c','IFS= read -r -s -p "AuthKey (32 hex, ẩn): " k || exit 1; echo >&2; printf %s "$k"'],{stdio:['inherit','pipe','inherit']});
  try {return parseAuthKey(raw.toString().trim());} finally{raw.fill(0);}
}
async function main(){
  const {values,positionals:[cmd,arg,...extra]}=parseArgs({options:{address:{type:'string'},help:{type:'boolean',short:'h'}},allowPositionals:true});
  if(!cmd || values.help || cmd==='help'){console.log(help);return;}
  if(!['inspect','devices','list','demo','install','uninstall'].includes(cmd)||extra.length||Boolean(arg)!==['inspect','install','uninstall'].includes(cmd)) throw Error(help);
  if(cmd==='devices'){
    const found=devices();
    if(!found.length)console.log('Không có Band đã ghép với Mac. Có thể dùng --address nếu biết địa chỉ Bluetooth Classic.');
    for(const item of found)console.log(item.address,JSON.stringify(item.name));
    return;
  }
  const address=values.address?.replaceAll(':','-').toUpperCase();
  if(address!==undefined && !/^([0-9A-F]{2}-){5}[0-9A-F]{2}$/.test(address)) throw Error('Địa chỉ Bluetooth không hợp lệ.');
  if(cmd==='uninstall' && arg!=='com.troy.turnband')throw Error('Bản thử chỉ cho gỡ TurnBand.');
  const pkg=['inspect','install'].includes(cmd)?await inspect(resolve(process.env.HELLOBAND_CWD||process.cwd(),arg)):undefined;
  if(pkg) {
    console.log(pkg.id, JSON.stringify(pkg.version), '(code '+pkg.versionCode+')',pkg.bytes.length+' bytes');
    console.log('SHA-256',pkg.sha256,'\nChứng chỉ SHA-256',pkg.cert,'\nChữ ký RPK, CERT và bytecode JSC hợp lệ về cấu trúc.');
    if(cmd==='inspect')return;
  }
  checkMac();
  const key=readKey();
  console.log('Đang kết nối RFCOMM 5. Chỉ chấp nhận ghép đôi nếu đúng thiết bị của bạn.');
  const transport=await openSpp(address);
  const band=new Band(transport,key);
  try {
    const info=await band.connect();
    console.log('Thiết bị',JSON.stringify(info));
    if(cmd==='demo') {
      console.log('Giữ TurnBand mở ở màn hình chờ. Không bấm Chạy thử. Theo dõi nhãn TEST.');
      const n=await band.demo(console.log);
      console.log('Đã nhận '+n+'/5 phản hồi từ RPK.');
      if(!n) {
        console.log('Chưa nhận ACK hợp lệ. Nếu vòng tự hiện TEST 320 m rồi chuyển bước, chiều Mac → Band đã hoạt động. Ghi lại nhãn TEST và các dòng RX.');
        process.exitCode=1;
      }
      return;
    }
    if(cmd==='list'){
      const apps=await band.list();
      console.log(apps.length+' ứng dụng');
      for(const a of apps) console.log(JSON.stringify(a.id),JSON.stringify(a.name));
      return;
    }
    if(cmd==='uninstall'){
      if(!await confirm('Gỡ TurnBand?'))return;
      await band.uninstallTurn();
      console.log('Không còn TurnBand trong danh sách.');
    } else if(pkg){
      if(!await confirm('Cài hoặc cập nhật '+pkg.id+' trên Band này?'))return;
      const result=await band.install(pkg,p=>process.stdout.write('\rĐang gửi '+p+'%   '));
      console.log('\nĐã nhận phản hồi cài đặt và thấy package trên Band. Mở app để kiểm tra phiên bản '+JSON.stringify(pkg.version)+'.');
      if(result.update)console.log('Để thử Bluetooth, giữ màn hình chờ và chạy bash band demo trên Mac. Không nhấn Chạy thử trên vòng.');
    }
  } finally {await band.close();}
}
main().catch(e=>{console.error('\nDừng:',e.message);process.exitCode=1;});
