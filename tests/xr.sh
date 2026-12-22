#!/bin/bash
x() { npx iwsdk xr "$1" --input-json "$2" 2>/dev/null | python -c "
import json,sys
d=json.load(sys.stdin)
print('$1', 'ok' if d['ok'] else json.dumps(d)[:500])"; }
state() { npx iwsdk browser run tests/xrstate.mjs 2>/dev/null | python -c "
import json,sys
d=json.load(sys.stdin); print('  ', '$1', json.dumps(d['data']['result']) if d['ok'] else json.dumps(d)[:600])"; }
shot() { npx iwsdk browser screenshot --input-json '{}' --output-file tests/out/$1.png >/dev/null 2>&1; }
npx iwsdk browser reload >/dev/null 2>&1; sleep 6
x enter '{}'; sleep 2
x set-transform '{"device":"controller-right","position":{"x":0.22,"y":1.35,"z":-0.35}}'
x set-transform '{"device":"controller-left","position":{"x":-0.2,"y":1.3,"z":-0.35}}'
state start; shot x0
# fire: aim at the nearest hotel corner column (player faces it, so straight ahead)
x look-at '{"device":"controller-right","target":{"x":0,"y":2.2,"z":-26}}'
x select '{"device":"controller-right","duration":0.1}'; state fired; sleep 1; state impact; shot x1
# swap to charges with B (index 4), throw one, detonate with squeeze (index 1)
x set-gamepad-state '{"device":"controller-right","buttons":[{"index":4,"value":1}]}'; x set-gamepad-state '{"device":"controller-right","buttons":[{"index":4,"value":0}]}'
x look-at '{"device":"controller-right","target":{"x":3,"y":3,"z":-26}}'
x select '{"device":"controller-right","duration":0.1}'; sleep 1.5; state charge_stuck; shot x2
x set-gamepad-state '{"device":"controller-right","buttons":[{"index":1,"value":1}]}'; x set-gamepad-state '{"device":"controller-right","buttons":[{"index":1,"value":0}]}'; sleep 1; state detonated
# snap turn
x set-gamepad-state '{"device":"controller-right","axes":[{"index":0,"value":1}]}'; x set-gamepad-state '{"device":"controller-right","axes":[{"index":0,"value":0}]}'; state snapped
x set-gamepad-state '{"device":"controller-right","axes":[{"index":0,"value":-1}]}'; x set-gamepad-state '{"device":"controller-right","axes":[{"index":0,"value":0}]}'; state snapped_back
# walk forward one second
x set-gamepad-state '{"device":"controller-left","axes":[{"index":1,"value":-1}]}'; sleep 1; x set-gamepad-state '{"device":"controller-left","axes":[{"index":1,"value":0}]}'; state walked
# grapple to the hotel roofline
x look-at '{"device":"controller-left","target":{"x":-2,"y":21.8,"z":-24}}'
x set-select-value '{"device":"controller-left","value":1}'; sleep 1; state roped; shot x3; sleep 1.2; state roped2; x set-select-value '{"device":"controller-left","value":0}'; sleep 2; state released; shot x4
# rebuild with X held
x set-gamepad-state '{"device":"controller-left","buttons":[{"index":3,"value":1}]}'; sleep 1.2; x set-gamepad-state '{"device":"controller-left","buttons":[{"index":3,"value":0}]}'; sleep 2.5; state rebuilt; shot x5
