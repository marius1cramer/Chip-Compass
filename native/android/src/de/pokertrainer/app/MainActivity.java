package de.pokertrainer.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;

import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

/*
 * Chip Compass (früher Poker-Trainer) für Android.
 * Der Solver (dasselbe C++-Programm wie am PC, für ARM64 kompiliert) liegt als libpokertrainer.so in der App
 * und läuft als eigener Prozess. Er bedient die Oberfläche über http://127.0.0.1:8377, die hier in einem WebView läuft.
 * Datenbank und Fehlerprotokoll liegen im privaten Datenordner der App.
 */
public class MainActivity extends Activity {
  static final String BASE = "http://127.0.0.1:8377/";
  static final int PICK_FILES = 7, PICK_PACK = 8;
  static Process server;            // ein Solver-Prozess pro App-Prozess

  WebView web;
  TextView status;
  final Handler ui = new Handler(Looper.getMainLooper());
  ValueCallback<Uri[]> fileCb;
  volatile boolean resumed, loaded;
  static volatile String startErr = "";               // Fehlertext beim Starten des Solvers
  static final StringBuffer out = new StringBuffer();  // letzte Ausgaben des Solvers
  static volatile String pingErr = "";

  /* Wird vom Oberflächen-Code abgefragt (window.PTAndroid): blendet "Programm beenden" aus */
  public class Bridge {
    @JavascriptInterface public String version() { return "@VERSION@"; }
    /* Spot-Paket (vom PC-Programm gespeichert) auswählen und einlesen */
    @JavascriptInterface public void importPack() {
      ui.post(new Runnable() { public void run() {
        Intent i = new Intent(Intent.ACTION_GET_CONTENT);
        i.addCategory(Intent.CATEGORY_OPENABLE); i.setType("*/*");
        try { startActivityForResult(Intent.createChooser(i, "Spot-Paket wählen (spot-paket.db)"), PICK_PACK); } catch (Exception e) { }
      } });
    }
  }

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    FrameLayout root = new FrameLayout(this);
    web = new WebView(this);
    status = new TextView(this);
    status.setText("Chip Compass startet …");
    status.setTextSize(18);
    status.setGravity(Gravity.CENTER);
    status.setTextColor(Color.GRAY);
    status.setPadding(40, 40, 40, 40);
    status.setTextIsSelectable(false);
    status.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
      if (loaded) return;
      status.setText("Chip Compass startet …");
      stopServer(); out.setLength(0);
      new Thread(new Runnable() { public void run() { resumed = true; watch(); } }, "pt-retry").start();
    } });
    root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    root.addView(status, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    setContentView(root);

    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setAllowFileAccess(false);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setTextZoom(100);
    web.addJavascriptInterface(new Bridge(), "PTAndroid");
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
        Uri u = Uri.parse(url);
        if ("127.0.0.1".equals(u.getHost())) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { }
        return true;
      }
      @Override public void onPageFinished(WebView v, String url) { status.setVisibility(View.GONE); }
    });
    web.setWebChromeClient(new WebChromeClient() {
      /* Hand-Historien für das Review auswählen */
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (fileCb != null) fileCb.onReceiveValue(null);
        fileCb = cb;
        Intent i = new Intent(Intent.ACTION_GET_CONTENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"text/plain", "application/octet-stream"});
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
        try { startActivityForResult(Intent.createChooser(i, "Hand-Historien wählen"), PICK_FILES); }
        catch (Exception e) { fileCb = null; return false; }
        return true;
      }
    });
    if (b != null) web.restoreState(b);
  }

  @Override protected void onActivityResult(int req, int res, Intent data) {
    if (req == PICK_PACK) {
      if (res == RESULT_OK && data != null && data.getData() != null) {
        final Uri u = data.getData();
        android.widget.Toast.makeText(this, "Spot-Paket wird eingelesen …", android.widget.Toast.LENGTH_LONG).show();
        new Thread(new Runnable() { public void run() {
          try {
            copy(getContentResolver().openInputStream(u), new File(getFilesDir(), "spot-paket.db"));
            stopServer();
            for (int k = 0; k < 400 && !ping(); k++) { if (!alive()) startServer(); sleep(150); }
            ui.post(new Runnable() { public void run() { web.reload(); android.widget.Toast.makeText(MainActivity.this, "Spot-Paket eingelesen.", android.widget.Toast.LENGTH_LONG).show(); } });
          } catch (Exception e) {
            final String m = e.toString();
            ui.post(new Runnable() { public void run() { android.widget.Toast.makeText(MainActivity.this, "Fehler: " + m, android.widget.Toast.LENGTH_LONG).show(); } });
          }
        } }, "pt-pack").start();
      }
      return;
    }
    if (req != PICK_FILES || fileCb == null) { super.onActivityResult(req, res, data); return; }
    Uri[] out = null;
    if (res == RESULT_OK && data != null) {
      if (data.getClipData() != null) {
        int n = data.getClipData().getItemCount();
        out = new Uri[n];
        for (int k = 0; k < n; k++) out[k] = data.getClipData().getItemAt(k).getUri();
      } else if (data.getData() != null) out = new Uri[]{data.getData()};
    }
    fileCb.onReceiveValue(out);
    fileCb = null;
  }

  @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }

  @Override protected void onResume() {
    super.onResume();
    resumed = true;
    web.onResume();
    new Thread(new Runnable() { public void run() { watch(); } }, "pt-watch").start();
  }

  @Override protected void onPause() { resumed = false; web.onPause(); super.onPause(); }

  @Override protected void onDestroy() {
    if (isFinishing()) stopServer();
    web.destroy();
    super.onDestroy();
  }

  @Override public void onBackPressed() {
    if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
  }

  /* Solange die App sichtbar ist: Solver am Laufen halten (er beendet sich nach einer Stunde ohne Anfragen selbst) */
  void watch() {
    while (resumed) {
      boolean up = ping();
      if (!up) {
        if (!alive()) startServer();
        for (int k = 0; k < 200 && resumed && !(up = ping()); k++) sleep(150);
      }
      if (up && !loaded) { loaded = true; ui.post(new Runnable() { public void run() { web.loadUrl(BASE); } }); }
      if (!up && !loaded) { final String d = diag(); ui.post(new Runnable() { public void run() { status.setText(d); } }); }
      sleep(3000);
    }
  }

  static boolean alive() {
    if (server == null) return false;
    try { server.exitValue(); return false; } catch (IllegalThreadStateException e) { return true; }
  }

  static void copy(InputStream in, File dst) throws java.io.IOException {
    File tmp = new File(dst.getPath() + ".tmp");
    java.io.FileOutputStream o = new java.io.FileOutputStream(tmp);
    byte[] buf = new byte[1 << 16]; int n;
    try { while ((n = in.read(buf)) > 0) o.write(buf, 0, n); } finally { o.close(); in.close(); }
    if (!tmp.renameTo(dst)) throw new java.io.IOException("Umbenennen fehlgeschlagen");
  }

  synchronized void startServer() {
    if (alive()) return;
    try {
      /* mitgelieferte, fertig gelöste Spots: einmal je App-Version in den Datenordner legen, der Solver liest sie beim Start ein */
      android.content.SharedPreferences pr = getSharedPreferences("pt", MODE_PRIVATE);
      if (pr.getInt("pack", 0) != @VERSION@) {
        try { copy(getAssets().open("spot-paket.db"), new File(getFilesDir(), "spot-paket.db")); } catch (Exception e) { }
        pr.edit().putInt("pack", @VERSION@).apply();
      }
      File exe = new File(getApplicationInfo().nativeLibraryDir, "libpokertrainer.so");
      File data = getFilesDir();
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
      new Thread(new Runnable() { public void run() { byte[] buf = new byte[4096]; int n; try { while ((n = in.read(buf)) >= 0) { synchronized (out) { out.append(new String(buf, 0, n, "UTF-8")); if (out.length() > 4000) out.delete(0, out.length() - 4000); } } } catch (Exception e) { } } }, "pt-out").start();
      startErr = "";
    } catch (Exception e) {
      startErr = e.toString();
    }
  }

  static void stopServer() {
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

  /* Fehlerbericht, wenn der Solver nicht antwortet (zum Abfotografieren) */
  String diag() {
    StringBuilder b = new StringBuilder("Der Solver startet nicht.\n\n");
    try {
      File exe = new File(getApplicationInfo().nativeLibraryDir, "libpokertrainer.so");
      b.append("Version @VERSION@, Android ").append(android.os.Build.VERSION.RELEASE).append(" (API ").append(android.os.Build.VERSION.SDK_INT).append("), ")
       .append(android.os.Build.MANUFACTURER).append(' ').append(android.os.Build.MODEL).append('\n');
      b.append("ABI: ").append(java.util.Arrays.toString(android.os.Build.SUPPORTED_ABIS)).append('\n');
      b.append("Programm: ").append(exe.exists() ? exe.length() + " Bytes" : "fehlt").append(exe.canExecute() ? ", ausführbar" : ", NICHT ausführbar").append('\n');
      if (!startErr.isEmpty()) b.append("Startfehler: ").append(startErr).append('\n');
      if (server != null) {
        try { b.append("Prozess beendet, Code ").append(server.exitValue()).append('\n'); }
        catch (IllegalThreadStateException e) { b.append("Prozess läuft\n"); }
      } else b.append("Kein Prozess\n");
      if (!pingErr.isEmpty()) b.append("Verbindung: ").append(pingErr).append('\n');
      String o; synchronized (out) { o = out.toString(); }
      if (!o.isEmpty()) b.append("Ausgabe: ").append(o.length() > 600 ? o.substring(o.length() - 600) : o).append('\n');
      File log = new File(getFilesDir(), "chip-compass-fehler.log");
      if (log.exists()) {
        byte[] d = new byte[(int) Math.min(600, log.length())];
        java.io.RandomAccessFile f = new java.io.RandomAccessFile(log, "r");
        f.seek(Math.max(0, log.length() - d.length)); f.readFully(d); f.close();
        b.append("Protokoll: ").append(new String(d, "UTF-8")).append('\n');
      }
    } catch (Exception e) { b.append(e.toString()); }
    b.append("\nBitte einen Screenshot davon schicken. Antippen = neu versuchen.");
    return b.toString();
  }

  static void sleep(long ms) { try { Thread.sleep(ms); } catch (InterruptedException e) { } }
}
