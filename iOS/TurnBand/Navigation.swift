import Foundation
import MapKit
import CoreLocation
import Combine

final class Navigation: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published var query=""
    @Published var walking=true
    @Published var status="Nhập điểm đến để tìm đường"
    @Published var results:[MKMapItem]=[]
    @Published var current:Cue?
    @Published var route:MKRoute?
    @Published var searching=false
    @Published var guiding=false
    var output: ((Cue)->Void)?
    private var manager=CLLocationManager()
    private var search:MKLocalSearch?
    private var request:MKDirections?
    private var target:MKMapItem?
    var destinationCoordinate:CLLocationCoordinate2D? {target?.placemark.coordinate}
    private var location:CLLocation?
    private var anchor=CLLocationCoordinate2D(latitude:0,longitude:0)
    private var guide:Guidance?
    private var heartbeat:Timer?
    private var misses=0
    private var lastPlan=Date.distantPast
    private var lastSent=Date.distantPast
    private var pendingSearch=false
    override init() {
        super.init()
        manager.delegate=self
        manager.desiredAccuracy=kCLLocationAccuracyBestForNavigation
        manager.distanceFilter=kCLDistanceFilterNone
    }
    func locationManagerDidChangeAuthorization(_ manager:CLLocationManager) {
        switch manager.authorizationStatus {
        case .authorizedWhenInUse,.authorizedAlways:
            if pendingSearch || guiding {manager.startUpdatingLocation()}
        case .denied,.restricted: status="Hãy cho phép Vị trí trong Cài đặt.";searching=false
        default: break
        }
    }
    func find() {
        guard !guiding, !query.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else {return}
        results=[]; pendingSearch=true;searching=true; status="Đang lấy vị trí…"
        if manager.authorizationStatus == .notDetermined {manager.requestWhenInUseAuthorization()}
        else { locationManagerDidChangeAuthorization(manager) }
    }
    private func lookup(_ loc:CLLocation) {
        pendingSearch=false
        let q=MKLocalSearch.Request()
        q.naturalLanguageQuery=query
        q.region=MKCoordinateRegion(center:loc.coordinate,latitudinalMeters:30000,longitudinalMeters:30000)
        search?.cancel()
        let work=MKLocalSearch(request:q)
        search=work
        work.start { [weak self] reply,error in
            guard let self=self,self.search===work else{return}
            self.search=nil;self.searching=false
            self.results=Array((reply?.mapItems ?? []).prefix(6))
            self.status=error?.localizedDescription ?? (self.results.isEmpty ? "Không tìm thấy địa điểm":"Chọn đúng địa chỉ")
            if !self.guiding {self.manager.stopUpdatingLocation()}
        }
    }
    func start(_ place:MKMapItem) {
        target=place; guiding=true;results=[];current=nil;route=nil;guide=nil
        misses=0;lastPlan = .distantPast
        status="Đang lấy vị trí…"
        manager.activityType=walking ? .fitness:.automotiveNavigation
        manager.startUpdatingLocation()
        heartbeat?.invalidate()
        heartbeat=Timer.scheduledTimer(withTimeInterval:5,repeats:true) { [weak self] _ in
            guard let self=self, self.guiding else {return}
            if let l=self.location, abs(l.timestamp.timeIntervalSinceNow)<12, l.horizontalAccuracy>=0, l.horizontalAccuracy<=40 {
                self.advance(l,force:true)
            } else {self.publish(Cue(turn:"lost"),force:true)}
        }
    }
    private func xy(_ c:CLLocationCoordinate2D)->XY {
        let a=MKMapPoint(anchor),b=MKMapPoint(c)
        let scale=MKMetersPerMapPointAtLatitude(anchor.latitude)
        return XY(x:(b.x-a.x)*scale,y:(a.y-b.y)*scale)
    }
    private func plan(_ location:CLLocation) {
        guard let destination=target,request==nil else {return}
        lastPlan=Date()
        status=route==nil ? "Đang tính tuyến…":"Đang tính lại tuyến…"
        let q=MKDirections.Request()
        q.source=MKMapItem(placemark:MKPlacemark(coordinate:location.coordinate))
        q.destination=destination
        q.transportType=walking ? .walking:.automobile
        let job=MKDirections(request:q)
        request=job
        job.calculate { [weak self] reply,error in
            guard let self=self,self.guiding,self.request===job else{return}
            self.request=nil
            guard let r=reply?.routes.first else {
                self.stop()
                self.status=error?.localizedDescription ?? "Apple Maps không tìm thấy tuyến."
                return
            }
            self.anchor=location.coordinate
            let legs=r.steps.map { step -> Leg in
                let line=step.polyline
                let coords=(0..<line.pointCount).map{ self.xy(line.points()[$0].coordinate) }
                return Leg(path:coords,instruction:step.instructions)
            }
            let track=Guidance(legs:legs,seconds:r.expectedTravelTime,destination:destination.name ?? "Điểm đến")
            guard track.length>0 else {self.stop();self.status="Thiếu hình học tuyến đường.";return}
            self.guide=track;self.route=r;self.misses=0
            if let fix=self.location, abs(fix.timestamp.timeIntervalSinceNow)<12 && fix.horizontalAccuracy<=40 {
                self.advance(fix,force:true)
            }
        }
    }
    private func advance(_ l:CLLocation,force:Bool) {
        if request != nil {return}
        guard guide != nil else {plan(l);return}
        let point=xy(l.coordinate)
        guard let cue=guide?.update(point,walking:walking) else{return}
        if cue.turn=="off" {
            misses+=1
            if misses>=3 && Date().timeIntervalSince(lastPlan)>18 {plan(l)}
        } else {misses=0}
        publish(cue,force:force)
        if cue.turn=="finish" {
            manager.stopUpdatingLocation();heartbeat?.invalidate();guiding=false
        }
    }
    private func publish(_ cue:Cue,force:Bool) {
        let changed=cue.turn != current?.turn || cue.step != current?.step
        current=cue
        if request==nil {
            switch cue.turn {
            case "off":status="Lệch tuyến"
            case "lost":status="Đang chờ GPS chính xác hơn"
            case "finish":status="Đã đến nơi"
            default:status="Đang dẫn đường"
            }
        }
        if force || changed || Date().timeIntervalSince(lastSent)>1.8 {
            lastSent=Date();output?(cue)
        }
    }
    func locationManager(_ manager:CLLocationManager,didUpdateLocations locations:[CLLocation]) {
        guard let l=locations.last, abs(l.timestamp.timeIntervalSinceNow)<12, l.horizontalAccuracy>=0 else{return}
        location=l
        if pendingSearch {lookup(l)}
        if guiding {
            if l.horizontalAccuracy>40 {publish(Cue(turn:"lost"),force:false)}
            else {advance(l,force:false)}
        }
    }
    func locationManager(_ manager:CLLocationManager,didFailWithError error:Error) {
        status=error.localizedDescription
        if guiding {publish(Cue(turn:"lost"),force:false)}
        else {searching=false}
    }
    func stop(){
        manager.stopUpdatingLocation();heartbeat?.invalidate();heartbeat=nil
        request?.cancel();request=nil;guide=nil;route=nil;current=nil;target=nil;guiding=false
        status="Đã dừng"; output?(Cue(turn:"stop"))
    }
}
