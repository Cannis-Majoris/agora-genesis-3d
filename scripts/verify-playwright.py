import subprocess
import sys
import time
import json
from playwright.sync_api import sync_playwright

PORT = 4176
URL = f"http://127.0.0.1:{PORT}/"

def wait_for_server(url, timeout=15):
    import urllib.request
    start = time.time()
    while time.time() - start < timeout:
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.3)
    return False

def main():
    proc = subprocess.Popen(
        ["./node_modules/.bin/vite", "preview", "--port", str(PORT), "--strictPort", "--host", "127.0.0.1"],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    errors = []
    try:
        if not wait_for_server(URL):
            raise RuntimeError("Preview server did not start in time")

        with sync_playwright() as p:
            browser = p.chromium.launch(
                executable_path="/usr/bin/google-chrome",
                headless=True,
                args=[
                    "--no-sandbox",
                    "--disable-setuid-sandbox",
                    "--disable-dev-shm-usage",
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-unsafe-swiftshader",
                    "--ignore-gpu-blocklist",
                ],
            )

            # ---- Desktop 1366x768 ----
            ctx = browser.new_context(viewport={"width": 1366, "height": 768})
            page = ctx.new_page()
            page.on("pageerror", lambda e: errors.append(f"desktop pageerror: {e}"))
            page.on("console", lambda m: errors.append(f"desktop console.error: {m.text}") if m.type == "error" else None)
            page.on("response", lambda r: errors.append(f"desktop http {r.status}: {r.url} ({r.text()[:180]})") if r.status >= 400 else None)

            page.goto(URL, wait_until="domcontentloaded", timeout=20000)
            page.wait_for_selector("#sim-canvas", timeout=15000)
            page.wait_for_function("() => !!window.__AGORA_DEBUG__", timeout=15000)

            # Verify zero horizontal overflow
            overflow_d = page.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 1")
            assert not overflow_d, "Desktop horizontal overflow detected"

            # Wait for soft-shadowed scene to settle & capture clean STUDIO DARK hero view
            page.wait_for_timeout(900)
            page.screenshot(path="/tmp/agora-dark.png")

            # Wait for simulation to advance & citizens to move
            snap1 = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert snap1["lang"] == "en", f"Expected EN default, got {snap1['lang']}"
            assert page.evaluate("() => document.documentElement.lang") == "en", "Expected <html lang='en'>"
            assert "3D Emergent Civilization Simulator" in page.title(), f"Expected EN title, got {page.title()}"
            assert snap1["theme"] == "dark", f"Expected dark default, got {snap1['theme']}"
            assert snap1["livingCount"] >= 24, f"Expected >=24 living citizens, got {snap1['livingCount']}"
            assert snap1["globalPopulation"] >= 288, f"Expected >=288 global population, got {snap1['globalPopulation']}"

            # Verify EN/FR switcher is directly visible inside desktop viewport without horizontal scroll
            d_lang_box = page.locator("#btn-lang-toggle").bounding_box()
            assert d_lang_box and d_lang_box["x"] >= 0 and d_lang_box["x"] + d_lang_box["width"] <= 1366, (
                f"Desktop #btn-lang-toggle not fully visible: {d_lang_box}"
            )
            assert "EN | FR" in page.locator("#btn-lang-toggle").inner_text()

            # Speed up to 25x briefly to confirm clear movement & time progress without speech/JS errors
            page.click("#btn-speed-25")
            page.wait_for_timeout(1600)
            snap2 = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert snap2["tick"] > snap1["tick"], f"Simulation tick did not advance: {snap1['tick']} -> {snap2['tick']}"

            moved = any(
                (abs(a["x"] - b["x"]) > 0.05 or abs(a["z"] - b["z"]) > 0.05)
                for a, b in zip(snap1["citizensSample"], snap2["citizensSample"])
            )
            assert moved, "No citizen moved during simulation"

            # Open 3D Planet Atlas via G shortcut, capture matte globe, switch city to Nyota & back to Agora
            page.keyboard.press("g")
            page.wait_for_selector(".atlas:not([hidden])", timeout=5000)
            page.wait_for_timeout(700)
            atlas_text = page.locator(".atlas").inner_text()
            assert "atlas." not in atlas_text, f"Raw i18n key leaked in Atlas: {atlas_text[:200]}"
            page.screenshot(path="/tmp/agora-planet.png")
            page.click("#site-1")
            page.wait_for_timeout(200)
            page.click("#btn-enter-city")
            page.wait_for_timeout(350)
            assert page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().city") == "Nyota", "City did not switch to Nyota"
            page.click("#btn-atlas")
            page.wait_for_selector(".atlas:not([hidden])", timeout=5000)
            page.click("#site-0")
            page.wait_for_timeout(150)
            page.click("#btn-enter-city")
            page.wait_for_timeout(350)
            assert page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().city") == "Agora", "City did not switch back to Agora"

            # Click a real citizen projected on the 3D canvas
            clicked = False
            for idx in range(min(20, snap2["livingCount"])):
                pos = page.evaluate(f"() => window.__AGORA_DEBUG__.getCitizenScreenPos({idx})")
                if pos and 60 < pos["x"] < 1300 and 120 < pos["y"] < 680:
                    page.mouse.click(pos["x"], pos["y"])
                    page.wait_for_timeout(250)
                    sel = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().selectedEntity")
                    if sel and sel.get("kind") == "citizen":
                        clicked = True
                        break
            assert clicked, "Could not select a citizen by clicking on the 3D canvas"
            assert page.is_visible("#inspector-drawer"), "Inspector drawer did not open after citizen click"

            # Verify autonomous goal/strategy fields in citizen inspector (English default)
            inspector_text = page.locator("#inspector-drawer").inner_text()
            assert "life." not in inspector_text, f"Raw life.* key leaked in inspector: {inspector_text[:240]}"
            if "Current goal" in inspector_text:
                assert "Goal contribution" in inspector_text, "Strategy field missing alongside goal in inspector"

            # Test individualized Listen button (Listen / Écouter) fails gracefully without TTS voices
            page.click("#btn-speed-1")
            page.wait_for_timeout(120)
            listen_before = page.get_attribute("#btn-listen-resident", "aria-pressed")
            page.click("#btn-listen-resident")
            page.wait_for_timeout(250)
            listen_after = page.get_attribute("#btn-listen-resident", "aria-pressed")
            assert listen_before != listen_after, f"Listen button aria-pressed did not toggle: {listen_before} -> {listen_after}"
            page.click("#btn-listen-resident")
            page.wait_for_timeout(100)
            page.click("#btn-speed-25")

            # Verify live speech panel settings drawer & voice toggle
            assert page.is_visible("#live-speech-panel"), "Live speech panel not visible on desktop"
            page.click("#btn-voice-settings")
            page.wait_for_timeout(150)
            assert page.is_visible("#voice-channel") and page.is_visible("#voice-rate"), "Voice settings controls missing"
            page.click("#btn-voice-settings")
            page.wait_for_timeout(100)
            voice_before = page.get_attribute("#btn-voice-toggle", "aria-pressed")
            page.click("#btn-voice-toggle")
            page.wait_for_timeout(150)
            voice_after = page.get_attribute("#btn-voice-toggle", "aria-pressed")
            assert voice_before != voice_after, f"Voice toggle aria-pressed did not change: {voice_before} -> {voice_after}"
            page.click("#btn-voice-toggle")
            page.wait_for_timeout(80)

            # Test EN -> FR -> EN toggle preserves simulation state & translates visible HUD cleanly
            before_tick = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().tick")
            en_title = page.title()
            page.click("#btn-lang-toggle")
            page.wait_for_timeout(200)
            fr_title = page.title()
            fr_snap = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert fr_snap["lang"] == "fr", f"Expected FR after toggle, got {fr_snap['lang']}"
            assert fr_title != en_title, f"Title did not toggle: {en_title} == {fr_title}"
            assert fr_snap["tick"] >= before_tick, "Language toggle reset simulation tick"
            assert "Monde commun" in page.locator("#world-window").inner_text(), "Shared world link did not translate to FR"
            assert "life." not in page.locator(".top-rail").inner_text(), "Raw life.* key leaked in FR top rail"
            page.click("#btn-lang-toggle")
            page.wait_for_timeout(200)
            en_snap_back = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert en_snap_back["lang"] == "en", f"Expected EN after second toggle, got {en_snap_back['lang']}"
            assert en_snap_back["tick"] >= fr_snap["tick"], "Second language toggle reset simulation tick"
            assert "Shared world" in page.locator("#world-window").inner_text(), "Shared world link did not translate back to EN"

            # Test DARK <-> PAPER toggle
            page.click("#btn-theme-toggle")
            page.wait_for_timeout(150)
            theme_after = page.evaluate("() => document.documentElement.getAttribute('data-theme')")
            assert theme_after == "paper", f"Theme toggle failed: {theme_after}"

            # Test XSS probe in Direct Talk & Whisper
            xss_payload = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>'
            page.click("#inspector-tab-talk")
            page.fill("#direct-talk-input", xss_payload)
            page.click("#btn-send-talk")
            page.wait_for_timeout(200)
            xss_exec = page.evaluate("() => Boolean(window.__xss)")
            assert not xss_exec, "XSS payload executed in Direct Talk!"
            talk_html_text = page.locator("#inspector-drawer .chat-log").inner_text()
            assert "<img src=x" in talk_html_text, "XSS payload was not safely rendered as literal text"

            # Also test God-Tools: weather & monolith
            page.click("#btn-god-weather")
            page.click("#btn-weather-storm")
            page.wait_for_timeout(150)
            assert page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().weather") == "storm"

            page.click("#btn-god-monolith")
            page.click("#btn-confirm-monolith")
            page.wait_for_timeout(150)
            assert page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().monoliths") >= 1

            # Test analytical lens toggle (including new wealth lens)
            page.click("#btn-god-lens")
            page.click("#btn-lens-social")
            page.wait_for_timeout(150)
            assert page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().lensMode") == "social"
            page.click("#btn-lens-wealth")
            page.wait_for_timeout(150)
            assert page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().lensMode") == "wealth"
            page.click("#btn-lens-world")
            page.wait_for_timeout(120)

            # Test Citizens Directory (search XSS probe, sort, filter, row click) + F/Esc follow
            page.click("#btn-inspector-directory")
            page.wait_for_selector("#citizen-search-input", timeout=4000)
            page.fill("#citizen-search-input", '<img src=x onerror="window.__xss=1">')
            page.wait_for_timeout(150)
            assert not page.evaluate("() => Boolean(window.__xss)"), "XSS executed in Citizens Directory search!"
            assert "No residents match" in page.locator("#inspector-drawer").inner_text()
            page.fill("#citizen-search-input", "")
            page.select_option("#citizen-sort-select", "wealth")
            page.click("#dir-filter-founders")
            page.wait_for_timeout(120)
            page.click("#dir-filter-all")
            page.wait_for_timeout(120)
            first_row = page.locator("#inspector-drawer .directory-row").first
            assert first_row.is_visible(), "Expected citizen rows in Citizens Directory"
            first_row.click()
            page.wait_for_timeout(180)
            assert page.is_visible("#inspector-tab-mind"), "Clicking directory row did not open citizen profile"
            page.keyboard.press("f")
            page.wait_for_timeout(150)
            assert page.get_attribute("#btn-follow-cam", "aria-pressed") == "true", "F shortcut did not activate follow camera"
            page.keyboard.press("Escape")
            page.wait_for_timeout(150)
            assert page.get_attribute("#btn-follow-cam", "aria-pressed") == "false", "Esc shortcut did not release follow camera"

            # Open Hidden Architect Parameters modal, check Cognition, Immersion, Planetary (atlas) & Scenarios tabs
            page.click("#btn-world-params")
            page.wait_for_selector("#params-modal", timeout=5000)
            page.click("#params-tab-cognition")
            page.wait_for_timeout(120)
            assert page.is_visible("#param-slider-culturalPlasticity"), "culturalPlasticity slider missing"
            page.locator("#param-slider-cognitiveMultiplier").fill("2.1")
            page.locator("#param-slider-cognitiveMultiplier").dispatch_event("input")
            page.wait_for_timeout(120)
            assert page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().worldParams.cognitiveMultiplier") >= 2.0, "cognitiveMultiplier slider did not update simulation"
            page.screenshot(path="/tmp/agora-params.png")
            page.click("#params-tab-immersion")
            page.wait_for_timeout(120)
            for pkey in ["simulationVeil", "collectiveFocus", "ideaDiffusionRate", "curiosityDrive"]:
                assert page.is_visible(f"#param-slider-{pkey}"), f"{pkey} slider missing"
            page.click("#params-tab-atlas")
            page.wait_for_timeout(120)
            for pkey in ["learningRate", "experienceWeight", "exploration", "reflectionRate", "prototypeBudget", "tradeCapacity", "openScience", "birthRate", "migrationOpenness"]:
                assert page.is_visible(f"#param-slider-{pkey}"), f"{pkey} planetary slider missing"
            page.click("#params-tab-scenarios")
            page.wait_for_timeout(120)
            scen_text = page.locator("#params-modal").inner_text()
            assert "params.presets." not in scen_text and "params.shocks." not in scen_text, "Raw i18n key leaked in scenarios tab"
            assert page.is_visible("#btn-preset-renaissance_commons"), "renaissance_commons preset missing"
            assert page.is_visible("#btn-preset-fragmented_oligarchy"), "fragmented_oligarchy preset missing"
            assert page.is_visible("#btn-shock-solar_flare"), "solar_flare shock missing"
            assert page.is_visible("#btn-shock-fusion_breakthrough"), "fusion_breakthrough shock missing"
            page.click("#btn-shock-market_crash")
            page.wait_for_timeout(120)
            page.click("#btn-params-close")
            page.wait_for_timeout(150)

            # Open Real-World Topic Studio modal, enter XSS-probed prompt, screenshot & submit
            page.click("#btn-open-prompt")
            page.wait_for_selector("#prompt-modal", timeout=5000)
            custom_title = "Énergie locale <img src=x onerror='window.__xss=1'>"
            custom_prompt = "Comment déployer des micro-réseaux solaires propres et abordables dans chaque quartier ?"
            page.fill("#custom-prompt-title", custom_title)
            page.fill("#custom-prompt-input", custom_prompt)
            page.wait_for_timeout(120)
            page.screenshot(path="/tmp/agora-prompt.png")
            page.click("#btn-submit-prompt")
            page.wait_for_timeout(320)
            assert not page.evaluate("() => Boolean(window.__xss)"), "XSS payload executed in custom prompt!"
            assert page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().customInquiriesCount") >= 1, "Custom inquiry not created"

            # Open Chronicle & Tech Tree / Lab / Inquiries tabs to verify no errors
            if not page.is_visible("#chronicle-drawer"):
                page.click("#btn-toggle-chronicle")
            page.click("#chronicle-tab-tech")
            page.wait_for_timeout(150)
            page.click("#chronicle-tab-archive")
            page.wait_for_timeout(150)
            page.click("#chronicle-tab-lab")
            page.wait_for_timeout(200)
            page.screenshot(path="/tmp/agora-paper.png")

            page.click("#chronicle-tab-inquiries")
            page.wait_for_timeout(220)
            assert page.locator("#chronicle-drawer .inquiry-card").count() >= 1, "Expected >=1 inquiry card in Inquiries tab"
            assert page.locator("#chronicle-drawer .inquiry-card.custom").count() >= 1, "Expected custom inquiry card in Inquiries tab"
            inq_text = page.locator("#chronicle-drawer").inner_text()
            for raw_prefix in [
                "inquiries.items.",
                "inquiries.domains.",
                "inquiries.stances.",
                "inquiries.creationTypes.",
                "promptModal.",
                "sim.custom",
                "params.items.simulationVeil",
                "atlas.",
            ]:
                assert raw_prefix not in inq_text, f"Raw i18n key leaked in Inquiries tab: {raw_prefix}"
            tab_overflow = page.evaluate("() => { const tb = document.querySelector('#chronicle-drawer .tab-bar'); return tb ? tb.scrollWidth > tb.clientWidth + 2 : false; }")
            page.screenshot(path="/tmp/agora-inquiries.png")

            # Verify upward Parliament petition banner & ACCEPT action
            page.evaluate("() => window.__AGORA_DEBUG__.triggerTestPetition()")
            page.wait_for_selector("#petition-banner", timeout=4000)
            assert page.is_visible("#petition-banner"), "Petition banner did not appear"
            pet_text = page.locator("#petition-banner").inner_text()
            assert "params.items." not in pet_text and "params.shocks." not in pet_text, f"Raw i18n key leaked in petition banner: {pet_text}"
            page.click("#btn-petition-accept")
            page.wait_for_timeout(180)
            assert not page.is_visible("#petition-banner"), "Petition banner did not dismiss after ACCEPT"

            # Verify Research Lab (Energy Lab + CSV XSS/error hardening + Policy Lab worker run + sim pause/resume)
            page.click("#btn-research")
            page.wait_for_selector("#research-lab[open]", timeout=8000)
            page.wait_for_selector("#rl-energy-json", timeout=8000)
            lab_tick_open = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().tick")
            page.wait_for_timeout(450)
            assert page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().tick") == lab_tick_open, "Simulation did not pause while Research Lab is open"
            energy_text = page.locator("#rl-panel-energy").inner_text()
            assert "research." not in energy_text, f"Raw i18n key leaked in Energy Lab: {energy_text[:200]}"
            assert not page.evaluate("() => { const p = document.getElementById('rl-panel-energy'); return p ? p.scrollWidth > p.clientWidth + 2 : false; }"), "Energy Lab overflows horizontally"

            # CSV import XSS & malformed payload probe (valid dataset must remain intact)
            page.set_input_files("#rl-upload", {
                "name": "<img src=x onerror='window.__xss=1'>.csv",
                "mimeType": "text/csv",
                "buffer": b"date,demand_gwh,wind_gwh,solar_gwh\n<script>window.__xss=1</script>,1,2,3\n",
            })
            page.wait_for_selector(".rl-error:not(:empty)", timeout=4000)
            assert not page.evaluate("() => Boolean(window.__xss)"), "XSS payload executed via CSV import!"
            assert page.is_visible("#rl-energy-json"), "Valid Germany dataset lost after malformed CSV import"
            page.screenshot(path="/tmp/agora-lab-energy.png")

            # Policy Lab paired worker run (4 pairs x 160 ticks)
            page.click("#rl-tab-city")
            page.select_option("#rl-pairs", "4")
            page.select_option("#rl-ticks", "160")
            page.click("#rl-run")
            page.wait_for_selector("#rl-policy-json", timeout=30000)
            policy_text = page.locator("#rl-panel-city").inner_text()
            assert "research." not in policy_text, f"Raw i18n key leaked in Policy Lab: {policy_text[:200]}"
            page.screenshot(path="/tmp/agora-lab-policy.png")

            # Close Research Lab and verify simulation resumes advancing ticks
            page.click("#rl-close")
            page.wait_for_timeout(150)
            assert not page.is_visible("#research-lab"), "Research Lab did not close cleanly"
            page.wait_for_function("t => window.__AGORA_DEBUG__.getSnapshot().tick > t", arg=lab_tick_open, timeout=10000)

            snap_final = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            # Verify Personal World automatic persistence on reload (never restarts from tick 0)
            page.wait_for_timeout(2900)
            pre_reload = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert pre_reload["tick"] > 50, f"Expected advanced tick before reload, got {pre_reload['tick']}"
            page.reload(wait_until="domcontentloaded", timeout=20000)
            page.wait_for_function("() => !!window.__AGORA_DEBUG__", timeout=15000)
            page.wait_for_timeout(400)
            post_reload = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert post_reload["seed"] == pre_reload["seed"], (
                f"Personal World seed changed after reload: {pre_reload['seed']} -> {post_reload['seed']}"
            )
            assert post_reload["tick"] >= pre_reload["tick"] - 30, (
                f"Personal World tick rolled back too far after mid-flight 25x reload: {pre_reload['tick']} -> {post_reload['tick']}"
            )
            # Also verify exact tick persistence when paused
            page.click("#btn-pause")
            page.wait_for_timeout(600)
            paused_snap = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert paused_snap["paused"] is True
            page.reload(wait_until="domcontentloaded", timeout=20000)
            page.wait_for_function("() => !!window.__AGORA_DEBUG__", timeout=15000)
            page.wait_for_timeout(400)
            resumed_snap = page.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert resumed_snap["paused"] is True, "Paused state lost on reload"
            assert resumed_snap["seed"] == paused_snap["seed"], "Seed changed on paused reload"
            assert resumed_snap["tick"] == paused_snap["tick"], (
                f"Exact paused tick not preserved on reload: {paused_snap['tick']} -> {resumed_snap['tick']}"
            )
            ctx.close()

            # ---- Shared World (/?world=shared) observation-only verification ----
            sctx = browser.new_context(viewport={"width": 1366, "height": 768})
            spage = sctx.new_page()
            spage.on("pageerror", lambda e: errors.append(f"shared pageerror: {e}"))
            spage.on("console", lambda m: errors.append(f"shared console.error: {m.text}") if m.type == "error" else None)
            spage.on("response", lambda r: errors.append(f"shared http {r.status}: {r.url}") if r.status >= 400 else None)

            spage.goto(URL + "?world=shared", wait_until="domcontentloaded", timeout=20000)
            spage.wait_for_function("() => !!window.__AGORA_DEBUG__", timeout=60000)
            spage.wait_for_timeout(600)
            ssnap = spage.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert ssnap["clock"]["shared"] is True, f"Expected shared clock, got {ssnap['clock']}"
            assert ssnap["lang"] == "en", f"Expected EN default in Shared World, got {ssnap['lang']}"
            assert spage.evaluate("() => document.body.classList.contains('observing')"), "Missing body.observing class"
            for locked_sel in ["#btn-pause", "#btn-open-prompt", "#btn-world-params", "#btn-save-modal"]:
                assert not spage.locator(locked_sel).is_visible(), f"Mutation control {locked_sel} visible in Shared World"
            spage.keyboard.press("Space")
            spage.wait_for_timeout(150)
            assert not spage.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().paused"), "Space paused Shared World"
            # Verify Shared World citizens actively move and discussions/ticks advance in real time
            spage.wait_for_timeout(1600)
            ssnap_live = spage.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert ssnap_live["tick"] > ssnap["tick"], (
                f"Shared World tick frozen: {ssnap['tick']} -> {ssnap_live['tick']}"
            )
            shared_moved = any(
                (abs(a["x"] - b["x"]) > 0.05 or abs(a["z"] - b["z"]) > 0.05)
                for a, b in zip(ssnap["citizensSample"], ssnap_live["citizensSample"])
            )
            assert shared_moved, "No citizen moved in Shared World during 1.6s live window"
            # Verify Voice toggle works cleanly in Shared World
            sv_before = spage.get_attribute("#btn-voice-toggle", "aria-pressed")
            spage.click("#btn-voice-toggle")
            spage.wait_for_timeout(150)
            sv_after = spage.get_attribute("#btn-voice-toggle", "aria-pressed")
            assert sv_before != sv_after, "Shared World voice toggle did not change state"
            spage.click("#btn-voice-toggle")
            spage.wait_for_timeout(80)
            s_lang_box = spage.locator("#btn-lang-toggle").bounding_box()
            assert s_lang_box and s_lang_box["x"] >= 0 and s_lang_box["x"] + s_lang_box["width"] <= 1366, (
                f"Shared World #btn-lang-toggle not fully visible: {s_lang_box}"
            )
            assert "My world" in spage.locator("#world-window").inner_text()
            assert "Spectator" in spage.locator("#world-status").inner_text()
            spage.screenshot(path="/tmp/agora-shared.png")
            spage.click("#btn-lang-toggle")
            spage.wait_for_timeout(200)
            assert spage.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().lang") == "fr"
            assert "Mon monde" in spage.locator("#world-window").inner_text()
            assert "Observation" in spage.locator("#world-status").inner_text()
            spage.click("#btn-lang-toggle")
            spage.wait_for_timeout(150)
            assert spage.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().lang") == "en"
            # Verify Shared World resumes from cache on reload without resetting to tick 0
            spage.reload(wait_until="domcontentloaded", timeout=20000)
            spage.wait_for_function("() => !!window.__AGORA_DEBUG__", timeout=30000)
            spage.wait_for_timeout(300)
            ssnap2 = spage.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert ssnap2["clock"]["shared"] is True
            assert ssnap2["tick"] >= ssnap_live["tick"] - 4, (
                f"Shared World tick rolled back on reload: {ssnap_live['tick']} -> {ssnap2['tick']}"
            )
            sctx.close()

            # ---- Mobile 390x844 ----
            mctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            mpage = mctx.new_page()
            mpage.on("pageerror", lambda e: errors.append(f"mobile pageerror: {e}"))
            mpage.on("console", lambda m: errors.append(f"mobile console.error: {m.text}") if m.type == "error" else None)

            mpage.goto(URL, wait_until="domcontentloaded", timeout=20000)
            mpage.wait_for_function("() => !!window.__AGORA_DEBUG__", timeout=15000)
            mpage.wait_for_timeout(600)
            overflow_m = mpage.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 1")
            assert not overflow_m, "Mobile horizontal overflow detected at 390x844"
            msnap = mpage.evaluate("() => window.__AGORA_DEBUG__.getSnapshot()")
            assert msnap["lang"] == "en", f"Expected EN default on mobile, got {msnap['lang']}"
            m_lang_box = mpage.locator("#btn-lang-toggle").bounding_box()
            assert m_lang_box and m_lang_box["x"] >= 0 and m_lang_box["x"] + m_lang_box["width"] <= 390, (
                f"Mobile #btn-lang-toggle not visible without scrolling at 390px: {m_lang_box}"
            )
            mpage.screenshot(path="/tmp/agora-mobile.png")
            mpage.click("#btn-lang-toggle")
            mpage.wait_for_timeout(200)
            assert mpage.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().lang") == "fr"
            assert not mpage.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 1"), "Mobile overflow after switching to FR"
            mpage.click("#btn-lang-toggle")
            mpage.wait_for_timeout(150)
            assert mpage.evaluate("() => window.__AGORA_DEBUG__.getSnapshot().lang") == "en"
            mctx.close()
            browser.close()

        if errors:
            raise RuntimeError("Browser errors detected:\n" + "\n".join(errors))

        print("Playwright verification PASSED (desktop 1366x768 + shared world + mobile 390x844).")
        print(json.dumps({
            "tickAdvanced": f"{snap1['tick']} -> {snap2['tick']}",
            "personalReloadPersisted": f"{pre_reload['tick']} -> {post_reload['tick']} (seed={post_reload['seed']})",
            "sharedReloadPersisted": f"{ssnap['tick']} -> {ssnap2['tick']}",
            "livingCount": snap2["livingCount"],
            "globalPopulation": snap2["globalPopulation"],
            "citizensMoved": moved,
            "canvasCitizenSelected": clicked,
            "citySwitchVerified": "Agora -> Nyota -> Agora",
            "langDefault": snap1["lang"],
            "langTitleSwitch": f"{en_title} -> {fr_title}",
            "desktopLangBtnBox": d_lang_box,
            "mobileLangBtnBox": m_lang_box,
            "sharedWorldVerified": True,
            "themeToggle": theme_after,
            "xssSafe": not xss_exec,
            "inquiriesTotal": snap_final.get("inquiriesTotal"),
            "inquiriesSolved": snap_final.get("inquiriesSolved"),
            "creationsCount": snap_final.get("creationsCount"),
            "meanEvolution": snap_final.get("meanEvolution"),
            "nocturnalActiveCount": snap_final.get("nocturnalActiveCount"),
            "tabBarOverflow": tab_overflow,
        }, indent=2))
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()

if __name__ == "__main__":
    main()
