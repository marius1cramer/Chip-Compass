#!/usr/bin/env python3
"""Tests laufen lassen, mehrere gleichzeitig, jeder mit eigenem Netz und eigenem leeren Datenordner.

  python3 tests/run.py                      alle Tests der Seite, des Programms und des Solvers
  python3 tests/run.py seite                nur ein Ordner (node, seite, programm, solver)
  python3 tests/run.py hud icm_ft           einzelne Tests nach Namensteil
  Schalter: -j N gleichzeitig (Standard 4), -v ganze Ausgabe, --html DATEI, --exe DATEI (z. B. eine ältere Version)

Vorher bauen: python3 build.py linux
Ein Test gilt als fehlgeschlagen, wenn er abbricht, „FEHLGESCHLAGEN“/„FEHLER“ meldet, Fehler der Seite auflistet oder zu lange braucht.
"""
import argparse
import fcntl
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
NATIVE = HERE.parent / 'native'
sys.path.insert(0, str(HERE))
import cc   # noqa: E402

TIMEOUT = 290
FAILED = re.compile(r"FEHLGESCHLAGEN|^ *FEHLER|Fehler:? *\[+['\"]|AssertionError")
SOLVER_TESTS = {'grafikkarte': ([], {'CC_GPU_SOFT': '1'}), 'icm_river': ([HERE / 'daten' / 'icm_river.txt'], {}), 'dreiweg': ([], {}), 'tempo': ([], {})}
OWN_SERVER = {'grafikkarte'}   # startet das Programm selbst


def in_namespace(test):
    """Läuft als eigener Prozess in einem leeren Netz: 127.0.0.1 einschalten, Programm starten, Test ausführen."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        fcntl.ioctl(s, 0x8914, struct.pack('16sh14x', b'lo', 1))
    server = None
    if test.parent.name == 'programm' and test.stem not in OWN_SERVER:
        server = cc.start_server()
    code = subprocess.run([sys.executable, test]).returncode
    if server and (Path(cc.DATA) / 'pid').exists():
        cc.stop_server()
        subprocess.run(['pkill', '-9', '-f', cc.EXE + '.*--worker'])
    sys.exit(code)


def build_solver_test(name):
    exe = NATIVE / 'build' / f'test_{name}'
    core = sorted(str(p) for p in (NATIVE / 'core').glob('*.cpp'))
    subprocess.run(['g++', '-O2', '-march=x86-64-v2', '-fopenmp', '-std=c++17', '-I' + str(NATIVE / 'core'), '-I' + str(NATIVE / 'core/gpu/vk'),
                    str(HERE / 'solver' / f'{name}.cpp'), *core, '-ldl', '-o', str(exe)], check=True)
    return exe


def run_test(test, args):
    data = tempfile.mkdtemp(prefix='cc-test-')
    env = dict(os.environ, PYTHONPATH=str(HERE), CC_DATA=data, CC_HTML=args.html, CC_EXE=args.exe)
    t0 = time.time()
    if test.parent.name == 'solver':
        params, extra = SOLVER_TESTS[test.stem]
        cmd = [build_solver_test(test.stem), *params]
        env.update(extra)
    elif test.parent.name == 'node':
        cmd = ['node', test]
    else:
        cmd = ['unshare', '-n', sys.executable, __file__, '--in-namespace', test]
    p = subprocess.Popen([str(c) for c in cmd], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace', start_new_session=True)
    try:
        text, _ = p.communicate(timeout=TIMEOUT)
        ok = p.returncode == 0 and not any(FAILED.search(line) for line in text.splitlines())
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, 9)
        text, ok = p.communicate()[0] + '\nZEIT ABGELAUFEN', False
    shutil.rmtree(data, ignore_errors=True)
    return test, ok, time.time() - t0, text


def main():
    a = argparse.ArgumentParser()
    a.add_argument('names', nargs='*')
    a.add_argument('-j', type=int, default=4)
    a.add_argument('-v', action='store_true')
    a.add_argument('--html', default=cc.HTML)
    a.add_argument('--exe', default=cc.EXE)
    args = a.parse_args()
    tests = [p for d in ('node', 'solver', 'seite', 'programm') for p in sorted((HERE / d).glob('*.js' if d == 'node' else '*.[cp][py]*')) if p.stem != 'laden']
    if args.names:
        tests = [t for t in tests if any(n == t.parent.name or n in f'{t.parent.name}/{t.stem}' for n in args.names)]
    failed = 0
    with ThreadPoolExecutor(args.j) as pool:
        for test, ok, sec, text in pool.map(lambda t: run_test(t, args), tests):
            failed += not ok
            print(f"{'ok    ' if ok else 'FEHLER'} {test.parent.name}/{test.stem}  {sec:.0f} s", flush=True)
            if args.v or not ok:
                print('    ' + '\n    '.join(line[:300] for line in text.strip().splitlines()[-(1000 if args.v else 12):]), flush=True)
    print(f'{len(tests) - failed} von {len(tests)} Tests in Ordnung')
    sys.exit(failed > 0)


if __name__ == '__main__':
    if sys.argv[1:2] == ['--in-namespace']:
        in_namespace(Path(sys.argv[2]))
    main()
