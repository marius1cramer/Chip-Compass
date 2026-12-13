# Erzeugt das Chip-Compass-Logo:
#   logo.svg        Motiv ab ca. 40 px: Pokerchip mit 8 Rand-Einsätzen (innen liegend, die Außenkante bleibt ein glatter Kreis),
#                   innerem Ring und Kompassnadel (Messing nach Nordost, hell nach Südwest)
#   logo_small.svg  vereinfacht für 16–32 px (Taskleiste, Favicon): 4 Einsätze, kein Ring, größere Nadel
#   icon.svg        App-Icon vollflächig creme (PWA), Motiv in der Maskable-Schutzzone
#   android_fg.svg  Vordergrund des adaptiven Android-Icons (108dp, Motiv in der 66dp-Schutzzone)
import os
G='#1E5E4C'; C='#ECEFEA'; B='#C9952F'
def mark(cx=32,cy=32,R=30,small=False):
    o=[f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="{G}"/>']
    n,r0,r1,w=(4,0.68,0.9,0.28) if small else (8,0.71,0.92,0.22)
    for k in range(n):
        o.append(f'<rect x="{cx-R*w/2:.2f}" y="{cy-R*r1:.2f}" width="{R*w:.2f}" height="{R*(r1-r0):.2f}" rx="{R*0.05:.2f}" fill="{C}" transform="rotate({k*360//n} {cx} {cy})"/>')
    if not small: o.append(f'<circle cx="{cx}" cy="{cy}" r="{R*0.58:.2f}" fill="none" stroke="{C}" stroke-width="{R*0.05:.2f}" opacity=".5"/>')
    L=R*(0.52 if small else 0.48); W=R*(0.2 if small else 0.15)
    o.append(f'<g transform="rotate(45 {cx} {cy})"><path d="M{cx} {cy-L:.2f} L{cx+W:.2f} {cy} L{cx-W:.2f} {cy}Z" fill="{B}"/><path d="M{cx} {cy+L:.2f} L{cx+W:.2f} {cy} L{cx-W:.2f} {cy}Z" fill="{C}"/></g>')
    if not small: o.append(f'<circle cx="{cx}" cy="{cy}" r="{R*0.06:.2f}" fill="{G}"/>')
    return ''.join(o)
d=os.path.dirname(os.path.abspath(__file__))
svg=lambda vb,body:f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb} {vb}">{body}</svg>'
open(d+'/logo.svg','w').write(svg(64,mark()))
open(d+'/logo_small.svg','w').write(svg(64,mark(R=31,small=True)))
open(d+'/icon.svg','w').write(svg(64,f'<rect width="64" height="64" fill="{C}"/>'+mark(R=22)))
open(d+'/android_fg.svg','w').write(svg(108,mark(cx=54,cy=54,R=29)))
