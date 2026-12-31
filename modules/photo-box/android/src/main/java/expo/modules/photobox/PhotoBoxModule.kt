package expo.modules.photobox

import android.content.ContentResolver
import android.content.ContentUris
import android.net.Uri
import android.provider.MediaStore
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray

class PhotoBoxModule : Module() {
  private val resolver: ContentResolver
    get() = appContext.reactContext?.contentResolver ?: throw Exceptions.ReactContextLost()

  private lateinit var launcher: AppContextActivityResultLauncher<MediaRequest, Boolean>

  override fun definition() = ModuleDefinition {
    Name("PhotoBox")

    // One JSON string instead of thousands of bridged objects keeps big libraries fast.
    AsyncFunction("scan") {
      val out = JSONArray()
      scanInto(out, MediaStore.Images.Media.EXTERNAL_CONTENT_URI, false)
      scanInto(out, MediaStore.Video.Media.EXTERNAL_CONTENT_URI, true)
      out.toString()
    }

    AsyncFunction("trash") Coroutine { uris: List<String> -> launch(uris, MediaAction.TRASH) }
    AsyncFunction("restore") Coroutine { uris: List<String> -> launch(uris, MediaAction.RESTORE) }
    AsyncFunction("deleteForever") Coroutine { uris: List<String> -> launch(uris, MediaAction.DELETE) }

    RegisterActivityContracts {
      launcher = registerForActivityResult(MediaRequestContract { resolver })
    }
  }

  private suspend fun launch(uris: List<String>, action: MediaAction): Boolean {
    if (uris.isEmpty()) return true
    return launcher.launch(MediaRequest(ArrayList(uris), action))
  }

  /** Row: [isVideo, id, uri, width, height, bytes, dateMs, durationMs, path]. Trashed items are excluded by default. */
  private fun scanInto(out: JSONArray, collection: Uri, video: Boolean) {
    val columns = mutableListOf(
      MediaStore.MediaColumns._ID,
      MediaStore.MediaColumns.WIDTH,
      MediaStore.MediaColumns.HEIGHT,
      MediaStore.MediaColumns.SIZE,
      MediaStore.MediaColumns.DATE_TAKEN,
      MediaStore.MediaColumns.DATE_MODIFIED,
      MediaStore.MediaColumns.RELATIVE_PATH
    )
    if (video) columns.add(MediaStore.MediaColumns.DURATION)

    resolver.query(collection, columns.toTypedArray(), null, null, null)?.use { c ->
      while (c.moveToNext()) {
        val id = c.getLong(0)
        val taken = c.getLong(4)
        out.put(
          JSONArray()
            .put(if (video) 1 else 0)
            .put(id)
            .put(ContentUris.withAppendedId(collection, id).toString())
            .put(c.getInt(1))
            .put(c.getInt(2))
            .put(c.getLong(3))
            .put(if (taken > 0) taken else c.getLong(5) * 1000)
            .put(if (video) c.getLong(7) else 0)
            .put(c.getString(6) ?: "")
        )
      }
    }
  }
}
