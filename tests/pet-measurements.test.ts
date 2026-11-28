import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageParts, birthDateFromAge, convertWeight, formatPetAge, formatPetWeight, weightInKilograms } from '../src/lib/pet-measurements';

test('combined ages respect completed months, leap days and month ends', () => {
  assert.equal(birthDateFromAge('2', '3', '2026-11-27'), '2024-08-27');
  assert.equal(formatPetAge('2024-08-27', '2026-11-27'), '2 años y 3 meses');
  assert.deepEqual(ageParts('2024-08-28', '2026-11-27'), { years: 2, months: 2 });
  assert.equal(birthDateFromAge('', '1', '2025-03-31'), '2025-02-28');
  assert.equal(birthDateFromAge('1', '', '2024-02-29'), '2023-02-28');
  assert.equal(formatPetAge('2024-02-29', '2025-02-28'), '1 año');
  assert.equal(formatPetAge('2026-11-27', '2026-11-27'), 'Menos de 1 mes');
  assert.equal(birthDateFromAge('', '', '2026-11-27'), null);
  assert.equal(birthDateFromAge('0', '0', '2026-11-27'), '2026-11-27');
  assert.equal(ageParts('2026-02-30', '2026-11-27'), null);
  assert.equal(ageParts('2026-11-28', '2026-11-27'), null);
  for (const [years, months] of [['-1', '0'], ['1.5', '0'], ['1', '12'], ['301', '0']]) {
    assert.throws(() => birthDateFromAge(years, months));
  }
});

test('grams and kilograms store the same weight, including small exotic pets', () => {
  assert.equal(weightInKilograms(250, 'g'), 0.25);
  assert.equal(weightInKilograms(0.1, 'g'), 0.0001);
  assert.equal(weightInKilograms(4.5, 'kg'), 4.5);
  assert.equal(weightInKilograms('', 'g'), null);
  assert.equal(convertWeight(0.25, 'kg', 'g'), 250);
  assert.equal(convertWeight(250, 'g', 'kg'), 0.25);
  assert.equal(convertWeight('', 'kg', 'g'), '');
  assert.equal(formatPetWeight(0.25), '250 g');
  assert.equal(formatPetWeight(4.5), '4.5 kg');
  for (const value of [0, -1, Infinity, NaN]) assert.throws(() => weightInKilograms(value, 'g'));
});
