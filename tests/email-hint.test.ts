import assert from 'node:assert/strict';
import { test } from 'node:test';
import { meantEmail } from '../src/screens/email-hint';

test('slips get a hint', () => {
  for (const [typed, meant] of [
    ['nova@gmail.con', 'gmail.com'], ['nova@gmial.com', 'gmail.com'], ['nova@gmail.co', 'gmail.com'], ['nova@gamil.con', 'gmail.com'], ['nova@gnail.com', 'gmail.com'], ['nova@GMAIL.CMO', 'gmail.com'],
    ['nova@hotmial.com', 'hotmail.com'], ['nova@hotmal.con', 'hotmail.com'], ['nova@outlok.com', 'outlook.com'], ['nova@yaho.com', 'yahoo.com'], ['nova@iclod.com', 'icloud.com'], ['nova@my-school.ogr', 'my-school.org'],
  ]) assert.equal(meantEmail(typed), `nova@${meant}`, typed);
  assert.equal(meantEmail(' Nova.B+x@gmail.con '), 'Nova.B+x@gmail.com');
});
test('real addresses are left alone, however rare', () => {
  for (const real of ['gmail.com', 'ymail.com', 'mail.com', 'live.com', 'me.com', 'gmx.de', 'web.de', 'yahoo.co.uk', 'yahoo.de', 'hotmail.fr', 'outlook.de', 'proton.me', 'school.k12.ca.us', 'example.co', 'uni-koeln.de', 'instagib.win']) assert.equal(meantEmail(`nova@${real}`), null, real);
  for (const none of ['', 'nova', 'nova@', 'nova@gmail']) assert.equal(meantEmail(none), null);
});
