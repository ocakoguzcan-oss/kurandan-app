// iOS kıble pusulası. Expo'nunkinden farkları:
// 1. Hata payını derece olarak verir (Expo 20°'ye kadar her şeyi "yüksek hassasiyet" sayar).
// 2. Gerekince sistemin kalibrasyon ekranını açtırır.
// 3. Konum güncellemesini de başlatır: iOS gerçek kuzeyi ancak o zaman hesaplar.
// Yalnız ana iş parçacığından kullanılır.
import CoreLocation
import Foundation

final class Pusula: NSObject, CLLocationManagerDelegate {
  private let yonetici = CLLocationManager()
  private let gonder: ([String: Any]) -> Void

  init(gonder: @escaping ([String: Any]) -> Void) {
    self.gonder = gonder
    super.init()
    yonetici.desiredAccuracy = kCLLocationAccuracyKilometer
    yonetici.distanceFilter = 1000
    yonetici.headingFilter = 0.5
    yonetici.headingOrientation = .portrait
    yonetici.delegate = self
  }

  func basla() {
    yonetici.startUpdatingLocation()
    yonetici.startUpdatingHeading()
  }

  func dur() {
    yonetici.stopUpdatingHeading()
    yonetici.stopUpdatingLocation()
    yonetici.dismissHeadingCalibrationDisplay()
    yonetici.delegate = nil
  }

  func locationManager(_ manager: CLLocationManager, didUpdateHeading h: CLHeading) {
    let hata = h.headingAccuracy
    let hassas = hata < 0 || hata > 50 ? 0 : hata > 35 ? 1 : hata > 20 ? 2 : 3
    gonder(["yon": h.trueHeading, "manyetik": h.magneticHeading, "hata": hata, "hassas": hassas])
  }

  func locationManagerShouldDisplayHeadingCalibration(_ manager: CLLocationManager) -> Bool { true }

  // Konum alınamasa da pusula çalışmaya devam eder (gerçek kuzeyi uygulama hesaplar)
  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}
