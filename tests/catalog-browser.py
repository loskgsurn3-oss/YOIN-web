"""Run on port 8267. No real credentials or network calls."""
from playwright.sync_api import sync_playwright
import os
with sync_playwright() as p:
 for engine,w in [(p.webkit,390),(p.chromium,1280)]:
  browser=engine.launch(executable_path=p.webkit.executable_path if w==390 else os.getenv('YOIN_CHROMIUM'))
  t=browser.new_page(viewport={'width':w,'height':844},is_mobile=w==390)
  t.set_default_timeout(4500)
  errors=[]
  t.on('pageerror',lambda e:errors.append(str(e)))
  t.route('https://**/*',lambda r:r.abort())
  t.route('https://cdn.weread.qq.com/test',lambda r:r.fulfill(path='icon-192.png',content_type='image/png'))
  t.goto('http://127.0.0.1:8267/')
  t.evaluate("""()=>{edit(null,'books');bookJobs=()=>[Promise.resolve([{title:'金阁寺导读',source:'Douban Books'},{title:'金阁寺',creator:'三岛由纪夫',source:'Google Books'}])]}""")
  t.fill('#lookupQuery','金阁寺')
  t.click('#findWork')
  t.wait_for_selector('.book-sources')
  assert t.locator('.book-sources button:text("WeRead")').count()==0
  assert t.evaluate("typeof hostedCatalog!=='undefined'&&!hostedCatalog")
  t.route('**/book-catalog.js',lambda r:r.fulfill(body=open('book-catalog.js').read().replace('const hostedCatalog=false','const hostedCatalog=true'),content_type='text/javascript'))
  t.reload()
  t.evaluate("""()=>{edit(null,'books');cloudSession={user:{id:'mock'},expires_at:9999999999};window.calls=[];
    bookJobs=()=>[Promise.resolve([{title:'金阁寺导读',source:'Douban Books'},{title:'金阁寺',creator:'三岛由纪夫',source:'Google Books'}])];
    weReadCatalog=async args=>{calls.push(args);return [{title:'金阁寺',creator:'三岛由纪夫',source:'WeRead',bookId:'77',cover:'https://cdn.weread.qq.com/test',...(args.bookId?{isbn:'9780140328721',publisher:'样例出版社',translator:'译者甲'}:{})}]}}""")
  t.fill('#lookupQuery','金阁寺（三岛由纪夫）')
  t.click('#findWork')
  t.wait_for_function("document.querySelector('.lookup-grid img')?.naturalWidth>40")
  assert t.evaluate("getComputedStyle(document.querySelector('.lookup-grid')).gridTemplateColumns.split(' ').length===3")
  assert t.evaluate("document.querySelector('#modal').scrollWidth<=document.querySelector('#modal').clientWidth")
  for label in ['Other','Douban','WeRead']:
   t.click('.book-sources button:text("'+label+'")')
   assert t.locator('.lookup-grid button').count()==1
  t.click('.lookup-grid button')
  assert t.input_value('[name=bookId]')=='77' and '译者甲' in t.inner_text('#edition')
  assert t.evaluate('calls[1].bookId')=='77'
  t.set_input_files('#coverfile','icon-192.png')
  t.wait_for_selector('#art img[src^="data:"]')
  assert not errors,errors
  print(w,'catalog OK')
  browser.close()
