// A numeric draft synchronizes the slider on change, blur, or Enter.
for (const field of ['latitude', 'diameter']) {
    const slider = document.getElementById(`${field}-slider`);
    const number = document.getElementById(`${field}-number`);
    const error = document.getElementById(`${field}-error`);

    function validate() {
        const value = number.valueAsNumber;
        const valid = Number.isFinite(value) && value >= Number(number.min) && value <= Number(number.max);
        const message = valid ? '' : `Enter a number between ${number.min} and ${number.max}.`;
        if (valid) {
            number.removeAttribute('aria-invalid');
        } else {
            number.setAttribute('aria-invalid', 'true');
        }
        if (error.textContent !== message) error.textContent = message;
        return valid;
    }

    function commit() {
        if (!validate()) return;
        slider.value = number.value;
        // The range may normalize a long decimal. Both controls show its committed value.
        if (number.valueAsNumber !== Number(slider.value)) number.value = slider.value;
    }

    slider.addEventListener('input', () => {
        number.value = slider.value;
        validate();
    });
    number.addEventListener('input', validate);
    number.addEventListener('change', commit);
    number.addEventListener('blur', commit);
    number.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') commit();
    });
    validate();
}

(() => {
    'use strict';
    const get = id => document.getElementById(id);
    const form = get('calculator');
    const results = get('results');
    const announcement = get('calculation-status');
    const { conventional, formatApparent, flatDials } = SundialScience;
    const RAD = Math.PI / 180;
    const fields = ['date', 'time', 'offsetMinutesEast', 'longitude'];
    const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    let lastRenderKey;
    const fixed = (n, precision = 2) => Number(n.toFixed(precision)) === 0 ? (0).toFixed(precision) : n.toFixed(precision);
    const deg = n => `${fixed(n)}°`;
    const bearing = n => Number(n.toFixed(2)) === 360 ? '0.00°' : deg(n);
    const vector = components => `(${components.map(n => fixed(n, 4)).join(', ')})`;
    const two = n => String(n).padStart(2, '0');
    const markTime = m => `${two(Math.floor(m / 60))}:${two(m % 60)}`;
    const row = (key, value) => `<div><dt>${key}</dt><dd>${value}</dd></div>`;
    const line = (cls, [x1, y1], [x2, y2]) =>
        `<line class="${cls}" x1="${fixed(x1)}" y1="${fixed(y1)}" x2="${fixed(x2)}" y2="${fixed(y2)}"/>`;
    const label = (text, [x, y], cls = '') =>
        `<text class="${cls}" x="${fixed(x)}" y="${fixed(y)}" text-anchor="middle" dominant-baseline="middle">${text}</text>`;
    const dot = ([x, y]) => `<circle class="foot" cx="${x}" cy="${y}" r="3.5"/>`;
    const shift = ([x, y], [e, n], distance) => [x + e * distance, y - n * distance];

    function arrowhead(cls, direction, tip) {
        const [e, n] = direction;
        const [x, y] = shift(tip, direction, -6);
        const [a, b] = shift([x, y], [-n, e], 3);
        const [c, d] = shift([x, y], [-n, e], -3);
        return `<polyline class="${cls}" points="${fixed(a)},${fixed(b)} ${fixed(tip[0])},${fixed(tip[1])} ${fixed(c)},${fixed(d)}"/>`;
    }

    function picture(id, title, description, height, content) {
        return `<svg viewBox="0 0 356 ${height}" role="img" aria-labelledby="${id}-title" aria-describedby="${id}-desc">
            <title id="${id}-title">${title}</title><desc id="${id}-desc">${description}</desc>${content}</svg>`;
    }

    function basisGlyph(face, eastSign) {
        const origin = [37, 50], east = [eastSign, 0], top = [0, 1];
        const right = shift(origin, east, 19), up = shift(origin, top, 19);
        return line('basis', origin, up) + arrowhead('basis', top, up) + label(face ? 'Noon' : 'N', [37, 19]) +
            line('basis', origin, right) + arrowhead('basis', east, right) + label('E', shift(right, east, 10));
    }

    function dialGraphic(id, title, description, dial, mode, radius, romanNumerals, sunAzimuth) {
        const centre = [178, 132];
        const direction = ray => ray.screen ?? ray.vector;
        const at = (ray, distance) => shift(centre, direction(ray), distance);
        const face = id === 'globe-equatorial';
        const ticks = dial.grid.map(({ minute, ray }) => {
            const whole = minute % 60 === 0;
            return `<g data-minute="${minute}"${whole ? ' class="hour"' : ''}><title>${markTime(minute)}</title>` +
                line('hour-ray', centre, at(ray, radius)) +
                line('rim-tick', at(ray, radius - (whole ? 10 : 4)), at(ray, radius)) + '</g>';
        }).join('');

        // Put a readable subset on the rim. Every tick still has its own label in the table.
        // Prioritize noon, endpoints and intermediate landmarks; avoid overlaps at low latitudes
        // and on the southern hypothesis where different phases may share a bearing.
        const positions = [];
        const numerals = [12, 6, 18, 9, 15, 7, 17, 10, 14, 8, 16, 11, 13].map(hour => {
            const point = at(dial.grid[(hour - 6) * 4].ray, radius + 15);
            if (positions.some(([x, y]) => Math.abs(point[0] - x) < 31 && Math.abs(point[1] - y) < 14)) return '';
            positions.push(point);
            return label(romanNumerals ? roman[hour % 12] : hour, point, 'scale-label');
        }).join('');
        let overlay = '';
        if (sunAzimuth !== null) {
            const s = [Math.sin(sunAzimuth * RAD), Math.cos(sunAzimuth * RAD)];
            overlay += line('sun', centre, shift(centre, s, radius * .7));
        }
        if (dial.inGrid && dial.ray) {
            const tip = at(dial.ray, radius - 6);
            overlay += line(`ray ${mode}`, centre, tip) + arrowhead('shadow-tip', direction(dial.ray), tip);
        }
        const axes = face ? line('axis', centre, shift(centre, [0, 1], radius)) :
            line('axis', shift(centre, [0, 1], -radius), shift(centre, [0, 1], radius)) +
            line('axis', shift(centre, [1, 0], -radius), shift(centre, [1, 0], radius));
        return picture(`${id}-dial`, `${title}: ${face ? 'face' : 'plan'} view`, description, 258,
            `<circle class="plate" cx="${centre[0]}" cy="${centre[1]}" r="${fixed(radius)}"/>` +
            axes + ticks + overlay + dot(centre) + basisGlyph(face, dial.eastSign ?? 1) + numerals +
            `<line class="inspect-ray" visibility="hidden" x1="178" y1="132" x2="178" y2="132"/>` +
            label('', [178, 248], 'inspect-caption'));
    }

    function sideGraphic(id, title, dial, latitude) {
        const foot = [178, 65];
        const plateTilt = dial.plateTilt * RAD;
        // View from the east: north to screen right, up to the top. The equatorial
        // plate rises equatorward; the upper style arm rises toward the pole.
        const plate = [Math.cos(plateTilt), -Math.sign(latitude) * Math.sin(plateTilt)];
        const style = dial.styleAxis.slice(1);
        const double = id === 'globe-equatorial';
        const styleTop = shift(foot, style, double ? 42 : 45);
        return picture(`${id}-side`, `${title}: side view`, 'Looking west, with north right and up above. The dot locates the style foot.', 130,
            line('axis', [72, 65], [284, 65]) +
            line('plate-edge', shift(foot, plate, -58), shift(foot, plate, 58)) +
            line('style-line', double ? shift(foot, style, -42) : foot, styleTop) + dot(foot) +
            label('S', [57, 66]) + label('N', [299, 66]) + label('Up', [38, 30]) +
            line('basis', [38, 65], [38, 46]) + arrowhead('basis', [0, 1], [38, 46]));
    }

    // Separate from the civil-time reading: this control explores static engraved marks.
    function markInspector(id, dial) {
        const marks = dial.grid.map(({ minute, ray }) => ({ minute, v: ray.screen ?? ray.vector }));
        const options = marks.map(({ minute, v }) => {
            const shared = marks.filter(m => Math.hypot(m.v[0]-v[0], m.v[1]-v[1]) < 1e-10);
            const labels = shared.map(m => markTime(m.minute)).join(' / ');
            return `<option value="${minute}" data-labels="${labels}">${markTime(minute)}</option>`;
        }).join('');
        return `<label for="${id}-inspect">Inspect a quarter-hour mark</label>
            <select id="${id}-inspect" class="mark-inspector"><option value="">Choose a mark</option>${options}</select>
            <output aria-live="polite"></output>`;
    }

    get('diagrams').addEventListener('change', event => {
        const select = event.target;
        if (!select.matches('.mark-inspector')) return;
        const figure = select.closest('figure');
        const option = select.selectedOptions[0];
        const ray = figure.querySelector('.inspect-ray');
        const source = option.value && figure.querySelector(`g[data-minute="${option.value}"] .hour-ray`);
        if (source) {
            ray.setAttribute('x2', source.getAttribute('x2'));
            ray.setAttribute('y2', source.getAttribute('y2'));
        }
        ray.setAttribute('visibility', source ? 'visible' : 'hidden');
        const text = source ? `Marked: ${option.dataset.labels}` : '';
        figure.querySelector('.inspect-caption').textContent = text;
        figure.querySelector('output').textContent = text;
    });

    function gridTable(id, dial, face, flat) {
        const reading = face ? 'Clockwise from noon' : 'Bearing from north';
        const open = get(`${id}-marks`)?.open ? ' open' : '';
        return `<details id="${id}-marks"${open}><summary>All 49 quarter-hour markings</summary>
            <table class="mark-table"><caption>${flat ? 'Equinox phase (synchronized)' : 'Apparent solar time'} · ${reading}</caption>
            <thead><tr><th scope="col">${flat ? 'Phase' : 'LAST'}</th><th scope="col">${reading}</th></tr></thead><tbody>` +
            dial.grid.map(({ minute, ray }) => `<tr><th scope="row">${markTime(minute)}</th>` +
                `<td>${face ? deg(ray.fromNoon) : bearing(ray.bearing)}</td></tr>`).join('') +
            '</tbody></table></details>';
    }

    function dialCard(id, family, dial, flat, latitude, radius, useRoman, sun, declination) {
        const face = id === 'globe-equatorial';
        const model = flat ? 'Representative flat-plane hypothesis' : 'Conventional globe';
        const title = `${model} — ${family}`;
        const pole = latitude > 0 ? 'north' : 'south';
        const plate = face ? `Parallel to the equatorial plane, rising equatorward ${deg(dial.plateTilt)} above level; hinge east–west.` : 'Level (0° tilt).';
        const style = flat ? 'Plumb (90° above plate), parallel to the vertical orbit axis.' : face ?
            'Perpendicular to plate (90°), parallel to the celestial axis; projects from both faces.' :
            `Polar style rises ${deg(dial.styleInclination)} above the plate toward true ${pole}.`;
        const axes = face ? `Viewed from the ${dial.view} face: noon up, east ${dial.eastSign === 1 ? 'right' : 'left'}.` :
            `Plan view: ${flat ? 'north inward' : 'true north up'}, east right${flat ? ' (north up on the page)' : ''}.`;
        // A presentation warning only, not a new illumination threshold.
        const grazing = face && dial.shadow.ray && Math.abs(declination) < 1;
        const mode = grazing ? 'grazing' : flat ? 'conditional' : dial.shadow.ray ? 'finite' : 'limiting';
        const availability = flat ? 'Conditional equinox ray only; no visibility law.' :
            (dial.shadow.reason ?? (face ? `Finite ideal shadow; ${dial.face} face lit.${grazing ? ' Near edge-on (within 1°): the ideal ray is nearly parallel to the face; a readable shadow is not guaranteed.' : ''}` : 'Finite ideal horizontal shadow direction.'));
        const window = dial.inGrid ? 'Within marked hours (06:00–18:00).' :
            (dial.reason ?? 'Outside marked hours; selected direction is not drawn.');
        const selected = dial.ray ? face ? `${deg(dial.ray.fromNoon)} clockwise from noon in the face plane; ` +
            `plan projection ${bearing(dial.ray.planBearing)} from true north (a different angle).` :
            `${bearing(dial.ray.bearing)} clockwise from ${flat ? 'local north' : 'true north'}.` +
            (flat ? '' : ` ${deg(dial.ray.theta)} signed eastward from poleward noon; ${deg(dial.ray.fromNoon)} signed clockwise from that noon ray.`) :
            'Unavailable outside the synchronized equinox grid.';
        const collapse = id === 'flat-equatorial' ?
            '<p><strong>Same instrument as the flat horizontal sundial.</strong> A vertical orbit axis makes its perpendicular plate level; both views reuse the same grid and ray.</p>' : '';
        const sunAzimuth = id === 'globe-horizontal' ? sun.azimuth : null;
        const key = flat ? 'Dash-dot arrow: conditional equinox ray.' :
            'Solid arrow: finite ideal shadow. Short-dashed arrow: near-edge-on ideal reading. Dashed arrow: geometric marking only.' +
            (id === 'globe-horizontal' ? ' Dotted line: Sun azimuth (direction only, even below the horizon).' : '');
        const spacing = flat ? 'Equal phase steps, nonuniform ray spacing.' : face ?
            'Uniform 15° per apparent hour (3.75° per quarter-hour).' : 'Equal time steps, nonuniform ray spacing.';
        return `<article class="dial" aria-labelledby="${id}-heading">
            <h4 id="${id}-heading">${model}</h4>${collapse}
            <p><strong>${selected}</strong></p><p>${availability} ${window}</p>
            <figure>${dialGraphic(id, title, `${axes} ${window} ${availability} ${selected}`, dial, mode, radius, useRoman, sunAzimuth)}
            ${markInspector(id, dial)}<figcaption>${face ? 'Face view' : 'Plan view'} · ${axes} ${spacing}</figcaption></figure>
            <figure>${sideGraphic(id, title, dial, latitude)}<figcaption>Side view · Dotted line: level. Dot: style foot. Explanatory — not to scale.</figcaption></figure>
            <dl class="dial-geometry">${row('Plate', plate)}${row('Style', style)}</dl>
            <p class="diagram-key">Thin lines: 15-minute marks; longer rim ticks: whole hours. ${key}</p>
            ${gridTable(id, dial, face, flat)}</article>`;
    }

    function solarDetails({ sun, daily, equationOfTime, declination }) {
        const regimes = {
            'continuous-above': 'Continuously above threshold; no crossings',
            'continuous-below': 'Continuously below threshold; no crossings',
            'touch-lower': 'Single touch at lower transit; no crossings',
            'touch-upper': 'Single touch at upper transit; no crossings',
            crossings: 'Two threshold crossings',
        };
        const regime = entry => `${regimes[entry.kind]} · ${fixed(entry.hours)} hours above (estimate).`;
        return `<dl class="reading-list">${row('Equation of time', `${fixed(equationOfTime)} min (apparent minus mean)`)}
            ${row('Solar declination', declination !== 0 && Math.abs(declination) < .005 ? `${declination.toExponential(2)}°` : deg(declination))}
            ${row('Sun unit direction (east, north, up)', vector(sun.vector))}
            ${row('Altitude and zenith', `${deg(sun.altitude)} altitude · ${deg(sun.zenith)} zenith`)}
            ${row('Sun azimuth', sun.azimuth === null ? sun.azimuthReason : `${bearing(sun.azimuth)} clockwise from true north`)}
            ${row('Geometric Sun centre', `${sun.centre} the level horizon (0° altitude)`)}
            ${row('Approximate daylight threshold', `${sun.daylight} the NOAA-style threshold (−0.833° altitude / 90.833° zenith)`)}
            ${row('Daily geometric regime', regime(daily.centre))}${row('Daily approximate daylight regime', regime(daily.daylight))}</dl>
            <p class="help">The approximate threshold accounts for a nominal solar radius and refraction, not local visibility.
            Near grazing, an ideal projected shadow may extend beyond a physical plate. Daily estimates hold declination fixed at local civil noon for one ideal solar rotation; they are not civil sunrise or sunset times.</p>`;
    }

    function render(con, flat, latitude, diameter, useRoman) {
        const radius = 75 + 23 * (diameter - 120) / 880;
        // Only formatted model numbers, validated model dates and application-owned
        // labels enter these templates. Form text is never interpolated as markup.
        get('solar-reading').innerHTML = `<p><span>Estimated local apparent solar time (LAST)</span><strong>${formatApparent(con.apparentDate, con.lastMinutes)}</strong></p>
            <p><span>UTC</span><strong>${con.utc.replace('T', ' ').replace('Z', ' UTC')}</strong></p>
            <p><span>Solar hour angle · west positive</span><strong>${deg(con.hourAngle)}</strong></p>`;
        get('diagrams').innerHTML = [['horizontal', 'Horizontal sundial'], ['equatorial', 'Equatorial sundial']].map(([id, family]) =>
            `<section class="dial-family" aria-labelledby="${id}-heading"><h3 id="${id}-heading">${family}</h3><div class="dial-row">` +
            dialCard(`globe-${id}`, family, con[id], false, latitude, radius, useRoman, con.sun, con.declination) +
            dialCard(`flat-${id}`, family, flat[id], true, latitude, radius, useRoman, con.sun, con.declination) + '</div></section>').join('');
        get('solar-details').innerHTML = solarDetails(con);
        get('synchronized-phase').textContent = `Hypothetical equinox phase: ${deg(flat.phase)}, synchronized to conventional LAST for comparison only.`;
    }

    function announce(message, invalid) {
        if (announcement.textContent !== message) announcement.textContent = message;
        if (invalid) announcement.setAttribute('data-state', 'invalid');
        else announcement.removeAttribute('data-state');
    }

    function calculate(submitted = false) {
        for (const id of fields) {
            get(id).removeAttribute('aria-invalid');
            get(`${id}-error`).textContent = '';
        }
        const latitude = get('latitude-number').valueAsNumber;
        const north = get('hemisphere-northern').checked, south = get('hemisphere-southern').checked;
        if (!Number.isFinite(latitude) || latitude < 10 || latitude > 70 || north === south) {
            results.hidden = true;
            announce('Enter a latitude magnitude from 10° through 70° and select one hemisphere.', true);
            return;
        }
        const input = {
            date: get('date').value, time: get('time').value,
            offsetMinutesEast: get('offsetMinutesEast').valueAsNumber, longitude: get('longitude').valueAsNumber,
            latitude: south ? -latitude : latitude,
        };
        let con;
        try {
            con = conventional(input);
        } catch (error) {
            if (!fields.includes(error.field)) throw error;
            get(error.field).setAttribute('aria-invalid', 'true');
            get(`${error.field}-error`).textContent = error.message;
            results.hidden = true;
            announce(error.message, true);
            return;
        }
        const diameter = get('diameter-slider').valueAsNumber;
        const useRoman = get('numerals-roman').checked;
        const key = JSON.stringify([input, diameter, useRoman]);
        if (lastRenderKey !== key) {
            render(con, flatDials(input.latitude, con.hourAngle), input.latitude, diameter, useRoman);
            lastRenderKey = key;
        }
        results.hidden = false;
        announce(submitted ? 'Sundial comparison updated.' : '', false);
    }

    form.addEventListener('input', () => calculate());
    form.addEventListener('change', () => calculate());
    for (const name of ['latitude', 'diameter']) get(`${name}-number`).addEventListener('blur', () => calculate());
    form.addEventListener('submit', event => {
        event.preventDefault();
        calculate(true);
    });
    calculate();
})();
