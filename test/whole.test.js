// Recorded: the whole story played by the bot in testlib/bot.js, compared every ten seconds, so that any change to how
// the city moves is noticed at once. If a change is meant, `npm run record` writes it anew: first look at what it prints.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { playThrough } from '../testlib/bot.js';
import { wanted } from '../src/world.js';

const file = new URL('./whole.json', import.meta.url);
const old = process.env.RECORD ? null : JSON.parse(fs.readFileSync(file, 'utf8'));
// Everything that moves, in one number.
function mark(w) {
  let h = 2166136261;
  const add = v => {
    h = Math.imul(h ^ Math.round(v * 1e4), 16777619);
  };
  for (const o of [w.me, ...w.cars, ...w.people, ...w.shots]) {
    add(o.x);
    add(o.z);
    add(o.hp ?? 0);
    add(o.angle ?? 0);
  }
  for (const v of [w.heat, w.money, w.odds, w.me.armour, w.police.length, w.blood.length]) add(v);
  return (h >>> 0).toString(36);
}

const kept = [];
test('the bot plays the whole story as it did', () => {
  let next = 0;
  const end = playThrough(4, 90, (w, s, t) => {
    if (t < next) return;
    const line = `${next} ${s.job ? `${s.job.id}${s.job.step}` : '-'} ${wanted(w)} ${w.money} ${mark(w)}`;
    next += 10;
    if (old) assert.equal(line, old[kept.length]);
    kept.push(line);
  });
  assert.ok(end.end, 'the story ends');
  kept.push(JSON.stringify(end));
  if (old) assert.equal(kept.at(-1), old.at(-1));
  else {
    fs.writeFileSync(file, JSON.stringify(kept, null, 1) + '\n');
    console.log(end);
  }
});
