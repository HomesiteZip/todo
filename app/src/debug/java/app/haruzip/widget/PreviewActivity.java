package app.haruzip.widget;

import android.app.Activity;
import android.appwidget.*;
import android.content.ComponentName;
import android.os.Bundle;
import android.widget.FrameLayout;

/** 시험용: 실제 바탕화면처럼 위젯을 붙여서 확인 */
public class PreviewActivity extends Activity {
  private AppWidgetHost host;
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    host = new AppWidgetHost(getApplicationContext(), 77);
    AppWidgetManager m = AppWidgetManager.getInstance(this); ComponentName me = new ComponentName(this, TodoWidget.class);
    int[] have = host.getAppWidgetIds(); int id = have.length > 0 ? have[0] : host.allocateAppWidgetId();
    if (have.length == 0) android.util.Log.i("haru", "bind " + m.bindAppWidgetIdIfAllowed(id, me));
    FrameLayout f = new FrameLayout(this); f.setBackgroundColor(0xFF6C8FA8); int p = Ui.dp(this, 16); f.setPadding(p, p * 3, p, p * 6); setContentView(f);
    f.addView(host.createView(this, id, m.getAppWidgetInfo(id)));
  }
  @Override protected void onStart() { super.onStart(); host.startListening(); }
  @Override protected void onStop() { super.onStop(); host.stopListening(); }
}
