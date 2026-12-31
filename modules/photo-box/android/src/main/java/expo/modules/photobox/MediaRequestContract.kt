package expo.modules.photobox

import android.app.Activity
import android.content.ContentResolver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult.Companion.ACTION_INTENT_SENDER_REQUEST
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult.Companion.EXTRA_INTENT_SENDER_REQUEST
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.io.Serializable

enum class MediaAction { TRASH, RESTORE, DELETE }

data class MediaRequest(val uris: ArrayList<String>, val action: MediaAction) : Serializable

/** Shows Android's own confirmation dialog. Nothing changes unless the person accepts it. */
class MediaRequestContract(
  private val resolver: () -> ContentResolver
) : AppContextActivityResultContract<MediaRequest, Boolean> {
  override fun createIntent(context: Context, input: MediaRequest): Intent {
    val uris = input.uris.map { Uri.parse(it) }
    val pending = when (input.action) {
      MediaAction.TRASH -> MediaStore.createTrashRequest(resolver(), uris, true)
      MediaAction.RESTORE -> MediaStore.createTrashRequest(resolver(), uris, false)
      MediaAction.DELETE -> MediaStore.createDeleteRequest(resolver(), uris)
    }
    return Intent(ACTION_INTENT_SENDER_REQUEST)
      .putExtra(EXTRA_INTENT_SENDER_REQUEST, IntentSenderRequest.Builder(pending.intentSender).build())
  }

  override fun parseResult(input: MediaRequest, resultCode: Int, intent: Intent?): Boolean =
    resultCode == Activity.RESULT_OK
}
