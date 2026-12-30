"""Run against Vite preview and the standalone server on loopback."""
import os
from playwright.sync_api import sync_playwright

static='http://127.0.0.1:5182/'
server='http://127.0.0.1:8182/'
snapshot='window.__AGORA_DEBUG__.getSnapshot()'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_PATH'),
        args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    failures=[]
    def visit(context,url):
        page=context.new_page()
        page.set_default_timeout(45000)
        page.on('pageerror',lambda e: failures.append(str(e)))
        page.on('request',lambda r: failures.append(r.url) if '/api/think' in r.url else None)
        page.goto(url)
        ready(page)
        return page
    def ready(page):
        page.wait_for_function('!!window.__AGORA_DEBUG__')
        info=page.evaluate(snapshot)
        print(page.url,info['clock'],info['tick'],info['seed'],failures)
        return info
    a=browser.new_context(viewport={'width':640,'height':420},reduced_motion='reduce')
    a.add_init_script("localStorage.setItem('agora_llm_config',JSON.stringify({mode:'llm'}))")
    p=visit(a,static)
    p.wait_for_function(snapshot+'.tick>2')
    p.evaluate("document.getElementById('btn-pause').click()")
    snap=p.evaluate(snapshot)
    print('paused',snap['tick'])
    assert snap['paused']
    p.reload()
    resumed=ready(p)
    assert resumed['tick']==snap['tick'] and resumed['seed']==snap['seed'] and resumed['paused']
    p.evaluate("document.getElementById('btn-pause').click()")
    p.wait_for_function(snapshot+'.tick>'+str(resumed['tick']))
    p.close()
    # Advance only the wall clock while the browser is away.
    a.add_init_script('const real=Date.now.bind(Date); Date.now=()=>real()+120000;')
    p=visit(a,static)
    info=p.evaluate(snapshot)
    assert info['seed']==snap['seed'] and info['clock']['advanced']>=4 and info['tick']>=snap['tick']+4
    with a.expect_page() as popup:
        p.evaluate("document.getElementById('world-window').click()")
    viewer=popup.value
    viewer.set_default_timeout(60000)
    first=ready(viewer)
    assert first['clock']['shared'] and not viewer.locator('#btn-pause').is_visible()
    viewer.keyboard.press('Space')
    assert not viewer.evaluate(snapshot)['paused']
    a.close()
    a=browser.new_context(viewport={'width':640,'height':420},reduced_motion='reduce')
    p=visit(a,server)
    p.wait_for_function(snapshot+'.tick>1')
    p.evaluate("document.getElementById('btn-pause').click()")
    p.wait_for_timeout(1200)
    p.reload()
    assert ready(p)['paused']
    p.close()
    b=browser.new_context(viewport={'width':390,'height':820})
    other=visit(b,server)
    assert not other.evaluate(snapshot)['paused']
    other.close()
    viewer=visit(a,server+'?world=shared')
    va=viewer.evaluate(snapshot)
    viewer.close()
    second=visit(b,server+'?world=shared')
    vb=second.evaluate(snapshot)
    assert va['seed']==vb['seed'] and vb['tick']>=va['tick']
    assert not failures,failures
    print('Browser resume, spectator and private worlds passed.')
    browser.close()
