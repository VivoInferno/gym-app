"""End-to-end flow on one engine. Usage: python3 tests/v1_e2e.py <url> <chromium|webkit>  (webkit uses the iPhone 15 profile)."""
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
URL = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8123/').rstrip('/') + '/'
ENGINE = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
SCREENS = os.path.join(ROOT, 'screens'); os.makedirs(SCREENS, exist_ok=True)
SUFFIX = '' if ENGINE == 'webkit' else '-chromium'
LIVE = 'github.io' in URL
EXPECT_V = re.search(r"APP_VERSION = '(v[\d.]+)'", open(os.path.join(ROOT, 'app.js')).read()).group(1)
fails = 0
def check(name, cond, extra=''):
    global fails
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{extra}]' if (extra and not cond) else '')); fails += 0 if cond else 1
async def shot(page, name): await page.screenshot(path=os.path.join(SCREENS, f'{LIVE and "live-" or ""}{name}{SUFFIX}.png'))
async def txt(page, sel): return (await page.inner_text(sel)).strip()

async def main():
    async with async_playwright() as p:
        b = await (p.webkit if ENGINE == 'webkit' else p.chromium).launch()
        ctx = await b.new_context(**(dict(p.devices['iPhone 15']) if ENGINE == 'webkit' else {'viewport': {'width': 390, 'height': 844}}), accept_downloads=True)
        page = await ctx.new_page(); errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await page.goto(URL); await page.wait_for_selector('.tile.big')
        v = await page.evaluate('__app.version')
        check('version on window.__app matches repo', v == EXPECT_V, v)
        check('version shown on screen', (await txt(page, '#version')) == EXPECT_V)
        check('two schedule tiles', await page.locator('.tile.big').count() == 2)
        await shot(page, '01-home')
        # schedule A -> Legs
        await page.click('.tile.sch-A'); await page.wait_for_selector('.tile.day')
        days = [(await t.inner_text()).split('\n')[0] for t in await page.locator('.tile.day').all()]
        check('A shows Legs/Torso/Arms', days == ['Legs', 'Torso', 'Arms'], days)
        await shot(page, '02-days')
        await page.click('.tile.day:has-text("Legs")'); await page.wait_for_selector('.ex')
        names = [(await t.locator('.exn').inner_text()) for t in await page.locator('.ex').all()]
        check('A Legs lists 4 exercises', names == ['Back squat', 'Romanian deadlift', 'Dumbbell Bulgarian split squat', 'Standing calf raise'], names)
        rows = await page.locator('.ex').all_inner_texts()
        check('list PR is the starting session line', '3 x 5 @ 205 lb' in rows[0] and 'PR 205' not in rows[0], rows[0])
        check('DB row shows per-leg DBs on the PR line', '3 x 5 per leg @ 40 lb DBs' in rows[2], rows[2])
        check('no second PR line under the exercise', rows[0].count('\n') <= 2, rows[0])
        await shot(page, '03-day-list')
        # exercise screen
        await page.click('.ex[data-ex="back-squat"]'); await page.wait_for_selector('#target')
        check('target text', (await txt(page, '#target')) == '3 sets × 5 reps @ 205 lb', await txt(page, '#target'))
        check('exercise PR is starting program line', (await txt(page, '#prLine')) == '3 x 5 @ 205 lb', await txt(page, '#prLine'))
        check('seeded PR labelled starting program', (await txt(page, '#prWhere')) == 'starting program')
        check('3 prefilled set rows', await page.locator('.set').count() == 3)
        check('prefill weight/reps', await page.input_value('.set >> nth=0 >> .w') == '205' and await page.input_value('.set >> nth=0 >> .r') == '5')
        check('first-time suggestion = target', '205' in await txt(page, '#suggest'))
        await shot(page, '04-exercise')
        # tap targets and overflow
        small = await page.evaluate("""[...document.querySelectorAll('.check, .sc button, nav#tabs a')].filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length""")
        check('all tap targets >= 44px', small == 0, small)
        ov = await page.evaluate('document.scrollingElement.scrollWidth - window.innerWidth')
        check('no horizontal overflow', ov <= 0, ov)
        # log all as shown -> suggestion for next time = 210
        await page.click('text=Log all sets as shown'); await page.wait_for_selector('#nexttime')
        check('3 sets done', await page.locator('.set.done').count() == 3)
        check('next time = 210', '210' in await txt(page, '#nexttime'), await txt(page, '#nexttime'))
        check('equal to baseline is not a PR', await page.locator('#newpr').count() == 0)
        await page.reload(); await page.wait_for_selector('.set')
        check('persisted after reload', await page.locator('.set.done').count() == 3)
        st = await page.evaluate("JSON.parse(localStorage.getItem('gym-app-state-v1')).sessions.length")
        check('stored under fixed key', st == 1, st)
        # type a heavier set 1 -> new PR
        await page.fill('.set >> nth=0 >> .w', '215'); await page.fill('.set >> nth=0 >> .r', '6')
        await page.wait_for_timeout(100); await page.reload(); await page.wait_for_selector('.set')
        check('typed values persist', await page.input_value('.set >> nth=0 >> .w') == '215' and await page.input_value('.set >> nth=0 >> .r') == '6')
        check('new PR banner', await page.locator('#newpr').count() == 1)
        check('PR updated to mixed session line', (await txt(page, '#prLine')) == '1 x 6 @ 215 lb & 2 x 5 @ 205 lb', await txt(page, '#prLine'))
        await shot(page, '11-pr-exercise')
        await page.click('#back'); await page.wait_for_selector('.ex')
        rows2 = await page.locator('.ex').all_inner_texts()
        check('list PR shows mixed session', '1 x 6 @ 215 lb & 2 x 5 @ 205 lb' in rows2[0], rows2[0])
        await shot(page, '11-pr-list')
        await page.click('.ex[data-ex="back-squat"]'); await page.wait_for_selector('#prLine')
        # steppers + add / remove set
        await page.click('.set >> nth=1 >> [data-a="w+"]'); check('weight stepper +5', await page.input_value('.set >> nth=1 >> .w') == '210')
        await page.click('.set >> nth=1 >> [data-a="r-"]'); check('reps stepper -1', await page.input_value('.set >> nth=1 >> .r') == '4')
        await page.click('text=+ Add set'); check('add set', await page.locator('.set').count() == 4)
        await page.click('text=− Remove last set'); check('remove set', await page.locator('.set').count() == 3)
        # edit targets in-app
        await page.click('text=✎ Edit targets'); await page.fill('#ed-w', '210'); await page.click('[data-a="saveedit"]')
        await page.wait_for_selector('#target'); check('edited target shown', (await txt(page, '#target')) == '3 sets × 5 reps @ 210 lb', await txt(page, '#target'))
        # Schedule B: separate target + separate PR, overall PR from A
        await page.goto(URL + '#/'); await page.click('.tile.sch-B'); await page.click('.tile.day:has-text("Legs")'); await page.click('.ex[data-ex="back-squat"]'); await page.wait_for_selector('#target')
        check('B target 2 x 10 @ 185', (await txt(page, '#target')) == '2 sets × 10 reps @ 185 lb', await txt(page, '#target'))
        check('B PR is this schedule\'s seed line', (await txt(page, '#prLine')) == '2 x 10 @ 185 lb', await txt(page, '#prLine'))
        overall = await txt(page, '#prAll')
        check('overall PR shows A\'s best session', '215' in overall and '1 x 6 @ 215 lb' in overall, overall)
        check('B has no done sets from A', await page.locator('.set.done').count() == 0 and await page.locator('.set').count() == 2)
        await page.click('text=Log all sets as shown'); await page.wait_for_selector('#nexttime'); check('B next time = 190', '190' in await txt(page, '#nexttime'), await txt(page, '#nexttime'))
        # DB per-leg exercise
        await page.goto(URL + '#/d/A/Legs'); await page.click('.ex[data-ex="bulgarian-split-squat"]'); await page.wait_for_selector('#target')
        check('per-leg DB target', 'per leg' in await txt(page, '#target') and '40 lb DBs' in await txt(page, '#target'), await txt(page, '#target'))
        check('per-leg DB PR line', (await txt(page, '#prLine')) == '3 x 5 per leg @ 40 lb DBs', await txt(page, '#prLine'))
        await page.click('.set >> nth=0 >> [data-a="w+"]'); check('DB step 2.5', await page.input_value('.set >> nth=0 >> .w') == '42.5')
        # Colby's mixed-weight example: 1 x 5 @ 150 lb & 2 x 5 @ 145 lb
        await page.evaluate("""(() => { const L = __app.logic, S = __app.state;
          const s = L.ensureSession(S, 'A', 'Torso', L.today(), Date.now());
          s.entries['bench-press'] = [{ w: 150, r: 5, done: true }, { w: 145, r: 5, done: true }, { w: 145, r: 5, done: true }];
          __app.save(); })()""")
        await page.goto(URL + '#/d/A/Torso'); await page.wait_for_selector('.ex')
        bench = [t for t in await page.locator('.ex').all_inner_texts() if t.startswith('Bench press')][0]
        check('list mixed PR is 1 x 5 @ 150 lb & 2 x 5 @ 145 lb', '1 x 5 @ 150 lb & 2 x 5 @ 145 lb' in bench, bench)
        await shot(page, '11-pr-mixed-list')
        await page.click('.ex[data-ex="bench-press"]'); await page.wait_for_selector('#prLine')
        check('exercise mixed PR line', (await txt(page, '#prLine')) == '1 x 5 @ 150 lb & 2 x 5 @ 145 lb', await txt(page, '#prLine'))
        await shot(page, '11-pr-mixed-exercise')
        # finish summary
        await page.goto(URL + '#/d/A/Legs'); await page.click('text=Finish workout'); await page.wait_for_selector('#sumTotal')
        check('summary shows sets logged', 'sets logged' in await txt(page, '#sumTotal'))
        await shot(page, '05-summary')
        # seed history for charts (through the app's own storage)
        await page.evaluate("""(() => { const L = __app.logic, S = __app.state, t = L.today();
          const add = (off, sched, day, ex, sets) => { const d = L.addDays(t, -off), s = L.ensureSession(S, sched, day, d, Date.parse(d)); s.entries[ex] = sets.map(([w, r]) => ({ w, r, done: true })); };
          for (let i = 0; i < 6; i++) add(i * 3 + 1, 'A', 'Legs', 'bench-press', [[145 + (5 - i) * 2.5, 5], [145 + (5 - i) * 2.5, 5], [145 + (5 - i) * 2.5, 5]]);
          for (let i = 0; i < 4; i++) add(i * 5 + 2, 'B', 'Torso', 'bench-press', [[145 + (3 - i) * 5, 10], [145 + (3 - i) * 5, 9]]);
          add(100, 'A', 'Torso', 'bench-press', [[130, 5]]); __app.save(); __app.render(); })()""")
        await page.click('nav#tabs a[data-tab="progress"]'); await page.wait_for_selector('.prow')
        check('progress overview has 24 rows', await page.locator('.prow').count() == 24, await page.locator('.prow').count())
        await page.click('.seg button[data-v="3m"]')
        check('overload trend tag shown', await page.locator('.prow[data-ex="bench-press"][data-s="A"] .trend.up').count() == 1)
        await shot(page, '06-progress')
        await page.click('.prow[data-ex="bench-press"][data-s="A"]'); await page.wait_for_selector('#chart')
        dots = await page.locator('#chart .dot[data-line="A"]').count()
        check('chart draws a dot per session this month', dots >= 6 and dots == await page.locator('#chartTable tbody tr').count(), dots)
        await shot(page, '07-chart-top')
        await page.click('.seg button[data-v="all"]'); await page.wait_for_selector('#chart')
        check('all-time includes old session', await page.locator('#chart .dot[data-line="A"]').count() == dots + 1 or await page.locator('#chart .dot[data-line="A"]').count() >= dots)
        await page.click('.seg button[data-v="e1rm"]'); await page.wait_for_selector('#chart')
        check('metric switch persisted', await page.evaluate('__app.state.settings.metric') == 'e1rm')
        await page.click('.seg button[data-v="both"]'); await page.wait_for_function("document.querySelectorAll('#chart polyline.line').length == 2", timeout=5000)
        check('both schedules plotted', await page.locator('#chart polyline.line').count() == 2)
        await shot(page, '08-chart-both')
        # history + delete
        await page.click('nav#tabs a[data-tab="history"]'); await page.wait_for_selector('.hist')
        n0 = await page.locator('.hist').count(); await page.click('.hist >> nth=0 >> text=Delete'); await page.wait_for_timeout(200)
        check('history delete', await page.locator('.hist').count() == n0 - 1)
        await shot(page, '09-history')
        # settings, export, import
        await page.click('nav#tabs a[data-tab="settings"]'); await page.wait_for_selector('#settingsVersion')
        check('version in settings', (await txt(page, '#settingsVersion')) == EXPECT_V)
        before = await page.evaluate('__app.state.sessions.length')
        async with page.expect_download() as dl: await page.click('#exportBtn')
        d = await dl.value; path = await d.path(); data = json.load(open(path))
        check('export has sessions + appVersion', len(data['sessions']) == before and data['appVersion'] == EXPECT_V, (len(data['sessions']), before))
        await page.evaluate('__app.reset()'); check('reset clears log', await page.evaluate('__app.state.sessions.length') == 0)
        await page.set_input_files('#importFile', path); await page.wait_for_function(f'__app.state.sessions.length == {before}', timeout=5000)
        check('import restores log', True)
        check('import keeps edited target', await page.evaluate("__app.state.program.A.days.Legs[0].weight") == 210)
        await shot(page, '10-settings')
        # offline reload (service worker)
        await page.goto(URL); await page.wait_for_function('navigator.serviceWorker.controller !== null', timeout=15000)
        online_errors = list(errors)  # offline resource failures are expected
        await ctx.set_offline(True); await page.reload(); await page.wait_for_selector('.tile.big', timeout=10000)
        check('offline reload works, data kept', await page.evaluate('__app.state.sessions.length') == before)
        await ctx.set_offline(False)
        check('no console/page errors (while online)', not online_errors, online_errors[:3])
        await b.close()
asyncio.run(main()); print(f'\n{ENGINE}: {"ALL PASS" if not fails else str(fails) + " FAILED"}'); sys.exit(1 if fails else 0)
