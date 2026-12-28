/* PC-Programm: Statistik liegt in der SQLite-Datenbank, localStorage ist nur ein Zwischenspeicher */
(function () {
  var ARC = 'pokertrainer-log-a';
  try {
    var y = new XMLHttpRequest();
    y.open('GET', '/api/info', false);
    y.send();
    if (y.status === 200) {
      var inf = JSON.parse(y.responseText);
      window.ptNative = !!inf.native;
      window.ptThreads = inf.threads || 0;
      window.ptVersion = inf.version;
    }
  } catch (e) {}
  try {
    var x = new XMLHttpRequest();
    x.open('GET', '/api/state', false);
    x.send();
    if (x.status === 200) {
      var st = JSON.parse(x.responseText);
      Object.keys(localStorage)
        .filter(function (k) {
          return k.indexOf('pokertrainer') === 0;
        })
        .forEach(function (k) {
          localStorage.removeItem(k);
        });
      window.ptArchiv = {};
      for (var k in st) {
        /* Archivblöcke des Verlaufs bleiben nur in der Datenbank, der Browser-Speicher wäre zu klein */
        if (k.indexOf(ARC) === 0) window.ptArchiv[k] = st[k];
        else
          try {
            localStorage.setItem(k, st[k]);
          } catch (e) {
            window.ptArchiv[k] = st[k];
          }
      }
    }
  } catch (e) {}
  var hideT = 0;
  function warn(on, txt) {
    var el = document.getElementById('db-warn');
    if (!el) {
      if (!on || !document.body) return;
      el = document.createElement('div');
      el.id = 'db-warn';
      el.style.cssText =
        'position:fixed;left:0;right:0;bottom:0;z-index:50;background:#C2413A;color:#fff;padding:10px 14px;font:500 14px system-ui,sans-serif';
      document.body.appendChild(el);
    }
    if (on) el.textContent = txt;
    el.hidden = !on;
  }
  /* Fehlschlag: erst prüfen, ob das Programm überhaupt erreichbar ist */
  function fail(u, why) {
    fetch('/api/info', {cache: 'no-store'})
      .then(function (r) {
        if (!r.ok) throw 0;
        warn(
          true,
          'Ein Eintrag konnte nicht gespeichert werden (' +
            u +
            ': ' +
            why +
            '). Details stehen in chip-compass-fehler.log im Programmordner.'
        );
        clearTimeout(hideT);
        hideT = setTimeout(function () {
          warn(false);
        }, 8000);
      })
      .catch(function () {
        if (!window.ptQuitting)
          warn(
            true,
            'Keine Verbindung zum Programm (es wurde beendet). Deine Statistik wird gerade nicht gespeichert. ' +
              (window.PTAndroid ? 'Die App startet es gleich neu.' : 'Starte chip-compass.exe neu.')
          );
      });
  }
  function post(u, b) {
    fetch(u, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(b)})
      .then(function (r) {
        if (!r.ok)
          return r.text().then(function (t) {
            fail(u, 'Fehler ' + r.status + (t && t.length < 200 ? ' ' + t : ''));
          });
        warn(false);
      })
      .catch(function (e) {
        fail(u, String((e && e.message) || e));
      });
  }
  var set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    var eigen = this === localStorage && String(k).indexOf('pokertrainer') === 0;
    if (eigen && String(k).indexOf(ARC) === 0 && window.ptArchiv) window.ptArchiv[k] = String(v);
    else
      try {
        set.call(this, k, v);
      } catch (e) {
        /* Browser-Speicher voll: die Datenbank hat trotzdem Platz */
        if (!eigen || !window.ptArchiv) throw e;
        window.ptArchiv[k] = String(v);
      }
    if (eigen) post('/api/state', {key: String(k), value: String(v)});
  };
  window.ptLog = function (t, d) {
    post('/api/log', {type: t, data: d});
  };
})();
