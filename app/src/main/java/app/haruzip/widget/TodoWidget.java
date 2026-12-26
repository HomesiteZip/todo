package app.haruzip.widget;

import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;

public class TodoWidget extends AppWidgetProvider {
  static final String TOGGLE = "app.haruzip.TOGGLE", REFRESH = "app.haruzip.REFRESH", MIDNIGHT = "app.haruzip.MIDNIGHT";
  static final Uri HOME = Uri.parse("https://homesitezip.github.io/todo/");

  @Override public void onReceive(Context c, Intent i) {
    String a = i.getAction();
    if (TOGGLE.equals(a)) { if (i.hasExtra("id")) { Core.setDone(c, i.getStringExtra("id"), i.getBooleanExtra("done", true)); draw(c, false); SyncJob.now(c); } }
    else if (REFRESH.equals(a)) { draw(c, true); SyncJob.now(c); }
    else if (MIDNIGHT.equals(a)) { draw(c, false); SyncJob.now(c); }
    else super.onReceive(c, i);
  }
  @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c, false); SyncJob.now(c); SyncJob.repeat(c); }
  @Override public void onDisabled(Context c) { SyncJob.stop(c); c.getSystemService(AlarmManager.class).cancel(cast(c, MIDNIGHT)); }

  static void draw(Context c, boolean busy) {
    AppWidgetManager m = AppWidgetManager.getInstance(c); ComponentName me = new ComponentName(c, TodoWidget.class);
    if (m.getAppWidgetIds(me).length == 0) return;
    m.updateAppWidget(me, build(c, busy));
    long next = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() + 2000;
    c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, cast(c, MIDNIGHT));
  }
  private static PendingIntent cast(Context c, String action) {
    return PendingIntent.getBroadcast(c, 0, new Intent(c, TodoWidget.class).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
  }
  private static PendingIntent screen(Context c, int code, Intent i) { return PendingIntent.getActivity(c, code, i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }

  static RemoteViews build(Context c, boolean busy) {
    RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
    boolean in = Core.loggedIn(c);
    v.setTextViewText(R.id.date, LocalDate.now().format(DateTimeFormatter.ofPattern("M월 d일 EEEE", Locale.KOREAN)));
    v.setOnClickPendingIntent(R.id.date, screen(c, 1, in ? new Intent(Intent.ACTION_VIEW, HOME) : new Intent(c, MainActivity.class)));
    v.setOnClickPendingIntent(R.id.add, screen(c, 2, new Intent(c, in ? AddActivity.class : MainActivity.class)));
    v.setOnClickPendingIntent(R.id.refresh, cast(c, REFRESH));
    v.setViewVisibility(R.id.busy, busy && in ? View.VISIBLE : View.GONE);
    v.setViewVisibility(R.id.refresh, busy || !in ? View.GONE : View.VISIBLE);
    v.setViewVisibility(R.id.add, in ? View.VISIBLE : View.GONE);
    v.setOnClickPendingIntent(R.id.empty, screen(c, 3, in ? new Intent(Intent.ACTION_VIEW, HOME) : new Intent(c, MainActivity.class)));

    List<Core.Item> items = in ? Core.today(c) : new ArrayList<>();
    v.setTextViewText(R.id.empty, !in ? "여기를 눌러 로그인해 주세요" : Core.prefs(c).contains("synced") ? "오늘 할 일이 없어요" : "불러오는 중이에요");
    v.setViewVisibility(R.id.empty, items.isEmpty() ? View.VISIBLE : View.GONE);
    v.setViewVisibility(R.id.list, items.isEmpty() ? View.GONE : View.VISIBLE);

    RemoteViews.RemoteCollectionItems.Builder b = new RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(2);
    for (int part = 0; part < 2; part++) {
      boolean done = part == 1, first = true;
      for (Core.Item i : items) if (i.done == done) {
        if (first) { RemoteViews h = new RemoteViews(c.getPackageName(), R.layout.row_head); h.setTextViewText(R.id.head, done ? "한 일" : "할 일"); b.addItem(part + 1, h); first = false; }
        b.addItem(((long) i.id.hashCode() << 8) | 7, row(c, i));
      }
    }
    v.setRemoteAdapter(R.id.list, b.build());
    v.setPendingIntentTemplate(R.id.list, PendingIntent.getBroadcast(c, 9, new Intent(c, TodoWidget.class).setAction(TOGGLE), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE));
    return v;
  }
  private static RemoteViews row(Context c, Core.Item i) {
    RemoteViews r = new RemoteViews(c.getPackageName(), R.layout.row_todo);
    int day = i.color, night = Core.night(i.color);
    r.setImageViewResource(R.id.house, i.done ? R.drawable.house_full : R.drawable.house_line);
    r.setColorInt(R.id.house, "setColorFilter", day, night);
    r.setViewVisibility(R.id.check, i.done ? View.VISIBLE : View.GONE);
    r.setColorInt(R.id.check, "setColorFilter", Core.inkOn(day), Core.inkOn(night));
    r.setTextViewText(R.id.title, i.title);
    r.setColor(R.id.title, "setTextColor", i.done ? R.color.sub : R.color.ink);
    String meta = i.catName + (i.time.isEmpty() ? "" : (i.catName.isEmpty() ? "" : " · ") + i.time);
    r.setTextViewText(R.id.meta, meta);
    r.setViewVisibility(R.id.meta, meta.isEmpty() ? View.GONE : View.VISIBLE);
    r.setContentDescription(R.id.row, i.title + ", " + (i.done ? "한 일, 누르면 되돌리기" : "할 일, 누르면 완료"));
    r.setOnClickFillInIntent(R.id.row, new Intent().putExtra("id", i.id).putExtra("done", !i.done));
    return r;
  }
}
