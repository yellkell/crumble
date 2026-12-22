#!/bin/bash
# From the spawn corner, hook just under the hotel's roof edge and ride up.
x() { npx iwsdk xr "$1" --input-json "$2" >/dev/null 2>&1; }
state() { npx iwsdk browser run tests/xrstate.mjs 2>/dev/null | python -c "
import json,sys
d=json.load(sys.stdin); r=d['data']['result'] if d['ok'] else d; print('  ', '$1', {k:r[k] for k in ('pos','roped','ground')} if d['ok'] else str(d)[:400])"; }
shot() { npx iwsdk browser screenshot --input-json '{}' --output-file tests/out/$1.png >/dev/null 2>&1; }
npx iwsdk browser reload >/dev/null 2>&1; sleep 6
x enter '{}'; sleep 2
x set-transform '{"device":"controller-right","position":{"x":0.22,"y":1.35,"z":-0.35}}'
x set-transform '{"device":"controller-left","position":{"x":-0.2,"y":1.3,"z":-0.35}}'
state start; shot g0
x look-at "{\"device\":\"controller-left\",\"target\":{\"x\":$1,\"y\":$2,\"z\":$3}}"
x set-select-value '{"device":"controller-left","value":1}'; state a; shot g1; sleep 1; state b; shot g2; sleep 2; state c
x set-select-value '{"device":"controller-left","value":0}'; sleep 1.5; state released; shot g3
