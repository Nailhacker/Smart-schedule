// © 2026 Nail Rashidov. Smart Schedule. Все права защищены.
package app.smartschedule

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.ContentValues
import android.net.Uri
import android.os.Bundle
import android.provider.MediaStore
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.webkit.WebViewAssetLoader

/** Оболочка: показывает веб-интерфейс из assets/www и передаёт расписание виджету. */
class MainActivity : AppCompatActivity() {
    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private val picker = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data))
        fileCallback = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        setContentView(web)
        val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.allowFileAccess = false
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url)
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(w: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = cb
                return try { picker.launch(params.createIntent()); true } catch (e: Exception) { fileCallback = null; false }
            }
        }
        web.addJavascriptInterface(Bridge(), "AndroidBridge")
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
    }

    /** Методы вызываются из JS как AndroidBridge.имя(...). */
    inner class Bridge {
        @JavascriptInterface
        fun saveSchedule(json: String) {
            Store.set(applicationContext, json)
            ScheduleWidget.refreshAll(applicationContext)
        }

        @JavascriptInterface
        fun saveWidgetConfig(json: String) { Store.setWidget(applicationContext, json) }

        @JavascriptInterface
        fun saveBackup(json: String) { Store.setBackup(applicationContext, json) }

        @JavascriptInterface
        fun getBackup(): String = Store.getBackup(applicationContext)

        @JavascriptInterface
        fun saveFile(name: String, text: String): Boolean = try {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, name)
                put(MediaStore.Downloads.MIME_TYPE, "application/json")
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)!!
            contentResolver.openOutputStream(uri)!!.use { it.write(text.toByteArray()) }
            true
        } catch (e: Exception) { false }

        @JavascriptInterface
        fun pinWidget(): Boolean {
            val manager = AppWidgetManager.getInstance(this@MainActivity)
            return manager.isRequestPinAppWidgetSupported &&
                manager.requestPinAppWidget(ComponentName(this@MainActivity, ScheduleWidget::class.java), null, null)
        }
    }
}
