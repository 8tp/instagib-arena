import assert from 'node:assert/strict';
import { test } from 'node:test';
import { needsSharp } from '../src/ui/sharp-street';

test('only a window that stretches the street a lot asks for the sharp one', () => {
  assert.equal(needsSharp(1440, 810, 1), false);
  assert.equal(needsSharp(1920, 1080, 1), false);
  assert.equal(needsSharp(1280, 640, 1), false);
  assert.equal(needsSharp(390, 844, 3), false); // a phone held upright has its own picture
  assert.equal(needsSharp(1440, 810, 2), true);
  assert.equal(needsSharp(2560, 1440, 1), true);
});
