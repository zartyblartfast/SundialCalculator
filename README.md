# Sundial Calculator

Open `index.html` directly in a modern browser. The calculator runs offline: no build, installation, location access or network connection is needed.

## Inputs and interpretation

The default is a historical example: 2024-06-21 15:00 with UTC+01:00 at 20° N, 15° E. Enter the effective UTC offset in minutes, including any daylight-saving adjustment exactly once. The calculator does not infer a time zone or decide whether a civil clock reading was repeated or skipped. Supported civil dates are 1901–2099; longitude is east-positive in [−180°, 180°).

The conventional model uses NOAA's approximate equation of time and declination, sampled in UTC. It distinguishes the geometric horizon, the approximate daylight threshold and whether a finite ideal shadow direction exists. Daily regimes use declination at local civil noon and do not predict exact sunrise or sunset times.

The representative flat-plane hypothesis is a conditional equinox geometry synchronized to conventional apparent solar time for comparison only. Its horizontal and equatorial analogues are the same instrument. It does not predict civil time, seasons or visibility. The diagrams are not to scale, fabrication guidance or observational evidence. Drawing size and numerals do not affect calculations.

## Run regression tests

From the repository root, using an existing Node.js 22 or newer installation:

```sh
node --test
```

The tests check scientific fixtures, analytic invariants, the static shell and the real presentation handlers against a minimal DOM harness. They do not replace browser checks of native controls, accessibility, asset requests or layout.
