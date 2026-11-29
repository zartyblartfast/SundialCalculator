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

test('conventional, hypothetical and gnomon results are explicitly unavailable', () => {
    for (const heading of ['Conventional sundial', 'Hypothetical flat-Earth sundial', 'Gnomon']) {
        assert.ok(html.includes(`<h3>${heading}</h3>\n        <p>Unavailable pending approved scientific validation.</p>`), heading);
    }
    assert.doesNotMatch(html, /<svg\b/i);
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
