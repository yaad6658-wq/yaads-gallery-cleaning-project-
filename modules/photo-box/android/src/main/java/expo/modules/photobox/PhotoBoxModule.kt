package expo.modules.photobox

import android.content.ContentResolver
import android.content.ContentUris
import android.net.Uri
import android.os.Bundle
import android.provider.MediaStore
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

class PhotoBoxModule : Module() {
  private val resolver: ContentResolver
    get() = appContext.reactContext?.contentResolver ?: throw Exceptions.ReactContextLost()

  private val analyzer = PhotoAnalyzer { resolver }

  private lateinit var launcher: AppContextActivityResultLauncher<MediaRequest, Boolean>

  override fun definition() = ModuleDefinition {
    Name("PhotoBox")

    // One JSON string instead of thousands of bridged objects keeps big libraries fast.
    AsyncFunction("scan") {
      JSONObject()
        .put("live", scanAll(trashed = false))
        .put("trashed", scanAll(trashed = true))
        .toString()
    }

    AsyncFunction("fingerprints") Coroutine { uris: List<String> -> withContext(Dispatchers.IO) { analyzer.fingerprints(uris) } }
    AsyncFunction("digests") Coroutine { uris: List<String> -> withContext(Dispatchers.IO) { analyzer.digests(uris) } }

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

  private fun scanAll(trashed: Boolean) = JSONArray().also {
    scanInto(it, MediaStore.Images.Media.EXTERNAL_CONTENT_URI, false, trashed)
    scanInto(it, MediaStore.Video.Media.EXTERNAL_CONTENT_URI, true, trashed)
  }

  /** Row: [isVideo, id, uri, width, height, bytes, dateMs, durationMs, path, isFavorite, modifiedSec]. */
  private fun scanInto(out: JSONArray, collection: Uri, video: Boolean, trashed: Boolean) {
    val columns = mutableListOf(
      MediaStore.MediaColumns._ID,
      MediaStore.MediaColumns.WIDTH,
      MediaStore.MediaColumns.HEIGHT,
      MediaStore.MediaColumns.SIZE,
      MediaStore.MediaColumns.DATE_TAKEN,
      MediaStore.MediaColumns.DATE_MODIFIED,
      MediaStore.MediaColumns.RELATIVE_PATH,
      MediaStore.MediaColumns.IS_FAVORITE
    )
    if (video) columns.add(MediaStore.MediaColumns.DURATION)

    val args = Bundle().apply {
      putInt(MediaStore.QUERY_ARG_MATCH_TRASHED, if (trashed) MediaStore.MATCH_ONLY else MediaStore.MATCH_EXCLUDE)
    }
    // A null cursor means the query failed. Treating it as "no photos" would wipe the person's choices.
    val cursor = resolver.query(collection, columns.toTypedArray(), args, null)
      ?: throw IllegalStateException("The photo library did not answer")
    cursor.use { c ->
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
            .put(if (video) c.getLong(8) else 0)
            .put(c.getString(6) ?: "")
            .put(c.getInt(7))
            .put(c.getLong(5))
        )
      }
    }
  }
}
