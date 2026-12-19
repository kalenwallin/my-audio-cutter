package expo.modules.documents

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.RandomAccessFile
import java.security.MessageDigest
import java.util.concurrent.Executors

class DocumentsModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)
  private val resolver get() = context.contentResolver
  private val input get() = File(context.cacheDir, "original.audio")
  private val worker = Executors.newSingleThreadExecutor()
  private var source: Uri? = null
  private var pending: Promise? = null
  private var rendered: File? = null

  private fun pick(intent: Intent, code: Int, promise: Promise) {
    check(pending == null)
    val activity = requireNotNull(appContext.currentActivity)
    pending = promise
    try {
      activity.startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), code)
    } catch (e: Exception) { pending = null; throw e }
  }

  private fun matches(uri: Uri, file: File): Boolean {
    fun digest(stream: java.io.InputStream) = stream.use {
      val hash = MessageDigest.getInstance("SHA-256")
      val buffer = ByteArray(65536)
      while (true) {
        val n = it.read(buffer)
        if (n < 0) break
        hash.update(buffer, 0, n)
      }
      hash.digest()
    }
    return digest(requireNotNull(resolver.openInputStream(uri))).contentEquals(digest(file.inputStream()))
  }

  private fun write(uri: Uri, file: File) {
    require(file.length() > 0)
    requireNotNull(resolver.openOutputStream(uri, "wt")).use { out ->
      file.inputStream().use { it.copyTo(out) }
    }
    check(matches(uri, file)) { "Write verification failed" }
  }

  override fun definition() = ModuleDefinition {
    Name("CutterDocuments")
    AsyncFunction("open") { promise: Promise ->
      pick(Intent(Intent.ACTION_OPEN_DOCUMENT).setType("audio/*")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION), 7312, promise)
    }
    AsyncFunction("chunk") { offset: Int ->
      RandomAccessFile(input, "r").use {
        it.seek(offset.toLong())
        val bytes = ByteArray(minOf(196608L, it.length() - offset).toInt())
        it.readFully(bytes)
        Base64.encodeToString(bytes, Base64.NO_WRAP)
      }
    }
    AsyncFunction("save") { path: String, name: String, mime: String, replace: Boolean, promise: Promise ->
      val file = File(path)
      if (replace) {
        val uri = requireNotNull(source)
        check(matches(uri, input)) { "Source changed. Reopen it before replacing." }
        try {
          write(uri, file)
          promise.resolve(true)
        } catch (e: Exception) {
          if (!matches(uri, input)) write(uri, input)
          throw e
        }
      } else {
        rendered = file
        pick(Intent(Intent.ACTION_CREATE_DOCUMENT).setType(mime).putExtra(Intent.EXTRA_TITLE, name), 7313, promise)
      }
    }
    OnActivityResult { _, result ->
      if (result.requestCode in 7312..7313) {
        val promise = pending
        pending = null
        val uri = result.data?.data
        if (uri == null || result.resultCode != Activity.RESULT_OK) promise?.resolve(null)
        else worker.execute {
          try {
            if (result.requestCode == 7313) {
              check(uri != source)
              write(uri, requireNotNull(rendered))
              promise?.resolve(true)
            } else {
              val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
                if (it.moveToFirst()) it.getString(0) else null
              } ?: "Track"
              val tmp = File(context.cacheDir, "incoming")
              requireNotNull(resolver.openInputStream(uri)).use { stream ->
                tmp.outputStream().use { stream.copyTo(it) }
              }
              require(tmp.length() in 1..100000000L) { "Choose a song under 100 MB" }
              check(tmp.renameTo(input))
              source = uri
              promise?.resolve(mapOf("name" to name, "path" to input.path, "size" to input.length().toInt()))
            }
          } catch (e: Exception) { promise?.reject("DOCUMENT", e.message, e) }
        }
      }
    }
    OnDestroy { worker.shutdown() }
  }
}
