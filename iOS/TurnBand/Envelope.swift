import Foundation

enum Interop {
    static let package = "com.troy.turnband"
    static func packet(_ subtype:UInt64, _ field:Int=0, _ nested:PBWriter=PBWriter()) -> Data {
        var cmd=PBWriter()
        cmd.varint(1,20)
        cmd.varint(2,subtype)
        if field>0 {
            var wrapper=PBWriter()
            wrapper.message(field,nested)
            cmd.message(22,wrapper)
        }
        return cmd.data
    }
    static func matches(_ entry: PBMessage) -> Bool {
        entry.blobs[1]==Data(package.utf8) && !(entry.blobs[2]?.isEmpty ?? true)
    }
    static func lookup(_ reply: PBMessage) -> Data? {
        for bytes in reply.message(22)?.message(1)?.repeatedBytes[1] ?? [] {
            if let item=PBMessage(bytes),matches(item){return item.blobs[2]}
        }
        return nil
    }
    static func address(_ fingerprint: Data) -> PBWriter {
        var dst=PBWriter()
        dst.string(1,package)
        dst.bytes(2,fingerprint)
        var msg=PBWriter()
        msg.message(1,dst)
        return msg
    }
    static func status(_ fingerprint:Data,online:Bool) -> Data {
        var msg=address(fingerprint)
        msg.varint(2,online ? 1:2)
        return packet(7,8,msg)
    }
    static func cue(_ fingerprint:Data, _ cue:Cue) throws -> Data {
        var msg=address(fingerprint)
        msg.bytes(2,try JSONEncoder().encode(cue))
        return packet(8,9,msg)
    }
    struct Receipt:Decodable {let v:Int;let ack:Int}
    static func receipt(_ packet:PBMessage, _ fingerprint:Data) -> Int? {
        guard let msg=packet.message(22)?.message(9), let app=msg.message(1),
              matches(app),app.blobs[2]==fingerprint,let data=msg.blobs[2],
              !data.isEmpty,data.count<=512 else{return nil}
        let decoder=JSONDecoder()
        let payload=(try? decoder.decode(String.self,from:data)).map{Data($0.utf8)} ?? data
        guard let receipt=try? decoder.decode(Receipt.self,from:payload),
              receipt.v==1,receipt.ack>0 else{return nil}
        return receipt.ack
    }
}
