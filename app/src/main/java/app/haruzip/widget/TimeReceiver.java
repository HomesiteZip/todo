package app.haruzip.widget;

import android.content.*;

/** 시간이나 시간대가 바뀌면 오늘 날짜를 다시 계산 */
public class TimeReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent i) { TodoWidget.draw(c, false); SyncJob.now(c); }
}
