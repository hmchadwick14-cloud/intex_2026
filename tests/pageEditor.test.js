// Covers editor validation and project rename behavior before content is saved.

const test = require('node:test');
const assert = require('node:assert/strict');
const { isSafeImage, isSafeLink, projectError, renameProjects } = require('../public/js/page-editor');

test('pictures use site paths or HTTPS addresses, while data URLs are rejected', () => {
  ['/images/hero.svg', '/images/brand/logo-mark.svg', 'https://example.test/a.jpg']
    .forEach(value => assert.equal(isSafeImage(value), true, value));
  ['', undefined, 'javascript:alert(1)', 'http://example.test/a.jpg', 'data:image/webp;base64,AAAA', 'data:text/html;base64,AAAA', '/images/a.jpg") , url("x']
    .forEach(value => assert.equal(isSafeImage(value), false, String(value)));
});

test('links reject scripts and disguised external addresses', () => {
  ['/', '/work#education', '#top', 'https://example.test', 'mailto:hi@example.test', 'tel:123']
    .forEach(value => assert.equal(isSafeLink(value), true, value));
  ['', undefined, 'javascript:alert(1)', '//example.test', '/\\example.test', 'java\nscript:alert(1)', 'about']
    .forEach(value => assert.equal(isSafeLink(value), false, String(value)));
});

test('projects need unique names and descriptions', () => {
  assert.equal(projectError([{ name: 'A', desc: 'x' }, { name: 'B', desc: 'y' }]), '');
  assert.match(projectError([{ name: 'A', desc: 'x' }, { name: ' a ', desc: 'y' }]), /same name/);
  assert.match(projectError([{ name: 'A', desc: ' ' }]), /description/);
});

test('project renames update linked items once, including swaps', () => {
  const renames = new Map([['A', 'B'], ['B', 'A']]);
  assert.deepEqual(renameProjects([{ project: 'A' }, { project: 'B' }, { project: 'C' }], renames),
    [{ project: 'B' }, { project: 'A' }, { project: 'C' }]);
});
