# Erzeugt das Chip-Compass-Logo: logo.svg (Motiv, transparent), icon.svg (App-Icon, vollflächig),
# android_fg.svg (Vordergrund des adaptiven Android-Icons, 108dp mit 66dp-Schutzzone).
# Motiv: Pokerchip (8 Rand-Einsätze, innerer Ring) mit Kompassnadel (Messing nach Nordost, hell nach Südwest).
import os
G='#1E5E4C'; C='#ECEFEA'; B='#C9952F'
def mark(cx=32,cy=32,R=30,rot=45):
    o=[f'<circle cx="{cx}" cy="{cy}" r="{R}" fill="{G}"/>']
    for k in range(8):
        o.append(f'<rect x="{cx-R*0.12:.2f}" y="{cy-R:.2f}" width="{R*0.24:.2f}" height="{R*0.25:.2f}" rx="{R*0.04:.2f}" fill="{C}" transform="rotate({k*45} {cx} {cy})"/>')
    o.append(f'<circle cx="{cx}" cy="{cy}" r="{R*0.6:.2f}" fill="none" stroke="{C}" stroke-width="{R*0.055:.2f}" opacity=".55"/>')
    L=R*0.5; W=R*0.16
    o.append(f'<g transform="rotate({rot} {cx} {cy})"><path d="M{cx} {cy-L:.2f} L{cx+W:.2f} {cy} L{cx-W:.2f} {cy}Z" fill="{B}"/><path d="M{cx} {cy+L:.2f} L{cx+W:.2f} {cy} L{cx-W:.2f} {cy}Z" fill="{C}"/></g>')
    o.append(f'<circle cx="{cx}" cy="{cy}" r="{R*0.06:.2f}" fill="{G}"/>')
    return ''.join(o)
d=os.path.dirname(os.path.abspath(__file__))
open(d+'/logo.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">{mark()}</svg>')
open(d+'/icon.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="{C}"/>{mark(R=22)}</svg>')
open(d+'/android_fg.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">{mark(cx=54,cy=54,R=29)}</svg>')
