"""Localhost 8267. Simulate two browser profiles and scope every network request."""
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as p:
 desktop=p.chromium.launch(executable_path=os.getenv('YOIN_CHROMIUM'))
 phone=p.webkit.launch(executable_path=p.webkit.executable_path)
 store=[]
 archive={'updated_at':'v1','data':{'entries':[{'id':'mybook','cat':'books','title':'Manual','notes':'private','status':'进行中','date':'2026-12-01'}]}}
 offline=False
 def remote(route):
  req=route.request
  if offline:route.abort();return
  if 'archive-v1' in req.url:
   if req.method=='PATCH':archive.update(req.post_data_json)
   route.fulfill(json=[archive],headers={'Access-Control-Allow-Origin':'*'})
   return
  if 'yoin_entries' not in req.url:
   route.abort();return
  if req.method in ('PATCH','POST'):store[:]=[req.post_data_json]
  result=store.copy()
  if req.method=="DELETE":store.clear()
  route.fulfill(json=result,headers={'Access-Control-Allow-Origin':'*'})
 def visit(browser,width,pc=False):
  t=browser.new_page(viewport={'width':width,'height':820},is_mobile=not pc)
  t.set_default_timeout(5000)
  t.route('https://**/*',remote)
  if pc:t.route('**/weread-provider.js',lambda r:r.fulfill(content_type='text/javascript',body="""
   async function provider(action,args,owner){
    return {owner,connected:true,fullShelf:!!window.testFull,enabled:args.enabled!==false,attempt:Math.floor(Date.now()/1000),synced:123456,
     books:[{publicShelf:true,bookId:'b',title:'Pending',progress:null,reader:'https://weread.qq.com/web/reader/123'},{publicShelf:true,bookId:'a',title:'测试样书',progress:30,creator:'Author',duration:11707,chapter:'第一章',notes:'SECRET',cover:'https://cdn.weread.qq.com/a'}],
     decisions:[{action:'add',entryId:'wr-1',bookId:'a',date:'2026-12-01'}]};
   }provider.personal=true;export default provider;"""))
  t.goto('http://127.0.0.1:8267/')
  t.wait_for_function('!!window.weread')
  t.evaluate("""()=>{cloudSession={user:{id:'abc'},access_token:'mock',expires_at:9999999999};go('settings')}""")
  return t
 a=visit(desktop,1280,True)
 key=[]
 def dialog(d):
  if d.type=='prompt':key.append(d.default_value)
  d.accept()
 a.on('dialog',dialog)
 a.click('[data-wr=mobile-create]')
 a.wait_for_selector('[data-wr=mobile-show]:enabled')
 assert key and 'SECRET' not in str(store) and '测试样书' not in str(store)
 web=visit(desktop,1280)
 web.on('dialog',lambda d:d.accept(key[0]))
 web.click('[data-wr=mobile-pair]')
 web.wait_for_selector('[data-wr=mobile-read]')
 web.evaluate("go('books')")
 web.wait_for_selector('.wr-progress')
 assert '30%' in web.inner_text('#wrRoom')
 assert web.evaluate('db.entries.length===0')
 b=visit(phone,320)
 b.once('dialog',lambda d:d.accept('0'*32))
 b.click('[data-wr=mobile-pair]')
 b.wait_for_selector('#wrSettings :text("同步未完成")')
 assert b.evaluate('weread.model().archive.length===0')
 b.on('dialog',lambda d:d.accept(key[0]))
 b.click('[data-wr=mobile-pair]')
 b.wait_for_selector('[data-wr=mobile-read]')
 b.evaluate("go('books')")
 b.wait_for_selector('.wr-progress')
 assert '30%' in b.inner_text('#wrRoom')
 assert b.evaluate('db.entries.length===0&&document.documentElement.scrollWidth<=innerWidth')
 b.evaluate('cloudLogout()')
 assert b.evaluate('weread.model().archive.length===0')
 b.evaluate("()=>{cloudSession={user:{id:'abc'},access_token:'mock',expires_at:9999999999};go('books')}")
 b.wait_for_selector('.wr-progress')
 b.evaluate("go('settings')")
 offline=True
 b.click('[data-wr=mobile-read]')
 b.wait_for_selector('#wrSettings :text("同步未完成")')
 assert b.evaluate('weread.model().archive.length===1')
 web.reload()
 web.wait_for_function('!!window.weread')
 web.evaluate("()=>{cloudSession={user:{id:'abc'},access_token:'mock',expires_at:9999999999};go('books')}")
 web.wait_for_selector('#wrRoom :text("本机缓存")')
 assert '30%' in web.inner_text('#wrRoom')
 offline=False
 a.evaluate("()=>{window.testFull=true}")
 a.click('[data-wr=toggle]')
 a.wait_for_selector('#wrSettings small:text("Paused")')
 a.click('[data-wr=toggle]')
 a.wait_for_selector('#wrSettings :text("已发布 · 2 本")')
 b.click('[data-wr=mobile-read]')
 b.wait_for_selector('#wrSettings :text("已核对云端副本 · 2 本")')
 b.evaluate("go('books')")
 web.click('[data-wr=mobile-read]:enabled')
 web.wait_for_selector('#wrRoom :text("已核对云端副本")')
 for client in [b,web]:
  client.wait_for_selector('.wr-tile[data-book=b]')
  assert '待同步' in client.inner_text('.wr-tile[data-book=b]')
  assert client.evaluate('weread.model().archive.length===1&&db.entries.length===0')
  client.click('.wr-tile[data-book=b]')
  assert client.locator('#modal a svg').count()==1
  assert client.locator('#modal [data-wr=add]').count()==1
  client.click('[aria-label=关闭]')
 for client in [b,web]:
  client.evaluate("async()=>{syncMeta={user:'abc'};await cloudAuto()}")
 web.click('.wr-tile[data-book=b]')
 web.set_input_files('#wrFile','icon-192.png')
 web.wait_for_selector('#modal img[src^="data:"]')
 web.click('#modal [data-wr=add]')
 web.fill('#wrDate','2026-12-01')
 web.click('#modal [data-wr=confirm]')
 web.wait_for_function('!cloudBusy && !syncMeta.dirty')
 assert 'Pending' not in str(archive) and len(archive['data']['entries'])==1
 b.evaluate('cloudAuto()')
 b.wait_for_selector('.wr-tile[data-book=b] .wr-badge')
 b.click('.wr-tile[data-book=a]')
 assert not b.locator('#modal [data-wr=add]').count()
 b.click('#modal [data-wr=link]')
 b.select_option('#wrExisting','0')
 b.click('#modal [data-wr=confirm]')
 b.wait_for_function('!cloudBusy && !syncMeta.dirty')
 web.evaluate('cloudAuto()')
 assert web.evaluate("weread.model().linked.get('mybook').progress===30 && db.entries[0].notes==='private'")
 b.evaluate("go('settings')")
 a.click('[data-wr=mobile-remove]')
 a.wait_for_selector('[data-wr=mobile-create]')
 b.click('[data-wr=mobile-read]')
 b.wait_for_function('weread.model().archive.length===1')
 assert not store
 print('Chromium to WebKit encrypted pairing, restore and logout OK')
 desktop.close();phone.close()
