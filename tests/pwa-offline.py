import subprocess,sys,time,socket
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 for engine,exe in [(p.chromium,'/usr/bin/chromium'),(p.webkit,p.webkit.executable_path)]:
  with socket.socket() as sock:
   sock.bind(('127.0.0.1',0))
   port=sock.getsockname()[1]
  server=subprocess.Popen([sys.executable,'-m','http.server',str(port),'--bind','127.0.0.1'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  time.sleep(.45)
  b=engine.launch(executable_path=exe)
  t=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
  t.set_default_timeout(9000)
  t.add_init_script("Object.defineProperty(navigator,'standalone',{value:true})")
  t.route('https://**/*',lambda r:r.abort())
  t.goto(f'http://127.0.0.1:{port}/')
  t.evaluate("async()=>{await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready}")
  t.wait_for_function('!!navigator.serviceWorker.controller')
  t.click('[data-main=journal]');t.click('[data-journal=issues]')
  server.terminate();server.wait()
  t.reload()
  t.wait_for_selector('.issue-page')
  t.click('[data-main=discover]');t.wait_for_selector('#discoveryRoot h3')
  t.click('[data-main=home]');t.wait_for_function("$('.motion-cover img')?.naturalWidth>0")
  assert t.locator('.motion-enter').count()==0
  print(engine.name,'offline PWA shell OK')
  b.close()
