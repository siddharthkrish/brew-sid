import assert from 'node:assert/strict';
import { phaseSpecs } from '../domain/phaseSpec';

const [fill, soak, pour] = phaseSpecs({
  steps: [
    { name: 'fill', pump: 'flow', flow: 6, seconds: 15, weight: 0.5, exit: { type: 'pressure', condition: 'over', value: 2 } },
    { name: 'soak', pump: 'flow', flow: 0, seconds: 15, weight: 4 },
    { name: 'pour', pump: 'flow', flow: 1.5, temperature: 89, seconds: 60, volume: 42 }
  ]
}, { stopWeight: 32 });

assert.equal(fill?.spec, '6 ml/s · above 2 bar or 15 s or 0.5 g');
assert.equal(soak?.spec, '0 ml/s · 15 s or 4 g');
assert.equal(pour?.spec, '1.5 ml/s at 89°C · 60 s or 42 ml or 32 g total');
console.log('ok - phase specifications include competing step exits and the workflow yield');
