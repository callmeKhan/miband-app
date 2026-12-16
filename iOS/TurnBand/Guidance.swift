import Foundation

struct Cue: Codable, Equatable {
    var v = 1
    var id = 0
    var source = "gps"
    var step = 0
    var turn: String
    var m = 0
    var road = ""
    var left = 0
    var min = 0
    static let demo = Cue(source: "test", step: 1, turn: "right", m: 35, road: "Lê Lợi", left: 680, min: 9)
}

struct XY {
    var x: Double
    var y: Double
    func distance(_ p: XY) -> Double { hypot(x-p.x,y-p.y) }
    func bearing(to p: XY) -> Double { atan2(p.x-x,p.y-y)*180 / .pi }
}
struct Leg {
    let path: [XY]
    let instruction: String
}
struct Guidance {
    struct Line { let a,b: XY; let length,offset: Double }
    struct Turn { let offset: Double; let arrow,road: String }
    private var lines: [Line]=[]
    private(set) var turns: [Turn]=[]
    private(set) var length=0.0
    private(set) var position=0.0
    private var found=false
    private let seconds: Double
    private let destination: String

    init(legs: [Leg], seconds: Double, destination: String) {
        self.seconds=seconds
        self.destination=destination
        var previous: Double?
        for leg in legs {
            guard let a=leg.path.first, let b=leg.path.last else {continue}
            let first=leg.path.first(where: { a.distance($0)>10 }) ?? b
            let last=leg.path.reversed().first(where: { b.distance($0)>10 }) ?? a
            let bearing=a.bearing(to:first)
            let start=length
            for (p,q) in zip(leg.path,leg.path.dropFirst()) {
                let l=p.distance(q)
                guard l>0.01 else {continue}
                lines.append(Line(a:p,b:q,length:l,offset:length))
                length+=l
            }
            guard length>start else { continue }
            if let prev=previous {
                let turn=Self.arrow(leg.instruction,delta:bearing-prev)
                turns.append(Turn(offset:start,arrow:turn,road:Self.street(leg.instruction)))
            }
            previous=last.bearing(to:b)
        }
    }

    static func street(_ instruction:String) -> String {
        for join in [" vào ", " lên ", " sang đường ", " onto ", " on "] {
            if let idx=instruction.range(of:join,options:.caseInsensitive) {
                return String(instruction[idx.upperBound...].prefix(60))
            }
        }
        return String(instruction.prefix(60))
    }
    static func arrow(_ instruction:String,delta:Double) -> String {
        let t=instruction.lowercased()
        if t.contains("quay đầu") || t.contains("u-turn") {return "uturn"}
        if t.contains("roundabout") || t.contains("vòng xuyến") || t.contains("bùng binh") {return "round"}
        let slight = ["slight","chếch","nhẹ","keep","giữ"].contains { t.contains($0) }
        if t.contains("trái") || t.contains("left") {return slight ? "slightLeft":"left"}
        if t.contains("phải") || t.contains("right") {return slight ? "slightRight":"right"}
        let d=(delta+540).truncatingRemainder(dividingBy:360)-180
        if abs(d)>160 {return "uturn"}
        if abs(d)<22 {return "straight"}
        if abs(d)<58 {return d>0 ? "slightRight":"slightLeft"}
        return d>0 ? "right":"left"
    }

    // Project the location onto the route. Prefer continuity where paths intersect.
    mutating func update(_ p: XY, walking: Bool) -> Cue {
        var best=Double.infinity, along=0.0, cross=Double.infinity
        for s in lines {
            if found && (s.offset+s.length < position-45 || s.offset>position+(walking ? 200:1800)) {continue}
            let dx=s.b.x-s.a.x, dy=s.b.y-s.a.y
            let k=max(0,min(1,((p.x-s.a.x)*dx+(p.y-s.a.y)*dy)/(s.length*s.length)))
            let distance=p.distance(XY(x:s.a.x+k*dx,y:s.a.y+k*dy))
            let at=s.offset+k*s.length
            let score=distance+(found ? min(14,abs(at-position)*0.025) : 0)
            if score<best {best=score;along=at;cross=distance}
        }
        guard length>0, cross < (walking ? 32:55), !found || along>=position-28 else {return Cue(turn:"off")}
        position=max(position,along)
        found=true
        let remaining=length-position
        if remaining<12, let end=lines.last?.b, end.distance(p)<18 {
            return Cue(step:turns.count+1,turn:"finish",road:destination)
        }
        let idx=turns.firstIndex(where:{$0.offset+3>position}) ?? turns.count
        let next=idx<turns.count ? turns[idx]:Turn(offset:length,arrow:"straight",road:destination)
        let minutes=max(1,Int(ceil(seconds*remaining/length/60)))
        return Cue(step:idx,turn:next.arrow,m:max(0,Int((next.offset-position).rounded())),
                   road:String(next.road.prefix(60)),left:Int(remaining.rounded()),min:minutes)
    }
}
