package com.meshtalk.meshtalk

import android.content.ContentValues
import android.bluetooth.BluetoothAdapter
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import io.flutter.plugin.common.EventChannel
import java.io.File

/**
 * Copies a received file into the phone's own storage.
 *
 * Everything the app receives lives in its private directory, which is right for
 * the chat itself — but it also means the file exists nowhere the person can
 * find it. A photo somebody sent should turn up in the gallery, and a document
 * should turn up in Downloads, the same way any other transfer app behaves.
 *
 * Done here rather than in Dart because the only sanctioned way to write to
 * shared storage on modern Android is MediaStore, and no Flutter API reaches it.
 */
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider

class MainActivity : FlutterActivity() {

    private val channel = "chitchat/media_store"
    private val radioChannel = "chitchat/radio_status"
    private var radioSink: EventChannel.EventSink? = null
    private var radioReceiver: BroadcastReceiver? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        io.flutter.plugins.GeneratedPluginRegistrant.registerWith(flutterEngine)

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channel)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "export" -> {
                        val path = call.argument<String>("path")
                        val name = call.argument<String>("name")
                        val kind = call.argument<String>("kind") ?: "file"
                        if (path == null || name == null) {
                            result.success(null)
                        } else {
                            result.success(export(File(path), name, kind))
                        }
                    }
                    "open" -> {
                        val path = call.argument<String>("path")
                        if (path == null) {
                            result.success(false)
                        } else {
                            result.success(openFile(File(path)))
                        }
                    }
                    "getAndroidSdkInt" -> {
                        result.success(Build.VERSION.SDK_INT)
                    }
                    else -> result.notImplemented()
                }
            }

        EventChannel(flutterEngine.dartExecutor.binaryMessenger, radioChannel)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    radioSink = events
                    registerRadioReceiver()
                    sendRadioState()
                }

                override fun onCancel(arguments: Any?) {
                    radioSink = null
                    unregisterRadioReceiver()
                }
            })
    }

    private fun registerRadioReceiver() {
        if (radioReceiver != null) return
        radioReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) = sendRadioState()
        }
        val filter = IntentFilter().apply {
            addAction(BluetoothAdapter.ACTION_STATE_CHANGED)
            addAction(WifiManager.WIFI_STATE_CHANGED_ACTION)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(radioReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(radioReceiver, filter)
        }
    }

    private fun unregisterRadioReceiver() {
        val receiver = radioReceiver ?: return
        try { unregisterReceiver(receiver) } catch (_: IllegalArgumentException) {}
        radioReceiver = null
    }

    @Suppress("DEPRECATION")
    private fun sendRadioState() {
        val bluetooth = BluetoothAdapter.getDefaultAdapter()?.isEnabled == true
        val wifi = applicationContext.getSystemService(WIFI_SERVICE) as WifiManager
        radioSink?.success(mapOf("bluetooth" to bluetooth, "wifi" to wifi.isWifiEnabled))
    }

    override fun onDestroy() {
        unregisterRadioReceiver()
        super.onDestroy()
    }

    /** Returns the public path it landed at, or null if it could not be saved. */
    private fun export(source: File, name: String, kind: String): String? {
        if (!source.exists()) return null

        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                exportViaMediaStore(source, name, kind)
            } else {
                exportLegacy(source, name, kind)
            }
        } catch (e: Exception) {
            null
        }
    }

    private fun folderFor(kind: String): String = when (kind) {
        "photo" -> Environment.DIRECTORY_PICTURES
        "video" -> Environment.DIRECTORY_MOVIES
        "voice" -> Environment.DIRECTORY_MUSIC
        else -> Environment.DIRECTORY_DOWNLOADS
    }

    private fun collectionFor(kind: String) = when (kind) {
        "photo" -> MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        "video" -> MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        "voice" -> MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        else -> MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
    }

    private fun exportViaMediaStore(source: File, name: String, kind: String): String? {
        // Everything chitchat receives goes in one folder, so it is easy to find
        // and easy to clear out.
        val safeName = File(name).name.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val relative = folderFor(kind) + "/chitchat"

        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
            put(MediaStore.MediaColumns.RELATIVE_PATH, relative)
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }

        val resolver = contentResolver
        val uri = resolver.insert(collectionFor(kind), values) ?: return null

        resolver.openOutputStream(uri)?.use { out ->
            source.inputStream().use { it.copyTo(out) }
        } ?: return null

        values.clear()
        values.put(MediaStore.MediaColumns.IS_PENDING, 0)
        resolver.update(uri, values, null, null)

        return "$relative/$safeName"
    }

    /** Android 9 and below: a plain file write, then tell the media scanner. */
    @Suppress("DEPRECATION")
    private fun exportLegacy(source: File, name: String, kind: String): String? {
        val safeName = File(name).name.replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val dir = File(Environment.getExternalStoragePublicDirectory(folderFor(kind)), "chitchat")
        if (!dir.exists() && !dir.mkdirs()) return null

        val target = File(dir, safeName)
        if (!target.canonicalPath.startsWith(dir.canonicalPath)) return null

        source.inputStream().use { input ->
            target.outputStream().use { output -> input.copyTo(output) }
        }

        android.media.MediaScannerConnection.scanFile(
            this, arrayOf(target.absolutePath), null, null
        )
        return target.absolutePath
    }

    private fun openFile(file: File): Boolean {
        if (!file.exists()) return false
        return try {
            val extension = file.extension.lowercase()
            val mimeType = if (extension.isNotEmpty()) {
                MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension) ?: "*/*"
            } else {
                "*/*"
            }

            val uri = FileProvider.getUriForFile(
                applicationContext,
                "${applicationContext.packageName}.fileprovider",
                file
            )

            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, mimeType)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }

            val chooser = Intent.createChooser(intent, "Open with").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(chooser)
            true
        } catch (e: Exception) {
            false
        }
    }
}
