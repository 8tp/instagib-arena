import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signInSays } from '../src/screens/signin-words';

test('every error gets words, the ones nobody thought of too', () => {
  assert.deepEqual(signInSays('taken'), ['name', 'Taken']);
  assert.deepEqual(signInSays('invalid'), ['password', 'Wrong name or password']);
  assert.deepEqual(signInSays('differ'), ['again', 'Not the same']); // the new password, typed twice
  for (const error of ['auth_busy', 'http_500', 'http_502', 'failed', 'something new']) assert.deepEqual(signInSays(error), ['all', 'Try again in a moment'], error);
});
