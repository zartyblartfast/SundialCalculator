const assert = require('node:assert/strict');
const { test } = require('node:test');
const { existsSync } = require('node:fs');
const path = require('node:path');

const model = path.join(__dirname, '..', 'science.js');
const science = () => existsSync(model) ? require(model) : {};
const input = {
    date: '2024-02-29', time: '00:15', offsetMinutesEast: 345, longitude: 85.32, latitude: 27.7,
};
function near(actual, expected, tolerance = 1e-9) {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected} ± ${tolerance}`);
}

test('civil time yields UTC and date-aware LAST, with NOAA terms sampled at the UTC instant', () => {
    const { solarTime } = science();
    const fixtures = [
        [input, '2024-02-28T18:30:00Z', '2024-02-28', 1438.227035141, -13.052964859, -8.215526592, 179.556758785],
        [{ ...input, date: '2025-01-01', time: '00:05', offsetMinutesEast: 840, longitude: 179 },
            '2024-12-31T10:05:00Z', '2024-12-31', 1318.581353813, -2.418646187, -23.135446698, 149.645338453],
        [{ ...input, date: '2024-12-31', time: '23:55', offsetMinutesEast: -600, longitude: -155 },
            '2025-01-01T09:55:00Z', '2024-12-31', 1412.134808985, -2.865191015, -23.065150901, 173.033702246],
    ];
    for (const [params, utc, apparentDate, lastMinutes, equationOfTime, declination, hourAngle] of fixtures) {
        const result = solarTime?.(params);
        assert.equal(result?.utc, utc);
        assert.equal(result.apparentDate, apparentDate);
        for (const [key, expected] of Object.entries({ lastMinutes, equationOfTime, declination, hourAngle })) {
            near(result[key], expected);
        }
    }
    assert.deepEqual(solarTime({ ...input, date: '2024-02-28', time: '18:30:00', offsetMinutesEast: 0 }),
        solarTime(input));
    const twoDays = solarTime({ ...input, date: '2025-02-01', time: '00:05', offsetMinutesEast: 840, longitude: -180 });
    assert.equal(twoDays.apparentDate, '2025-01-30');
});

test('invalid scientific values are rejected by field, never clamped or normalized', () => {
    const { solarTime } = science();
    for (const [key, values] of Object.entries({
        date: ['2023-02-29', '2000-02-30', '1900-01-01', '2100-01-01', '2024-2-29', ''],
        time: ['24:00', '12:00:60', '12:60', '12:00:00.5', ''],
        offsetMinutesEast: ['', undefined, -841, 841, 0.25, Infinity, '0'],
        longitude: [180, -180.01, NaN, null],
        latitude: [0, -9.99, 70.001, Infinity],
    })) {
        for (const value of values) assert.throws(() => solarTime?.({ ...input, [key]: value }), { field: key });
    }
    assert.equal(solarTime({ ...input, date: '2000-02-29', time: '00:00:59', offsetMinutesEast: 0 }).utc,
        '2000-02-29T00:00:59Z');
});

test('presentation rounds apparent seconds with a date carry only for display', () => {
    const { formatApparent, solarTime } = science();
    assert.equal(formatApparent?.('2024-02-29', 1439.99999), '2024-03-01 00:00:00');
    assert.equal(formatApparent('2024-02-29', 1439.99), '2024-02-29 23:59:59');
    const midnight = { ...input, date: '2024-06-21', time: '00:00:00', longitude: 0, offsetMinutesEast: 0 };
    // Cancel the correction to put the test either side of the apparent midnight cut.
    const meridian = -solarTime(midnight).equationOfTime / 4;
    const before = solarTime({ ...midnight, longitude: meridian - 1e-14 });
    assert.equal(before.apparentDate, '2024-06-20');
    assert.ok(before.lastMinutes < 1440 && before.hourAngle < 180);
    assert.equal(formatApparent(before.apparentDate, before.lastMinutes), '2024-06-21 00:00:00');
    const exact = solarTime({ ...midnight, longitude: meridian });
    assert.equal(exact.apparentDate, '2024-06-21');
    assert.equal(exact.lastMinutes, 0);
});

test('approximate daylight, centre horizon and finite horizontal shadow are distinct', () => {
    const { conventional, sunPosition } = science();
    const params = { date: '2024-03-20', time: '06:05', offsetMinutesEast: 0, longitude: 0, latitude: 45 };
    const result = conventional?.(params);
    assert.equal(result?.sun.centre, 'below');
    assert.equal(result.sun.daylight, 'above');
    near(result.sun.altitude, -0.705876971);
    near(Math.hypot(...result.sun.vector), 1, 1e-12);
    assert.ok(result.sun.vector[0] > 0);
    assert.equal(result.horizontal.shadow.ray, null);
    assert.ok(result.horizontal.shadow.reason);
    assert.equal(result.horizontal.inGrid, false);
    assert.equal(sunPosition(45, 0, -90).centre, 'at');
    assert.equal(sunPosition(20, 20, 0).azimuth, null);
    near(sunPosition(45, 0, 45).azimuth, 234.73561031724535);
});

test('noon snapshots classify both thresholds and distinguish a touch from crossings', () => {
    const { conventional, dailyRegime } = science();
    const params = { date: '2024-06-21', time: '12:00', offsetMinutesEast: 120, longitude: 18, latitude: 70 };
    assert.equal(conventional?.(params).daily.centre.kind, 'continuous-above');
    assert.equal(conventional(params).daily.daylight.kind, 'continuous-above');
    assert.equal(conventional({ ...params, time: '00:00' }).daily.centre.kind, 'continuous-above');
    assert.equal(conventional({ ...params, date: '2024-12-21' }).daily.daylight.kind, 'continuous-below');
    assert.equal(conventional({ ...params, latitude: -70 }).daily.centre.kind, 'continuous-below');
    assert.deepEqual(dailyRegime(70, 20, 0), { kind: 'touch-lower', rise: null, set: null, hours: 24 });
    assert.deepEqual(dailyRegime(70, -20, 0), { kind: 'touch-upper', rise: null, set: null, hours: 0 });
    assert.equal(dailyRegime(70, 19.5, 0).kind, 'crossings');
    assert.equal(dailyRegime(70, 19.5, -0.833).kind, 'continuous-above');
    const crossing = dailyRegime(45, 0, 0);
    near(crossing.rise, -90);
    near(crossing.set, 90);
    near(crossing.hours, 12);
});

test('horizontal grid provides all ordered marks, directed cardinal rays and hemisphere mirrors', () => {
    const { hourGrid, horizontalRay } = science();
    for (const a of [10, 20, 45, 70]) {
        const marks = hourGrid?.(H => horizontalRay(a, H));
        assert.equal(marks?.length, 49);
        assert.deepEqual(marks.map(mark => mark.minute), Array.from({ length: 49 }, (_, i) => 360 + i * 15));
        assert.deepEqual(marks[0].ray.vector, [-1, 0, 0]);
        assert.deepEqual(marks[24].ray.vector, [0, 1, 0]);
        assert.deepEqual(marks[48].ray.vector, [1, 0, 0]);
        for (const { hourAngle: h, ray } of marks) {
            near(Math.hypot(...ray.vector), 1, 1e-12);
            const mirror = horizontalRay(-a, h);
            const morning = horizontalRay(a, -h);
            near(ray.vector[0], mirror.vector[0], 1e-12);
            near(ray.vector[1], -mirror.vector[1], 1e-12);
            near(ray.vector[0], -morning.vector[0], 1e-12);
            near(ray.vector[1], morning.vector[1], 1e-12);
            near(ray.theta, -mirror.fromNoon, 1e-10);
        }
        assert.ok(marks.slice(1).every((mark, i) => mark.ray.theta > marks[i].ray.theta));
    }
    near(horizontalRay(45, 45).bearing, 35.264389682755, 1e-10);
    near(horizontalRay(-45, 45).bearing, 144.735610317245, 1e-10);
    near(horizontalRay(10, -86.25).theta, -69.320997908630, 1e-10);
    assert.deepEqual(horizontalRay(45, -180).vector, [0, -1, 0]);
});

test('equatorial plane rays use the selected face, retaining noon and reversing east on the opposite face', () => {
    const { equatorialDial } = science();
    for (const q of [1, -1]) {
        const upper = equatorialDial?.(q * 45, 45, q * 10);
        assert.equal(upper?.face, 'upper');
        const lower = equatorialDial(q * 45, 45, -q * 10);
        assert.equal(lower.face, 'lower');
        near(upper.ray.fromNoon, q * 45);
        near(lower.ray.fromNoon, -q * 45);
        near(upper.ray.screen[0], -lower.ray.screen[0], 1e-12);
        near(upper.ray.screen[1], lower.ray.screen[1], 1e-12);
        near(upper.ray.planBearing, q > 0 ? 54.735610317245 : 125.264389682755);
        near(upper.ray.vector.reduce((sum, part, i) => sum + part * upper.planeNormal[i], 0), 0, 1e-12);
        near(upper.styleAxis[2], Math.SQRT1_2, 1e-12);
        assert.equal(upper.plateTilt, 45);
        assert.equal(upper.shadow.ray, upper.ray);
        assert.equal(upper.grid.length, 49);
        assert.deepEqual(upper.grid[24].ray.screen, [0, 1]);
        assert.deepEqual(lower.grid[24].ray.screen, [0, 1]);
        near(upper.grid[25].ray.fromNoon - upper.grid[24].ray.fromNoon, q * 3.75);
    }
    assert.equal(equatorialDial(45, 45, 0).face, 'edge-on');
    assert.equal(equatorialDial(45, 45, 0).shadow.ray, null);
    assert.equal(equatorialDial(45, -180, 23).face, 'unlit');
    assert.equal(equatorialDial(70, 90, 23).face, 'upper');
    assert.equal(equatorialDial(70, 90.01, 23).inGrid, false);
    const result = science().conventional({ ...input, date: '2024-12-21', time: '14:00', longitude: 0, offsetMinutesEast: 0, latitude: 45 });
    assert.equal(result.equatorial.face, 'lower');
});

test('representative finite-source dial collapses to one geometry without imposing a visibility law', () => {
    const { flatDials, flatRay } = science();
    const north = flatDials?.(45, 45);
    assert.equal(north?.horizontal, north?.equatorial);
    assert.ok(north);
    assert.equal(north.hypothesis, 'equinox-reference');
    assert.equal(north.phase, 45);
    assert.deepEqual(north.horizontal.planeNormal, [0, 0, 1]);
    assert.deepEqual(north.horizontal.styleAxis, [0, 0, 1]);
    assert.equal(north.horizontal.plateTilt, 0);
    near(north.horizontal.ray.bearing, 73.67505006310476);
    near(north.horizontal.ray.vector[0], 0.9596829822606673, 1e-12);
    near(flatRay(-45, 45).bearing, 138.2732349458125);
    near(flatRay(-45, -90).bearing, 213.6900675259798);
    assert.equal(flatRay(45, 0).bearing, 0);
    assert.equal(flatRay(-45, 0).bearing, 180);
    const southernGrid = flatDials(-45, 45).horizontal.grid;
    assert.equal(southernGrid.length, 49);
    assert.ok(southernGrid[36].ray.bearing < southernGrid[48].ray.bearing, 'retains the nonmonotone southern sweep');
    assert.equal(flatDials(-45, 90).horizontal.inGrid, true);
    const outside = flatDials(-45, 90.001).horizontal;
    assert.equal(outside.inGrid, false);
    assert.equal(outside.ray, null);
    assert.match(outside.reason, /outside marked hours/i);
    assert.equal('shadow' in north.horizontal, false);
});
