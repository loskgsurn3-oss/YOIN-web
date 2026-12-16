"""Fixture-only test of the local report. No network or real account."""
import json,os
from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv('YOIN_CHROMIUM'))
 t=b.new_page()
 t.set_default_timeout(6000)
 t.route('**/*',lambda r:r.abort())
 def local(r):
  f=r.request.url.split('18736/')[1].split('?')[0] or 'index.html'
  if f=='weread-search':
   args=r.request.post_data_json['args']
   title,author=args.get('query',args.get('bookId','')).rstrip('）').split('（')
   data=dict(title=title,creator=author,bookId=title+'（'+author+'）',source='WeRead',publisher='测试出版社',year='2024',translator='样例',cover='https://cdn.weread.qq.com/c',isbn='9780140328721',notes='PRIVATE')
   r.fulfill(json=[data]);return
  if f=='edition-check.js':r.fulfill(body=Path(f).read_text().replace('wait(2200)','wait(1)'),content_type='text/javascript');return
  if Path(f).is_file():r.fulfill(path=f)
  else:r.abort()
 t.route('http://127.0.0.1:18736/**',local)
 t.route('https://cdn.weread.qq.com/c',lambda r:r.fulfill(path='icon-192.png',content_type='image/png'))
 t.goto('http://127.0.0.1:18736/')
 t.evaluate("""()=>{cloudSession={user:{id:'owner'},access_token:'test-access',expires_at:9999999999};go('settings')}""")
 t.click('button:text("核验六本书")')
 t.wait_for_selector('#exportCheck:enabled')
 with t.expect_download() as info:t.click('#exportCheck')
 raw=info.value.path().read_text()
 assert 'PRIVATE' not in raw and 'test-access' not in raw
 report=json.loads(raw)
 assert len(report['结果'])==6 and report['统计'].count('100%')==2,report
 assert t.evaluate('db.entries.length===0')
 print('local fixture report OK')
 b.close()
