import test from 'node:test';
import assert from 'node:assert/strict';
import { fanTelemetry, boardModulesUsed, canPlaceModule, KELVIN_PRESETS } from '../lib/showroom-calc.mjs';

test('fanTelemetry computes speed 1-5 watts/RPM and room sweep guidance', () => {
  const t1 = fanTelemetry(1, '10x10');
  assert.equal(t1.watts, 6);
  assert.equal(t1.rpm, 120);
  assert.equal(t1.sweep, '1200 mm');

  const t5 = fanTelemetry(5, '18x14');
  assert.equal(t5.watts, 28);
  assert.equal(t5.rpm, 350);
  assert.match(t5.sweep, /1400 mm/);
  assert.match(t5.label, /Typical 28W BLDC reference/);
});

test('switchboard builder enforces 4M/6M/8M capacity limits', () => {
  const slots = ['switch', 'switch', 'socket', 'regulator']; // 1+1+2+2 = 6M
  assert.equal(boardModulesUsed(slots), 6);
  assert.equal(canPlaceModule(slots, 6, 0, 'socket'), false); // replacing 1M with 2M -> 7M > 6M
  assert.equal(canPlaceModule(slots, 6, 0, 'usbc'), true);    // replacing 1M with 1M -> 6M <= 6M
  assert.equal(canPlaceModule(slots, 8, 0, 'socket'), true);  // 8M allows 7M
});

test('kelvin presets expose 3000K, 4000K, and 6500K guidance and CTAs', () => {
  for (const k of ['3000K', '4000K', '6500K']) {
    assert.ok(KELVIN_PRESETS[k].note.length > 10);
    assert.ok(KELVIN_PRESETS[k].cta.includes(k));
  }
});
