"""Run with the app served at localhost:8267. All Supabase traffic is mocked."""
import os
from playwright.sync_api import sync_playwright

row = dict(updated_at='v1', data=dict(issues={}, entries=[dict(
    id='one', cat='books', title='Book', date='2027-02-01',
    status='进行中', notes='private', rating='4', tags='tag')]))

def remote(route):
    req = route.request
    if 'archive-v1' not in req.url:
        return route.abort()
    if req.method == 'PATCH':
        row.update(req.post_data_json)
    route.fulfill(json=[row], headers={'Access-Control-Allow-Origin':'*'})

def visit(browser, width):
    t = browser.new_page(viewport=dict(width=width,height=740), is_mobile=width<600)
    t.set_default_timeout(4000)
    t.route('https://**/*',remote)
    t.on('pageerror',lambda e: print(e))
    t.goto('http://127.0.0.1:8267/#archive/books')
    t.wait_for_function('!!window.weread')
    t.evaluate("""async()=>{cloudSession={user:{id:'abc'},access_token:'mock',expires_at:9999999999};
      syncMeta={user:'abc'};await cloudAuto()}""")
    return t

with sync_playwright() as p:
    pc = visit(p.chromium.launch(executable_path=os.getenv('YOIN_CHROMIUM')),1200)
    phone = visit(p.webkit.launch(executable_path=p.webkit.executable_path),320)
    phone.click('[data-reading]')
    assert phone.evaluate('document.querySelector("#modal").scrollWidth<=document.querySelector("#modal").clientWidth')
    phone.fill('[name=readPage]','75')
    phone.fill('[name=readTotal]','50')
    assert not phone.evaluate('document.querySelector("#readQuick").checkValidity()')
    phone.fill('[name=readTotal]','300')
    phone.fill('[name=readChapter]','三 <四>')
    phone.click('#readQuick .primary')
    phone.wait_for_function('!cloudBusy && !syncMeta.dirty')
    pc.evaluate('cloudAuto()')
    pc.wait_for_selector('.wr-work em')
    assert pc.inner_text('.wr-work em')=='25%'
    pc.click('[data-reading]')
    pc.fill('[name=readPercent]','36.5')
    pc.click('#readQuick .primary')
    pc.wait_for_function('!cloudBusy && !syncMeta.dirty')
    phone.evaluate('cloudAuto()')
    assert phone.inner_text('.wr-work em')=='36.5%'
    book=row['data']['entries'][0]
    assert book['readPage']=='75' and book['notes']=='private' and book['readChapter']=='三 <四>'
    phone.route('**/*archive-v1*',lambda r:r.abort())
    phone.click('[data-reading]')
    phone.fill('[name=readChapter]','offline')
    phone.click('#readQuick .primary')
    phone.wait_for_function('!cloudBusy && syncMeta.dirty')
    phone.unroute('**/*archive-v1*')
    phone.evaluate('window.dispatchEvent(new Event("online"))')
    phone.wait_for_function('!cloudBusy && !syncMeta.dirty')
    assert row['data']['entries'][0]['readChapter']=='offline'
    phone.evaluate("edit('one')")
    assert phone.input_value('#editor [name=readPercent]')=='36.5'
    phone.select_option('#editor [name=status]','搁置')
    phone.click('#editor .primary')
    phone.wait_for_function('!cloudBusy && !syncMeta.dirty')
    assert row['data']['entries'][0]['status']=='搁置'
    assert phone.locator('.wr-work').count()==0
    pc.on('dialog', lambda d:d.dismiss())
    pc.click('[data-reading]')
    pc.fill('[name=readPercent]','40')
    pc.click('#readQuick .primary')
    pc.wait_for_function('!cloudBusy && syncMeta.dirty')
    assert row['data']['entries'][0]['readPercent']=='36.5'
    assert pc.evaluate("JSON.parse(localStorage['yoin-journal-v2']).entries[0].readPercent")=='40'
    print('Manual progress, cross-device sync and conflict preservation OK')
