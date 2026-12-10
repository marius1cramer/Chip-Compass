import asyncio, time, json
from playwright.async_api import async_playwright
URL='file:///mnt/user-data/outputs/chip-compass.html'
CLICK="""(sel)=>{const bs=[...document.querySelectorAll(sel+' button')].filter(b=>!b.disabled);
  const nx=bs.find(b=>/Nächste Hand|Nächster Spot/.test(b.textContent)); if(nx){nx.click(); return 'next';}
  const f=bs.find(b=>/^Fold/.test(b.textContent.trim())); const o=bs.filter(b=>!/^Fold/.test(b.textContent.trim()));
  const pick=Math.random()<0.4&&f?f:(o.length?o[Math.floor(Math.random()*o.length)]:f); if(pick){pick.click(); return 'act';} return 'none';}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page(viewport={'width':1280,'height':1000}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        # 1) Übernahme aus dem Verlauf: alter Stand ohne ST.hb
        log=[{'s':'p','m':'s','l':0.5},{'s':'h','m':'s'},          # vor der ersten Hand-Zeile: ignoriert
             {'s':'p','m':'s','l':0.2},{'s':'p','m':'s','l':0.1},{'s':0,'m':'s','l':1.0},{'s':'h','m':'s'},
             {'s':'p','m':'d','l':9},{'s':'h','m':'d'},              # Drill: nicht in Spielen
             {'s':'p','m':'s','l':0.0},{'s':'h','m':'s'},
             {'s':'p','m':'f','l':0.3},{'s':'h','m':'f'},{'s':'p','m':'f','l':0.4},{'s':'h','m':'f'}]
        await pg.add_init_script("if(!sessionStorage.getItem('x')){sessionStorage.setItem('x','1'); localStorage.setItem('pokertrainer-v1',JSON.stringify({ph:5,dh:7})); localStorage.setItem('pokertrainer-log',JSON.stringify(%s));}"%json.dumps(log))
        await pg.goto(URL+'#play'); await pg.wait_for_timeout(800)
        hb=await pg.evaluate("()=>ST.hb")
        print('seed', json.dumps(hb))
        assert hb['p']['h']==2 and abs(hb['p']['l'][0]-0.3)<1e-9 and hb['p']['n'][0]==3 and hb['p']['n'][1]==1 and abs(hb['p']['l'][1]-1.0)<1e-9, hb
        assert hb['f']['h']==1 and hb['f']['n'][0]==1 and hb['d']['h']==0
        await pg.reload(); await pg.wait_for_timeout(500)
        assert await pg.evaluate("()=>JSON.stringify(ST.hb)")==json.dumps(hb,separators=(',',':')), 'kein zweites Übernehmen'
        # 2) Spielen: Hände und Verluste bleiben im selben Zeitraum
        await pg.evaluate("()=>{$('#p-reset').click(); SET.lossU='h'; saveSet(); return 1;}")
        await pg.evaluate("()=>{document.querySelector('[data-tab=\"play\"]')?.click(); return 1;}")
        await pg.wait_for_timeout(600)
        t=time.time(); hands=0
        while time.time()-t<75:
            r=await pg.evaluate(CLICK,'#p-acts')
            if r=='next': hands+=1
            await pg.wait_for_timeout(150)
        st=await pg.evaluate("()=>({hb:ST.hb.p,ph:ST.ph,sb:ST.sb.p.map(o=>o?{n:o.ln||0,l:o.l||0}:null)})")
        print('spielen klicks next',hands,'ph',st['ph'],'hb',json.dumps(st['hb']))
        for i in range(4):
            o=st['sb'][i] or {'n':0,'l':0}
            assert o['n']==st['hb']['n'][i] and abs(o['l']-st['hb']['l'][i])<1e-6, (i,o,st['hb'])
        assert st['hb']['h']==st['ph'], 'nur Spielen-Hände'
        txt=await pg.inner_text('#p-stats'); print(txt.replace('\n',' | ')[:700])
        await pg.screenshot(path='/home/claude/work/lossu_p.png')
        # 3) Drill: Spots zählen ab Reset
        await pg.goto(URL+'#drill'); await pg.wait_for_timeout(800)
        await pg.evaluate("()=>{$('#d-reset').click(); SET.L.d.real=true; SET.L.d.auto=false; saveSet(); syncSetUI(); drillUI(); newDrill(); return 1;}")
        await pg.wait_for_timeout(800)
        t=time.time(); n=0
        while time.time()-t<60:
            r=await pg.evaluate(CLICK,'#d-acts')
            if r=='next': n+=1
            await pg.wait_for_timeout(120)
        st=await pg.evaluate("()=>({hb:ST.hb.d,dh:ST.dh,sb:ST.sb.d.map(o=>o?{n:o.ln||0,l:o.l||0}:null)})")
        print('drill next',n,'dh',st['dh'],'hb',json.dumps(st['hb']))
        assert st['hb']['h']==st['dh']
        for i in range(4):
            o=st['sb'][i] or {'n':0,'l':0}
            assert o['n']==st['hb']['n'][i], (i,o,st['hb'])
        txt=await pg.inner_text('#d-stats'); print(txt.replace('\n',' | ')[:700])
        await pg.evaluate("()=>{SET.lossU='d'; stats(); return 1;}")
        print((await pg.inner_text('#d-stats')).replace('\n',' | ')[:400])
        await pg.evaluate("()=>{SET.lossU='h'; stats(); return 1;}")
        await pg.locator('#d-stats').screenshot(path='/home/claude/work/lossu_d.png')
        print('errors',errs); await b.close()
asyncio.run(main())
