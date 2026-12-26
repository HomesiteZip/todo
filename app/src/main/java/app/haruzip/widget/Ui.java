package app.haruzip.widget;

import android.content.Context;
import android.graphics.Typeface;
import android.view.*;
import android.widget.*;

final class Ui {
  static int dp(Context c, float v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }
  static TextView text(Context c, String s, float size, int color, boolean bold) {
    TextView t = new TextView(c); t.setText(s); t.setTextSize(size); t.setTextColor(c.getColor(color)); if (bold) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD); return t;
  }
  static TextView button(Context c, String s, boolean main, Runnable r) {
    TextView t = text(c, s, 16, main ? R.color.on_ink : R.color.ink, true);
    t.setGravity(Gravity.CENTER); t.setMinHeight(dp(c, 50)); t.setPadding(dp(c, 18), 0, dp(c, 18), 0);
    t.setBackgroundResource(main ? R.drawable.button : R.drawable.button_soft); t.setClickable(true); t.setFocusable(true); t.setOnClickListener(v -> r.run());
    return t;
  }
  static EditText input(Context c, String hint, int type) {
    EditText e = new EditText(c); e.setHint(hint); e.setInputType(type); e.setTextSize(16); e.setTextColor(c.getColor(R.color.ink)); e.setHintTextColor(c.getColor(R.color.sub));
    e.setBackgroundResource(R.drawable.input); e.setPadding(dp(c, 14), 0, dp(c, 14), 0); e.setMinHeight(dp(c, 50)); return e;
  }
  static LinearLayout.LayoutParams lp(Context c, int top) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2); p.topMargin = dp(c, top); return p; }
  static LinearLayout card(Context c) { LinearLayout l = new LinearLayout(c); l.setOrientation(LinearLayout.VERTICAL); l.setBackgroundResource(R.drawable.card); int p = dp(c, 20); l.setPadding(p, p, p, p); return l; }
}
