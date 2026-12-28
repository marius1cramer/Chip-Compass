package de.pokertrainer.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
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
import android.widget.Toast;
import java.io.OutputStream;

/*
 * Chip Compass (früher Poker-Trainer) für Android.
 * Diese Klasse zeigt die Oberfläche in einem WebView und hält den Solver (SolverProcess) am Laufen, solange die App sichtbar ist.
 */
public class MainActivity extends Activity {
  private static final int PICK_FILES = 7, PICK_PACK = 8, SAVE_FILE = 9;
  private static final String STARTING = "Chip Compass startet …";

  private WebView web;
  private TextView status;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private ValueCallback<Uri[]> fileCb;
  private volatile boolean resumed, loaded;
  private SolverProcess solver;
  private byte[] toSave;   // wartet auf den Speicherort

  /* Wird vom Oberflächen-Code abgefragt (window.PTAndroid): blendet "Programm beenden" aus */
  public class Bridge {
    @JavascriptInterface public String version() { return "@VERSION@"; }
    /* Spot-Paket (vom PC-Programm gespeichert) auswählen und einlesen */
    @JavascriptInterface public void importPack() {
      ui.post(new Runnable() { public void run() { pickPack(); } });
    }
    /* Datei (Base64) speichern, der Nutzer wählt den Ort: das WebView selbst kennt keine Downloads */
    @JavascriptInterface public void saveFile(final String name, final String mime, String base64) {
      final byte[] data = Base64.decode(base64, Base64.DEFAULT);
      ui.post(new Runnable() { public void run() {
        toSave = data;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(mime);
        i.putExtra(Intent.EXTRA_TITLE, name);
        try { startActivityForResult(i, SAVE_FILE); } catch (Exception e) { toSave = null; toast("Speichern geht auf diesem Gerät nicht: " + e); }
      } });
    }
  }

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    solver = new SolverProcess(this);
    web = new WebView(this);
    status = new TextView(this);
    setupStatus();
    setupWeb();
    FrameLayout root = new FrameLayout(this);
    root.addView(web, fill());
    root.addView(status, fill());
    setContentView(root);
    if (b != null) web.restoreState(b);
  }
  private static FrameLayout.LayoutParams fill() {
    return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
  }

  /* Hinweis beim Start; bleibt der Solver aus, steht hier der Fehlerbericht (Antippen = neu versuchen) */
  private void setupStatus() {
    status.setText(STARTING);
    status.setTextSize(18);
    status.setGravity(Gravity.CENTER);
    status.setTextColor(Color.GRAY);
    status.setPadding(40, 40, 40, 40);
    status.setTextIsSelectable(false);
    status.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
      if (loaded) return;
      status.setText(STARTING);
      SolverProcess.stop();
      SolverProcess.clearOutput();
      inBackground("pt-retry", new Runnable() { public void run() { resumed = true; watch(); } });
    } });
  }

  private void setupWeb() {
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setAllowFileAccess(false);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setTextZoom(100);
    web.addJavascriptInterface(new Bridge(), "PTAndroid");
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {   // fremde Links im Browser öffnen
        Uri u = Uri.parse(url);
        if ("127.0.0.1".equals(u.getHost())) return false;
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { }
        return true;
      }
      @Override public void onPageFinished(WebView v, String url) { status.setVisibility(View.GONE); }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (fileCb != null) fileCb.onReceiveValue(null);
        fileCb = cb;
        if (pickHistories(p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE)) return true;
        fileCb = null;
        return false;
      }
    });
  }

  // ---------------- Dateien auswählen ----------------
  private static Intent openFile() {
    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
    i.addCategory(Intent.CATEGORY_OPENABLE);
    i.setType("*/*");
    return i;
  }
  private boolean choose(Intent i, String title, int request) {
    try { startActivityForResult(Intent.createChooser(i, title), request); return true; } catch (Exception e) { return false; }
  }
  private void pickPack() { choose(openFile(), "Spot-Paket wählen (spot-paket.db)", PICK_PACK); }
  /* Hand-Historien für das Review */
  private boolean pickHistories(boolean multiple) {
    Intent i = openFile();
    i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"text/plain", "application/octet-stream"});
    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
    return choose(i, "Hand-Historien wählen", PICK_FILES);
  }

  @Override protected void onActivityResult(int req, int res, Intent data) {
    Intent ok = res == RESULT_OK ? data : null;
    if (req == PICK_PACK) {
      if (ok != null && ok.getData() != null) importPack(ok.getData());
    } else if (req == SAVE_FILE) {
      if (ok != null && ok.getData() != null) saveTo(ok.getData());
      toSave = null;
    } else if (req == PICK_FILES && fileCb != null) {
      fileCb.onReceiveValue(pickedFiles(ok));
      fileCb = null;
    } else super.onActivityResult(req, res, data);
  }
  private static Uri[] pickedFiles(Intent data) {
    if (data == null) return null;
    if (data.getClipData() == null) return data.getData() == null ? null : new Uri[]{data.getData()};
    Uri[] files = new Uri[data.getClipData().getItemCount()];
    for (int k = 0; k < files.length; k++) files[k] = data.getClipData().getItemAt(k).getUri();
    return files;
  }
  private void saveTo(final Uri u) {
    final byte[] data = toSave;
    if (data == null) { toast("Bitte noch einmal exportieren."); return; }
    inBackground("pt-save", new Runnable() { public void run() {
      try {
        OutputStream o = getContentResolver().openOutputStream(u);
        try { o.write(data); } finally { o.close(); }
        toast("Gespeichert.");
      } catch (Exception e) {
        toast("Fehler beim Speichern: " + e);
      }
    } });
  }
  /* Das Paket kommt in den Datenordner, der Solver liest es beim Neustart ein */
  private void importPack(final Uri u) {
    toast("Spot-Paket wird eingelesen …");
    inBackground("pt-pack", new Runnable() { public void run() {
      try {
        solver.copyPack(getContentResolver().openInputStream(u));
        SolverProcess.stop();
        solver.waitUntilUp(400);
        ui.post(new Runnable() { public void run() { web.reload(); } });
        toast("Spot-Paket eingelesen.");
      } catch (Exception e) {
        toast("Fehler: " + e);
      }
    } });
  }

  // ---------------- Lebenslauf ----------------
  @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); web.saveState(b); }

  @Override protected void onResume() {
    super.onResume();
    resumed = true;
    web.onResume();
    inBackground("pt-watch", new Runnable() { public void run() { watch(); } });
  }

  @Override protected void onPause() { resumed = false; web.onPause(); super.onPause(); }

  @Override protected void onDestroy() {
    if (isFinishing()) SolverProcess.stop();
    web.destroy();
    super.onDestroy();
  }

  @Override public void onBackPressed() {
    if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
  }

  /* Solange die App sichtbar ist: Solver am Laufen halten (er beendet sich nach einer Stunde ohne Anfragen selbst) */
  private void watch() {
    while (resumed) {
      boolean up = SolverProcess.ping();
      if (!up) {
        if (!SolverProcess.alive()) solver.start();
        for (int k = 0; k < 200 && resumed && !(up = SolverProcess.ping()); k++) SolverProcess.sleep(150);
      }
      if (up && !loaded) {
        loaded = true;
        ui.post(new Runnable() { public void run() { web.loadUrl(SolverProcess.BASE); } });
      }
      if (!up && !loaded) showStatus(solver.report());
      SolverProcess.sleep(3000);
    }
  }
  private void showStatus(final String text) {
    ui.post(new Runnable() { public void run() { status.setText(text); } });
  }
  private void toast(final String text) {
    ui.post(new Runnable() { public void run() { Toast.makeText(MainActivity.this, text, Toast.LENGTH_LONG).show(); } });
  }
  private void inBackground(String name, Runnable r) { new Thread(r, name).start(); }
}
