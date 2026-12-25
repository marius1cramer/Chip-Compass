#!/usr/bin/env python3
"""Fasst die Kalibrier-Ergebnisse (daten/out_*.json) zu einer Realisierungstabelle zusammen.

Realisierung (EQR) einer Handklasse = Summe EV / Summe (rohe Equity × Pot), über alle Flops und
Kombos gewichtet. Ausgabe: web/data/realisierung.json mit Tabellen je Rolle (169 Werte) und Gewicht.
"""
import json, os, sys

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'daten')

def load(name):
    p = os.path.join(D, f'out_{name}.json')
    return json.load(open(p)) if os.path.exists(p) else None

def table(sources):
    """sources: Liste (Szenario, Spieler). Liefert (eqr[169], gewicht[169])."""
    ev = [0.0] * 169; eqp = [0.0] * 169; w = [0.0] * 169
    for name, p in sources:
        d = load(name)
        if not d: continue
        for c in range(169):
            ev[c] += d['ev'][p][c]; eqp[c] += d['eqp'][p][c]; w[c] += d['w'][p][c]
    eqr = [ev[c] / eqp[c] if eqp[c] > 1e-9 else None for c in range(169)]
    return eqr, w

T = {
    # Single-Raised-Pot, 100 bb (SPR ~15–18)
    # In Position zählt für Call-Entscheidungen die Caller-Rolle (BTN callt LJ); Eröffner mit Initiative realisiert besser
    'srp_ip':  table([('srp_lj_btn_100', 1)]),
    'srp_ip_opener': table([('srp_bb_btn_100', 1)]),
    'srp_oop': table([('srp_bb_btn_100', 0), ('srp_lj_btn_100', 0)]),
    # Single-Raised-Pot, 40 bb (SPR ~7)
    'srp40_ip_opener':  table([('srp_bb_btn_40', 1)]),
    'srp40_oop': table([('srp_bb_btn_40', 0)]),
    # 3-Bet-Pots (SPR ~4–6)
    'p3_ip':  table([('p3_bb_btn_100', 1), ('p3_co_btn_100', 1)]),
    'p3_oop': table([('p3_bb_btn_100', 0), ('p3_co_btn_100', 0)]),
    # 4-Bet-Pots (Version 109, 80 Flops aus flops.py; zwei Runden gepoolt: r1 mit den v108-Ranges, ohne Zusatz mit den neuen): 100 bb SPR ~1,7–2,2, 50 bb SPR ~0,85. p4 = gemischt, p4c = Caller, p4a = 4-Bettor
    'p4_ip':  table([('p4_co_btn_100_f80', 1), ('p4_co_btn_100_f80r1', 1), ('p4_btn_bb_100_f80', 1), ('p4_btn_bb_100_f80r1', 1)]),
    'p4_oop': table([('p4_btn_bb_100_f80', 0), ('p4_btn_bb_100_f80r1', 0), ('p4_co_btn_100_f80', 0), ('p4_co_btn_100_f80r1', 0)]),
    'p4_ip_lo':  table([('p4_co_btn_50_f80', 1), ('p4_co_btn_50_f80r1', 1)]),
    'p4_oop_lo': table([('p4_co_btn_50_f80', 0), ('p4_co_btn_50_f80r1', 0)]),
    'p4c_ip':  table([('p4_co_btn_100_f80', 1), ('p4_co_btn_100_f80r1', 1)]),
    'p4c_oop': table([('p4_btn_bb_100_f80', 0), ('p4_btn_bb_100_f80r1', 0)]),
    'p4c_ip_lo': table([('p4_co_btn_50_f80', 1), ('p4_co_btn_50_f80r1', 1)]),
    'p4a_ip':  table([('p4_btn_bb_100_f80', 1), ('p4_btn_bb_100_f80r1', 1)]),
    'p4a_oop': table([('p4_co_btn_100_f80', 0), ('p4_co_btn_100_f80r1', 0)]),
    'p4a_oop_lo': table([('p4_co_btn_50_f80', 0), ('p4_co_btn_50_f80r1', 0)]),
    # tiefe 4-Bet-Pots (200 bb, 40 Flops): SPR 4,85 (CO–BTN) bzw. 3,81 (BTN–BB)
    'p4c_ip_hi':  table([('p4_co_btn_200_f40', 1)]),
    'p4c_oop_hi': table([('p4_btn_bb_200_f40', 0)]),
    'p4a_ip_hi':  table([('p4_btn_bb_200_f40', 1)]),
    'p4a_oop_hi': table([('p4_co_btn_200_f40', 0)]),
}
# Glättung der 4-Bet-Tabellen: Einzelwerte schwanken je nach Flops stark (A4s 0,94 neben A5s 0,65). Jede Klasse wird zum
# Mittel ihrer Gruppe gezogen (Gewicht K = halber Median der Gewichte); fehlende Klassen einer Gruppe mit Daten bekommen
# das Gruppenmittel mit kleinem Gewicht (z. B. 44, wenn nur 55–77 gemessen sind).
def grp(i):
    a, b = divmod(i, 13)
    if a == b: return 'P_hi' if a <= 2 else 'P_mid' if a <= 6 else 'P_lo'
    hi, lo, su = min(a, b), max(a, b), a < b
    if hi == 0:
        if su: return 'As_hi' if lo <= 3 else 'As_mid' if lo <= 8 else 'As_wh'
        return 'Ao_hi' if lo <= 3 else 'Ao_lo'
    if su: return 'Bs' if lo <= 4 else 'SC' if lo - hi <= 2 else 'Xs'
    return 'Bo' if lo <= 4 else 'Xo'
