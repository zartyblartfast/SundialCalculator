/* Pure calculations. Angles at the public interface are degrees; ENU is east/north/up. */
const SundialScience = (() => {
    'use strict';
    const RAD = Math.PI / 180;
    const MINUTE_MS = 60000;
    const DAY_MS = 1440 * MINUTE_MS;

    function requireInput(valid, field, message) {
        if (!valid) throw Object.assign(new RangeError(message), { field });
    }

    function civilMidnight(date) {
        const validFormat = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date);
        const year = validFormat ? Number(date.slice(0, 4)) : NaN;
        const ms = year >= 1901 && year <= 2099 ? Date.parse(`${date}T00:00:00Z`) : NaN;
        requireInput(Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date,
            'date', 'Enter a valid Gregorian date from 1901 through 2099.');
        return ms;
    }

    function civilMillis(time) {
        requireInput(typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time),
            'time', 'Enter local time as HH:MM or HH:MM:SS (00:00 through 23:59:59).');
        const [hours, minutes, seconds = 0] = time.split(':').map(Number);
        return (60 * hours + minutes) * MINUTE_MS + seconds * 1000;
    }

    function validateSite({ offsetMinutesEast, longitude, latitude }) {
        requireInput(Number.isInteger(offsetMinutesEast) && Math.abs(offsetMinutesEast) <= 840,
            'offsetMinutesEast', 'Enter an effective UTC offset in whole minutes from −840 to +840.');
        requireInput(Number.isFinite(longitude) && longitude >= -180 && longitude < 180,
            'longitude', 'Enter longitude from −180° inclusive to +180° exclusive (east positive).');
        requireInput(Number.isFinite(latitude) && Math.abs(latitude) >= 10 && Math.abs(latitude) <= 70,
            'latitude', 'Enter a latitude magnitude from 10° through 70° and select a hemisphere.');
    }

    function midnight(ms) {
        return Math.floor(ms / DAY_MS) * DAY_MS;
    }

    function iso(ms) {
        return new Date(ms).toISOString().replace('.000Z', 'Z');
    }

    function noaaTerms(utcMs) {
        const year = new Date(utcMs).getUTCFullYear();
        const january = Date.UTC(year, 0, 1);
        const yearMs = Date.UTC(year + 1, 0, 1) - january;
        const gamma = 2 * Math.PI * (utcMs - january - DAY_MS / 2) / yearMs;
        const c1 = Math.cos(gamma), s1 = Math.sin(gamma);
        const c2 = Math.cos(2 * gamma), s2 = Math.sin(2 * gamma);
        const equationOfTime = 229.18 * (0.000075 + 0.001868 * c1 - 0.032077 * s1 - 0.014615 * c2 - 0.040849 * s2);
        const declinationRad = 0.006918 - 0.399912 * c1 + 0.070257 * s1 - 0.006758 * c2 + 0.000907 * s2
            - 0.002697 * Math.cos(3 * gamma) + 0.001480 * Math.sin(3 * gamma);
        return { equationOfTime, declinationRad };
    }

    function solarTime(input) {
        const civilDay = civilMidnight(input.date);
        const timeMs = civilMillis(input.time);
        validateSite(input);
        const utcMs = civilDay + timeMs - input.offsetMinutesEast * MINUTE_MS;
        const utcDay = midnight(utcMs);
        const { equationOfTime, declinationRad } = noaaTerms(utcMs);
        const unwrapped = (utcMs - utcDay) / MINUTE_MS + 4 * input.longitude + equationOfTime;
        const carry = Math.floor(unwrapped / 1440);
        // Rounding the subtraction just before midnight can reach 1440. Keep the
        // computed day and use the previous representable minute in this case.
        const lastMinutes = Math.min(1440 - 2 ** -42, unwrapped - 1440 * carry);
        return {
            utc: iso(utcMs), apparentDate: iso(utcDay + carry * DAY_MS).slice(0, 10), lastMinutes,
            equationOfTime, declination: declinationRad / RAD, hourAngle: lastMinutes / 4 - 180,
        };
    }

    function formatApparent(date, minutes) {
        const display = iso(Date.parse(`${date}T00:00:00Z`) + Math.round(minutes * 60) * 1000);
        return display.replace('T', ' ').replace('Z', '');
    }

    const TOL = 1e-12;
    const DAYLIGHT_ALTITUDE = -0.833;
    const degrees = radians => radians / RAD;
    const zero = value => value === 0 ? 0 : value;
    const sinH = h => h === 0 || h === -180 ? 0 : Math.sin(h * RAD);
    const cosH = h => Math.abs(h) === 90 ? 0 : Math.cos(h * RAD);

    function status(value, threshold) {
        const difference = value - threshold;
        return Math.abs(difference) <= TOL ? 'at' : difference > 0 ? 'above' : 'below';
    }

    function bearing(east, north) {
        const angle = degrees(Math.atan2(east, north));
        const wrapped = angle < 0 ? angle + 360 : angle;
        return wrapped === 360 ? 0 : zero(wrapped);
    }

    function sunPosition(latitude, declination, hourAngle) {
        const phi = latitude * RAD, delta = declination * RAD;
        const sinPhi = Math.sin(phi), cosPhi = Math.cos(phi);
        const sinDelta = Math.sin(delta), cosDelta = Math.cos(delta);
        const east = zero(-cosDelta * sinH(hourAngle));
        const north = cosPhi * sinDelta - sinPhi * cosDelta * cosH(hourAngle);
        const up = sinPhi * sinDelta + cosPhi * cosDelta * cosH(hourAngle);
        const horizontal = Math.hypot(east, north);
        const altitude = degrees(Math.atan2(up, horizontal));
        return {
            vector: [east, north, up], altitude, zenith: 90 - altitude,
            azimuth: horizontal <= TOL ? null : bearing(east, north),
            azimuthReason: horizontal <= TOL ? 'Sun direction is vertical; no horizontal azimuth.' : null,
            centre: status(up, 0), daylight: status(up, Math.sin(DAYLIGHT_ALTITUDE * RAD)),
        };
    }

    function dailyRegime(latitude, declination, thresholdAltitude) {
        const phi = latitude * RAD, delta = declination * RAD;
        const a = Math.sin(phi) * Math.sin(delta), b = Math.cos(phi) * Math.cos(delta);
        const threshold = Math.sin(thresholdAltitude * RAD);
        const lower = status(a - b, threshold), upper = status(a + b, threshold);
        if (lower !== 'below') return { kind: lower === 'at' ? 'touch-lower' : 'continuous-above', rise: null, set: null, hours: 24 };
        if (upper !== 'above') return { kind: upper === 'at' ? 'touch-upper' : 'continuous-below', rise: null, set: null, hours: 0 };
        const set = degrees(Math.acos((threshold - a) / b));
        return { kind: 'crossings', rise: -set, set, hours: 2 * set / 15 };
    }

    function hourGrid(rayAt) {
        return Array.from({ length: 49 }, (_, i) => {
            const minute = 360 + i * 15, hourAngle = (minute - 720) / 4;
            return { minute, hourAngle, ray: rayAt(hourAngle) };
        });
    }

    function inGrid(hourAngle) {
        return Math.abs(hourAngle) <= 90;
    }

    function planRay(e, n) {
        const norm = Math.hypot(e, n);
        return { vector: [zero(e / norm), zero(n / norm), 0], bearing: bearing(e, n) };
    }

    function horizontalRay(latitude, hourAngle) {
        const e = Math.sin(Math.abs(latitude) * RAD) * sinH(hourAngle);
        const cos = cosH(hourAngle), q = Math.sign(latitude);
        const theta = degrees(Math.atan2(e, cos));
        return { ...planRay(e, q * cos), theta, fromNoon: zero(q * theta) };
    }

    function horizontalDial(latitude, hourAngle, sun) {
        const a = Math.abs(latitude), q = Math.sign(latitude);
        const ray = horizontalRay(latitude, hourAngle);
        return {
            planeNormal: [0, 0, 1], styleAxis: [0, q * Math.cos(a * RAD), Math.sin(a * RAD)],
            plateTilt: 0, styleInclination: a, axes: [[1, 0, 0], [0, 1, 0]],
            ray, inGrid: inGrid(hourAngle), grid: hourGrid(h => horizontalRay(latitude, h)),
            shadow: sun.centre === 'above' ? { ray, reason: null } :
                { ray: null, reason: 'Sun centre at or below the horizon; geometric marking only.' },
        };
    }

    function equatorialDial(latitude, hourAngle, declination, sun = sunPosition(latitude, declination, hourAngle)) {
        const phi = latitude * RAD, q = Math.sign(latitude);
        const noon = [0, Math.sin(phi), -Math.cos(phi)];
        const upper = [0, q * Math.cos(phi), Math.abs(Math.sin(phi))];
        const incidence = status(q * Math.sin(declination * RAD), 0);
        const face = sun.centre !== 'above' ? 'unlit' : incidence === 'at' ? 'edge-on' :
            incidence === 'above' ? 'upper' : 'lower';
        const view = face === 'lower' ? 'lower' : 'upper';
        // Noon stays up on both faces; east reverses when viewed from the other side.
        const eastSign = view === 'lower' ? -q : q;
        function rayAt(h) {
            const e = sinH(h), c = cosH(h);
            return {
                vector: [e, zero(noon[1] * c), zero(noon[2] * c)],
                screen: [zero(eastSign * e), c], fromNoon: zero(eastSign * h),
                planBearing: bearing(e, noon[1] * c),
            };
        }
        const ray = rayAt(hourAngle);
        const reason = face === 'unlit' ? 'Neither face is lit: Sun centre at or below the horizon.' :
            face === 'edge-on' ? 'Sunlight parallel to the plate; no finite ordinary axial shadow.' : null;
        return {
            planeNormal: upper, styleAxis: upper, plateTilt: 90 - Math.abs(latitude), styleInclination: 90,
            axes: [[1, 0, 0], noon], eastSign, face, view,
            ray, inGrid: inGrid(hourAngle), grid: hourGrid(rayAt), shadow: { ray: reason ? null : ray, reason },
        };
    }

    function flatRay(latitude, phase) {
        // In units of orbit radius: the observer is r radii from centre. Projection
        // along the source-to-tip line multiplies this horizontal pair by gR/(Z−g),
        // positive for a source above the style. Its value cancels for direction.
        const r = 1 - latitude / 90;
        return planRay(sinH(phase), cosH(phase) - r);
    }

    function flatDials(latitude, phase) {
        const marked = inGrid(phase);
        const dial = {
            planeNormal: [0, 0, 1], styleAxis: [0, 0, 1], plateTilt: 0, styleInclination: 90,
            axes: [[1, 0, 0], [0, 1, 0]], grid: hourGrid(h => flatRay(latitude, h)), inGrid: marked,
            ray: marked ? flatRay(latitude, phase) : null,
            reason: marked ? null : 'Outside marked hours; no synchronized flat overlay.',
        };
        return { hypothesis: 'equinox-reference', phase, horizontal: dial, equatorial: dial };
    }

    function conventional(input) {
        const time = solarTime(input);
        const { latitude, date, offsetMinutesEast } = input;
        const sun = sunPosition(latitude, time.declination, time.hourAngle);
        const noonUtc = civilMidnight(date) + (720 - offsetMinutesEast) * MINUTE_MS;
        const noonDeclination = degrees(noaaTerms(noonUtc).declinationRad);
        return {
            ...time, sun, horizontal: horizontalDial(latitude, time.hourAngle, sun),
            equatorial: equatorialDial(latitude, time.hourAngle, time.declination, sun),
            daily: {
                centre: dailyRegime(latitude, noonDeclination, 0),
                daylight: dailyRegime(latitude, noonDeclination, DAYLIGHT_ALTITUDE),
            },
        };
    }

    return { solarTime, formatApparent, conventional, sunPosition, dailyRegime, hourGrid, horizontalRay, equatorialDial, flatDials, flatRay };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = SundialScience;
