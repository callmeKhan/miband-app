import UIKit
import SwiftUI
import MapKit
import CoreBluetooth

@main struct TurnBandApp: App {
    var body: some Scene {WindowGroup {Dashboard().preferredColorScheme(.dark)}}
}

struct Dashboard: View {
    @StateObject private var band=Band()
    @StateObject private var nav=Navigation()
    @State private var key=""
    @State private var camera=MapCameraPosition.userLocation(fallback:.automatic)
    @Environment(\.scenePhase) private var phase
    private let mint=Color(red:0.35,green:0.96,blue:0.77)
    private let surface=Color(red:0.08,green:0.12,blue:0.15)
    private let labels=["straight":"Đi thẳng","right":"Rẽ phải","left":"Rẽ trái","slightRight":"Chếch phải","slightLeft":"Chếch trái","uturn":"Quay đầu","round":"Vòng xuyến","off":"Lệch tuyến","lost":"GPS yếu","finish":"Đã đến"]
    private let symbols=["straight":"arrow.up","right":"arrow.turn.up.right","left":"arrow.turn.up.left","slightRight":"arrow.up.right","slightLeft":"arrow.up.left","uturn":"arrow.uturn.down","round":"arrow.triangle.2.circlepath","finish":"flag.checkered"]
    private func distance(_ m:Int)->String { m<1000 ? "\(m) m" : String(format:"%.1f km",Double(m)/1000.0) }
    var body: some View {
        ScrollView {
            VStack(alignment:.leading,spacing:16){
                HStack{
                    Image(systemName:"location.north.fill").foregroundStyle(mint)
                    Text("TurnBand").font(.title.bold())
                    Spacer()
                    Text(band.ready ? "BLE • ON":"BLE • OFF").font(.caption.bold()).foregroundStyle(band.ready ? mint : Color.secondary)
                }
                Map(position:$camera) {
                    UserAnnotation()
                    if let r=nav.route {
                        MapPolyline(r.polyline).stroke(mint,lineWidth:6)
                        if let last=nav.destinationCoordinate {Marker("Đích",coordinate:last).tint(.orange)}
                    }
                }.mapControls{MapUserLocationButton();MapCompass()}.frame(height:220).clipShape(RoundedRectangle(cornerRadius:22))
                if let cue=nav.current {
                    HStack(spacing:18) {
                        Image(systemName:symbols[cue.turn] ?? "exclamationmark.triangle").font(.largeTitle.bold()).foregroundStyle(mint)
                        VStack(alignment:.leading,spacing:4) {
                            Text(labels[cue.turn] ?? cue.turn).font(.title2.bold())
                            if !cue.road.isEmpty {Text(cue.road).font(.headline)}
                            if cue.left>0 {Text("Còn \(distance(cue.left)) • ~\(cue.min) phút").font(.subheadline).foregroundStyle(.secondary)}
                        }
                        Spacer()
                        if cue.left>0 {Text(distance(cue.m)).font(.title3.bold()).monospacedDigit()}
                    }.padding(16).background(surface,in:RoundedRectangle(cornerRadius:18))
                }
                VStack(alignment:.leading,spacing:12) {
                    if !nav.guiding {
                        Picker("Di chuyển",selection:$nav.walking) {
                            Text("Đi bộ").tag(true)
                            Text("Ô tô").tag(false)
                        }.pickerStyle(.segmented)
                        HStack{
                            TextField("Tìm điểm đến",text:$nav.query).submitLabel(.search).onSubmit{nav.find()}
                            Button("Tìm"){nav.find()}.disabled(nav.searching || nav.query.isEmpty)
                        }.padding(12).background(Color.black.opacity(0.4),in:RoundedRectangle(cornerRadius:12))
                    }
                    Text(nav.status).font(.subheadline).foregroundStyle(.secondary)
                    ForEach(Array(nav.results.enumerated()),id:\.offset){ _,place in
                        Divider()
                        Button {nav.start(place)} label:{
                            HStack{
                                VStack(alignment:.leading,spacing:4){
                                    Text(place.name ?? "Điểm đến").foregroundStyle(.primary).bold()
                                    Text(place.placemark.title ?? "").font(.caption).foregroundStyle(.secondary)
                                }.multilineTextAlignment(.leading)
                                Spacer()
                                Image(systemName:"location.fill")
                            }
                        }
                    }
                    if nav.guiding || nav.current != nil {
                        Button(role:.destructive){nav.stop()} label:{Label("Kết thúc",systemImage:"stop.fill").frame(maxWidth:.infinity)}.buttonStyle(.bordered)
                    }
                }.padding().background(surface,in:RoundedRectangle(cornerRadius:18))
                VStack(alignment:.leading,spacing:12) {
                    Label("Xiaomi Smart Band 10",systemImage:"applewatch").font(.headline)
                    Text(band.status).font(.subheadline)
                    if !band.busy {
                        SecureField("AuthKey • 32 ký tự hex",text:$key)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .padding(12).background(Color.black.opacity(0.4),in:RoundedRectangle(cornerRadius:12))
                        Button("Tìm Band"){band.discover()}.buttonStyle(.bordered)
                        ForEach(band.peers,id:\.identifier){p in
                            Button("Kết nối • "+(p.name ?? "Band 10")+" · "+String(p.identifier.uuidString.suffix(4))){
                                band.connect(p,key:key);if band.busy {key=""}
                            }
                        }
                    } else {
                        if !band.delivery.isEmpty {Text(band.delivery).font(.caption.monospacedDigit()).foregroundStyle(mint)}
                        HStack{
                            if band.ready && !nav.guiding {
                                Button("Gửi thử"){band.send(.demo)}.buttonStyle(.borderedProminent).foregroundStyle(.black)
                            }
                            Spacer()
                            Button("Ngắt kết nối"){band.disconnect()}.buttonStyle(.bordered)
                        }
                    }
                }.padding().background(surface,in:RoundedRectangle(cornerRadius:18))
                Text("Thử nghiệm • Giữ ứng dụng mở trên cả hai thiết bị. Hãy đối chiếu tuyến đường trên bản đồ trước khi di chuyển.").font(.footnote).foregroundStyle(.secondary)
            }.padding(18)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Color(red:0.025,green:0.045,blue:0.06))
        .tint(mint)
        .onAppear{nav.output={ [weak band] cue in band?.send(cue) }}
        .onChange(of:phase){ _,value in
            if value == .background && nav.guiding {nav.stop()}
            UIApplication.shared.isIdleTimerDisabled = value == .active && nav.guiding
        }
        .onChange(of:nav.guiding){ _,v in UIApplication.shared.isIdleTimerDisabled=v }
        .onChange(of:nav.route?.distance){ _,_ in
            if let r=nav.route {
                let rect=r.polyline.boundingMapRect
                camera = .rect(rect.insetBy(dx:-max(100,rect.size.width*0.15),dy:-max(100,rect.size.height*0.15)))
            }
        }
    }
}
