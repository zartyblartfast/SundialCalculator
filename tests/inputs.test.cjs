const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const root = join(__dirname, '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const script = readFileSync(join(root, 'main.js'), 'utf8');

// Exercise the page's real handlers with only the DOM surface they use.
// Native constraint UI, keyboard behavior, and layout need a real browser.
class Element extends EventTarget {
    constructor(attrs = {}) {
        super();
        this.attrs = { ...attrs };
        this.value = attrs.value ?? '';
        this.min = attrs.min;
        this.max = attrs.max;
        this.textContent = '';
    }

    get valueAsNumber() {
        return this.value === '' ? NaN : Number(this.value);
    }

    setAttribute(name, value) { this.attrs[name] = value; }
    removeAttribute(name) { delete this.attrs[name]; }

    fire(type, properties) {
        this.dispatchEvent(Object.assign(new Event(type), properties));
    }
}

function loadPage() {
    const elements = new Map();
    for (const match of html.matchAll(/<(?:input|p)\b[^>]*>/g)) {
        const attrs = Object.fromEntries([...match[0].matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));
        if (!attrs.id || elements.has(attrs.id)) continue;
        if (/\schecked\b/.test(match[0])) attrs.checked = '';
        elements.set(attrs.id, new Element(attrs));
    }
    const get = (id) => elements.get(id);
    const document = { getElementById: get };
    const messages = [];
    const console = Object.fromEntries(['log', 'warn', 'error', 'info', 'debug'].map((level) => [level, (...args) => messages.push(args)]));
    runInNewContext(script, { document, console }, { filename: 'main.js' });
    return { get, messages };
}

test('radio groups are natively labeled and have the requested default selections', () => {
    for (const [legend, ids, labels] of [
        ['Hemisphere', ['hemisphere-northern', 'hemisphere-southern'], ['Northern', 'Southern']],
        ['Numeral style', ['numerals-numbers', 'numerals-roman'], ['Numbers', 'Roman Numerals']],
    ]) {
        assert.ok(html.includes(`<legend>${legend}</legend>`));
        const { get } = loadPage();
        assert.equal(get(ids[0]).attrs.name, get(ids[1]).attrs.name);
        ids.forEach((id, i) => {
            assert.match(html, new RegExp(`<label for="${id}"><input [^>]+> ${labels[i]}</label>`));
            assert.equal('checked' in get(id).attrs, i === 0);
        });
    }
});

for (const [field, initial, min, max, fraction] of [
    ['latitude', '20', '10', '70', '35.125'],
    ['diameter', '260', '120', '1000', '625.125'],
]) {
    test(`${field} synchronizes both ways without rounding after a valid commit`, () => {
        const { get, messages } = loadPage();
        const slider = get(`${field}-slider`);
        const number = get(`${field}-number`);
        for (const control of [slider, number]) {
            assert.equal(control.value, initial);
            assert.equal(control.min, min);
            assert.equal(control.max, max);
            assert.equal(control.attrs.step, 'any');
        }

        number.value = fraction;
        number.fire('input');
        assert.equal(slider.value, initial, 'typing is not a commit');
        number.fire('change');
        assert.equal(slider.value, fraction);

        slider.value = `${min}.125`;
        slider.fire('input');
        assert.equal(number.value, `${min}.125`);
        assert.deepEqual(messages, []);
    });

    test(`${field} commits on blur even without a native change event`, () => {
        const { get } = loadPage();
        const number = get(`${field}-number`), slider = get(`${field}-slider`);
        number.value = fraction;
        number.fire('keydown', { key: 'Enter' });
        number.value = initial;
        number.fire('input');
        number.fire('blur');
        assert.equal(slider.value, initial);
    });

    test(`${field} reflects the value actually accepted by the native range`, () => {
        const { get } = loadPage();
        const number = get(`${field}-number`), slider = get(`${field}-slider`);
        let committed = initial;
        // Simulate a range serializing fewer significant digits than a number input.
        Object.defineProperty(slider, 'value', {
            set(v) { committed = String(Number(Number(v).toPrecision(15))); },
            get() { return committed; },
        });
        number.value = field === 'latitude' ? '35.12345678901234' : '625.1234567890123';
        number.fire('change');
        assert.equal(number.valueAsNumber, Number(slider.value));
    });

    test(`${field} rejects invalid drafts and recovers via keyboard commit or slider`, () => {
        const { get, messages } = loadPage();
        const slider = get(`${field}-slider`);
        const number = get(`${field}-number`);
        const error = get(number.attrs['aria-describedby']);
        assert.equal(error.attrs['aria-live'], 'polite');
        for (const invalid of ['', String(Number(min) - 1), String(Number(max) + 1), 'abc']) {
            number.value = invalid;
            number.fire('input');
            assert.equal(number.attrs['aria-invalid'], 'true');
            assert.match(error.textContent, new RegExp(`between ${min} and ${max}`));
            number.fire('change');
            assert.equal(slider.value, initial);
        }

        number.value = max;
        number.fire('keydown', { key: 'Enter' });
        assert.equal(slider.value, max);
        assert.equal(number.attrs['aria-invalid'], undefined);
        assert.equal(error.textContent, '');

        number.value = '';
        number.fire('input');
        slider.value = min;
        slider.fire('input');
        assert.equal(number.value, min);
        assert.equal(number.attrs['aria-invalid'], undefined);
        assert.equal(error.textContent, '');
        assert.deepEqual(messages, []);
    });
}
