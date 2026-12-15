import test from 'node:test';
import assert from 'node:assert/strict';
import { createFrameBudget } from '../src/quality.js';

function display(mode) {
  const budget = createFrameBudget(mode);
  let now = 0;
  return {
    budget,
    run(hz, seconds) {
      let draws = 0;
      for (let i = 0; i < hz * seconds; i++) {
        if (budget.shouldRender(now)) draws++;
        now += 1000 / hz;
      }
      return draws;
    }
  };
}

test('manual modes cap work even on high refresh displays and stay fixed under load', () => {
  for (const [mode, fps] of [['low', 20], ['medium', 30], ['high', 60]]) {
    const screen = display(mode);
    const initial = screen.budget.level;
    assert.equal(screen.run(144, 5), fps * 5);
    screen.run(12, 5);
    assert.equal(screen.budget.level, initial);
  }
});

test('auto lowers detail promptly but requires sustained spare frames for recovery', () => {
  const screen = display('auto');
  const medium = screen.budget.level;
  screen.run(12, 3);
  assert.ok(screen.budget.level.steps < medium.steps);
  screen.run(60, 6);
  assert.ok(screen.budget.level.steps < medium.steps);
  screen.run(60, 8);
  assert.equal(screen.budget.level, medium);
  screen.run(60, 12);
  assert.ok(screen.budget.level.steps > medium.steps);
  assert.equal(screen.run(120, 3), 90);
});

test('a suspended tab does not count as low frame rate or cause a catch-up burst', () => {
  const { budget } = display('auto');
  const level = budget.level;
  assert.ok(budget.shouldRender(0));
  assert.ok(budget.shouldRender(90000));
  assert.equal(budget.level, level);
  assert.equal(budget.shouldRender(90001), false);
});
