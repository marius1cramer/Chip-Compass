"""Gemeinsames für alle Tests: Adressen, Ausgabeordner, Testdaten.

Eingestellt über Umgebungsvariablen, normalerweise von run.py gesetzt:
  CC_HTML  Browser-Fassung (sonst out/chip-compass.html)
  CC_EXE   Linux-Programm (sonst native/build/chip-compass)
  CC_OUT   Ordner für Bildschirmfotos und Protokolle (sonst out/tests)
  CC_DATA  Datenordner des laufenden Programms
"""
import json
import os
import signal
import subprocess
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = os.environ.get('CC_HTML', str(ROOT / 'out' / 'chip-compass.html'))
EXE = os.environ.get('CC_EXE', str(ROOT / 'native' / 'build' / 'chip-compass'))
OUT = Path(os.environ.get('CC_OUT', ROOT / 'out' / 'tests'))
DATA = os.environ.get('CC_DATA', '')
PAGE = 'file://' + HTML
SERVER = 'http://127.0.0.1:8377'
HANDS = [str(p) for p in sorted((ROOT / 'tests' / 'daten').glob('haende*.txt'))]   # erfundene GGPoker-Hände

# Zug wählen: weiter zur nächsten Hand, sonst zufällig (40 % Fold). Aufruf: page.evaluate(cc.CLICK, '#d-acts')
CLICK = """(sel)=>{const bs=[...document.querySelectorAll(sel+' button')].filter(b=>!b.disabled);
  const nx=bs.find(b=>/Nächste Hand|Nächster Spot/.test(b.textContent)); if(nx){nx.click(); return 'next';}
  const f=bs.find(b=>/^Fold/.test(b.textContent.trim())); const o=bs.filter(b=>!/^Fold/.test(b.textContent.trim()));
  const pick=Math.random()<0.4&&f?f:(o.length?o[Math.floor(Math.random()*o.length)]:f); if(pick){pick.click(); return 'act';} return 'none';}"""


def out(name):
    OUT.mkdir(parents=True, exist_ok=True)
    return str(OUT / name)


def api(path, body=None, timeout=900):
    req = urllib.request.Request(SERVER + path, None if body is None else json.dumps(body).encode(), {'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(req, timeout=timeout))


def start_server(data=None, exe=None, supervisor=False, **env):
    """Startet das Programm ohne Browser und wartet, bis es antwortet. supervisor: mit Wächter wie beim Nutzer."""
    data = data or DATA
    env = dict(os.environ, POKER_DATA_DIR=str(data), POKER_NO_BROWSER='1', **env)
    if not supervisor:
        env['POKER_NO_SUPERVISOR'] = '1'
    p = subprocess.Popen([exe or EXE], stdout=open(Path(data) / 'ausgabe.txt', 'a'), stderr=subprocess.STDOUT, env=env)
    (Path(data) / 'pid').write_text(str(p.pid))
    for _ in range(100):
        try:
            api('/api/info', timeout=2)
            return p
        except OSError:
            time.sleep(0.1)
    raise RuntimeError('Programm antwortet nicht')


def running():
    """Läuft das von start_server gestartete Programm noch?"""
    pid = (Path(DATA) / 'pid').read_text()
    try:
        return Path(f'/proc/{pid}/stat').read_text().rsplit(')', 1)[1].split()[0] != 'Z'
    except OSError:
        return False


def stop_server():
    """Hart beenden, wie bei einem Absturz."""
    if running():
        os.kill(int((Path(DATA) / 'pid').read_text()), signal.SIGKILL)
        time.sleep(1)


def restart_server():
    stop_server()
    return start_server()


async def drill_auswahl(pg, streets, pots=None):
    """Drill: Streets ('pre', '0', '1', '2') und Pot-Arten im Zahnrad-Fenster wählen, alles andere aus."""
    await pg.click('[data-ovl="d-set"]')
    for box, wanted in (('#d-streets', streets), ('#d-pot', pots)):
        if wanted is None:
            continue
        chips = {await c.get_attribute('data-s'): c for c in await pg.query_selector_all(f'{box} button.chip[data-s]')}
        for on in (True, False):   # erst einschalten: die letzte gewählte lässt sich nicht ausschalten
            for name, chip in chips.items():
                if (name in wanted) == on and (await chip.get_attribute('aria-pressed') == 'true') != on:
                    await chip.click()
                    await pg.wait_for_timeout(300)
    await pg.click('#d-set [data-close]')
