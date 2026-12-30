"""Run against the production preview. Requires Playwright and a Chromium browser."""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4173'
with sync_playwright() as pw, tempfile.TemporaryDirectory() as work:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_PATH'),
        args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 1360, 'height': 850}, reduced_motion='reduce')
    page.set_default_timeout(60000)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url))

    def click(name):
        page.locator('#rl-' + name).click()

    def save(kind, extension):
        with page.expect_download() as downloaded:
            click(kind + '-' + extension)
        out = Path(work) / ('agora-' + kind + '.' + extension)
        downloaded.value.save_as(out)
        return out

    def replay(kind):
        data = save(kind, 'json')
        result = json.loads(data.read_text())['result']
        print(kind, result['series'][-1]['unemployment'] if kind == 'policy' else result['forecast'])
        subprocess.run(['node', 'scripts/replay-study.mjs', str(data)], check=True)
        return result

    page.goto(url + '/?lab=policy')
    click('run')
    page.wait_for_selector('#rl-policy-json')
    result = replay('policy')
    assert len(save('policy', 'csv').read_text().splitlines()) == 1 + 8*21
    page.select_option('#rl-metric', 'gini')
    page.select_option('#rl-pairs', '32')
    click('run')
    click('cancel')
    assert page.locator('#rl-run').is_enabled()
    assert not page.locator('#rl-policy-json').count()
    page.set_viewport_size({'width': 390, 'height': 810})
    click('tab-energy')
    assert page.locator('.rl-jump').is_visible()
    page.locator('.rl-jump button').first.click()
    assert page.locator('#rl-import').is_visible()
    page.set_input_files('#rl-upload', {'name': 'bad.csv', 'mimeType': 'text/csv', 'buffer': b'wrong'})
    page.wait_for_selector('.rl-error:not(:empty)')
    assert page.locator('#rl-energy-json').is_visible()
    page.set_input_files('#rl-upload', 'public/research/germany.csv')
    page.wait_for_selector('#rl-restore')
    click('restore')
    page.wait_for_selector('#rl-restore',state='hidden')
    page.locator('.rl-jump button').last.click()
    page.select_option('#rl-chart-mode','forecast')
    energy = replay('energy')
    assert len(energy['days']) == 365
    assert len(save('energy','csv').read_text().splitlines()) == 366
    assert not any('/api/think' in r or '/assets/three-' in r for r in requests)
    assert page.locator('#rl-panel-energy').evaluate('e=>e.scrollWidth<=e.clientWidth')
    print('Standalone, mobile, imports, exports and cancellation passed.')
    page.set_viewport_size({'width': 1280, 'height': 800})
    page.add_init_script("localStorage.setItem('agora_llm_config', JSON.stringify({mode:'local'}))")
    page.goto(url)
    page.wait_for_selector('#btn-research')
    page.evaluate("document.getElementById('btn-research').click()")
    page.wait_for_selector('#rl-energy-json')
    tick = page.evaluate('window.__AGORA_DEBUG__.getSnapshot().tick')
    click('tab-city')
    assert page.evaluate('window.__AGORA_DEBUG__.getSnapshot().tick') == tick
    page.keyboard.press('Escape')
    page.wait_for_function('t => window.__AGORA_DEBUG__.getSnapshot().tick > t', arg=tick)
    assert not errors, errors
    print('3D integration, suspension and resume passed.')
    browser.close()
