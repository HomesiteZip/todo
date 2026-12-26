package app.haruzip.widget;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.*;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.widget.*;
import java.util.*;
import org.json.JSONObject;

public class MainActivity extends Activity {
  private LinearLayout box;
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); int p = Ui.dp(this, 20); box.setPadding(p, Ui.dp(this, 28), p, p);
    ScrollView s = new ScrollView(this); s.setFillViewport(true); s.addView(box); setContentView(s);
  }
  @Override protected void onResume() { super.onResume(); if (!Core.loggedIn(this)) { if (box.findViewWithTag("login") == null) login(); } else { home(); refresh(); } }

  private void login() {
    box.removeAllViews();
    box.addView(Ui.text(this, "하루집 위젯", 26, R.color.ink, true));
    box.addView(Ui.text(this, "하루집과 같은 이메일과 비밀번호로 로그인해 주세요.", 15, R.color.sub, false), Ui.lp(this, 6));
    EditText mail = Ui.input(this, "이메일", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS), pw = Ui.input(this, "비밀번호", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
    mail.setTag("login"); mail.setAutofillHints(View.AUTOFILL_HINT_EMAIL_ADDRESS); pw.setAutofillHints(View.AUTOFILL_HINT_PASSWORD);
    TextView err = Ui.text(this, "", 14, R.color.danger, false);
    TextView[] go = new TextView[1];
    go[0] = Ui.button(this, "로그인", true, () -> {
      String m = mail.getText().toString().trim(), w = pw.getText().toString();
      if (m.isEmpty() || w.isEmpty()) { err.setText("이메일과 비밀번호를 입력해 주세요."); return; }
      go[0].setEnabled(false); go[0].setText("로그인하는 중"); err.setText("");
      new Thread(() -> {
        String msg = null;
        try { Core.login(this, m, w); }
        catch (Core.HttpError e) { msg = e.code == 400 ? "이메일이나 비밀번호가 맞지 않아요." : "로그인하지 못했어요. 잠시 후 다시 해 주세요. (" + e.code + ")"; }
        catch (Exception e) { msg = "인터넷 연결을 확인해 주세요."; }
        String fail = msg;
        if (fail == null) try { Core.sync(this); } catch (Exception e) { /* 화면에서 다시 시도 */ }
        runOnUiThread(() -> { if (fail != null) { go[0].setEnabled(true); go[0].setText("로그인"); err.setText(fail); } else { TodoWidget.draw(this, false); SyncJob.repeat(this); home(); } });
      }).start();
    });
    box.addView(mail, Ui.lp(this, 24)); box.addView(pw, Ui.lp(this, 10)); box.addView(err, Ui.lp(this, 10)); box.addView(go[0], Ui.lp(this, 10));
  }
  private void refresh() {
    new Thread(() -> {
      try { Core.sync(this); } catch (Exception e) { /* 저장된 내용을 그대로 보여줌 */ }
      runOnUiThread(() -> { TodoWidget.draw(this, false); if (Core.loggedIn(this)) home(); else login(); });
    }).start();
  }
  private void home() {
    box.removeAllViews();
    box.addView(Ui.text(this, "하루집 위젯", 26, R.color.ink, true));
    box.addView(Ui.text(this, Core.prefs(this).getString("email", "") + " 계정으로 연결됐어요.", 15, R.color.sub, false), Ui.lp(this, 6));
    AppWidgetManager m = getSystemService(AppWidgetManager.class); ComponentName me = new ComponentName(this, TodoWidget.class);
    if (m.isRequestPinAppWidgetSupported()) box.addView(Ui.button(this, "바탕화면에 위젯 추가", true, () -> m.requestPinAppWidget(me, null, null)), Ui.lp(this, 22));
    box.addView(Ui.button(this, "하루집 열기", false, () -> startActivity(new Intent(Intent.ACTION_VIEW, TodoWidget.HOME))), Ui.lp(this, 10));

    List<JSONObject> cats = Core.categories(this);
    if (!cats.isEmpty()) {
      LinearLayout card = Ui.card(this);
      card.addView(Ui.text(this, "위젯에 보여줄 카테고리", 17, R.color.ink, true));
      card.addView(Ui.text(this, "체크를 풀면 바탕화면에 나오지 않아요.", 14, R.color.sub, false), Ui.lp(this, 4));
      Set<String> hide = Core.hidden(this);
      for (JSONObject o : cats) {
        JSONObject d = o.optJSONObject("data"); String id = o.optString("id");
        if (d.optBoolean("archived")) continue;
        CheckBox x = new CheckBox(this); x.setText(d.optString("name")); x.setTextSize(16); x.setTextColor(getColor(R.color.ink)); x.setMinHeight(Ui.dp(this, 48)); x.setChecked(!hide.contains(id));
        x.setOnCheckedChangeListener((v, on) -> { Set<String> h = Core.hidden(this); if (on) h.remove(id); else h.add(id); Core.prefs(this).edit().putStringSet("hidden", h).commit(); TodoWidget.draw(this, false); });
        card.addView(x);
      }
      box.addView(card, Ui.lp(this, 22));
    }
    box.addView(Ui.button(this, "로그아웃", false, () -> new Thread(() -> { Core.logout(this); runOnUiThread(() -> { SyncJob.stop(this); TodoWidget.draw(this, false); login(); }); }).start()), Ui.lp(this, 22));
  }
}
