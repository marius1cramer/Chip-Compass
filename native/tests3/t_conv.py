import asyncio, json, time, urllib.request
from playwright.async_api import async_playwright
B='http://127.0.0.1:8377'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page()
        await pg.goto(B+'/#study'); await pg.wait_for_timeout(1500)
        body=await pg.evaluate("()=>{const sp=sySpot('srp',3,5,100); return syBody(sp,syParse('Ks7h2d'),'normal',{summary:true,budgetMs:600000,target:0.3,study:true});}")
        await b.close()
    json.dump(body,open('/tmp/body.json','w'))
asyncio.run(main())
body=json.load(open('/tmp/body.json'))
def post(p,b):
    r=urllib.request.Request(B+p,data=json.dumps(b).encode(),headers={'Content-Type':'application/json','Origin':B}); return json.load(urllib.request.urlopen(r,timeout=900))
r=post('/api/solve',body); jid=r['id']; t=time.time()
while True:
    pr=json.load(urllib.request.urlopen(f'{B}/api/progress?id={jid}'))
    if pr['done']: break
    time.sleep(30); print(round(time.time()-t),'s it',pr['it'],'expl',round(pr['expl'],2),flush=True)
res=json.load(urllib.request.urlopen(f'{B}/api/result?id={jid}&mode=final&wait=10000'))
print('final it',res['it'],'expl',res['expl'],res['summary']['root']['freq'],res['summary'].get('afterCheck',{}).get('freq'))
