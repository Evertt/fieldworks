package nl.devign.fieldworks

import android.Manifest.permission.ACCESS_COARSE_LOCATION
import android.Manifest.permission.ACCESS_FINE_LOCATION
import android.app.Activity
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.location.LocationManager
import android.location.LocationRequest
import android.os.Build
import androidx.core.app.ActivityCompat
import app.tauri.annotation.Command
import app.tauri.annotation.Permission
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.Plugin

// Android asks for these together, but an approximate grant is enough for Map alone.
@TauriPlugin(permissions = [
    Permission(alias = "approximate", strings = [ACCESS_COARSE_LOCATION]),
    Permission(alias = "precise", strings = [ACCESS_FINE_LOCATION])
])
class LocationPermission(private val host: Activity) : Plugin(host) {
    private fun granted(name: String) =
        ActivityCompat.checkSelfPermission(host, name) == PERMISSION_GRANTED

    @Command
    fun askLocation(invoke: Invoke) {
        if (granted(ACCESS_COARSE_LOCATION)) checkPermissions(invoke)
        else requestPermissions(invoke)
    }

    // Wry asks to upgrade an approximate grant on every WebView call, even for a
    // low-accuracy request. Respect the choice with one bounded Map reading.
    @Command
    fun approximatePosition(invoke: Invoke) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            !granted(ACCESS_COARSE_LOCATION) || granted(ACCESS_FINE_LOCATION)) {
            invoke.resolve()
            return
        }
        val manager = host.getSystemService(LocationManager::class.java)
        val request = LocationRequest.Builder(0L).setDurationMillis(15_000).build()
        manager.getCurrentLocation(LocationManager.FUSED_PROVIDER, request, null, host.mainExecutor) { fix ->
            if (fix == null) invoke.resolve()
            else invoke.resolveObject(mapOf("latitude" to fix.latitude, "longitude" to fix.longitude))
        }
    }
}
