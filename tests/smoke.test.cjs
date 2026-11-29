const assert = require('node:assert/strict');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');

const root = join(__dirname, '..');
const html = readFileSync(join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');

test('one document and calculator with unique IDs', () => {
    for (const tag of [/<!doctype html>/gi, /<html\b/gi, /<head\b/gi, /<body\b/gi, /<main\b/gi, /<h1\b/gi]) {
        assert.equal([...html.matchAll(tag)].length, 1, String(tag));
    }
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length);
});

test('calculator provides a labelled civil form and space for the primary comparison diagrams', () => {
    assert.match(html, /<form\b[^>]+id="calculator"/);
    for (const id of ['date', 'time', 'offsetMinutesEast', 'longitude']) {
        assert.match(html, new RegExp(`<label\\b[^>]*for="${id}"`));
        assert.match(html, new RegExp(`<input\\b[^>]*id="${id}"[^>]*\\brequired\\b`));
    }
    assert.match(html, /<div id="diagrams">/);
    assert.match(html, /Representative flat-plane hypothesis/);
    assert.match(html, /Explanatory[^.]*not to scale/);
    assert.match(html, /<script src="science\.js" defer><\/script>\s*<script src="main\.js" defer>/);
});

test('page references only available local assets or an inline favicon', () => {
    assert.equal(/jquery|collapsible\.js|\.load\(/i.test(html), false, 'obsolete dependencies');
    const assets = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
    for (const asset of assets) {
        if (asset === 'data:,') continue;
        assert.match(asset, /^[\w.-]+$/);
        assert.ok(existsSync(join(root, asset)), asset);
    }
    assert.ok(assets.includes('main.js'));
    assert.ok(assets.includes('styles.css'));
});

test('keyboard focus styling keeps a visible outline on native inputs', () => {
    const css = readFileSync(join(root, 'styles.css'), 'utf8');
    assert.match(css, /input:focus-visible\s*\{[^}]*outline:\s*\d+px solid/);
});
