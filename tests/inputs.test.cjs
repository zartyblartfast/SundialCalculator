const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { createContext, runInContext } = require('node:vm');

const root = join(__dirname, '..');
const html = readFileSync(join(root, 'index.html'), 'utf8');
const script = readFileSync(join(root, 'main.js'), 'utf8');
const model = readFileSync(join(root, 'science.js'), 'utf8');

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
        this.innerHTML = '';
        this.checked = 'checked' in attrs;
        this.hidden = 'hidden' in attrs;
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
    for (const match of html.matchAll(/<(?:input|p|form|div|section)\b[^>]*>/g)) {
        const attrs = Object.fromEntries([...match[0].matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]));
        if (!attrs.id || elements.has(attrs.id)) continue;
        if (/\schecked\b/.test(match[0])) attrs.checked = '';
        if (/\shidden\b/.test(match[0])) attrs.hidden = '';
        elements.set(attrs.id, new Element(attrs));
    }
    const get = (id) => elements.get(id);
    const document = { getElementById: get };
    const messages = [];
    const console = Object.fromEntries(['log', 'warn', 'error', 'info', 'debug'].map((level) => [level, (...args) => messages.push(args)]));
    const context = createContext({ document, console });
    runInContext(model, context, { filename: 'science.js' });
    runInContext(script, context, { filename: 'main.js' });
    return { get, messages };
}

