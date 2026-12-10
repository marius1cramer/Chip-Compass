import base64,glob,json,zipfile,os
from PIL import Image,ImageDraw
src=open('/mnt/user-data/outputs/chip-compass.html',encoding='utf8').read()
css=''
for fam,pkg,ws in [('Barlow','barlow',[400,500,600]),('Barlow Condensed','barlow-condensed',[500,600,700])]:
    for w in ws:
        f=f'node_modules/@fontsource/{pkg}/files/{pkg}-latin-{w}-normal.woff2'
        b=base64.b64encode(open(f,'rb').read()).decode()
        css+=f"@font-face{{font-family:'{fam}';font-style:normal;font-weight:{w};font-display:swap;src:url(data:font/woff2;base64,{b}) format('woff2')}}\n"
a=src.index('<!--FONTS-->'); b=src.index('<!--/FONTS-->')+len('<!--/FONTS-->')
s=src[:a]+'<style>\n'+css+'</style>'+src[b:]
s=s.replace('<!--PWA-HEAD-->','''<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#1E5E4C">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Chip Compass">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="apple-touch-icon" href="icon-192.png">
<link rel="icon" href="icon-192.png">''')
s=s.replace('<!--PWA-SW-->',"<script>if('serviceWorker' in navigator) addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));</script>")
assert 'googleapis' not in s and 'manifest.webmanifest' in s and 'sw.js' in s
open('pwa/index.html','w',encoding='utf8').write(s)
open('pwa/manifest.webmanifest','w',encoding='utf8').write(json.dumps({
 "name":"Chip Compass","short_name":"Chip Compass","lang":"de","start_url":"./","scope":"./","display":"standalone",
 "background_color":"#ECEFEA","theme_color":"#1E5E4C",
 "icons":[{"src":"icon-192.png","sizes":"192x192","type":"image/png","purpose":"any maskable"},{"src":"icon-512.png","sizes":"512x512","type":"image/png","purpose":"any maskable"}]},ensure_ascii=False,indent=1))
open('pwa/sw.js','w').write('''/* Chip Compass: Offline-Cache. Liefert sofort aus dem Cache und holt im Hintergrund die neueste Version. */
const CACHE='chip-compass-1';
const FILES=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const req=e.request; if(req.method!=='GET'||new URL(req.url).origin!==location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c=>{
    const hit=await c.match(req,{ignoreSearch:true})||(req.mode==='navigate'?await c.match('index.html'):undefined);
    const net=fetch(req).then(r=>{if(r&&r.ok) c.put(req,r.clone()); return r;}).catch(()=>hit);
    return hit||net;
  }));
});
''')
# App-Icons aus dem Logo (web/logo/icon.svg, vollflächig; Motiv in der Maskable-Schutzzone)
import subprocess
LOGO=os.path.join(os.path.dirname(os.path.abspath(__file__)),'logo')
def icon(n): subprocess.run(['rsvg-convert','-w',str(n),'-h',str(n),LOGO+'/icon.svg','-o',f'pwa/icon-{n}.png'],check=True)
icon(192); icon(512)
open('pwa/LIESMICH.txt','w',encoding='utf8').write('''Chip Compass zum Selbsthosten

Alle Dateien in diesem Ordner gehören in denselben Ordner auf dem Webspace
(keine Unterordner nötig): index.html, sw.js, manifest.webmanifest, icon-192.png, icon-512.png

Die Seite muss über https laufen, sonst funktioniert die Offline-Funktion nicht.
Nach dem ersten Öffnen mit Internet läuft die App komplett offline.
''')
out='/mnt/user-data/outputs/chip-compass-app.zip'
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
    for f in sorted(os.listdir('pwa')): z.write('pwa/'+f,f)
for f in sorted(os.listdir('pwa')): print(f,os.path.getsize('pwa/'+f))
print('zip',os.path.getsize(out))

