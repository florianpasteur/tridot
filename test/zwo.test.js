import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseZwo } from '../src/index.js';

// Hand-written, following the layout of Tridot's exports.
const bike = `<workout_file>
<author>Coach</author>
<name>Intervals &amp; spin-ups</name>
<description>Two &lt;hard&gt; efforts. It&apos;s short.</description>
<sportType>bike</sportType>
<ftpOverride>250</ftpOverride>
<tags></tags>
<workout>
<SteadyState Cadence="90" Duration="90" Power="0.68"></SteadyState>
<SteadyState Cadence="115" Duration="30" Power="1.0">
<textevent message="Spin &quot;fast&quot; > 100 rpm" timeoffset="0"></textevent>
<textevent message="Ease off" timeoffset="20"/>
</SteadyState>
</workout>
</workout_file>
`;

const swim = `<workout_file>
<sportType>swim</sportType>
<tags></tags>
<workout>
<SteadyState Distance="600" Duration="600" Zone="1">
<textevent message="Warmup"></textevent>
</SteadyState>
<SteadyState Distance="13" Zone="3">
<textevent message="Free Z3"></textevent>
</SteadyState>
</workout>
</workout_file>
`;

describe('parseZwo', () => {
    it('reads the header', () => {
        const profile = parseZwo(bike);

        assert.equal(profile.sport, 'bike');
        assert.equal(profile.name, 'Intervals & spin-ups');
        assert.equal(profile.description, "Two <hard> efforts. It's short.");
        assert.equal(profile.ftp, 250);
    });

    it('reads segments in order, each with its messages', () => {
        const { segments } = parseZwo(bike);

        assert.equal(segments.length, 2);
        assert.deepEqual(segments[0], {
            type: 'SteadyState',
            durationSeconds: 90,
            distance: null,
            power: 0.68,
            zone: null,
            cadence: 90,
            messages: [],
            attributes: { Cadence: '90', Duration: '90', Power: '0.68' },
        });
        assert.deepEqual(segments[1].messages, [
            { text: 'Spin "fast" > 100 rpm', offsetSeconds: 0 },
            { text: 'Ease off', offsetSeconds: 20 },
        ]);
    });

    it('reads swim steps, which may have no duration', () => {
        const profile = parseZwo(swim);

        assert.equal(profile.ftp, null);
        assert.equal(profile.name, null);
        assert.deepEqual(
            profile.segments.map(({ distance, durationSeconds, zone }) => [distance, durationSeconds, zone]),
            [[600, 600, 1], [13, null, 3]]
        );
        assert.equal(profile.segments[1].messages[0].offsetSeconds, null);
    });

    it('keeps other step types, with all their attributes', () => {
        const { segments } = parseZwo(
            '<workout_file><workout><Ramp Duration="60" PowerLow="0.5" PowerHigh="0.9"/>'
            + '<!-- <SteadyState/> --><FreeRide Duration="30"/></workout></workout_file>'
        );

        assert.deepEqual(segments.map((segment) => segment.type), ['Ramp', 'FreeRide']);
        assert.equal(segments[0].attributes.PowerHigh, '0.9');
        assert.equal(segments[0].power, null);
    });

    it('accepts a workout without steps', () => {
        assert.deepEqual(parseZwo('<workout_file><workout/></workout_file>').segments, []);
        assert.deepEqual(parseZwo('<workout_file><workout></workout></workout_file>').segments, []);
    });

    it('rejects anything else', () => {
        for (const input of ['', '{"code":"100"}', '<html></html>']) {
            assert.throws(() => parseZwo(input), /not a ZWO/);
        }
    });
});
