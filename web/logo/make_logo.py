"""Erzeugt das Chip-Compass-Logo. Überall ist es ein runder Chip ohne Fläche dahinter, und überall, wo es geht, eine Vektorgrafik.

  logo.svg        Motiv ab ca. 40 px: Pokerchip mit 8 Rand-Einsätzen (innen liegend, die Außenkante bleibt ein glatter Kreis),
                  innerem Ring und Kompassnadel (Messing nach Nordost, hell nach Südwest)
  logo_small.svg  vereinfacht für 16–20 px (Fensterleiste, Tab): 4 Einsätze, kein Ring, größere Nadel
  logo_mittel.svg für 24–48 px (Taskleiste): 8 Einsätze wie im großen Logo, aber ohne den dünnen Ring und mit größerer Nadel
  maske.svg       nur für Geräte, die ein App-Symbol selbst zuschneiden (PWA „maskable“): Chip auf vollflächigem Creme
  Android         res/drawable/ic_launcher_fg.xml: derselbe Chip als Android-Vektorgrafik; er füllt die runde Maske des Startbildschirms ganz

Aufruf: python3 web/logo/make_logo.py          nur die Vektordateien
        python3 web/logo/make_logo.py bilder   dazu, was Windows und alte Android-Versionen nur als Bild annehmen
                                               (chip-compass.ico, ic_launcher.png); braucht rsvg-convert und Pillow
"""
import io
import subprocess
import sys
from pathlib import Path

GRUEN, CREME, MESSING = '#1E5E4C', '#ECEFEA', '#C9952F'
HIER = Path(__file__).resolve().parent
NATIVE = HIER.parent.parent / 'native'
RES = NATIVE / 'android' / 'res'


