package de.pokertrainer.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.Map;

/*
 * Der Solver: dasselbe C++-Programm wie am PC, für ARM64 kompiliert. Er liegt als libpokertrainer.so in der App, läuft als
 * eigener Prozess und bedient die Oberfläche über http://127.0.0.1:8377. Datenbank und Fehlerprotokoll liegen im privaten
 * Datenordner der App.
 */
class SolverProcess {
  static final String BASE = "http://127.0.0.1:8377/";
  private static final String PACK = "spot-paket.db";

  private static Process server;                                 // ein Solver-Prozess pro App-Prozess
  private static volatile String startErr = "", pingErr = "";    // letzte Fehler, für report()
  private static final StringBuffer out = new StringBuffer();    // letzte Ausgaben des Solvers

  private final Context app;

  SolverProcess(Context c) { app = c.getApplicationContext(); }

  private File program() { return new File(app.getApplicationInfo().nativeLibraryDir, "libpokertrainer.so"); }

  static boolean alive() {
    if (server == null) return false;
    try { server.exitValue(); return false; } catch (IllegalThreadStateException e) { return true; }
  }

  synchronized void start() {
    if (alive()) return;
    try {
      installBundledPack();
      File exe = program();
      File data = app.getFilesDir();
      ProcessBuilder pb = new ProcessBuilder(exe.getAbsolutePath());
      Map<String, String> env = pb.environment();
      env.put("POKER_DATA_DIR", data.getAbsolutePath());
      env.put("POKER_NO_BROWSER", "1");
      env.put("POKER_NO_SUPERVISOR", "1");
      env.put("HOME", data.getAbsolutePath());
      pb.directory(data);
      pb.redirectErrorStream(true);
      server = pb.start();
      final InputStream in = server.getInputStream();
      new Thread(new Runnable() { public void run() { collectOutput(in); } }, "pt-out").start();
      startErr = "";
    } catch (Exception e) {
      startErr = e.toString();
    }
  }

  private static void collectOutput(InputStream in) {
    byte[] buf = new byte[4096];
    int n;
    try {
      while ((n = in.read(buf)) >= 0) synchronized (out) {
        out.append(new String(buf, 0, n, "UTF-8"));
        if (out.length() > 4000) out.delete(0, out.length() - 4000);
      }
    } catch (Exception e) { }
  }
  static void clearOutput() { out.setLength(0); }

  void waitUntilUp(int tries) {
    for (int k = 0; k < tries && !ping(); k++) {
      if (!alive()) start();
      sleep(150);
    }
  }

  static void stop() {
    if (server != null) { server.destroy(); server = null; }
  }

  static boolean ping() {
    try {
      HttpURLConnection c = (HttpURLConnection) new URL(BASE + "api/info").openConnection();
      c.setConnectTimeout(800); c.setReadTimeout(1500); c.setUseCaches(false);
      int code = c.getResponseCode();
      c.disconnect();
      return code == 200;
    } catch (Exception e) { pingErr = e.toString(); return false; }
  }

  // ---------------- Spot-Pakete ----------------
  /* Ein Paket im Datenordner liest der Solver beim nächsten Start ein */
  void copyPack(InputStream in) throws IOException { copy(in, new File(app.getFilesDir(), PACK)); }
  /* mitgelieferte, fertig gelöste Spots: einmal je App-Version */
  private void installBundledPack() {
    SharedPreferences pr = app.getSharedPreferences("pt", Context.MODE_PRIVATE);
    if (pr.getInt("pack", 0) == @VERSION@) return;
    try { copyPack(app.getAssets().open(PACK)); } catch (Exception e) { }
    pr.edit().putInt("pack", @VERSION@).apply();
  }
  private static void copy(InputStream in, File dst) throws IOException {
    File tmp = new File(dst.getPath() + ".tmp");
    FileOutputStream o = new FileOutputStream(tmp);
    byte[] buf = new byte[1 << 16]; int n;
    try { while ((n = in.read(buf)) > 0) o.write(buf, 0, n); } finally { o.close(); in.close(); }
    if (!tmp.renameTo(dst)) throw new IOException("Umbenennen fehlgeschlagen");
  }

  // ---------------- Fehlerbericht ----------------
  /* Fehlerbericht, wenn der Solver nicht antwortet (zum Abfotografieren) */
  String report() {
    StringBuilder b = new StringBuilder("Der Solver startet nicht.\n\n");
    try {
      File exe = program();
      b.append("Version @VERSION@, Android ").append(Build.VERSION.RELEASE).append(" (API ").append(Build.VERSION.SDK_INT).append("), ")
       .append(Build.MANUFACTURER).append(' ').append(Build.MODEL).append('\n');
      b.append("ABI: ").append(Arrays.toString(Build.SUPPORTED_ABIS)).append('\n');
      b.append("Programm: ").append(exe.exists() ? exe.length() + " Bytes" : "fehlt").append(exe.canExecute() ? ", ausführbar" : ", NICHT ausführbar").append('\n');
      if (!startErr.isEmpty()) b.append("Startfehler: ").append(startErr).append('\n');
      if (server != null) {
        try { b.append("Prozess beendet, Code ").append(server.exitValue()).append('\n'); }
        catch (IllegalThreadStateException e) { b.append("Prozess läuft\n"); }
      } else b.append("Kein Prozess\n");
      if (!pingErr.isEmpty()) b.append("Verbindung: ").append(pingErr).append('\n');
      String o; synchronized (out) { o = out.toString(); }
      if (!o.isEmpty()) b.append("Ausgabe: ").append(o.length() > 600 ? o.substring(o.length() - 600) : o).append('\n');
      File log = new File(app.getFilesDir(), "chip-compass-fehler.log");
      if (log.exists()) {
        b.append("Protokoll: ").append(tail(log, 600)).append('\n');
      }
    } catch (Exception e) { b.append(e.toString()); }
    b.append("\nBitte einen Screenshot davon schicken. Antippen = neu versuchen.");
    return b.toString();
  }

  private static String tail(File f, int max) throws IOException {
    byte[] d = new byte[(int) Math.min(max, f.length())];
    RandomAccessFile r = new RandomAccessFile(f, "r");
    r.seek(Math.max(0, f.length() - d.length));
    r.readFully(d);
    r.close();
    return new String(d, "UTF-8");
  }

  static void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { } }
}
