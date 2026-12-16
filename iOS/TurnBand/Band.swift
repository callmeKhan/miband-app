import Foundation
import Combine
import Security
import CoreBluetooth

// The companion acts as the phone endpoint of TurnBand while Mi Fitness is closed.
// No re-binding, firmware writes, key persistence or access to health records.
final class Band: NSObject, ObservableObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    @Published var status="Chưa kết nối"
    @Published var peers:[CBPeripheral]=[]
    @Published var ready=false
    @Published var busy=false
    @Published var delivery=""
    private lazy var radio=CBCentralManager(delegate:self,queue:nil)
    private let service=CBUUID(string:"FE95")
    private let rx=CBUUID(string:"005E")
    private let tx=CBUUID(string:"005F")
    private var peer:CBPeripheral?
    private var writer:CBCharacteristic?
    private var queue:[Data]=[]
    private var pending:[UInt8:Data]=[:]
    private var incoming:[UInt8]=[]
    private var seq:UInt8=0
    private var secret=Data()
    private var nonce=Data()
    private var keys:MiAuth.SessionKeys?
    private var authenticated=false
    private var fingerprint:Data?
    private var number=0
    private var lastAck=0
    private var deadline:Timer?
    private var scanning=false
    private var waitingWrite=false

    func discover(){
        guard !busy else{return}
        scanning=true;peers=[];status="Đang tìm Band…"
        if radio.state == .poweredOn {scan()}
        else if radio.state != .unknown {centralManagerDidUpdateState(radio)}
    }
    private func scan(){
        for p in radio.retrieveConnectedPeripherals(withServices:[service]) { offer(p,name:p.name) }
        radio.scanForPeripherals(withServices:nil,options:nil)
        deadline?.invalidate()
        deadline=Timer.scheduledTimer(withTimeInterval:12,repeats:false){ [weak self] _ in
            guard let self=self,self.scanning else{return}
            self.scanning=false;self.radio.stopScan()
            self.status=self.peers.isEmpty ? "Không thấy Band. Kiểm tra Bluetooth và đóng Mi Fitness.":"Chọn Band của bạn"
        }
    }
    private func offer(_ p:CBPeripheral,name:String?) {
        guard let label=name?.lowercased(),label.contains("band"),label.contains("10"),
              !peers.contains(where:{$0.identifier==p.identifier}) else{return}
        peers.append(p);status="Chọn Band của bạn"
    }
    func centralManagerDidUpdateState(_ central:CBCentralManager){
        if central.state == .poweredOn {if scanning {scan()}}
        else if central.state != .unknown && central.state != .resetting {
            end("Bật Bluetooth và cho phép TurnBand sử dụng Bluetooth.")
        }
    }
    func centralManager(_ central:CBCentralManager,didDiscover p:CBPeripheral,advertisementData:[String:Any],rssi RSSI:NSNumber){
        if scanning {offer(p,name:advertisementData[CBAdvertisementDataLocalNameKey] as? String ?? p.name)}
    }
    func connect(_ p:CBPeripheral,key:String){
        guard !busy,radio.state == .poweredOn else{return}
        let raw=Array(key.trimmingCharacters(in:.whitespacesAndNewlines).utf8)
        guard raw.count==32 else{status="Cần 32 ký tự hex.";return}
        var bytes=Data()
        for i in stride(from:0,to:32,by:2) {
            guard let byte=UInt8(String(decoding:raw[i..<i+2],as:UTF8.self),radix:16) else {status="AuthKey không hợp lệ";return}
            bytes.append(byte)
        }
        scanning=false;radio.stopScan();busy=true;secret=bytes
        peer=p;p.delegate=self;status="Đang kết nối…";delivery=""
        deadline?.invalidate()
        deadline=Timer.scheduledTimer(withTimeInterval:35,repeats:false){ [weak self] _ in
            guard let self=self,!self.ready else{return}
            self.end("Hết thời gian ở bước "+self.status)
        }
        radio.connect(p,options:nil)
    }
    func disconnect(){end("Đã ngắt kết nối")}
    private func end(_ msg:String) {
        deadline?.invalidate();deadline=nil
        if scanning {radio.stopScan()}
        scanning=false
        if let p=peer {p.delegate=nil;radio.cancelPeripheralConnection(p)}
        peer=nil;writer=nil;incoming=[];pending=[:];queue=[];seq=0;waitingWrite=false
        keys=nil;nonce=Data();secret=Data();fingerprint=nil;authenticated=false
        ready=false;busy=false;status=msg;delivery=""
    }
    func centralManager(_ central:CBCentralManager,didFailToConnect p:CBPeripheral,error:Error?){
        if p===peer {end(error?.localizedDescription ?? "Kết nối thất bại")}
    }
    func centralManager(_ central:CBCentralManager,didDisconnectPeripheral p:CBPeripheral,error:Error?){
        if p===peer {end("Đã mất kết nối Band")}
    }
    func centralManager(_ central:CBCentralManager,didConnect p:CBPeripheral){
        guard p===peer else{return}
        status="Tìm dịch vụ FE95";p.discoverServices([service])
    }
    func peripheral(_ p:CBPeripheral,didDiscoverServices error:Error?){
        guard p===peer else{return}
        guard let s=p.services?.first(where:{$0.uuid==service}) else {end("Thiếu FE95");return}
        p.discoverCharacteristics([rx,tx],for:s)
    }
    func peripheral(_ p:CBPeripheral,didDiscoverCharacteristicsFor s:CBService,error:Error?){
        guard p===peer else{return}
        guard let r=s.characteristics?.first(where:{$0.uuid==rx}),
              let w=s.characteristics?.first(where:{$0.uuid==tx}) else{end("Band không cung cấp BLE V2");return}
        writer=w;status="Đăng ký BLE V2";p.setNotifyValue(true,for:r)
    }
    func peripheral(_ p:CBPeripheral,didUpdateNotificationStateFor ch:CBCharacteristic,error:Error?){
        guard p===peer else{return}
        guard error==nil,ch.isNotifying else{end("Không đăng ký được BLE V2");return}
        status="Mở phiên";write(MiFrame.encode(kind:2,seq:0,payload:MiFrame.startSessionPayload))
    }
    private func write(_ data:Data){
        guard let p=peer,let w=writer else{return}
        let mode:CBCharacteristicWriteType=w.properties.contains(.writeWithoutResponse) ? .withoutResponse:.withResponse
        let size=max(1,p.maximumWriteValueLength(for:mode))
        for i in stride(from:0,to:data.count,by:size){queue.append(data.subdata(in:i..<min(data.count,i+size)))}
        if queue.count>96 {end("Bluetooth bị nghẽn");return}
        pump()
    }
    private func pump(){
        guard let p=peer,let w=writer,!waitingWrite else{return}
        if w.properties.contains(.writeWithoutResponse) {
            while !queue.isEmpty && p.canSendWriteWithoutResponse {p.writeValue(queue.removeFirst(),for:w,type:.withoutResponse)}
        } else if !queue.isEmpty {
            waitingWrite=true;p.writeValue(queue.removeFirst(),for:w,type:.withResponse)
        }
    }
    func peripheralIsReady(toSendWriteWithoutResponse peripheral:CBPeripheral){pump()}
    func peripheral(_ p:CBPeripheral,didWriteValueFor characteristic:CBCharacteristic,error:Error?){
        if error != nil {end("Lỗi ghi Bluetooth");return}
        waitingWrite=false;pump()
    }
    private func command(_ data:Data,plain:Bool=false){
        var body=data
        if !plain {guard let k=keys else{return};body=MiCrypto.ctr(key:k.encryptionKey,data)}
        let frame=MiFrame.encode(kind:3,seq:seq,payload:Data([1,plain ? 1:2])+body)
        pending[seq]=frame;seq &+= 1;pending.removeValue(forKey:seq &- 33);write(frame)
    }
    func peripheral(_ p:CBPeripheral,didUpdateValueFor ch:CBCharacteristic,error:Error?){
        guard p===peer,ch.uuid==rx,let data=ch.value,error==nil else{return}
        incoming.append(contentsOf:data)
        for packet in MiFrame.drain(&incoming){
            guard p===peer else{return}
            switch packet.kind {
            case 0:
                for n in MiFrame.resendSeqs(next:seq,nack:packet.seq){if let f=pending[n]{write(f)}}
            case 1:pending.removeValue(forKey:packet.seq)
            case 2:
                if !nonce.isEmpty {continue}
                var n=[UInt8](repeating:0,count:16)
                guard SecRandomCopyBytes(kSecRandomDefault,16,&n)==errSecSuccess else{end("Lỗi khởi tạo phiên");return}
                nonce=Data(n);status="Xác thực"
                command(MiAuth.nonceCommand(phoneNonce:nonce),plain:true)
            case 3:
                write(MiFrame.encode(kind:1,seq:packet.seq,payload:Data()))
                let a=packet.payload
                guard a.count>=2,a[0]&0x0f==1 else{continue}
                var body=Data(a.dropFirst(2))
                if a[1]==2 {guard let k=keys else{continue};body=MiCrypto.ctr(key:k.decryptionKey,body)}
                if let m=PBMessage(body){handle(m)}
            default:break
            }
        }
    }
    private func handle(_ c:PBMessage){
        let t=c.varints[1],s=c.varints[2] ?? 0
        if t==1 && !authenticated {
            let account=c.message(3)
            if let err=account?.varints[3],err != 0 {end("Band từ chối phiên. Mã "+String(err));return}
            if s==26 && keys==nil {
                guard let proof=account?.message(31),let n=proof.blobs[1],n.count==16,let sig=proof.blobs[2],
                      let result=MiAuth.confirmCommand(authKey:secret,phoneNonce:nonce,watchNonce:n,watchHmac:sig,deviceName:"TurnBand")
                else {end("Không xác nhận được khóa hoặc Band đang bận.");return}
                secret=Data();keys=result.keys;command(result.command,plain:true)
            } else if s==27 && keys != nil {
                if account?.message(33)?.varints[1]==0 || (c.varints[100] ?? 0) != 0 {end("Band từ chối xác thực");return}
                authenticated=true;status="Đọc danh sách app";command(Interop.packet(0))
            }
            return
        }
        guard authenticated,t==20 else{return}
        if s==0 {
            guard let fp=Interop.lookup(c) else {end("Không thấy TurnBand. Hãy cài RPK trước.");return}
            fingerprint=fp;deadline?.invalidate();ready=true;status="Đã kết nối • Mở TurnBand trên vòng"
            command(Interop.status(fp,online:true))
        } else if s==6,let app=c.message(22)?.message(5),Interop.matches(app),let fp=fingerprint,app.blobs[2]==fp {
            command(Interop.status(fp,online:true))
        } else if (s==9 || s==8),let fp=fingerprint,let ack=Interop.receipt(c,fp),ack>lastAck,ack<=number {
            lastAck=ack;delivery="Band xác nhận #"+String(ack)
        }
    }
    func send(_ cue:Cue) {
        guard ready,let fp=fingerprint else{return}
        number+=1
        var m=cue;m.id=number
        if let bytes=try? Interop.cue(fp,m) {
            delivery="Đã gửi #"+String(number)+" • chờ Band"
            command(bytes)
        }
    }
}
