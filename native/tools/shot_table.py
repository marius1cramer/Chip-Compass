import asyncio, sys
from playwright.async_api import async_playwright
url=sys.argv[1] if len(sys.argv)>1 else 'file:///mnt/user-data/outputs/chip-compass.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for (W,Hh,tag) in [(1280,900,'d'),(412,915,'m')]:
            pg=await b.new_page(viewport={'width':W,'height':Hh},device_scale_factor=1 if W>500 else 2)
            errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
            await pg.goto(url+'#drill'); await pg.wait_for_timeout(1200)
            for n in [6,8,9]:
                await pg.evaluate(f"""()=>{{setPlayers({n}); const seats=[]; const st=[75,72.5,6,74.5,99,40,120,15,60];
                  for(let p=0;p<{n};p++) seats.push({{folded:p<2,bet:0,stack:st[p%9],cards:null}});
                  const hero=Math.max(0,{n}-4); seats[hero].cards=[22,17];
                  seats[{n}-2].bet=0.5; seats[{n}-2].stack-=0.5; seats[{n}-1].bet=1; seats[{n}-1].stack-=1; seats[2].bet=2.5; seats[2].cards='back'; seats[2].folded=false;
                  const T={{hero,board:[],pot:4,seats}}; renderTable(Dv.table,T); return 1;}}""")
                await pg.wait_for_timeout(300)
                el=await pg.query_selector('#d-table')
                await el.screenshot(path=f'/home/claude/work/tbl_{tag}_{n}.png')
            print(tag,errs)
        await b.close()
asyncio.run(main())
