const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ts = require('typescript');

const sourceFile = path.resolve(__dirname, '../src/utils/recipeCalculations.ts');
const compiled = ts.transpileModule(fs.readFileSync(sourceFile, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
  fileName: sourceFile,
}).outputText;
const loaded = { exports: {} };
vm.runInThisContext(`(function(module, exports) {\n${compiled}\n})`, { filename: sourceFile })(
  loaded, loaded.exports,
);
const { calculatePortion, sumDecimals, applySafetyMargin } = loaded.exports;

test('ingredient portions use the purchase price and package weight before rounding', () => {
  assert.equal(calculatePortion('4.00', 1000, '1000.00'), 4);
  assert.equal(calculatePortion('4.00', 100, '1000.00'), 0.4);
  assert.equal(calculatePortion('1.00', 1000, '3000.00'), 0.33);
});

test('each recipe row rounds half a kopeck up before rows are summed', () => {
  const rows = [
    calculatePortion('1.00', '0.50', '100.00'),
    calculatePortion('1.00', '0.50', '100.00'),
  ];
  assert.deepEqual(rows, [0.01, 0.01]);
  assert.equal(sumDecimals(rows), 0.02);
  assert.equal(applySafetyMargin(sumDecimals(rows), 25), 0.03);
});

test('the recipe safety margin preserves cents and does not change ingredient row costs', () => {
  const rowCost = calculatePortion('4.00', 1000, '1000.00');
  assert.equal(rowCost, 4);
  assert.equal(applySafetyMargin(rowCost, 10), 4.4);
  assert.equal(applySafetyMargin(0.05, 10), 0.06);
  assert.equal(sumDecimals([0.1, 0.2]), 0.3);
});

test('subrecipe portions use the base cost and original total nutrition', () => {
  const basePortion = calculatePortion('1.01', 200, '300.00');
  assert.equal(basePortion, 0.67);
  assert.equal(applySafetyMargin(basePortion, 10), 0.74);
  assert.equal(calculatePortion('10.01', 200, '300.00'), 6.67);
  assert.equal(calculatePortion('0.01', 200, '300.00'), 0.01);
});

test('nonfinite quantities are rejected and a subrecipe without output contributes zero', () => {
  for (const amount of [NaN, Infinity, -Infinity]) {
    assert.throws(() => calculatePortion('4.00', amount, '1000.00'));
  }
  assert.equal(calculatePortion('4.00', 100, '0.00'), 0);
});
