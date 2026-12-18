// Tests the animation-table logic used by the pet renderer (frame counts are injected, no canvas needed).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { buildAnimations } = require('../src/renderer/pet/sprite.js');

const pets = path.join(__dirname, '..', 'resources', 'pets');

test('v1 pack (chibi-zoro): standard 9 rows', () => {
  const sheet = { cols: 8, rows: 9, counts: [6, 8, 8, 4, 5, 8, 6, 6, 6] };
  const json = JSON.parse(fs.readFileSync(path.join(pets, 'chibi-zoro', 'pet.json'), 'utf8'));
  const A = buildAnimations(sheet, json, 120);
  assert.equal(A.idle.row, 0); assert.equal(A.idle.frames, 6);
  assert.equal(A['running-right'].row, 1);
  assert.equal(A['running-left'].row, 2);
  assert.equal(A.waving.frames, 4);
  assert.equal(A.review.row, 8);
});

test('v2 pack (king of hell): named moves + directional runs from rows 9/10', () => {
  const sheet = { cols: 8, rows: 11, counts: [7, 8, 8, 4, 8, 8, 8, 8, 6, 8, 8] };
  const json = JSON.parse(fs.readFileSync(path.join(pets, 'zoro-king-of-hell', 'pet.json'), 'utf8'));
  const A = buildAnimations(sheet, json, 120);
  assert.equal(A.idle.frames, 6);
  assert.equal(A['oni-giri'].row, 1); assert.equal(A['oni-giri'].loop, false);
  assert.equal(A['running-right'].row, 9);
  assert.equal(A['running-left'].row, 10);
  assert.equal(A.waving.row, 3);
  assert.equal(A.failed, undefined); // row 5 is a special move in this pack
  for (const n of json.interactions.click.animations) assert.ok(A[n], `${n} missing`);
});
