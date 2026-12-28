#!/usr/bin/env python3
"""Macht aus den Flop-Lösungen von messen_icm.cpp die Tabelle web/data/icm-potanteil.json (Potanteil je Hand in Turnier-Pots).

Ablauf: node szenarien_icm.js → messen_icm.sh → python3 tabelle_icm.py [--pruefen]     (braucht numpy)
1. Je Szenario, Spieler und Handklasse: mittlerer Anteil am Pot. Die Equity auf den gerechneten Flops wird mit der genauen Equity über alle
   Flops abgeglichen (Kontrollvariable), damit zufällig gute oder schlechte Flops einer Hand kaum zählen.
2. Ein gemeinsames Modell für alle Szenarien (Ridge-Regression): Anteil − Equity hängt ab von Equity, Stack zu Pot, Position, Rolle, Schnitt und
   Streuung der Ranges und von Merkmalen der Hand (Paarhöhe, suited, verbunden …). Eigene Werte je Handklasse nur stark gedämpft:
   dadurch gibt es keine Ausreißer wie 55 unter 44.
3. ICM-Druck ab dem Flop (Abschnitt druck): dieselben Flops in Chips (c_*) und in Preisgeld (u_*) gerechnet, daten_icm/druck/; wie sich der Anteil
   verschiebt, hängt vom Druck auf beide Spieler ab (info.druck: nötige Equity für ein All-in − ½, [Eröffner, Antwortender]).
--pruefen: jedes Szenario mit einem Modell vorhersagen, das dieses Szenario nicht kennt.
"""
import glob, json, os, sys
os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')
import numpy as np

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'daten_icm')
ZIEL = os.path.join(D, '..', '..', '..', 'web', 'data', 'icm-potanteil.json')
NC = np.array([6 if i // 13 == i % 13 else 4 if i // 13 < i % 13 else 12 for i in range(169)])
GRUPPEN = ['CKip', 'CKoop', 'COip', 'COoop', 'TKip', 'TKoop', 'TOip', 'TOoop']
K = 10    # Merkmale je Rolle: 1, e, e², s, s·e, a, a·e, v, v·e, v·s
STRAFE = dict(a=.3, g=3, h=5, c=3)


def merkmale(i):
    a, b = divmod(i, 13)
    hi, lo = 12 - min(a, b), 12 - max(a, b)
    if a == b: return [1, max(0, (6 - hi) / 6), max(0, (hi - 6) / 6), 0, 0, 0, 0, 0, 0, 0, 0]
    gap = hi - lo - 1
    return [0, 0, 0, a < b, gap == 0, gap == 1, gap == 2, hi == 12, hi == 12 and lo <= 3, lo / 12, hi / 12]
HAND = np.array([merkmale(i) for i in range(169)], float)


def messen(q):
    """Mittlerer Potanteil y, genaue Equity E und Messfehler se je Handklasse für [OOP, IP]"""
    L = [json.loads(l) for f in glob.glob(f"{D}/{q['nm']}.*.out") for l in open(f) if l.endswith('}\n')]
    if len(L) < 6: return None
    out = []
    for p in (0, 1):
        W, Y, Q = (np.zeros((len(L), 169)) for _ in range(3))
        for f, x in enumerate(L):
            for c, w, v, e in x['h'][p]: W[f, c], Y[f, c], Q[f, c] = w, v / q['pot'], e
        w = W.sum(0); ok = w > 0; ww = np.where(ok, w, 1)
        my, mq, E = (W * Y).sum(0) / ww, (W * Q).sum(0) / ww, np.array(q['E'][p])
        dy, dq = (Y - my) * ok, (Q - mq) * ok
        sxy, sxx = (W * dy * dq).sum(0), (W * dq * dq).sum(0)
        k = np.median(sxx[ok]); b = (sxy + 2 * k * sxy.sum() / sxx.sum()) / (sxx + 2 * k)
        r = np.array(q['range'][p]); g = NC * r * ok; g = g / g.sum(); m = g @ E
        out.append(dict(q=q, p=p, y=my + b * (E - mq), E=E, ok=ok, r=r, g=g, a=m - .5, sd=np.sqrt(g @ (E - m) ** 2),
                        se=np.sqrt((W * W * (dy - b * dq) ** 2).sum(0)) / ww))
    for d, o in (out, out[::-1]): d['v'] = np.log((d['sd'] + .005) / (o['sd'] + .005))
    return out


def rolle(d):
    ip, k, t = d['p'] == 1, d['q']['k'] == d['p'], d['q']['t']
    return GRUPPEN.index(t + ('K' if k else 'O') + ('ip' if ip else 'oop')), 1. if ip else -1., 1. if k else -1., float(t == 'T')


def zeilen(d):
    g, ip, k, t = rolle(d); s = np.log(d['q']['spr'] / 3.3); e = d['E'] - .5; o = np.ones(169); a, v = d['a'], d['v']
    G = np.stack([o, e, e * e, o * s, s * e, o * a, a * e, o * v, v * e, o * v * s], 1)
    H = np.concatenate([HAND, HAND * s], 1); gg = np.zeros((169, 8 * K)); gg[:, g * K:(g + 1) * K] = G
    return np.concatenate([G, G * ip, G * k, G * t, gg, H, H * ip, H * t, np.eye(169), np.eye(169) * ip], 1)


def loesen(D):
    P = STRAFE
    lam = np.concatenate([np.full(n, l) for n, l in ((K, P['a'] * .05), (3 * K, P['a'] * .3), (8 * K, P['g']), (22, P['h'] * .3), (44, P['h']), (169, P['c']), (169, 3 * P['c']))])
    XX, XY = np.diag(lam), np.zeros(len(lam))
    for d in D:
        ok = d['ok']; x = zeilen(d)[ok]
        w = 1e-3 / (d['se'][ok] ** 2 + .03 ** 2) * np.where(d['r'][ok] > .02, 1, .3) * np.sqrt(NC[ok] / 6)
        XX += x.T @ (x * w[:, None]); XY += x.T @ (w * (d['y'] - d['E'])[ok])
    return np.linalg.solve(XX, XY)


def vorhersage(D, th):
    """wie im Programm: was beiden zusammen zum ganzen Pot fehlt, wird geteilt"""
    P = [d['E'] + zeilen(d) @ th for d in D]
    for i in range(0, len(D), 2):
        dl = (1 - D[i]['g'] @ P[i] - D[i + 1]['g'] @ P[i + 1]) / 2
        P[i] += dl; P[i + 1] += dl
    return P


def tabelle(D, th):
    o = {}
    for g, nm in enumerate(GRUPPEN):
        t, k, ip = float(nm[0] == 'T'), 1. if nm[1] == 'K' else -1., 1. if nm.endswith('ip') else -1.
        G = th[0:K] + ip * th[K:2 * K] + k * th[2 * K:3 * K] + t * th[3 * K:4 * K] + th[(4 + g) * K:(5 + g) * K]
        b = 12 * K; H = th[b:b + 22] + ip * th[b + 22:b + 44] + t * th[b + 44:b + 66]; u = th[b + 66:b + 235] + ip * th[b + 235:]
        spr = [d['q']['spr'] for d in D if d['q']['t'] == nm[0]]
        r3 = lambda a: [round(float(v), 3) for v in a]
        o[nm] = dict(spr=[round(min(spr), 2), round(max(spr), 2)], c=r3(G[0] + HAND @ H[:11] + u), s=r3(G[3] + HAND @ H[11:]), g=r3(G[[1, 4, 2, 6, 5, 8, 7, 9]]))
    return o


def pruefen(D):
    R = []
    for nm in dict.fromkeys(d['q']['nm'] for d in D):
        H = [d for d in D if d['q']['nm'] == nm]; th = loesen([d for d in D if d['q']['nm'] != nm])
        for i, (d, f) in enumerate(zip(H, vorhersage(H, th))):
            x, g, alt = f - d['y'], d['g'], np.array(d['q']['alt'][d['p']])
            if d['q']['k'] != d['p']:   # bis Version 142 bekam der Eröffner den Rest vom Pot
                n = H[1 - i]; alt = np.clip((1 - n['g'] @ np.array(n['q']['alt'][n['p']])) / (g @ alt), .7, 1.4) * alt
            x0 = alt - d['y']; R.append((g @ x ** 2, g @ x0 ** 2, g @ d['se'] ** 2, (g @ x) ** 2, (g @ x0) ** 2))
            print(f"{nm:10s} {'IP ' if d['p'] else 'OOP'} SPR {d['q']['spr']:4.1f}  Abweichung {np.sqrt(g @ x ** 2):.3f} (Schnitt {g @ x:+.3f}), bis Version 142 {np.sqrt(g @ x0 ** 2):.3f} ({g @ x0:+.3f}), Messfehler {np.sqrt(g @ d['se'] ** 2):.3f}")
    n, a, m, sn, sa = np.array(R).mean(0)
    print(f'{len(R) // 2} Szenarien, Anteil am Pot, ohne Messfehler: Abweichung {np.sqrt(max(0, n - m)):.3f}, bis Version 142 {np.sqrt(a - m):.3f}; Schnitt der Range {np.sqrt(sn):.3f}, bis Version 142 {np.sqrt(sa):.3f}')


# ---- ICM-Druck ab dem Flop ----
def druck_messen():
    lese = lambda n: {x['i']: x for f in glob.glob(f'{D}/druck/{n}.*.out') for x in map(json.loads, open(f))}
    A = []
    for f in sorted(glob.glob(f'{D}/druck/u_*.json')):
        n = os.path.basename(f)[2:-5]; j = json.load(open(f)); inf = j['info']; c, u = lese('c_' + n), lese('u_' + n); I = sorted(set(c) & set(u))
        if len(I) < 4: continue
        for p in (0, 1):
            k = int((p == 1) == inf['kIP']); W, C, U = np.zeros((3, 169))
            for i in I:
                chips = {x[0]: x[2] for x in c[i]['h'][p]}
                for h, w, v, _ in u[i]['h'][p]: W[h] += w; C[h] += w * chips[h] / j['pot']; U[h] += w * v
            ok = W > 0; C[ok] /= W[ok]; U[ok] /= W[ok]; g = NC * np.array(j['range'][p]) * ok; g = g / g.sum()
            a, b = inf['a_'][k], inf['b_'][k]; v0, v1 = (a + b, a) if k else (a, a + b)   # Preisgeld bei Anteil 0 und 1
            A.append(dict(n=n, nm=j['nm'], k=k, spr=inf['spr'], C=C, S=(U + inf['now'][k] - v0) / (v1 - v0), g=g, ich=inf['druck'][k], gegner=inf['druck'][1 - k], bb=abs(b), ip=1. if p else -1., gew=min(1.5, abs(b) / j['pot']) ** 2))   # Gewicht: Fehler in Preisgeld zählt
    return A


ist_call = lambda d: d['nm'].split('_')[1][0] != 'T'   # gecallter Raise oder Limp, sonst 3-Bet-Pot


def druck_zeilen(d, rolle=False):
    c, s = d['C'] - .5, np.log(d['spr'] / 3.3); o = np.ones(169) * min(1, d['spr'] / 3); c = c * o   # kleiner Pot-Rest: weniger zu verlieren, Korrektur läuft aus
    X = [np.clip(d[w], 0, .35) * x for w in ('ich', 'gegner') for x in (o, c, o * s, c * s, o * d['ip'], c * d['ip'])]
    if rolle: X += [np.clip(d[w], 0, .35) * o * (1 if d['k'] else -1) for w in ('ich', 'gegner')]   # Antwortender 1, Eröffner −1
    return np.stack(X, 1)


def druck_loesen(A, rolle=False):
    n = 14 if rolle else 12; X, Y = np.diag((DRUCK_STRAFE + [.002] * 2)[:n]), np.zeros(n)
    for d in A: x = druck_zeilen(d, rolle); g = d['g'] * d['gew']; X = X + x.T @ (x * g[:, None]); Y += x.T @ (g * (d['S'] - d['C']))
    return np.linalg.solve(X, Y)


DRUCK_STRAFE = [.002, .002, .01, .01, .01, .01] * 2


def druck_pruefen(A):
    R = []
    for n in dict.fromkeys(d['n'] for d in A):
        for d in [d for d in A if d['n'] == n]:
            c = ist_call(d); th = druck_loesen([e for e in A if e['n'] != n and (ist_call(e) or not c)], c)
            x0, g = d['C'] - d['S'], d['g']; x = x0 + druck_zeilen(d, c) @ th; R.append(d['bb'] ** 2 * np.array((g @ x ** 2, g @ x0 ** 2, (g @ x) ** 2, (g @ x0) ** 2, (g @ np.abs(x)) ** 2, (g @ np.abs(x0)) ** 2)))
            print(f"{d['nm']:11s} {'Antwort ' if d['k'] else 'Eröffner'} SPR {d['spr']:4.1f} Druck {d['ich']:.2f}/{d['gegner']:.2f}  Schnitt {(g @ x) * d['bb']:+.2f} bb, ohne Korrektur {(g @ x0) * d['bb']:+.2f} bb; Abweichung {np.sqrt(g @ x ** 2):.3f}, ohne {np.sqrt(g @ x0 ** 2):.3f}")
    print(f'{len(R) // 2} Spots mit ICM ab dem Flop, in bb: Abweichung {{:.2f}}, ohne Korrektur {{:.2f}}; Schnitt der Range {{:.2f}} statt {{:.2f}}'.format(*np.sqrt(np.mean(R, 0))[:4]))
    print('Median über die Spots: {:.2f} statt {:.2f} bb'.format(*np.sqrt(np.median(R, 0))[4:]))


if __name__ == '__main__':
    Q = [json.load(open(f)) for f in sorted(glob.glob(f'{D}/*.json'))]
    A = [d for q in Q for d in messen(q) or []]
    if '--pruefen' in sys.argv: pruefen(A)
    B = druck_messen()
    if '--pruefen' in sys.argv: druck_pruefen(B)
    th = loesen(A); T = tabelle(A, th); d = [round(float(v), 3) for v in druck_loesen(B)]; c = [round(float(v), 3) for v in druck_loesen([b for b in B if ist_call(b)], True)]
    T['druck'] = dict(spr=[round(min(b['spr'] for b in B), 2), round(max(b['spr'] for b in B), 2)], ich=d[:6], gegner=d[6:], call=dict(ich=c[:6], gegner=c[6:12], rolle=c[12:]))   # call: gecallte Raises und Limps, sonst alle Pots
    json.dump(T, open(ZIEL, 'w'), separators=(',', ':')); open(ZIEL, 'a').write('\n')
    print(len(A) // 2, 'Szenarien →', os.path.relpath(ZIEL))
