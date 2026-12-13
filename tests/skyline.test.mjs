import test from 'node:test';
import assert from 'node:assert/strict';
import { HALF, mulberry32 } from '../src/core.js';
import { PLAYER } from '../src/config.js';
import { PLAYER_START } from '../src/map.js';
import { skylineDistrict } from '../src/skyline.js';

const seeds = [326, 7, 0, 1, 9, 21, 47, 3261, 8692, 12037];

test('all skyline parts, including cornices and aerials, clear the playable square', () => {
  for (const seed of seeds) for (const low of [false, true]) {
    const parts = skylineDistrict(mulberry32(seed), low);
    assert.ok(parts.length > 0);
    for (const {x,y,z,w,d,h} of parts) {
      assert.ok([x,y,z,w,d,h].every(Number.isFinite));
      assert.ok(w>0 && d>0 && h>0);
      assert.ok(Math.abs(x)-w/2 > HALF || Math.abs(z)-d/2 > HALF,
        'Skyline footprint crosses map boundary at '+[x,z,w,d]);
    }
  }
});

test('from spawn the skyline clears the sunset and central opening under City Hall', () => {
  // The HDR sun in sunset.js is 0.105 radians west of north, 6° above
  // the horizon. Keep the full sector from the sun through the centre clear,
  // with a half-degree margin around the sun and 1° below its elevation.
  const degree = Math.PI/180;
  const west = Math.tan(.105 + degree/2), east = Math.tan(degree);
  const elevation = Math.tan(5*degree);
  for (const seed of seeds) for (const low of [false, true]) {
    for (const {x,y,z,w,d,h} of skylineDistrict(mulberry32(seed), low)) {
      const near = PLAYER_START.z-z-d/2, far = near+d;
      if (far<=0) continue;
      // Bound the whole box using its widest angular overlap and nearest
      // possible roof depth. Testing only the tower centre would miss a corner.
      const lateral = x-PLAYER_START.x;
      if (lateral+w/2 < -far*west || lateral-w/2 > far*east) continue;
      assert.ok(y+h/2 < PLAYER.eye + near*elevation,
        'Skyline part obscures opening at '+[x,y,z]);
    }
  }
});

test('quality changes keep the same tower sites and main elevations', () => {
  for (const seed of seeds) {
    const bodies = low => skylineDistrict(mulberry32(seed),low).filter(part=>part.h>4.8);
    assert.deepEqual(bodies(true),bodies(false));
  }
});
