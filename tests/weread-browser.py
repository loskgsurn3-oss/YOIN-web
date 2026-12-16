"""Run from the repo root with an isolated local server on port 8267."""
import os,sys
from playwright.sync_api import sync_playwright
p=sync_playwright().start()
def browser(wk):
 engine=p.webkit if wk else p.chromium
 return engine.launch(executable_path=os.getenv('YOIN_CHROMIUM') if not wk else engine.executable_path)
def page(b,w):
 t=b.new_page(viewport={'width':w,'height':844},is_mobile=w<700,has_touch=w<700)
 t.route('https://**/*',lambda r:r.abort())
 t.goto('http://127.0.0.1:8267/',wait_until='domcontentloaded')
 return t
wk='wk' in sys.argv
b=browser(wk)
src=open('weread-provider.js').read()
mock=src.replace('export default null;',"""let snapshot;
const records=[{bookId:'w1',title:'A Long Journey',author:'A Writer',secret:0,readUpdateTime:17},{bookId:'w2',title:'测试作品二',author:'作家',secret:0,readUpdateTime:30}];
records.push(...[3,4,5,6].map(i=>({bookId:"w"+i,title:"Pending "+i,secret:0,readUpdateTime:10-i})));
const localTest=createProvider({
load:owner=>snapshot??={owner,connected:true,enabled:true,books:[],decisions:[]},
save:x=>snapshot=x,
clear:owner=>snapshot={owner,connected:false,books:[],decisions:[]},
shelf:()=>({books:records}),
progress:(owner,bookId)=>({bookId,book:{progress:bookId==='w1'?46:bookId==='w5'?0:100,updateTime:1709000000,chapterUid:1,recordReadingTime:bookId==='w5'?0:5270,finishTime:1709200000}}),
info:(owner,bookId)=>({bookId,cover:'http://wfqqreader-1252317822.image.myqcloud.com/cover'}),

chapters:(owner,bookId)=>({bookId,chapters:[{chapterUid:1,title:'第一章'}]})
});localTest.personal=true;export default localTest;""")
for w in ([320,390] if wk else [375,430,1280]):
 t=page(b,w)
 t.route('**/weread-provider.js',lambda r:r.fulfill(body=mock,content_type='text/javascript'))
 t.route('https://wfqqreader-1252317822.image.myqcloud.com/cover',lambda r:r.fulfill(path='icon-192.png',content_type='image/png'))
 t.reload()
 t.wait_for_function('!!window.weread')
 ev=t.evaluate
 ev("""()=>{cloudSession={user:{id:'abc'},access_token:'mock',expires_at:9999999999};db.entries=[{id:'one',cat:'books',title:'A Long Journey',creator:'A Writer',rating:5,status:'进行中',date:'2024-01-02',notes:'save me'}];go('books')}""")
 t.wait_for_selector('.wr-grid .wr-tile')
 assert ev('db.entries.length===1 && !JSON.stringify(db).includes("测试作品二")')
 def click(s):t.locator(s).first.click()
 def openlist():
  if t.locator('[data-wr=expand][aria-expanded=false]').count():click('[data-wr=expand]')
 assert t.locator('.wr-tile').count()==4
 if w<700:
  assert ev("()=>{const a=document.querySelector('.wr-grid');const n=a.lastElementChild.getBoundingClientRect();return n.left<a.getBoundingClientRect().right&&n.right>a.getBoundingClientRect().right}")
 t.fill('#wrSearch','pending 6')
 assert t.locator('.wr-tile').count()==1 and '待同步' in t.inner_text('.wr-grid')
 t.fill('#wrSearch','')
 click('[data-wr=expand]')
 click('[data-value=reading]');assert t.locator('.wr-tile').count()==1
 click('[data-value=done]');assert t.locator('.wr-tile').count()==3
 click('[data-value=unread]');assert '0%' in t.inner_text('.wr-grid') and '待同步' not in t.inner_text('.wr-grid')
 click('[data-value=all]');t.select_option('#wrSort','progress')
 assert '100%' in t.locator('.wr-tile').first.inner_text()
 def act(book,action):
  click('.wr-tile[data-book='+book+']')
  click('#modal [data-wr='+action+']')
 openlist()
 t.wait_for_function("document.querySelector('[data-book=w6] img')?.naturalWidth>0",timeout=5000)
 assert ev("weread.model().pending.find(x=>x.bookId==='w6').progress===null")
 act('w1','link')
 t.select_option('#wrExisting','0');click('[data-wr=confirm]')
 t.wait_for_selector('.wr-progress')
 assert ev("$('.wr-progress em').textContent==='46%'")
 assert ev("document.documentElement.scrollWidth<=innerWidth")
 if os.getenv('YOIN_CAPTURE'):
  t.locator('#wrRoom').screenshot(path=os.path.join(os.environ['YOIN_CAPTURE'],'wr'+str(w)+'.png'))
 openlist();act('w2','ignore');act('w2','restore')
 act('w2','add')
 assert t.input_value('#wrDate')=='2024-02-29'
 click('[data-wr=confirm]');t.wait_for_function('weread.model().archive.length===2')
 assert ev("db.entries.length===1&&db.entries[0].notes==='save me'&&db.entries[0].rating===5")
 openlist();act('w6','add')
 assert '进度待同步' in t.inner_text('#modal') and 'null%' not in t.inner_text('#modal')
 t.fill('#wrDate','2023-01-01');click('[data-wr=confirm]')
 t.wait_for_function('weread.model().archive.length===3')
 t.wait_for_function("weread.model().added.some(x=>x.title==='Pending 6'&&x.cover==='https://wfqqreader-1252317822.image.myqcloud.com/cover')",timeout=5000)
 ev("detail(weread.model().added.find(x=>x.title==='Pending 6').id)")
 t.wait_for_function("document.querySelector('#modal .cover img')?.naturalWidth>0",timeout=5000)
 click('[aria-label=关闭]')
 ev("()=>{setPeriod(2024,2,29);go('calendar')}")
 assert '测试作品二' in t.inner_text('#daily')
 click('.daily-item');t.wait_for_selector('#modal .wr');click('[aria-label=关闭]')
 click('[data-journal=issues]');assert '测试作品二' in t.inner_text('.issue-page')
 ev("go('settings')");click('[data-wr=toggle]');t.wait_for_selector('#wrSettings small:text("Paused")')
 ev('cloudLogout()')
 assert ev('weread.model().archive.length===1')
 print(w,'OK');t.close()
b.close()
p.stop()
