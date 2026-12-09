"""v1.2 end-to-end flow on one engine. Usage: python3 tests/v12_e2e.py <url> <chromium|webkit>  (webkit uses the iPhone 15 profile)."""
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
async def txt(page, sel): return (await page.inner_text(sel)).strip().replace('\u00a0', ' ')
async def names(page): return [await t.locator('.exn').inner_text() for t in await page.locator('.list .ex').all()]
async def rowtexts(page, sel):
    return [x.replace('\u00a0', ' ') for x in await page.locator(sel).all_inner_texts()]

OLD_V11 = {"schema": 1, "appVersion": "v1.1", "baselines": {"A:bench-press": {"w": 145, "r": 5}}, "sessions": [
  {"id": "old1", "date": "2026-12-04", "ts": 1, "schedule": "A", "day": "Torso", "entries": {"bench-press": [{"w": 215, "r": 6, "done": True}, {"w": 205, "r": 5, "done": True}]}},
  {"id": "old2", "date": "2026-12-05", "ts": 2, "schedule": "B", "day": "Legs", "entries": {"romanian-deadlift": [{"w": 165, "r": 10, "done": True}]}}]}

async def main():
    async with async_playwright() as p:
        b = await (p.webkit if ENGINE == 'webkit' else p.chromium).launch()
        ctx = await b.new_context(**(dict(p.devices['iPhone 15']) if ENGINE == 'webkit' else {'viewport': {'width': 390, 'height': 844}}), accept_downloads=True)
        page = await ctx.new_page(); errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await page.goto(URL); await page.wait_for_selector('.tile.big')
        await page.evaluate("localStorage.removeItem('gym-app-state-v1')"); await page.reload(); await page.wait_for_selector('.tile.big')
        check('version on window.__app matches repo', (await page.evaluate('__app.version')) == EXPECT_V)
        check('version shown on screen', (await txt(page, '#version')) == EXPECT_V)
        tiles = [await t.locator('.tt').inner_text() for t in await page.locator('.tile.big').all()]
        check('home keeps Schedule A / B tiles', tiles == ['Strength', 'Hypertrophy'], tiles)
        await shot(page, '12-home')
        await page.click('.tile.sch-A'); await page.wait_for_selector('.tile.day')
        days = [await t.locator('.tt').inner_text() for t in await page.locator('.tile.day').all()]
        check('A -> Chest & Tris / Legs / Back & Bis', days == ['Chest & Tris', 'Legs', 'Back & Bis'], days)
        await shot(page, '12-days')
        await page.click('.tile.day:has-text("Chest & Tris")'); await page.wait_for_selector('.ex')
        n = await names(page)
        check("Chest & Tris = Colby's 9 in his order", n == ['Bench', 'Dumbbell Press', 'Incline Dumbbell Press', 'Flies', 'Cable Flies', 'Pull Downs (triceps)', 'Triangle Pull Downs', 'Triangle Pull Downs (2)', 'Assisted Dips'], n)
        bench = [t for t in await rowtexts(page, '.ex') if t.startswith('Bench\n')][0]
        check('list PR line from notes: 1 x 10 @ 145 lb & 1 x 8 @ 145 lb & 1 x 10 @ 135 lb', '1 x 10 @ 145 lb & 1 x 8 @ 145 lb & 1 x 10 @ 135 lb' in bench, bench)
        check('old hidden exercise not listed', 'Cable overhead triceps extension' not in n)
        await shot(page, '12-day-chest-tris')
        # exercise screen
        await page.click('.ex[data-ex="bench-press"]'); await page.wait_for_selector('#prLine')
        check('exercise PR line', (await txt(page, '#prLine')) == '1 x 10 @ 145 lb & 1 x 8 @ 145 lb & 1 x 10 @ 135 lb', await txt(page, '#prLine'))
        check('PR labelled from notes', 'From notes' in await txt(page, '#prWhere'))
        check('verbatim notes reference', (await txt(page, '#notesRef')).endswith('145x1 145x8 135x10'), await txt(page, '#notesRef'))
        check('3 set rows', await page.locator('.set').count() == 3)
        vals = [await page.input_value(f'.set >> nth={i} >> .w') + 'x' + await page.input_value(f'.set >> nth={i} >> .r') for i in range(3)]
        check('rows prefilled from notes', vals == ['145x10', '145x8', '135x10'], vals)
        check('no done sets yet', await page.locator('.set.done').count() == 0)
        check('no suggestion banner', await page.locator('#suggest').count() == 0 and await page.locator('#nexttime').count() == 0)
        await shot(page, '12-exercise-bench')
        small = await page.evaluate("""[...document.querySelectorAll('.check, .sc button, nav#tabs a')].filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length""")
        check('all tap targets >= 44px', small == 0, small)
        check('no horizontal overflow', (await page.evaluate('document.scrollingElement.scrollWidth - window.innerWidth')) <= 0)
        # log
        await page.click('.set >> nth=0 >> [data-a="w+"]'); check('weight stepper +5', await page.input_value('.set >> nth=0 >> .w') == '150')
        await page.click('text=Log all sets as shown'); await page.wait_for_selector('.set.done')
        check('3 sets done', await page.locator('.set.done').count() == 3)
        check('new PR banner', await page.locator('#newpr').count() == 1)
        check('PR updated to logged session', (await txt(page, '#prLine')) == '1 x 10 @ 150 lb & 1 x 8 @ 145 lb & 1 x 10 @ 135 lb', await txt(page, '#prLine'))
        await page.reload(); await page.wait_for_selector('.set')
        check('persisted after reload', await page.locator('.set.done').count() == 3)
        check('stored under fixed key', await page.evaluate("JSON.parse(localStorage.getItem('gym-app-state-v1')).sessions.length") == 1)
        await page.click('text=+ Add set'); check('add set', await page.locator('.set').count() == 4)
        await page.click('text=− Remove last set'); check('remove set', await page.locator('.set').count() == 3)
        # B is separate
        await page.goto(URL + '#/e/B/chest-tris/bench-press'); await page.wait_for_selector('#prLine')
        check('B PR separate (notes)', (await txt(page, '#prLine')) == '1 x 10 @ 145 lb & 1 x 8 @ 145 lb & 1 x 10 @ 135 lb' and 'From notes' in await txt(page, '#prWhere'), await txt(page, '#prLine'))
        check('B has 3 rows, none done', await page.locator('.set').count() == 3 and await page.locator('.set.done').count() == 0)
        # legs: plates + WU
        await page.goto(URL + '#/d/A/legs'); await page.wait_for_selector('.ex')
        n = await names(page)
        check("Legs = Colby's 7 in his order", n == ['Squat', 'Leg Press', 'Hip Thrusters', 'Hamstring Curls', 'Quad Extensions', 'Calves', 'Body Weight Calves'], n)
        await page.click('.ex[data-ex="back-squat"]'); await page.wait_for_selector('#prLine')
        check('Squat PR excludes warm-up', (await txt(page, '#prLine')) == '1 x 10 @ 225 lb & 2 x 10 @ 205 lb', await txt(page, '#prLine'))
        await page.goto(URL + '#/e/A/legs/leg-press'); await page.wait_for_selector('#prLine')
        check('Leg Press plates PR', (await txt(page, '#prLine')) == '1 x 10 @ 4 plates & 1 x 10 @ 3 plates & 1 x 10 @ 2 plates & 1 x 10 @ 1 plate', await txt(page, '#prLine'))
        check('Leg Press shows 4 parsed rows', await page.locator('.set').count() == 4)
        # back & bis: chin-ups bodyweight, no-PR exercise
        await page.goto(URL + '#/d/A/back-bis'); await page.wait_for_selector('.ex')
        n = await names(page)
        check("Back & Bis = Colby's 13 in his order", n[0] == 'Hammer DB Curls' and n[-1] == 'Back Negatives' and len(n) == 13, n)
        rows = await rowtexts(page, '.ex')
        check('Back Negatives shows No PR yet', 'No PR yet' in [r for r in rows if r.startswith('Back Negatives')][0])
        await page.click('.ex[data-ex="chin-ups"]'); await page.wait_for_selector('#prLine')
        check('Chin Ups bodyweight PR', (await txt(page, '#prLine')) == '1 x 13 BW & 1 x 11 BW & 1 x 6.5 BW', await txt(page, '#prLine'))
        # hidden + custom
        await page.goto(URL + '#/d/A/legs'); await page.wait_for_selector('.ex')
        await page.click('text=Show hidden exercises'); await page.wait_for_selector('.hrow')
        check('hidden old exercises listed under hidden', await page.locator('.hrow').count() == 2)
        hid_name = (await page.locator('.hrow .exn').first.inner_text())
        await page.click('.hrow >> nth=0 >> text=Unhide'); await page.wait_for_timeout(200)
        check('unhide works', hid_name in await names(page), hid_name)
        await page.fill('#newExName', 'Sissy Squat'); await page.click('text=+ Add to Legs'); await page.wait_for_timeout(200)
        check('custom exercise added', 'Sissy Squat' in await names(page))
        await page.click('.ex:has-text("Sissy Squat")'); await page.wait_for_selector('#prLine')
        check('custom exercise: No PR yet, 3 blank rows', (await txt(page, '#prLine')) == 'No PR yet' and await page.locator('.set').count() == 3 and await page.input_value('.set >> nth=0 >> .w') == '')
        await page.click('[data-a="hide"]'); await page.wait_for_timeout(100)
        check('hide exercise from its screen', await page.evaluate("__app.state.days.legs.find(e => e.name === 'Sissy Squat').hidden") is True)
        # migration from v1.1 data
        await page.evaluate("(d) => localStorage.setItem('gym-app-state-v1', JSON.stringify(d))", OLD_V11)
        await page.goto(URL + '#/e/A/chest-tris/bench-press'); await page.reload(); await page.wait_for_selector('#prLine')
        check('v1.1 log kept and mapped to Bench', (await txt(page, '#prLine')) == '1 x 6 @ 215 lb & 1 x 5 @ 205 lb', await txt(page, '#prLine'))
        check('v1.1 sessions kept (2)', await page.evaluate('__app.state.sessions.length') == 2)
        await page.goto(URL + '#/d/B/legs'); await page.wait_for_selector('.ex')
        if not await page.locator('.hrow').count(): await page.click('text=Show hidden exercises')
        await page.wait_for_selector('.hrow')
        hr = await rowtexts(page, '.hrow')
        check('hidden Romanian deadlift keeps its log as PR', any('Romanian deadlift' in r and '1 x 10 @ 165 lb' in r for r in hr), hr)
        # progress
        await page.click('nav#tabs a[data-tab="progress"]'); await page.wait_for_selector('.prow')
        check('progress rows exist', await page.locator('.prow').count() > 20)
        await shot(page, '12-progress')
        await page.click('.prow[data-ex="bench-press"][data-s="A"]'); await page.wait_for_selector('#chart')
        check('chart draws points incl. notes baseline', await page.locator('#chart .dot').count() >= 2, await page.locator('#chart .dot').count())
        await shot(page, '12-chart')
        # history delete
        await page.click('nav#tabs a[data-tab="history"]'); await page.wait_for_selector('.hist')
        n0 = await page.locator('.hist').count(); await page.click('.hist >> nth=0 >> text=Delete'); await page.wait_for_timeout(200)
        check('history delete', await page.locator('.hist').count() == n0 - 1)
        # export
        await page.click('nav#tabs a[data-tab="settings"]'); await page.wait_for_selector('#settingsVersion')
        check('version in settings', (await txt(page, '#settingsVersion')) == EXPECT_V)
        before = await page.evaluate('__app.state.sessions.length')
        async with page.expect_download() as dl: await page.click('#exportBtn')
        d = await dl.value; data = json.load(open(await d.path()))
        check('export has sessions + appVersion', len(data['sessions']) == before and data['appVersion'] == EXPECT_V)
        # offline
        await page.goto(URL); await page.wait_for_function('navigator.serviceWorker.controller !== null', timeout=15000)
        online_errors = list(errors)
        await ctx.set_offline(True); await page.reload(); await page.wait_for_selector('.tile.big', timeout=10000)
        check('offline reload works', True)
        await ctx.set_offline(False)
        check('no console/page errors (while online)', not online_errors, online_errors[:3])
        await b.close()
asyncio.run(main()); print(f'\n{ENGINE}: {"ALL PASS" if not fails else str(fails) + " FAILED"}'); sys.exit(1 if fails else 0)
