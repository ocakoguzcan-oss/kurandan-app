// Android kıble pusulası. Expo'nun yön bilgisi yalnız manyetometreye bakar, geç ve titrek gelir.
// Burada iPhone'daki gibi jiroskop + ivmeölçer + manyetometre birleşik "dönme vektörü" algılayıcısı kullanılır,
// ekran yönüne göre düzeltilir, telefon dik tutulunca arka kameranın baktığı yön alınır, manyetik sapma eklenerek gerçek kuzeye çevrilir ve yumuşatılır.
package ai.kurandan.ezannative

import android.content.Context
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.view.Surface
import android.view.WindowManager
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

class Pusula(private val ctx: Context, private val gonder: (Double, Int, Boolean) -> Unit) : SensorEventListener {
  private val sm = ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager
  private val donme = sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
  private val ivme = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
  private val manyetik = sm.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)
  private val g = FloatArray(3)
  private val m = FloatArray(3)
  private var gVar = false
  private var mVar = false
  private val r = FloatArray(9)
  private val r2 = FloatArray(9)
  private val r3 = FloatArray(9)
  private val o = FloatArray(3)
  private var dik = false
  private var sapma = 0f
  private var hassasiyet = 3
  // Manyetik parazit: ölçülen alan şiddeti (µT) bu bölgede beklenenden çok farklıysa yön güvenilmezdir
  private var beklenenAlan = 0f
  private var alan = Float.NaN
  private var parazit = false
  private var sonHassasiyet = -1
  private var sonParazit = false
  // Yumuşatma: açıyı birim çember üzerinde ortalarız (359° → 1° geçişinde zıplamasın)
  private var sx = Double.NaN
  private var sy = 0.0
  private var sonGonderim = 0L
  private var sonDeger = Double.NaN

  fun basla(lat: Double, lng: Double): Boolean {
    val yer = GeomagneticField(lat.toFloat(), lng.toFloat(), 0f, System.currentTimeMillis())
    sapma = yer.declination
    beklenenAlan = yer.fieldStrength / 1000f // nT → µT
    var oldu = false
    if (donme != null) oldu = sm.registerListener(this, donme, SensorManager.SENSOR_DELAY_GAME)
    if (!oldu && ivme != null && manyetik != null) {
      oldu = sm.registerListener(this, ivme, SensorManager.SENSOR_DELAY_GAME) &&
        sm.registerListener(this, manyetik, SensorManager.SENSOR_DELAY_GAME)
    } else if (oldu && manyetik != null) {
      // Yalnız hassasiyet (kalibrasyon) bilgisi için
      sm.registerListener(this, manyetik, SensorManager.SENSOR_DELAY_UI)
    }
    return oldu
  }

  fun dur() {
    sm.unregisterListener(this)
    sx = Double.NaN
    gVar = false
    mVar = false
  }

  override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) {
    if (sensor.type == Sensor.TYPE_MAGNETIC_FIELD) hassasiyet = accuracy
  }

  override fun onSensorChanged(e: SensorEvent) {
    when (e.sensor.type) {
      Sensor.TYPE_ROTATION_VECTOR -> {
        SensorManager.getRotationMatrixFromVector(r, e.values)
        hesapla()
      }
      Sensor.TYPE_ACCELEROMETER -> {
        for (i in 0..2) g[i] = if (gVar) g[i] + 0.2f * (e.values[i] - g[i]) else e.values[i]
        gVar = true
        if (mVar && SensorManager.getRotationMatrix(r, null, g, m)) hesapla()
      }
      Sensor.TYPE_MAGNETIC_FIELD -> {
        hassasiyet = e.accuracy
        alanOlc(e.values)
        for (i in 0..2) m[i] = if (mVar) m[i] + 0.2f * (e.values[i] - m[i]) else e.values[i]
        mVar = true
      }
    }
  }

  /** Açılma ve kapanma sınırları farklı: uyarı yanıp sönmesin */
  private fun alanOlc(v: FloatArray) {
    val siddet = sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    alan = if (alan.isNaN()) siddet else alan + 0.1f * (siddet - alan)
    if (beklenenAlan <= 0f) return
    val oran = alan / beklenenAlan
    parazit = if (parazit) oran < 0.65f || oran > 1.4f else oran < 0.5f || oran > 1.6f
  }

  @Suppress("DEPRECATION")
  private fun ekranDonusu(): Int = try {
    if (Build.VERSION.SDK_INT >= 30) ctx.display?.rotation ?: Surface.ROTATION_0
    else (ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager).defaultDisplay.rotation
  } catch (e: Exception) {
    Surface.ROTATION_0
  }

  private fun hesapla() {
    // Ekran yan çevrilmişse eksenleri ona göre değiştir
    val (x, y) = when (ekranDonusu()) {
      Surface.ROTATION_90 -> SensorManager.AXIS_Y to SensorManager.AXIS_MINUS_X
      Surface.ROTATION_180 -> SensorManager.AXIS_MINUS_X to SensorManager.AXIS_MINUS_Y
      Surface.ROTATION_270 -> SensorManager.AXIS_MINUS_Y to SensorManager.AXIS_X
      else -> SensorManager.AXIS_X to SensorManager.AXIS_Y
    }
    SensorManager.remapCoordinateSystem(r, x, y, r2)
    // Telefon dik tutulurken üst kenarın yönü anlamsızlaşır (göğe bakar): arka kameranın yönünü kullan.
    // r[8] = ekranın yukarı bakma oranı (1 = masada düz, 0 = dik)
    val duzluk = abs(r[8])
    dik = if (dik) duzluk < 0.6f else duzluk < 0.45f
    if (dik) {
      SensorManager.remapCoordinateSystem(r2, SensorManager.AXIS_X, SensorManager.AXIS_Z, r3)
      SensorManager.getOrientation(r3, o)
    } else {
      SensorManager.getOrientation(r2, o)
    }
    val ham = Math.toRadians(((Math.toDegrees(o[0].toDouble()) + sapma) + 360) % 360)

    if (sx != sx) {
      sx = cos(ham)
      sy = sin(ham)
    } else {
      val k = 0.18
      sx += k * (cos(ham) - sx)
      sy += k * (sin(ham) - sy)
    }
    val derece = (Math.toDegrees(atan2(sy, sx)) + 360) % 360

    // Saniyede en çok ~30 kez ve yarım dereceden büyük değişimde gönder
    val simdi = System.currentTimeMillis()
    if (simdi - sonGonderim < 33) return
    // Telefon kıpırdamasa da hassasiyet değişince haber ver
    val ayniDurum = hassasiyet == sonHassasiyet && parazit == sonParazit
    if (sonDeger == sonDeger && ayniDurum) {
      val fark = abs(((derece - sonDeger + 540) % 360) - 180)
      if (fark < 0.5) return
    }
    sonGonderim = simdi
    sonDeger = derece
    sonHassasiyet = hassasiyet
    sonParazit = parazit
    gonder(derece, hassasiyet, parazit)
  }
}
