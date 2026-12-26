package app.haruzip.widget;

import android.app.job.*;
import android.content.*;
import android.util.Log;

/** 인터넷이 될 때 하루집과 맞추기. 실패하면 시스템이 나중에 다시 실행 */
public class SyncJob extends JobService {
  private static final int NOW = 1, REPEAT = 2;
  private static JobInfo.Builder job(Context c, int id) { return new JobInfo.Builder(id, new ComponentName(c, SyncJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY); }
  static void now(Context c) {
    if (!Core.loggedIn(c)) { TodoWidget.draw(c, false); return; }
    JobScheduler s = c.getSystemService(JobScheduler.class);
    if (s.schedule(job(c, NOW).setExpedited(true).build()) != JobScheduler.RESULT_SUCCESS) s.schedule(job(c, NOW).build());
  }
  static void repeat(Context c) {
    JobScheduler s = c.getSystemService(JobScheduler.class);
    if (s.getPendingJob(REPEAT) == null) s.schedule(job(c, REPEAT).setPeriodic(15 * 60000L).build());
  }
  static void stop(Context c) { c.getSystemService(JobScheduler.class).cancelAll(); }

  @Override public boolean onStartJob(JobParameters p) {
    new Thread(() -> {
      boolean again = false;
      try { Core.sync(this); }
      catch (Core.LoggedOut e) { Log.i("haru", "logged out"); }
      catch (Exception e) { Log.w("haru", "sync", e); again = p.getJobId() == NOW; }
      TodoWidget.draw(this, false);
      jobFinished(p, again);
    }).start();
    return true;
  }
  @Override public boolean onStopJob(JobParameters p) { return true; }
}
