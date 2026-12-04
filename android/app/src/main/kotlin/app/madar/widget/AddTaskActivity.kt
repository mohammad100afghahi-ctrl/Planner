package app.madar.widget

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognizerIntent
import android.view.KeyEvent
import android.view.View
import android.view.WindowInsets
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.Toast
import app.madar.R

/**
 * «افزودن» on the home screen: a sheet over whatever is on screen. What is typed (or said) is read
 * the way the TV reads speech («فردا ساعت ۵ دندون‌پزشکی» = tomorrow, a reminder at 17:00), but by
 * the site, in the hidden page (ui-widget.js widgetAdd): here it only waits in WidgetStore.
 */
class AddTaskActivity : Activity() {
  private lateinit var input: EditText
  private var closing = false

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setContentView(R.layout.widget_add_sheet)
    input = findViewById(R.id.input)
    val root = findViewById<View>(R.id.root)
    val sheet = findViewById<View>(R.id.sheet)
    root.setOnClickListener { close() }
    findViewById<View>(R.id.save).setOnClickListener { save() }
    input.setOnEditorActionListener { _, action, event ->
      val enter = action == EditorInfo.IME_ACTION_DONE || (event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN)
      if (enter) save()
      enter
    }
    val voice = findViewById<View>(R.id.voice)
    voice.visibility = if (Widgets.canHear(this)) View.VISIBLE else View.GONE
    voice.setOnClickListener { listen() }

    // the window reaches under the bars and the keyboard: the sheet sits above them
    val pad = sheet.paddingBottom
    root.setOnApplyWindowInsetsListener { _, insets ->
      val bottom = if (Build.VERSION.SDK_INT >= 30) {
        insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime()).bottom
      } else {
        @Suppress("DEPRECATION") insets.systemWindowInsetBottom
      }
      sheet.setPadding(sheet.paddingLeft, sheet.paddingTop, sheet.paddingRight, pad + bottom)
      insets
    }

    if (savedInstanceState == null) {
      sheet.translationY = resources.displayMetrics.density * 240
      sheet.animate().translationY(0f).setDuration(180).start()
      if (intent.getBooleanExtra(EXTRA_VOICE, false) && Widgets.canHear(this)) listen() else showKeyboard()
    }
  }

  private fun showKeyboard() {
    input.requestFocus()
    input.post {
      if (Build.VERSION.SDK_INT >= 30) window.insetsController?.show(WindowInsets.Type.ime())
      else getSystemService(InputMethodManager::class.java)?.showSoftInput(input, InputMethodManager.SHOW_IMPLICIT)
    }
  }

  private fun listen() {
    val ask = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "fa-IR")
      .putExtra(RecognizerIntent.EXTRA_PROMPT, getString(R.string.widget_add_voice_prompt))
    try {
      @Suppress("DEPRECATION") startActivityForResult(ask, REQ_SPEECH)
    } catch (_: ActivityNotFoundException) {
      findViewById<View>(R.id.voice).visibility = View.GONE
      showKeyboard()
    }
  }

  @Deprecated("Activity result API needs androidx.activity; this app has none")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    @Suppress("DEPRECATION") super.onActivityResult(requestCode, resultCode, data)
    if (requestCode != REQ_SPEECH) return
    val heard = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.trim().orEmpty()
    if (heard.isNotEmpty()) {
      input.setText(heard)
      input.setSelection(input.text.length)
    }
    // what was heard is shown first: «ثبت» is still the user's
    showKeyboard()
  }

  private fun save() {
    val text = input.text.toString().trim()
    if (text.isEmpty()) {
      input.requestFocus()
      return
    }
    WidgetStore.add(this, text)
    val goes = WidgetStore.canSync(this)
    WidgetSync.now(this)
    Toast.makeText(this, if (goes) R.string.widget_add_done else R.string.widget_add_later, Toast.LENGTH_SHORT).show()
    close()
  }

  private fun close() {
    if (closing) return
    closing = true
    if (Build.VERSION.SDK_INT >= 30) window.insetsController?.hide(WindowInsets.Type.ime())
    else getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(input.windowToken, 0)
    val sheet = findViewById<View>(R.id.sheet)
    sheet.animate().translationY(sheet.height.toFloat()).setDuration(150).withEndAction { finish() }.start()
  }

  override fun finish() {
    super.finish()
    if (Build.VERSION.SDK_INT >= 34) overrideActivityTransition(OVERRIDE_TRANSITION_CLOSE, 0, 0)
    else @Suppress("DEPRECATION") overridePendingTransition(0, 0)
  }

  companion object {
    const val EXTRA_VOICE = "voice"
    private const val REQ_SPEECH = 1
  }
}
