package app.haruzip.widget;

import android.app.Activity;
import android.os.Bundle;
import android.text.InputType;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import java.util.*;
import org.json.JSONObject;

/** 위젯의 + 를 누르면 뜨는 작은 입력창. 오늘 할 일로 들어감 */
public class AddActivity extends Activity {
  private boolean saved; // 엔터가 두 번 전달돼도 한 번만 추가
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    FrameLayout root = new FrameLayout(this); root.setFitsSystemWindows(true); root.setOnClickListener(v -> finish());
    LinearLayout card = Ui.card(this); card.setClickable(true);
    FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM); int m = Ui.dp(this, 10); p.setMargins(m, m, m, m); root.addView(card, p);
    card.addView(Ui.text(this, "오늘 할 일 추가", 18, R.color.ink, true));
    EditText t = Ui.input(this, "할 일 입력", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES); t.setImeOptions(EditorInfo.IME_ACTION_DONE);
    card.addView(t, Ui.lp(this, 14));
    List<String> ids = new ArrayList<>(), names = new ArrayList<>();
    for (JSONObject o : Core.categories(this)) if (!o.optJSONObject("data").optBoolean("archived")) { ids.add(o.optString("id")); names.add(o.optJSONObject("data").optString("name")); }
    RadioGroup g = new RadioGroup(this); g.setOrientation(LinearLayout.VERTICAL);
    String last = Core.prefs(this).getString("lastCat", "");
    for (int i = 0; i < ids.size(); i++) { RadioButton r = new RadioButton(this); r.setId(1000 + i); r.setText(names.get(i)); r.setTextSize(15); r.setTextColor(getColor(R.color.ink)); r.setMinHeight(Ui.dp(this, 42)); g.addView(r); }
    if (!ids.isEmpty()) g.check(1000 + Math.max(0, ids.indexOf(last)));
    ScrollView s = new ScrollView(this); s.addView(g);
    LinearLayout.LayoutParams sp = Ui.lp(this, 8); sp.height = Ui.dp(this, Math.min(ids.size() * 42, 190)); card.addView(s, sp);
    Runnable save = () -> {
      String v = t.getText().toString().trim();
      if (v.isEmpty()) { t.requestFocus(); return; }
      if (saved) return;
      saved = true;
      int n = g.getCheckedRadioButtonId() - 1000; String cat = n >= 0 && n < ids.size() ? ids.get(n) : "";
      Core.prefs(this).edit().putString("lastCat", cat).apply();
      Core.add(this, v, cat); TodoWidget.draw(this, false); SyncJob.now(this);
      if (Core.hidden(this).contains(cat)) Toast.makeText(this, "추가했어요. 숨긴 카테고리라 위젯에는 안 보여요.", Toast.LENGTH_LONG).show();
      finish();
    };
    t.setOnEditorActionListener((v, a, e) -> { if (a == EditorInfo.IME_ACTION_DONE) { save.run(); return true; } return false; });
    card.addView(Ui.button(this, "추가", true, save), Ui.lp(this, 12));
    setContentView(root); t.requestFocus();
  }
}