def smooth(t):
    eqr, w = t
    ws = sorted(x for x in w if x > 0)
    if not ws: return t
    K = 0.5 * ws[len(ws) // 2]
    G = {}
    for i in range(169):
        if eqr[i] is not None and w[i] > 0:
            g = G.setdefault(grp(i), [0.0, 0.0]); g[0] += w[i] * eqr[i]; g[1] += w[i]
    e2, w2 = list(eqr), list(w)
    for i in range(169):
        g = G.get(grp(i))
        if not g: continue
        m = g[0] / g[1]
        if eqr[i] is not None and w[i] > 0: e2[i] = (w[i] * eqr[i] + K * m) / (w[i] + K)
        else: e2[i], w2[i] = m, max(3.0, K / 4)
    return e2, w2
for k in list(T):
    if k.startswith('p4'): T[k] = smooth(T[k])
# 40 bb Caller in Position: Caller-Werte (100 bb) × Verhältnis 40/100 bb beim Eröffner je Klasse
a, wa = T['srp_ip']; o100, _ = T['srp_ip_opener']; o40, w40 = T['srp40_ip_opener']
T['srp40_ip'] = ([a[c] * o40[c] / o100[c] if a[c] is not None and o40[c] and o100[c] else a[c] for c in range(169)], [min(wa[c], w40[c]) if o40[c] else wa[c] for c in range(169)])
# SPR der Messung (für die Interpolation in eqrMeas; ohne Angabe gilt 4,5 für p3)
SPR = {'p4_ip': 1.9, 'p4_oop': 1.9, 'p4_ip_lo': 0.85, 'p4_oop_lo': 0.85, 'p4c_ip': 2.19, 'p4c_oop': 1.66, 'p4c_ip_lo': 0.85,
       'p4a_ip': 1.66, 'p4a_oop': 2.19, 'p4a_oop_lo': 0.85, 'p4c_ip_hi': 4.85, 'p4c_oop_hi': 3.81, 'p4a_ip_hi': 3.81, 'p4a_oop_hi': 4.85}
out = {k: {'eqr': [None if x is None else round(x, 4) for x in v[0]], 'w': [round(x, 3) for x in v[1]]} for k, v in T.items()}
for k, v in SPR.items(): out[k]['spr'] = v
json.dump(out, open(os.path.join(D, '..', '..', '..', 'web', 'data', 'realisierung.json'), 'w'), separators=(',', ':'))
NM = 'AKQJT98765432'
def name(i):
    a, b = divmod(i, 13)
    return NM[a] * 2 if a == b else NM[a] + NM[b] + 's' if a < b else NM[b] + NM[a] + 'o'
for k, v in out.items():
    vals = [(x, name(i)) for i, x in enumerate(v['eqr']) if x is not None and v['w'][i] > 0.5]
    if not vals: print(k, 'keine Daten'); continue
    vals.sort()
    avg = sum(x for x, _ in vals) / len(vals)
    print(f"{k}: {len(vals)} Klassen, Ø {avg:.2f}, niedrig {', '.join(f'{n} {x:.2f}' for x, n in vals[:5])}, hoch {', '.join(f'{n} {x:.2f}' for x, n in vals[-5:])}")
