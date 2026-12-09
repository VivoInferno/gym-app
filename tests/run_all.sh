#!/bin/bash
# Full suite: unit tests + e2e on Chromium and WebKit (iPhone 15) + update flow. Serves the repo on 127.0.0.1:8123.
cd "$(dirname "$0")/.."
export PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1
WK="LD_LIBRARY_PATH=/workspace/tools/wkdeps/root/usr/lib/x86_64-linux-gnu"
fail=0
python3 -m http.server 8123 --bind 127.0.0.1 >/tmp/gym-http-suite.log 2>&1 & SRV=$!
sleep 1
node tests/unit.test.js > /tmp/gym-t-unit.log 2>&1 && echo "unit: $(tail -1 /tmp/gym-t-unit.log)" || { echo "unit: FAIL"; fail=1; }
for eng in chromium webkit; do
  if [ $eng = webkit ]; then env $WK timeout 300 python3 -u tests/v12_e2e.py http://127.0.0.1:8123/ webkit > /tmp/gym-t-e2e-$eng.log 2>&1; else timeout 300 python3 -u tests/v12_e2e.py http://127.0.0.1:8123/ chromium > /tmp/gym-t-e2e-$eng.log 2>&1; fi
  p=$(grep -c '^PASS' /tmp/gym-t-e2e-$eng.log); f=$(grep -c '^FAIL' /tmp/gym-t-e2e-$eng.log); tb=$(grep -c Traceback /tmp/gym-t-e2e-$eng.log)
  echo "$eng e2e: $p pass, $f fail$([ $tb -gt 0 ] && echo ', CRASH')"; [ $f -gt 0 -o $tb -gt 0 ] && fail=1
done
env $WK timeout 300 python3 tests/update_flow.py chromium webkit 2>&1 | grep -E 'PASS|FAIL|Error' ; [ ${PIPESTATUS[0]} -ne 0 ] && fail=1
kill $SRV 2>/dev/null
exit $fail
