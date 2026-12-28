#!/usr/bin/env python3
"""Setzt die Oberfläche aus web/index.html, web/css, web/js und web/data zu einer einzigen HTML zusammen.

Platzhalter in index.html, je einer pro Zeile (die Reihenfolge ist die Ladereihenfolge):
  <!-- @css css/datei.css -->
  <!-- @js js/datei.js -->
  <!-- @data NAME data/datei.json -->    wird zu: const NAME=<Inhalt der Datei>;
  <!--ICON-->                            Symbol für Fenster, Tab und Taskleiste: das runde Logo als Vektorgrafik

Aufruf: python3 web/bundle.py [Zieldatei]    (ohne Ziel: out/chip-compass.html)
"""
import base64
import json
import re
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent
DEFAULT_OUT = WEB.parent / 'out' / 'chip-compass.html'
INCLUDE = re.compile(r'^<!-- @(css|js|data) (.+?) -->$', re.M)


def _include(match):
    kind, arg = match.groups()
    if kind == 'data':
        name, path = arg.split()
        text = (WEB / path).read_text(encoding='utf8').strip()
        json.loads(text)   # kaputte Daten sollen hier auffallen, nicht erst im Browser
        return f'const {name}={text};'
    return (WEB / arg).read_text(encoding='utf8').rstrip('\n')


def bundle():
    """Gibt die fertige HTML als Text zurück."""
    html = INCLUDE.sub(_include, (WEB / 'index.html').read_text(encoding='utf8'))
    logo = base64.b64encode((WEB / 'logo' / 'logo_mittel.svg').read_bytes()).decode()
    html = html.replace('<!--ICON-->', f'<link rel="icon" type="image/svg+xml" sizes="any" href="data:image/svg+xml;base64,{logo}">')
    if '<!-- @' in html:
        raise ValueError('nicht aufgelöster Platzhalter in index.html')
    return html


def write(target=DEFAULT_OUT):
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(bundle(), encoding='utf8')
    return target


if __name__ == '__main__':
    print(write(*sys.argv[1:2]))
