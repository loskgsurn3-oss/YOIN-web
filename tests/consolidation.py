"""Run with local static site. All non-local requests intercepted."""
from playwright.sync_api import sync_playwright
import os,json
base=os.getenv('YOIN_URL','http://127.0.0.1:8267/')
def verify(b,width):
 page=b.new_page(viewport={'width':width,'height':860},is_mobile=width<600,has_touch=width<600)
 page.set_default_timeout(5000)
 if width<600:page.add_init_script("Object.defineProperty(navigator,'standalone',{value:true})")
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 entries=[dict(id=str(i),cat=k,title='work'+str(i),date='2026-12-16',status='已完成',notes='private') for i,k in enumerate(['books','films','music','stage','games','notes'])]
 data=dict(entries=entries,issues={},letter='')
 events=[];state=dict(editions=[],feedback=[],enabled=True,notes=False,attempted=True)
 def route(r):
  u=r.request.url
  if u.startswith(base):return r.continue_()
  if 'yoin_entries' in u:
   assert r.request.method=='GET'
   return r.fulfill(json=[dict(data=data,updated_at='v1')])
  if 'functions/v1/discovery' in u:
   body=r.request.post_data_json
   events.append(body['action'])
   if body['action']=='feedback':
    state['feedback']=[] if body['choice']=='undo' else [dict(week=week,cat='books',choice=body['choice'])]
   return r.fulfill(json=state)
  if 'functions/v1/book-search' in u:
   assert r.request.post_data_json=={'query':'厨房'}
   events.append('search')
   return r.fulfill(json=dict(success=True,results=[dict(title='厨房',author='[日] 吉本芭娜娜',year=2009,url='https://book.douban.com/subject/'+i+'/',cover='https://img1.doubanio.com/'+i+'.jpg') for i in ['999','123']]))
  if u=='https://img1.doubanio.com/123.jpg':return r.fulfill(path='yoin-180.png',content_type='image/png')
  if u.endswith('/999.jpg'):errors.append('wrong version')
  return r.abort()
 page.route('**/*',route)
 page.goto(base)
 week=page.evaluate("async()=>(await import('./supabase/functions/discovery/core.js')).shanghaiWeek().week")
 picks=[dict(cat=k,title='厨房' if k=='books' else k,creator='吉本芭娜娜',original='厨房',year=2009,link='https://book.douban.com/subject/123/',cover='',reason='test',summary='test') for k in ['books','films','music']]
 state['editions']=[dict(week=week,end=week,theme='A',number=1,picks=picks)]
 page.evaluate("""d=>{localStorage.setItem('yoin-journal-v2',JSON.stringify(d));localStorage.setItem('yoin-session-v1',JSON.stringify({access_token:'fake',expires_at:9999999999,user:{id:'test'}}));localStorage.setItem('yoin-sync-meta-v1',JSON.stringify({user:'test',version:'v1',dirty:false}))}""",data)
 page.reload()
 assert page.locator('#collections button').all_text_contents()==['Reading Room','Cinema','Listening Room','Stage']
 assert page.locator('#nav button').count()==5
 assert 'work4' not in page.inner_text('#page')
 page.click('[data-main=archive]')
 assert page.locator('#archiveCategory option').count()==5
 assert page.locator('#results .entry').count()==4
 page.click('[data-main=add]')
 assert page.locator('.type-grid button').count()==4
 page.locator('.type-grid button').first.click()
 assert page.locator('#editor [name=notes]').count()==1
 page.evaluate('closeModal()')
 page.click('[data-main=discover]')
 page.wait_for_selector('.pick img[data-recovered=subject]')
 page.evaluate("window.oldArt=document.querySelector('.pick img')")
 for act,expected in [('seen','seen'),('skip','skip'),('undo','seen'),('undo',None)]:
  page.locator('[data-discovery='+act+']').first.click()
  page.wait_for_selector('.pick [data-discovery=wish]:enabled')
  assert (state['feedback'][0]['choice'] if state['feedback'] else None)==expected
  assert page.evaluate("oldArt===document.querySelector('.pick img')&&oldArt.naturalWidth>0")
 page.evaluate("window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'))")
 page.wait_for_timeout(950)
 assert page.evaluate("oldArt===document.querySelector('.pick img')&&document.documentElement.scrollWidth<=innerWidth")
 page.evaluate("go('settings')")
 with page.expect_download() as download:page.evaluate('backup()')
 assert json.loads(download.value.path().read_text())['entries']==entries
 page.evaluate("go('discover')")
 page.wait_for_selector('.pick img[data-recovered=subject]')
 assert events.count('search')==1 and 'generate' not in events and not errors,(events,errors)
 print(width,'OK',events)
 page.close()
with sync_playwright() as p:
 for engine,path,w in [(p.webkit,p.webkit.executable_path,390),(p.chromium,os.getenv('YOIN_CHROMIUM'),1280)]:
  b=engine.launch(executable_path=path)
  verify(b,w)
  b.close()
