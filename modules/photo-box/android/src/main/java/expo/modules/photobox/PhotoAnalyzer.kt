package expo.modules.photobox

import android.content.ContentResolver
import android.graphics.Bitmap
import android.net.Uri
import android.os.Process
import android.util.Size
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.concurrent.Callable
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.sqrt

/** Looks at small thumbnails on the phone itself. Results are plain numbers; pictures never leave this class. */
class PhotoAnalyzer(private val resolver: () -> ContentResolver) {
  // Two low-priority threads: finishing a little later is better than a stuttering app or a hot phone.
  private val pool = Executors.newFixedThreadPool(2) { task ->
    Thread {
      Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND)
      task.run()
    }.apply { isDaemon = true }
  }

  /** One entry per uri, in order: [hash, sharpness, contrast, red, green, blue], or null if it can't be read. */
  fun fingerprints(uris: List<String>): String = inParallel(uris) { fingerprint(Uri.parse(it)) }

  /** One SHA-256 per uri, in order, or null. Equal values mean the files are byte-for-byte the same. */
  fun digests(uris: List<String>): String = inParallel(uris) { digest(Uri.parse(it)) }

  private fun inParallel(uris: List<String>, work: (String) -> Any): String {
    val jobs = uris.map { uri -> pool.submit(Callable { runCatching { work(uri) }.getOrDefault(JSONObject.NULL) }) }
    return JSONArray().apply { jobs.forEach { put(it.get()) } }.toString()
  }

  private fun digest(uri: Uri): String {
    val sha = MessageDigest.getInstance("SHA-256")
    val input = resolver().openInputStream(uri) ?: throw IllegalStateException("unreadable")
    input.use {
      val buffer = ByteArray(1 shl 16)
      while (true) {
        val n = it.read(buffer)
        if (n < 0) break
        sha.update(buffer, 0, n)
      }
    }
    return sha.digest().joinToString("") { "%02x".format(it) }
  }

  private fun fingerprint(uri: Uri): JSONArray {
    val thumb = resolver().loadThumbnail(uri, Size(512, 512), null)
    val soft = if (thumb.config == Bitmap.Config.HARDWARE) thumb.copy(Bitmap.Config.ARGB_8888, false) else thumb
    val w = soft.width
    val h = soft.height
    val px = IntArray(w * h)
    soft.getPixels(px, 0, w, 0, 0, w, h)
    soft.recycle()

    val gray = FloatArray(px.size)
    var r = 0L
    var g = 0L
    var b = 0L
    for (i in px.indices) {
      val p = px[i]
      val pr = p shr 16 and 255
      val pg = p shr 8 and 255
      val pb = p and 255
      r += pr
      g += pg
      b += pb
      gray[i] = 0.299f * pr + 0.587f * pg + 0.114f * pb
    }

    // Average brightness of a 17 x 16 grid. Each of the 256 bits says whether a cell is brighter than its left neighbour.
    val cells = FloatArray(17 * 16)
    for (cy in 0 until 16) for (cx in 0 until 17) {
      val x0 = cx * w / 17
      val x1 = max(x0 + 1, (cx + 1) * w / 17)
      val y0 = cy * h / 16
      val y1 = max(y0 + 1, (cy + 1) * h / 16)
      var sum = 0f
      for (y in y0 until minOf(y1, h)) for (x in x0 until minOf(x1, w)) sum += gray[y * w + x]
      cells[cy * 17 + cx] = sum / ((minOf(y1, h) - y0) * (minOf(x1, w) - x0))
    }
    val hash = StringBuilder(64)
    var nibble = 0
    for (i in 0 until 256) {
      val at = i / 16 * 17 + i % 16
      nibble = nibble shl 1 or (if (cells[at + 1] > cells[at] + 1f) 1 else 0)
      if (i % 4 == 3) {
        hash.append(Character.forDigit(nibble, 16))
        nibble = 0
      }
    }
    val mean = cells.average()
    val contrast = sqrt(cells.sumOf { (it - mean) * (it - mean) } / cells.size)

    // Sharpness is the variance of the Laplacian in the sharpest of 16 tiles,
    // so a crisp subject in front of a blurred background still counts as sharp.
    var sharpest = 0.0
    for (ty in 0 until 4) for (tx in 0 until 4) {
      var n = 0
      var sum = 0.0
      var squares = 0.0
      for (y in max(1, ty * h / 4) until minOf(h - 1, (ty + 1) * h / 4)) {
        for (x in max(1, tx * w / 4) until minOf(w - 1, (tx + 1) * w / 4)) {
          val i = y * w + x
          val l = (4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]).toDouble()
          sum += l
          squares += l * l
          n++
        }
      }
      if (n > 0) sharpest = max(sharpest, squares / n - (sum / n) * (sum / n))
    }
    val count = px.size.toLong()
    return JSONArray().put(hash.toString()).put(sharpest.toInt()).put(contrast.toInt()).put(r / count).put(g / count).put(b / count)
  }
}
