#!/bin/bash
# usage: run.sh script.mjs [sheet width] [frames...]
npx iwsdk browser reload >/dev/null 2>&1; sleep 2
npx iwsdk browser run tests/$1 --timeout 110000 2>/dev/null | python -c "
import json,sys
d=json.load(sys.stdin)
if d['ok']:
  r=d['data']['result']
  for x in (r if isinstance(r,list) else [r]): print(json.dumps(x))
else: print(json.dumps(d)[:2500])"
shift; if [ -n "$1" ]; then python tests/sheet.py "$@"; fi
