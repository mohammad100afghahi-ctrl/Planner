package app.madar.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.os.Bundle

/** The six widgets on the home screen; Widgets draws them all. */
abstract class MadarWidgetProvider(private val kind: Widgets.Kind) : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    Widgets.render(context, kind, ids)
    Widgets.placedChanged(context)
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    Widgets.render(context, kind, intArrayOf(id))
  }

  override fun onEnabled(context: Context) = Widgets.placedChanged(context)

  override fun onDisabled(context: Context) = Widgets.placedChanged(context)
}

class TodayWidget : MadarWidgetProvider(Widgets.Kind.TODAY)
class NextWidget : MadarWidgetProvider(Widgets.Kind.NEXT)
class StreakWidget : MadarWidgetProvider(Widgets.Kind.STREAK)
class DueWidget : MadarWidgetProvider(Widgets.Kind.DUE)
class LockWidget : MadarWidgetProvider(Widgets.Kind.LOCK)
class AddWidget : MadarWidgetProvider(Widgets.Kind.ADD)
