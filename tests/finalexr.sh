#!/bin/bash
# The ending inside the emulated headset, then a contact sheet.
npx iwsdk browser reload >/dev/null 2>&1; sleep 2; npx iwsdk xr enter --input-json '{}' 2>/dev/null | grep -m1 '"ok"'
sed 's/^npx iwsdk browser reload.*$//' tests/run.sh > tests/out/norun.sh
timeout 75 bash tests/out/norun.sh finalexr.mjs; python tests/wide.py 900 v1 v2 v3 v4
npx iwsdk xr exit --input-json '{}' >/dev/null 2>&1
