#!/usr/bin/env python3
"""Übernimmt „Small Blind limpt“ aus dem Preflop-Rechner nach web/data/sb-limp.json.

  preflop-rechner --blinds --stack 100 --ziel 30 --ordner b100     je Stack ein Lauf (unter 40 bb zusätzlich --open 2)
  … --saat 5 --ziel 60 --ordner c100                               weitere Läufe: mehrere Dateien je Stack werden gemittelt
  python3 werkzeuge/charts/limp.py b100/preflop-2max-100bb.blinds.csv …

Format: {Stack: {Spot: [Aktionen, Größe des Raises, Häufigkeiten je Aktion wie in preflop-charts.json]}}, Spot = bisherige Aktionen, - = SB beginnt.
Hände, die in weniger als 1 % der Fälle bis zu einem Spot kommen, stehen auf Fold (dort ist die Häufigkeit nicht bestimmt).
"""
import json
import re
import sys
from pathlib import Path

ZIEL = Path(__file__).resolve().parents[2] / 'web' / 'data' / 'sb-limp.json'
SPOTS = ('-', 'C', 'CR', 'CA')
RAENGE = 'AKQJT98765432'


def klasse(hand):
    a, b = RAENGE.index(hand[0]), RAENGE.index(hand[1])
    return a * 13 + b if hand[2:] != 'o' else b * 13 + a


def runden(x):
    """Auf 5 %-Schritte, Summe bleibt 100 %; bis 5 % wird 0."""
    x = [0 if v < 0.05 else v for v in x]
    x = [v / sum(x) * 20 for v in x]
    n = [int(v) for v in x]
    for i in sorted(range(len(x)), key=lambda i: n[i] - x[i])[:20 - sum(n)]:
        n[i] += 1
    return n


def kodieren(werte):
    s = ''.join(chr(65 + v) for v in werte)
    return re.sub(r'(.)\1+', lambda m: m[1] + (str(len(m[0])) if len(m[0]) > 2 else m[1]), s)


def zeilen(dateien):
    """Mittelt mehrere Läufe: Reichweite nach ausgeteilten Händen, Häufigkeiten zusätzlich nach Reichweite."""
    summe = {}
    for d in dateien:
        mio = float(re.search(r'([\d.,]+) Mio', Path(d.replace('.blinds.csv', '.csv')).read_text(encoding='utf8'))[1].replace(',', '.'))
        for zeile in Path(d).read_text(encoding='utf8').splitlines():
            t = zeile.split(';')
            w = mio * max(float(t[4]), 1e-9)
            x = summe.setdefault((t[0], t[3]), [t, 0, 0, [0] * len(t[6::3])])
            x[1] += w
            x[2] += mio
            x[3] = [a + w * float(b) for a, b in zip(x[3], t[6::3])]
    for t, w, mio, q in summe.values():
        t[4] = w / mio
        t[6::3] = [v / w for v in q]
        yield t


def lesen(dateien):
    spots, groesse = {}, {}
    for t in zeilen(dateien):
        groesse[t[0]] = float(t[2])
        akt = ''.join(t[5::3])
        q = [float(v) for v in t[6::3]]
        if float(t[4]) < 0.01:
            q = [1.0 if a == 'F' else 0.0 for a in akt]
        spots.setdefault(t[0], (akt, [None] * 169))[1][klasse(t[3])] = runden(q)
    aus = {}
    for s in SPOTS:
        if s in spots:
            akt, h = spots[s]
            raise_ = groesse.get(('' if s == '-' else s) + 'R', 0) if 'R' in akt else 0
            aus[s] = [akt, round(raise_, 1), *(kodieren([x[j] for x in h]) for j in range(len(akt)))]
    return aus


if __name__ == '__main__':
    alle = {}
    for d in sys.argv[1:]:
        alle.setdefault(int(re.search(r'-(\d+)bb', d)[1]), []).append(d)
    alle = {s: lesen(d) for s, d in alle.items()}
    ZIEL.write_text(json.dumps(dict(sorted(alle.items())), separators=(',', ':')) + '\n', encoding='utf8')
    print(ZIEL, len(alle), 'Stacks')
