#!/bin/bash
# The comfort ring and the thrower's sign, inside an emulated headset session.
x() { npx iwsdk xr "$1" --input-json "$2" >/dev/null 2>&1; }
npx iwsdk browser reload >/dev/null 2>&1; sleep 2; x enter '{}'; sleep 1
x set-transform '{"device":"controller-right","position":{"x":0.16,"y":1.38,"z":-0.38}}'
x set-transform '{"device":"controller-left","position":{"x":-0.24,"y":1.25,"z":-0.35}}'
npx iwsdk browser run tests/edges.mjs 2>/dev/null | grep -A3 '"result"'
