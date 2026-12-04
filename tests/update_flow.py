"""Simulates a deploy while the app is open: vN running -> server gets vN+1 -> app returns to foreground -> auto reload, data kept, offline still loads.
Usage: python3 tests/update_flow.py [chromium] [webkit]"""
import asyncio, os, re, shutil, subprocess, sys, time
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); TMP = '/tmp/gym-upd'; PORT = 8124
cur = re.search(r"APP_VERSION = 'v(\d+)\.(\d+)'", open(os.path.join(ROOT, 'app.js')).read()); NEXT = f'{cur.group(1)}.{int(cur.group(2)) + 50}'
def setv(n):
    for f, pat, rep in [('sw.js', r"CACHE = 'gym-v[\d-]+'", f"CACHE = 'gym-v{n.replace('.', '-')}'"), ('app.js', r"APP_VERSION = 'v[\d.]+'", f"APP_VERSION = 'v{n}'")]:
        p = os.path.join(TMP, f); s = open(p).read(); open(p, 'w').write(re.sub(pat, rep, s))
async def run(engine):
    shutil.rmtree(TMP, ignore_errors=True); shutil.copytree(ROOT, TMP, ignore=shutil.ignore_patterns('.git', 'screens', 'tests'))
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=TMP, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
    ok = True
    try:
        async with async_playwright() as p:
            b = await (p.webkit if engine == 'webkit' else p.chromium).launch()
            ctx = await b.new_context(**(dict(p.devices['iPhone 15']) if engine == 'webkit' else {'viewport': {'width': 390, 'height': 844}}))
            page = await ctx.new_page(); errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
            await page.goto(f'http://127.0.0.1:{PORT}/'); await page.wait_for_selector('.tile.big')
            await page.wait_for_function('navigator.serviceWorker.controller !== null', timeout=10000)
            await page.evaluate("(() => { const L = __app.logic, S = __app.state, d = L.today(), s = L.ensureSession(S, 'A', 'Legs', d, Date.now()); s.entries['back-squat'] = [{ w: 215, r: 5, done: true }]; __app.save(); })()")
            await page.reload(); await page.wait_for_selector('.tile.big')
            before = await page.evaluate('__app.version'); label = await page.inner_text('#version')
            setv(NEXT)  # "deploy"
            async with page.expect_navigation(timeout=15000):
                await page.evaluate("Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'visible'}); document.dispatchEvent(new Event('visibilitychange'));")
            await page.wait_for_selector('.tile.big')
            after = await page.evaluate('__app.version'); label2 = await page.inner_text('#version')
            kept = await page.evaluate("__app.state.sessions.length == 1 && __app.state.sessions[0].entries['back-squat'][0].w == 215")
            await page.wait_for_timeout(2000); stable = await page.evaluate('__app.version')
            await ctx.set_offline(True); await page.reload(); await page.wait_for_selector('.tile.big', timeout=8000)
            off = await page.evaluate('__app.version'); await ctx.set_offline(False)
            ok = after == 'v' + NEXT and label2 == after and kept and stable == after and off == after and not errors
            print(f'{"PASS" if ok else "FAIL"} {engine}: {before} (label {label}) -> {after} (label {label2}); data kept={kept}; stable={stable}; offline reload={off}; errors={errors or "none"}')
            await b.close()
    finally: srv.terminate()
    return ok
res = [asyncio.run(run(e)) for e in (sys.argv[1:] or ['chromium', 'webkit'])]; sys.exit(0 if all(res) else 1)