test('civil inputs drive four named diagrams with all quarter-hours, text equivalents and distinct ray states', () => {
    const { get } = loadPage();
    const results = get('results');
    const figures = get('diagrams');
    assert.equal(results?.hidden, false);
    assert.match(figures.innerHTML, /<h3[^>]*>Horizontal sundial<\/h3>/);
    assert.match(figures.innerHTML, /<h3[^>]*>Equatorial sundial<\/h3>/);
    assert.equal((figures.innerHTML.match(/data-minute="\d+"/g) ?? []).length, 4 * 49);
    assert.equal((figures.innerHTML.match(/<tbody>/g) ?? []).length, 4);
    const svgRefs = [...figures.innerHTML.matchAll(/role="img" aria-labelledby="([^"]+)" aria-describedby="([^"]+)"/g)];
    assert.equal(svgRefs.length, 8, 'each SVG requires a name and a separate description');
    const ids = [...(html + figures.innerHTML).matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(ids.length, new Set(ids).size);
    for (const [, title, description] of svgRefs) assert.ok(ids.includes(title) && ids.includes(description));
    assert.match(get('solar-reading').innerHTML, /Estimated local apparent solar time/);
    assert.match(get('synchronized-phase').textContent, /Hypothetical equinox phase: .*synchronized to conventional LAST/);
    assert.match(figures.innerHTML, /class="ray finite"/);

    get('latitude-number').value = '70';
    get('date').value = '2024-12-21';
    get('time').value = '12:00';
    get('offsetMinutesEast').value = '0';
    get('longitude').value = '0';
    get('calculator').fire('input');
    assert.match(figures.innerHTML, /class="ray limiting"/);
    assert.match(figures.innerHTML, /Neither face is lit/);
    assert.match(figures.innerHTML, /class="ray conditional"/);

    get('time').value = '00:15';
    get('calculator').fire('input');
    assert.match(figures.innerHTML, /Outside marked hours/);
    assert.doesNotMatch(figures.innerHTML, /class="ray conditional"/);
    assert.equal((figures.innerHTML.match(/data-minute="\d+"/g) ?? []).length, 4 * 49);
});

test('invalid civil input hides stale diagrams and announces a field error until corrected', () => {
    const { get } = loadPage();
    const longitude = get('longitude');
    if (longitude) longitude.value = '180';
    get('calculator')?.fire('input');
    assert.equal(longitude?.attrs['aria-invalid'], 'true');
    assert.equal(get('results').hidden, true);
    assert.match(get('calculation-status').textContent, /exclusive/);
    longitude.value = '-180';
    get('calculator').fire('input');
    assert.equal(longitude.attrs['aria-invalid'], undefined);
    assert.equal(get('results').hidden, false);
});

test('display options redraw on a committed blur without altering the reading or numeric grid', () => {
    const { get } = loadPage();
    const figures = get('diagrams');
    const oldReading = get('solar-reading').innerHTML;
    const tables = () => [...figures.innerHTML.matchAll(/<tbody>.*?<\/tbody>/gs)].map(match => match[0]);
    const oldTables = tables();
    const oldMarkup = figures.innerHTML;
    get('diameter-number').value = '1000';
    get('diameter-number').fire('blur');
    assert.ok(/class="plate"[^>]+r="98\.00"/.test(figures.innerHTML), 'blur should redraw the plate at the larger display radius');
    assert.notEqual(figures.innerHTML, oldMarkup);
    get('numerals-roman').checked = true;
    get('calculator').fire('change');
    assert.match(figures.innerHTML, />XII<\/text>/);
    assert.equal(get('solar-reading').innerHTML, oldReading);
    assert.deepEqual(tables(), oldTables);
});

test('rendered equatorial quarter grid mirrors left-to-right between faces without moving noon', () => {
    const { get } = loadPage();
    const marks = () => {
        const [picture] = get('diagrams').innerHTML.match(/<svg[^>]+globe-equatorial-dial-title.*?<\/svg>/s);
        const point = minute => {
            const pattern = new RegExp(`data-minute="${minute}"[^>]*><title>[^<]+</title><line[^>]+x2="([0-9.]+)" y2="([0-9.]+)"`);
            return picture.match(pattern).slice(1).map(Number);
        };
        return { noon: point(720), pm: point(900) };
    };
    const upper = marks();
    get('date').value = '2024-12-21';
    get('calculator').fire('input');
    assert.match(get('diagrams').innerHTML, /Viewed from the lower face: noon up, east left/);
    const lower = marks();
    assert.deepEqual(upper.noon, lower.noon);
    assert.ok(upper.pm[0] > upper.noon[0] && lower.pm[0] < lower.noon[0]);
    assert.equal(upper.pm[1], lower.pm[1]);
});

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
        const error = get(number.attrs['aria-describedby'].split(' ').find(id => id === `${field}-error`));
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

test('generated figures have one caption at a conforming boundary', () => {
    const { get } = loadPage();
    const figures = [...get('diagrams').innerHTML.matchAll(/<figure>([\s\S]*?)<\/figure>/g)];
    assert.equal(figures.length, 8);
    for (const [, body] of figures) {
        assert.equal(body.match(/<figcaption>/g)?.length, 1);
        assert.ok(body.trim().startsWith('<figcaption>') || body.trim().endsWith('</figcaption>'));
    }
});

test('each drawing offers a quarter-hour inspector; coincident rays identify both phases', () => {
    const { get } = loadPage();
    get('latitude-number').value = '14.807219813925862';
    get('hemisphere-southern').checked = true;
    get('hemisphere-northern').checked = false;
    get('calculator').fire('input');
    const diagrams = get('diagrams').innerHTML;
    assert.equal((diagrams.match(/class="mark-inspector"/g) || []).length, 4);
    assert.equal((diagrams.match(/data-labels="13:00 \/ 16:00"/g) || []).length, 4);
    const reading = get('solar-reading').innerHTML;
    for (const [, body] of diagrams.matchAll(/<figure>([\s\S]*?)<\/figure>/g)) {
        if (!body.includes('mark-inspector')) continue;
        const options = [...body.matchAll(/<option value="(\d+)" data-labels="([^"]+)"/g)];
        assert.equal(options.length, 49);
        const overlay = new Element(), caption = new Element(), output = new Element();
        const figure = { querySelector(selector) {
            const part = { '.inspect-ray': overlay, '.inspect-caption': caption, output }[selector];
            if (part) return part;
            const [, minute] = /^g\[data-minute="(\d+)"\] \.hour-ray$/.exec(selector);
            const [, x2, y2] = new RegExp(`<g data-minute="${minute}"[^>]*><title>[^<]+</title><line class="hour-ray"[^>]* x2="([^"]+)" y2="([^"]+)"`).exec(body);
            return {getAttribute: key => ({x2, y2})[key]};
        }};
        const flat = body.includes('Representative flat-plane hypothesis');
        for (const minute of ['780', '960', '']) {
            const labels = options.find(m => m[1] === minute)?.[2];
            const target = { matches: s => s === '.mark-inspector', closest: s => s === 'figure' && figure,
                selectedOptions: [{value: minute, dataset: {labels}}] };
            const event = new Event('change');
            Object.defineProperty(event, 'target', {value: target});
            get('diagrams').dispatchEvent(event);
            const expected = !minute ? '' : `Marked: ${flat ? '13:00 / 16:00' : minute === '780' ? '13:00' : '16:00'}`;
            assert.equal(caption.textContent, expected);
            assert.equal(output.textContent, expected);
            assert.equal(overlay.attrs.visibility, minute ? 'visible' : 'hidden');
            if (minute) {
                const mark = figure.querySelector(`g[data-minute="${minute}"] .hour-ray`);
                for (const key of ['x2', 'y2']) assert.equal(overlay.attrs[key], mark.getAttribute(key));
            }
            assert.equal(get('solar-reading').innerHTML, reading);
        }
    }
});

test('near-parallel incidence warns on both lit faces and preserves signed tiny declination', () => {
    const { get } = loadPage();
    for (const [field, value] of Object.entries({date:'2024-03-20', longitude:'-136.21498763565617', offsetMinutesEast:'0', 'latitude-number':'45'})) get(field).value = value;
    for (const [time,face,expected] of [['21:12:40','lower','-1.77e-6°'],['21:12:41','upper','2.79e-6°']]) {
        get('time').value = time;
        get('calculator').fire('input');
        assert.ok(get('diagrams').innerHTML.includes(`${face} face lit. Near edge-on`));
        const row = /<dt>Solar declination<\/dt><dd>([^<]+)<\/dd>/.exec(get('solar-details').innerHTML);
        assert.equal(row?.[1], expected);
    }
});
