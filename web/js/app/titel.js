/* ---------- Fenstertitel „Chip Compass“, mittig ----------
   Der Browser setzt den Titel des Programmfensters immer links neben das Logo. Einrücken lässt er sich nur über den Text selbst:
   U+200B vorn (wird nicht angezeigt, sonst schneidet der Browser die Leerzeichen ab), danach breite Leerzeichen (U+2003).
   Nur im eigenen Fenster und nur, solange es vorn ist: In der Taskleiste und beim Fensterwechsel steht der Name ohne Lücke. */
const TITEL = 'Chip Compass';
function titelMitte() {
  const eigenes = matchMedia('(display-mode: standalone)').matches && !window.PTAndroid;
  let t = TITEL;
  if (eigenes && document.hasFocus()) {
    const g = document.createElement('canvas').getContext('2d');
    g.font = '12px "Segoe UI", system-ui, sans-serif';
    const luecke = g.measureText('\u2003').width || 12,
      links = 34 /* Logo und Rand davor */,
      n = Math.round((window.outerWidth / 2 - g.measureText(TITEL).width / 2 - links) / luecke);
    if (n > 0) t = '\u200b' + '\u2003'.repeat(n) + TITEL;
  }
  if (document.title !== t) document.title = t;
}
for (const e of ['resize', 'focus', 'blur']) window.addEventListener(e, titelMitte);
titelMitte();