# ---------- PC-Programm mit SQLite ----------
import shutil
BOOT='''<script>
/* PC-Programm: Statistik liegt in der SQLite-Datenbank, localStorage ist nur ein Zwischenspeicher */
(function(){
  try{
    var y=new XMLHttpRequest(); y.open('GET','/api/info',false); y.send();
    if(y.status===200){var inf=JSON.parse(y.responseText); window.ptNative=!!inf.native; window.ptThreads=inf.threads||0; window.ptVersion=inf.version;}
  }catch(e){}
  try{
    var x=new XMLHttpRequest(); x.open('GET','/api/state',false); x.send();
    if(x.status===200){
      var st=JSON.parse(x.responseText);
      Object.keys(localStorage).filter(function(k){return k.indexOf('pokertrainer')===0;}).forEach(function(k){localStorage.removeItem(k);});
      for(var k in st) localStorage.setItem(k,st[k]);
    }
  }catch(e){}
  var hideT=0;
  function warn(on,txt){
    var el=document.getElementById('db-warn');
    if(!el){ if(!on||!document.body) return; el=document.createElement('div'); el.id='db-warn';
      el.style.cssText='position:fixed;left:0;right:0;bottom:0;z-index:50;background:#C2413A;color:#fff;padding:10px 14px;font:500 14px system-ui,sans-serif';
      document.body.appendChild(el); }
    if(on) el.textContent=txt; el.hidden=!on;
  }
  /* Fehlschlag: erst prüfen, ob das Programm überhaupt erreichbar ist */
  function fail(u,why){
    fetch('/api/info',{cache:'no-store'}).then(function(r){
      if(!r.ok) throw 0;
      warn(true,'Ein Eintrag konnte nicht gespeichert werden ('+u+': '+why+'). Details stehen in chip-compass-fehler.log im Programmordner.');
      clearTimeout(hideT); hideT=setTimeout(function(){warn(false);},8000);
    }).catch(function(){if(!window.ptQuitting) warn(true,'Keine Verbindung zum Programm (es wurde beendet). Deine Statistik wird gerade nicht gespeichert. '+(window.PTAndroid?'Die App startet es gleich neu.':'Starte chip-compass.exe neu.'));});
  }
  function post(u,b){fetch(u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)})
    .then(function(r){ if(!r.ok) return r.text().then(function(t){fail(u,'Fehler '+r.status+(t&&t.length<200?' '+t:''));}); warn(false); })
    .catch(function(e){fail(u,String(e&&e.message||e));});}
  var set=Storage.prototype.setItem;
  Storage.prototype.setItem=function(k,v){set.call(this,k,v); if(this===localStorage&&String(k).indexOf('pokertrainer')===0) post('/api/state',{key:String(k),value:String(v)});};
  window.ptLog=function(t,d){post('/api/log',{type:t,data:d});};
})();
</script>'''
a=src.index('<!--FONTS-->'); b=src.index('<!--/FONTS-->')+len('<!--/FONTS-->')
dk=src[:a]+'<style>\n'+css+'</style>\n'+BOOT+src[b:]
dk=dk.replace('<!--PWA-HEAD-->','<link rel="icon" href="data:image/png;base64,'+base64.b64encode(open('pwa/icon-192.png','rb').read()).decode()+'">').replace('<!--PWA-SW-->','')
assert 'googleapis' not in dk and '/api/state' in dk
open('desk/index.html','w',encoding='utf8').write(dk)
# Natives PC-Programm (C++): Oberfläche einbetten, für Windows und Linux kompilieren
import subprocess, shutil
PT='/home/claude/pt'
shutil.copy('desk/index.html',PT+'/ui/index.html')
if os.environ.get('QUICK'): raise SystemExit('nur Oberfläche (QUICK)')
subprocess.run(['bash',PT+'/build.sh'],check=True)
out='/mnt/user-data/outputs/chip-compass-pc.zip'
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
    z.write(PT+'/build/chip-compass.exe','Chip-Compass/chip-compass.exe')
    z.write(PT+'/LIESMICH.txt','Chip-Compass/LIESMICH.txt')
print('pc zip',os.path.getsize(out))
# ---------- Android-App (APK, ARM64): derselbe Solver, Oberfläche im WebView ----------
subprocess.run(['bash',PT+'/android/build_apk.sh'],check=True)
shutil.copy('/home/claude/and/chip-compass.apk','/mnt/user-data/outputs/chip-compass.apk')
print('apk',os.path.getsize('/mnt/user-data/outputs/chip-compass.apk'))