def teile(cx, cy, R, klein=False, mittel=False):
    """Das Motiv als Liste von Formen: (Art, Maße, Farbe, Drehung in Grad um die Mitte)."""
    n, r0, r1, w = (4, .68, .9, .28) if klein else (8, .72, .94, .24) if mittel else (8, .71, .92, .22)
    klein = klein or mittel
    f = [('kreis', (cx, cy, R), GRUEN, 0)]
    f += [('rechteck', (cx - R * w / 2, cy - R * r1, R * w, R * (r1 - r0), R * .05), CREME, k * 360 // n) for k in range(n)]
    if not klein:
        f.append(('ring', (cx, cy, R * .58, R * .05), CREME, 0))
    L, W = R * (.6 if mittel else .52 if klein else .48), R * (.21 if klein else .15)
    f.append(('dreieck', (cx, cy - L, cx + W, cy, cx - W, cy), MESSING, 45))
    f.append(('dreieck', (cx, cy + L, cx + W, cy, cx - W, cy), CREME, 45))
    if not klein:
        f.append(('kreis', (cx, cy, R * .06), GRUEN, 0))
    return f


def svg(seite, formen, grund=''):
    o = []
    for art, m, farbe, dreh in formen:
        t = f' transform="rotate({dreh} {seite / 2:g} {seite / 2:g})"' if dreh else ''
        if art == 'kreis':
            o.append(f'<circle cx="{m[0]:g}" cy="{m[1]:g}" r="{m[2]:.2f}" fill="{farbe}"/>')
        elif art == 'ring':
            o.append(f'<circle cx="{m[0]:g}" cy="{m[1]:g}" r="{m[2]:.2f}" fill="none" stroke="{farbe}" stroke-width="{m[3]:.2f}" opacity=".5"/>')
        elif art == 'rechteck':
            o.append(f'<rect x="{m[0]:.2f}" y="{m[1]:.2f}" width="{m[2]:.2f}" height="{m[3]:.2f}" rx="{m[4]:.2f}" fill="{farbe}"{t}/>')
        else:
            o.append('<path d="M{:.2f} {:.2f}L{:.2f} {:.2f}L{:.2f} {:.2f}Z" '.format(*m) + f'fill="{farbe}"{t}/>')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {seite} {seite}">{grund}{"".join(o)}</svg>'


def android(seite, formen):
    """Dieselben Formen als Android-VectorDrawable."""
    kreis = lambda x, y, r: f'M{x - r:.2f},{y:.2f}a{r:.2f},{r:.2f} 0 1,0 {2 * r:.2f},0a{r:.2f},{r:.2f} 0 1,0 {-2 * r:.2f},0Z'
    o = ['<?xml version="1.0" encoding="utf-8"?>', '<!-- erzeugt von web/logo/make_logo.py -->',
         '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
         f'    android:width="{seite}dp" android:height="{seite}dp" android:viewportWidth="{seite}" android:viewportHeight="{seite}">']
    for art, m, farbe, dreh in formen:
        if art == 'kreis':
            p = f'<path android:fillColor="{farbe}" android:pathData="{kreis(*m)}"/>'
        elif art == 'ring':
            p = f'<path android:strokeColor="{farbe}" android:strokeAlpha="0.5" android:strokeWidth="{m[3]:.2f}" android:pathData="{kreis(*m[:3])}"/>'
        elif art == 'rechteck':
            x, y, b, h, r = m
            ecke = f'a{r:.2f},{r:.2f} 0 0,1 '
            d = (f'M{x + r:.2f},{y:.2f}h{b - 2 * r:.2f}{ecke}{r:.2f},{r:.2f}v{h - 2 * r:.2f}{ecke}{-r:.2f},{r:.2f}'
                 f'h{2 * r - b:.2f}{ecke}{-r:.2f},{-r:.2f}v{2 * r - h:.2f}{ecke}{r:.2f},{-r:.2f}Z')
            p = f'<path android:fillColor="{farbe}" android:pathData="{d}"/>'
        else:
            p = f'<path android:fillColor="{farbe}" android:pathData="' + 'M{:.2f},{:.2f}L{:.2f},{:.2f}L{:.2f},{:.2f}Z'.format(*m) + '"/>'
        if dreh:
            p = f'<group android:rotation="{dreh}" android:pivotX="{seite / 2:g}" android:pivotY="{seite / 2:g}">{p}</group>'
        o.append('  ' + p)
    return '\n'.join(o + ['</vector>', ''])


def png(datei, px):
    return subprocess.run(['rsvg-convert', '-w', str(px), '-h', str(px), str(datei)], check=True, capture_output=True).stdout


def vektoren():
    (HIER / 'logo.svg').write_text(svg(64, teile(32, 32, 31)))
    (HIER / 'logo_small.svg').write_text(svg(64, teile(32, 32, 31.5, klein=True)))
    (HIER / 'logo_mittel.svg').write_text(svg(64, teile(32, 32, 31.5, mittel=True)))
    (HIER / 'maske.svg').write_text(svg(64, teile(32, 32, 25), f'<rect width="64" height="64" fill="{CREME}"/>'))
    # sichtbar sind auf dem Startbildschirm die mittleren 72 von 108 dp: R=36,5 füllt eine runde Maske ohne hellen Rand
    (RES / 'drawable').mkdir(exist_ok=True)
    (RES / 'drawable' / 'ic_launcher_fg.xml').write_text(android(108, teile(54, 54, 36.5)))


def bilder():
    from PIL import Image
    gross = [Image.open(io.BytesIO(png(HIER / ('logo_small.svg' if s <= 20 else 'logo_mittel.svg' if s <= 48 else 'logo.svg'), s))).convert('RGBA')
             for s in (256, 128, 96, 72, 64, 60, 48, 40, 36, 32, 30, 24, 20, 16)]
    gross[0].save(NATIVE / 'res_win' / 'chip-compass.ico', sizes=[b.size for b in gross], append_images=gross[1:])
    for dichte, px in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
        (RES / f'mipmap-{dichte}' / 'ic_launcher.png').write_bytes(png(HIER / 'logo.svg', px))


vektoren()
if 'bilder' in sys.argv[1:]:
    bilder()
