package app.haruzip.widget;

import android.app.Activity;
import android.widget.FrameLayout;

/** 시험용: 위젯을 화면에 그려서 확인 */
public class PreviewActivity extends Activity {
  private FrameLayout f; private String shown = "";
  @Override protected void onResume() { super.onResume(); f = new FrameLayout(this); f.setBackgroundColor(0xFF6C8FA8); int p = Ui.dp(this, 16); f.setPadding(p, p * 3, p, p * 6); setContentView(f); tick(); }
  private void tick() {
    if (isFinishing() || !hasWindowFocus() && !shown.isEmpty() && f.getChildCount() == 0) return;
    String now = Core.prefs(this).getAll().toString();
    if (!now.equals(shown) || f.getChildCount() == 0) { shown = now; f.removeAllViews(); android.appwidget.AppWidgetHostView h = new android.appwidget.AppWidgetHostView(this); f.addView(h); h.addView(TodoWidget.build(this, false).apply(this, h)); }
    f.postDelayed(this::tick, 500);
  }
}
