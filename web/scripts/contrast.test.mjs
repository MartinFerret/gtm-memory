// WCAG AA contrast of the design tokens, in light and in dark. Run: node --test scripts/contrast.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

function tokens(selector) {
  const start = css.indexOf(selector);
  assert.notEqual(start, -1, `No block for ${selector}`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}

const channel = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// Text on the background it is actually drawn on: 4.5 to 1.
const text = [
  ['ink', 'canvas'], ['ink', 'surface'], ['ink', 'sunken'], ['ink', 'action-wash'], ['ink', 'after-wash'], ['ink', 'danger-wash'],
  ['ink-2', 'canvas'], ['ink-2', 'surface'], ['ink-2', 'sunken'], ['ink-2', 'action-wash'], ['ink-2', 'after-wash'],
  ['ink-3', 'canvas'], ['ink-3', 'surface'], ['ink-3', 'sunken'], ['ink-3', 'action-wash'],
  ['ink', 'warn-wash'], ['action', 'surface'], ['warn', 'surface'], ['danger', 'surface'],
  ['action-ink', 'action'], ['after', 'after-wash'], ['marker-ink', 'marker'], ['warn', 'warn-wash'], ['danger', 'danger-wash'], ['surface', 'danger'],
];
// Control borders, focus rings and meaningful marks: 3 to 1.
const marks = [
  ['line-strong', 'surface'], ['line-strong', 'canvas'], ['focus', 'surface'], ['focus', 'canvas'], ['focus', 'action-wash'],
  ['action', 'surface'], ['after', 'surface'], ['warn', 'surface'], ['danger', 'surface'], ['ink', 'surface'],
];

const light = tokens(':root {');
const themes = { light, dark: { ...light, ...tokens(":root[data-theme='dark']") } };

for (const [name, t] of Object.entries(themes)) {
  test(`${name}: text reaches 4.5 to 1`, () => {
    const failures = text.map(([fg, bg]) => [fg, bg, ratio(t[fg], t[bg])]).filter(([, , r]) => r < 4.5).map(([fg, bg, r]) => `${fg} on ${bg}: ${r.toFixed(2)}`);
    assert.deepEqual(failures, []);
  });
  test(`${name}: borders, focus rings and marks reach 3 to 1`, () => {
    const failures = marks.map(([fg, bg]) => [fg, bg, ratio(t[fg], t[bg])]).filter(([, , r]) => r < 3).map(([fg, bg, r]) => `${fg} on ${bg}: ${r.toFixed(2)}`);
    assert.deepEqual(failures, []);
  });
}

test('the system dark theme and the chosen dark theme are the same colours', () => {
  assert.deepEqual(tokens(":root:not([data-theme='light'])"), tokens(":root[data-theme='dark']"));
});
