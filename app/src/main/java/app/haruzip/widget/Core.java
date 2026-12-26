package app.haruzip.widget;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import org.json.*;

/** 하루집 서버와 주고받기, 오늘 목록 만들기. 날짜·루틴·id 규칙은 하루집 웹(app.js)과 같아야 함 */
final class Core {
  static final class HttpError extends IOException { final int code; HttpError(int c, String m) { super(c + " " + m); code = c; } }
  static final class LoggedOut extends IOException {}
  static final class Item { String id, title, time, cat, catName; int color; boolean done; double order; int catOrder; JSONObject data; }

  private static final Object NET = new Object(), LOCK = new Object();
  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("haru", Context.MODE_PRIVATE); }
  static boolean loggedIn(Context c) { return prefs(c).contains("refresh"); }

  // ── 통신 ──
  private static String http(String method, String path, String token, String body) throws IOException {
    HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.BASE + path).openConnection();
    try {
      h.setRequestMethod(method); h.setConnectTimeout(10000); h.setReadTimeout(15000); h.setUseCaches(false);
      h.setRequestProperty("apikey", BuildConfig.KEY);
      h.setRequestProperty("Authorization", "Bearer " + (token == null ? BuildConfig.KEY : token));
      if (body != null) {
        h.setDoOutput(true); h.setRequestProperty("Content-Type", "application/json");
        if (path.startsWith("/rest")) h.setRequestProperty("Prefer", "resolution=merge-duplicates,return=minimal");
        try (OutputStream o = h.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); }
      }
      int code = h.getResponseCode();
      InputStream in = code < 400 ? h.getInputStream() : h.getErrorStream();
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      if (in != null) { byte[] b = new byte[8192]; for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n); }
      String text = new String(out.toByteArray(), StandardCharsets.UTF_8);
      if (code >= 400) throw new HttpError(code, text);
      return text;
    } finally { h.disconnect(); }
  }
  private static void keep(Context c, JSONObject s) throws JSONException {
    prefs(c).edit().putString("access", s.getString("access_token")).putString("refresh", s.getString("refresh_token"))
        .putLong("until", System.currentTimeMillis() + s.optLong("expires_in", 3600) * 1000 - 60000)
        .putString("user", s.getJSONObject("user").getString("id")).putString("email", s.getJSONObject("user").optString("email")).commit();
  }
  static void login(Context c, String email, String pw) throws IOException, JSONException {
    synchronized (NET) { keep(c, new JSONObject(http("POST", "/auth/v1/token?grant_type=password", null, new JSONObject().put("email", email).put("password", pw).toString()))); }
  }
  static void logout(Context c) { synchronized (NET) { synchronized (LOCK) { prefs(c).edit().clear().commit(); } } }

  private static String token(Context c, boolean renew) throws IOException, JSONException {
    SharedPreferences p = prefs(c);
    String r = p.getString("refresh", null);
    if (r == null) throw new LoggedOut();
    if (!renew && System.currentTimeMillis() < p.getLong("until", 0)) return p.getString("access", "");
    try { keep(c, new JSONObject(http("POST", "/auth/v1/token?grant_type=refresh_token", null, new JSONObject().put("refresh_token", r).toString()))); }
    catch (HttpError e) {
      if (e.code == 400 || e.code == 401 || e.code == 403) { p.edit().remove("refresh").remove("access").commit(); throw new LoggedOut(); }
      throw e;
    }
    return p.getString("access", "");
  }
  private static String rest(Context c, String method, String query, String body) throws IOException, JSONException {
    try { return http(method, "/rest/v1/haru_items" + query, token(c, false), body); }
    catch (HttpError e) { if (e.code != 401) throw e; return http(method, "/rest/v1/haru_items" + query, token(c, true), body); }
  }
  private static String enc(String s) { try { return URLEncoder.encode(s, "UTF-8"); } catch (UnsupportedEncodingException e) { throw new RuntimeException(e); } }

  // ── 아직 못 올린 변경 {id, seq, data, done?} ──
  private static JSONArray pending(Context c) { try { return new JSONArray(prefs(c).getString("pending", "[]")); } catch (JSONException e) { return new JSONArray(); } }
  private static void queue(Context c, String id, JSONObject data, Boolean done) {
    synchronized (LOCK) {
      try {
        JSONArray out = new JSONArray(), old = pending(c);
        long seq = prefs(c).getLong("seq", 0) + 1;
        boolean fresh = done == null;
        for (int i = 0; i < old.length(); i++) { // 방금 추가한 일을 체크하면 추가 하나로 합침
          JSONObject o = old.getJSONObject(i);
          if (!o.getString("id").equals(id)) out.put(o); else if (!o.has("done")) fresh = true;
        }
        JSONObject d = new JSONObject(data.toString()), op = new JSONObject().put("id", id).put("seq", seq);
        if (done != null) { d.put("done", (boolean) done); if (!fresh) op.put("done", (boolean) done); }
        prefs(c).edit().putString("pending", out.put(op.put("data", d)).toString()).putLong("seq", seq).commit();
      } catch (JSONException e) { throw new RuntimeException(e); }
    }
  }
  static void setDone(Context c, String id, boolean done) { for (Item i : today(c)) if (i.id.equals(id)) queue(c, id, i.data, done); }
  static void add(Context c, String title, String cat) {
    try {
      queue(c, UUID.randomUUID().toString(), new JSONObject().put("date", LocalDate.now().toString()).put("title", title).put("cat", cat).put("done", false).put("order", System.currentTimeMillis()), null);
    } catch (JSONException e) { throw new RuntimeException(e); }
  }

  static void sync(Context c) throws IOException, JSONException {
    synchronized (NET) {
      if (!loggedIn(c)) throw new LoggedOut();
      token(c, false);
      JSONArray ops = pending(c);
      long upTo = 0;
      for (int i = 0; i < ops.length(); i++) {
        JSONObject op = ops.getJSONObject(i);
        try { push(c, op); } catch (HttpError e) { if (e.code < 400 || e.code >= 500 || e.code == 401 || e.code == 408 || e.code == 429) throw e; }
        upTo = Math.max(upTo, op.getLong("seq"));
      }
      LocalDate t = LocalDate.now();
      // 내일 것도 받아 두면 자정에 인터넷이 없어도 바뀜
      JSONArray base = new JSONArray(rest(c, "GET", "?select=id,kind,data,deleted&deleted=is.false&kind=in.(category,routine)", null));
      JSONArray todos = new JSONArray(rest(c, "GET", "?select=id,kind,data,deleted&kind=eq.todo&data-%3E%3Edate=in.(" + t + "," + t.plusDays(1) + ")", null));
      synchronized (LOCK) {
        SharedPreferences.Editor e = prefs(c).edit().putString("base", base.toString()).putString("todos", todos.toString()).putLong("synced", System.currentTimeMillis());
        JSONArray left = new JSONArray(), now = pending(c);
        for (int i = 0; i < now.length(); i++) if (now.getJSONObject(i).getLong("seq") > upTo) left.put(now.get(i));
        e.putString("pending", left.toString());
        if (!prefs(c).contains("hidden")) { // 처음에는 남이 보기 곤란한 카테고리를 숨김
          Set<String> h = new HashSet<>();
          for (int i = 0; i < base.length(); i++) { JSONObject o = base.getJSONObject(i); if (o.getString("kind").equals("category") && o.getJSONObject("data").optString("name").trim().matches("건강이야기|돈")) h.add(o.getString("id")); }
          e.putStringSet("hidden", h);
        }
        e.commit();
      }
    }
  }
  private static void push(Context c, JSONObject op) throws IOException, JSONException {
    String id = op.getString("id");
    JSONObject data = op.getJSONObject("data");
    // 그사이 하루집에서 제목 등을 고쳤을 수 있으니, 최신 내용을 받아 완료 표시만 바꿈
    JSONArray cur = new JSONArray(rest(c, "GET", "?select=data,updated_at,deleted&id=eq." + enc(id), null));
    long at = System.currentTimeMillis();
    if (cur.length() > 0) {
      JSONObject row = cur.getJSONObject(0);
      if (!op.has("done") || row.optBoolean("deleted")) return;
      data = row.getJSONObject("data");
      if (data.optBoolean("done") == op.getBoolean("done")) return;
      data.put("done", op.getBoolean("done"));
      at = Math.max(at, row.getLong("updated_at") + 1);
    }
    rest(c, "POST", "?on_conflict=user_id,id", new JSONObject().put("user_id", prefs(c).getString("user", "")).put("id", id).put("kind", "todo")
        .put("data", data).put("deleted", false).put("updated_at", at).toString());
  }

  // ── 오늘 목록 ──
  private static List<JSONObject> rows(Context c, String key, String kind) {
    List<JSONObject> l = new ArrayList<>();
    try { JSONArray a = new JSONArray(prefs(c).getString(key, "[]")); for (int i = 0; i < a.length(); i++) { JSONObject o = a.getJSONObject(i); if (o.optString("kind").equals(kind)) l.add(o); } } catch (JSONException e) { /* 비어 있음 */ }
    return l;
  }
  static List<JSONObject> categories(Context c) {
    List<JSONObject> l = rows(c, "base", "category");
    l.sort(Comparator.<JSONObject>comparingDouble(o -> o.optJSONObject("data").optDouble("order", 0)).thenComparing(o -> o.optString("id")));
    return l;
  }
  static Set<String> hidden(Context c) { return new HashSet<>(prefs(c).getStringSet("hidden", Collections.emptySet())); }
  private static boolean hits(JSONObject r, LocalDate d) {
    String k = d.toString(), end = r.isNull("end") ? "" : r.optString("end");
    if (k.compareTo(r.optString("start")) < 0 || (!end.isEmpty() && k.compareTo(end) > 0)) return false;
    int md = r.isNull("monthDay") ? 0 : r.optInt("monthDay");
    if (md > 0) return d.getDayOfMonth() == Math.min(md, d.lengthOfMonth());
    JSONArray days = r.optJSONArray("days");
    for (int i = 0; days != null && i < days.length(); i++) if (days.optInt(i) == d.getDayOfWeek().getValue() % 7) return true;
    return false;
  }
  static List<Item> today(Context c) {
    synchronized (LOCK) {
      LocalDate d = LocalDate.now(); String k = d.toString();
      Map<String, JSONObject> all = new LinkedHashMap<>(); Set<String> known = new HashSet<>();
      try {
        for (JSONObject o : rows(c, "todos", "todo")) { known.add(o.getString("id")); if (!o.optBoolean("deleted")) all.put(o.getString("id"), o.getJSONObject("data")); }
        for (JSONObject o : rows(c, "base", "routine")) {
          JSONObject r = o.getJSONObject("data"); String id = "r_" + o.getString("id") + "_" + k;
          if (!known.contains(id) && hits(r, d)) all.put(id, new JSONObject().put("date", k).put("title", r.optString("title")).put("time", r.optString("time")).put("cat", r.optString("cat")).put("done", false).put("order", r.opt("order")).put("routine", o.getString("id")));
        }
        JSONArray ops = pending(c);
        for (int i = 0; i < ops.length(); i++) {
          JSONObject op = ops.getJSONObject(i); String id = op.getString("id");
          if (op.has("done") && all.containsKey(id)) all.put(id, new JSONObject(all.get(id).toString()).put("done", op.getBoolean("done")));
          else if (!op.has("done")) all.put(id, op.getJSONObject("data"));
        }
      } catch (JSONException e) { throw new RuntimeException(e); }
      List<JSONObject> cats = categories(c); Set<String> hide = hidden(c); List<Item> out = new ArrayList<>();
      for (Map.Entry<String, JSONObject> e : all.entrySet()) {
        JSONObject x = e.getValue();
        if (!k.equals(x.optString("date")) || hide.contains(x.optString("cat"))) continue;
        Item i = new Item(); i.id = e.getKey(); i.data = x; i.title = x.optString("title"); i.time = x.isNull("time") ? "" : x.optString("time"); i.cat = x.optString("cat");
        i.done = x.optBoolean("done"); i.order = x.optDouble("order", 0); i.catName = ""; i.color = 0xFF9AA5B4; i.catOrder = 9999;
        for (int n = 0; n < cats.size(); n++) if (cats.get(n).optString("id").equals(i.cat)) { JSONObject v = cats.get(n).optJSONObject("data"); i.catName = v.optString("name"); i.catOrder = n; i.color = color(v); }
        out.add(i);
      }
      out.sort(Comparator.<Item>comparingInt(i -> i.catOrder).thenComparingDouble(i -> i.order).thenComparing(i -> i.id));
      return out;
    }
  }
  static int color(JSONObject cat) { try { return android.graphics.Color.parseColor(cat.optString("color")); } catch (RuntimeException e) { return 0xFF9AA5B4; } }
  static int night(int c) { // 어두운 화면에서는 진한 색을 조금 밝게
    if (android.graphics.Color.luminance(c) > 0.12) return c;
    int out = 0xFF; for (int s = 16; s >= 0; s -= 8) { int v = (c >> s) & 255; out = (out << 8) | Math.round(v + (255 - v) * 0.42f); } return out;
  }
  static int inkOn(int c) { return android.graphics.Color.luminance(c) < 0.18 ? 0xFFFFFFFF : 0xFF1B2130; }
}
