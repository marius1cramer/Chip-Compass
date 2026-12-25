#!/usr/bin/env python3
"""Baut alle Auslieferungen von Chip Compass nach out/.

  python3 build.py            alles: chip-compass.html, chip-compass-pc.zip, chip-compass.apk, chip-compass-quellcode.zip
  python3 build.py ui         nur die Oberflächen (out/chip-compass.html und native/build/index.html für PC und Handy)
  python3 build.py linux      dazu das Linux-Programm für Tests (native/build/chip-compass)
  python3 build.py pc | apk | quellcode | pwa     einzelne Teile (pwa = Fassung zum Selbsthosten)
"""
import base64
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB, NATIVE, OUT = ROOT / 'web', ROOT / 'native', ROOT / 'out'
sys.path.insert(0, str(WEB))
import bundle   # noqa: E402

FONTS = {'barlow': ('Barlow', (400, 500, 600)), 'barlow-condensed': ('Barlow Condensed', (500, 600, 700))}
PC_UI = NATIVE / 'build' / 'index.html'
NOT_IN_SOURCE = {'.git', 'build', 'out', 'node_modules', 'assets', '__pycache__'}


def run(*cmd, cwd=ROOT):
    subprocess.run([str(c) for c in cmd], cwd=cwd, check=True)


def version():
    return re.search(r'VERSION = "(\d+)"', (NATIVE / 'app' / 'version.hpp').read_text())[1]


def b64(path):
    return base64.b64encode(path.read_bytes()).decode()


def icon(size, target):
    run('rsvg-convert', '-w', size, '-h', size, WEB / 'logo' / 'icon.svg', '-o', target)
    return target


def font_css():
    """Schriften direkt in der Seite, damit sie ohne Internet da sind."""
    if not (WEB / 'node_modules' / '@fontsource').exists():
        run('npm', 'ci', '--silent', cwd=WEB)
    css = ''
    for pkg, (family, weights) in FONTS.items():
        for w in weights:
            data = b64(WEB / 'node_modules' / '@fontsource' / pkg / 'files' / f'{pkg}-latin-{w}-normal.woff2')
            css += (f"@font-face{{font-family:'{family}';font-style:normal;font-weight:{w};font-display:swap;"
                    f"src:url(data:font/woff2;base64,{data}) format('woff2')}}\n")
    return f'<style>\n{css}</style>'


def offline_page(head, after_fonts='', footer=''):
    html = re.sub(r'<!--FONTS-->.*?<!--/FONTS-->', lambda _: font_css() + after_fonts, bundle.bundle(), flags=re.S)
    html = html.replace('<!--PWA-HEAD-->', head).replace('<!--PWA-SW-->', footer)
    if 'googleapis' in html:
        raise ValueError('Seite lädt noch Schriften aus dem Internet')
    return html


def zip_files(name, files):
    OUT.mkdir(exist_ok=True)
    with zipfile.ZipFile(OUT / name, 'w', zipfile.ZIP_DEFLATED) as z:
        for path, inside in files:
            z.write(path, inside)


def ui():
    bundle.write(OUT / 'chip-compass.html')
    PC_UI.parent.mkdir(exist_ok=True)
    fav = b64(icon(192, PC_UI.parent / 'icon-192.png'))
    start = (WEB / 'js' / 'pc-start.js').read_text(encoding='utf8')
    html = offline_page(f'<link rel="icon" href="data:image/png;base64,{fav}">', f'\n<script>\n{start}</script>')
    if not PC_UI.exists() or PC_UI.read_text(encoding='utf8') != html:   # unverändert: nichts neu übersetzen
        PC_UI.write_text(html, encoding='utf8')


def linux():
    ui()
    run('make', '-s', '-j4', 'linux', cwd=NATIVE)


def pc():
    ui()
    run('make', '-s', '-j4', 'windows', cwd=NATIVE)
    zip_files('chip-compass-pc.zip', [(NATIVE / 'build' / 'chip-compass.exe', 'Chip-Compass/chip-compass.exe'),
                                      (NATIVE / 'LIESMICH.txt', 'Chip-Compass/LIESMICH.txt')])


def apk():
    ui()
    run('make', '-s', 'build/ui_html.cpp', cwd=NATIVE)
    run('bash', NATIVE / 'android' / 'build_apk.sh', OUT / 'chip-compass.apk')


def quellcode():
    files = [p for p in sorted(ROOT.rglob('*'))
             if p.is_file() and p.suffix != '.db' and not NOT_IN_SOURCE & set(p.relative_to(ROOT).parts)]
    zip_files('chip-compass-quellcode.zip', [(p, Path('chip-compass-quellcode') / p.relative_to(ROOT)) for p in files])


def pwa():
    d = OUT / 'pwa'
    shutil.rmtree(d, ignore_errors=True)
    d.mkdir(parents=True)
    head = (WEB / 'pwa' / 'head.html').read_text(encoding='utf8').strip()
    sw = ("<script>if('serviceWorker' in navigator) addEventListener('load',()=>"
          "navigator.serviceWorker.register('sw.js').catch(()=>{}));</script>")
    (d / 'index.html').write_text(offline_page(head, footer=sw), encoding='utf8')
    for name in ('manifest.webmanifest', 'sw.js', 'LIESMICH.txt'):
        shutil.copy(WEB / 'pwa' / name, d)
    for size in (192, 512):
        icon(size, d / f'icon-{size}.png')
    zip_files('chip-compass-app.zip', [(p, p.name) for p in sorted(d.iterdir())])


TARGETS = {f.__name__: f for f in (ui, linux, pc, apk, quellcode, pwa)}

if __name__ == '__main__':
    for name in sys.argv[1:] or ('pc', 'apk', 'quellcode'):
        TARGETS[name]()
        print(f'{name}: fertig (Version {version()})', flush=True)
