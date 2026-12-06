/* Run with node --test tests/recipe-api-rounding.test.cjs. No browser or API required. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');

const helperFile = path.resolve(__dirname, '../src/utils/recipeCalculations.ts');
const compiled = ts.transpileModule(fs.readFileSync(helperFile, 'utf8'), {
  fileName: helperFile,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText;
const loaded = { exports: {} };
vm.runInThisContext(`(function(exports, require, module) {\n${compiled}\n})`, { filename: helperFile })(
  loaded.exports, require, loaded,
);
const {
  calculateIngredientCost, calculateSubRecipePortion, calculatePortion,
  sumDecimals, applySafetyMargin, calculateWeightedRecipe,
} = loaded.exports;

test('Standard ingredient row reproduces confirmed API Decimal boundary at 0.005', () => {
  assert.equal(calculatePortion('1.00', '0.24', '48.00'), 0.01);
  assert.equal(calculateIngredientCost('1.00', '0.24', '48.00'), 0);
});

test('Ordinary finite-decimal half-cent still rounds up', () => {
  assert.equal(calculateIngredientCost('1.00', '0.50', '100.00'), 0.01);
  assert.equal(calculateIngredientCost('4.00', '1000.00', '1000.00'), 4);
  assert.equal(calculateIngredientCost('11.00', '1.00', '200.00'), 0.06);
});

test('Sub-recipe rows use value * Decimal(amount / output), including the exact half boundary', () => {
  assert.equal(calculatePortion('0.24', '1.00', '48.00'), 0.01);
  assert.equal(calculateSubRecipePortion('0.24', '1.00', '48.00'), 0);
  assert.equal(calculateSubRecipePortion('1.00', '0.24', '48.00'), 0.01);
  assert.equal(calculateIngredientCost('0.24', '1.00', '48.00'), 0.01);
});

test('Signed results round symmetrically and zero output stays zero', () => {
  for (const calculate of [calculateIngredientCost, calculateSubRecipePortion]) {
    assert.equal(calculate('-1.00', '0.50', '100.00'), -0.01);
    assert.equal(calculate('1.00', '-0.50', '100.00'), -0.01);
    assert.equal(calculate('1.00', '1.00', '0.00'), 0);
    assert.equal(calculate('1.00', '1.00', '-1.00'), 0);
    assert.equal(Object.is(calculate('0.00', '-1.00', '1.00'), -0), false);
  }
  assert.equal(calculateIngredientCost('-1.00', '0.24', '48.00'), 0);
  assert.equal(calculateSubRecipePortion('-0.24', '1.00', '48.00'), 0);
});

test('Invalid and unrepresentable source values produce a calculation error', () => {
  for (const calculate of [calculateIngredientCost, calculateSubRecipePortion]) {
    assert.throws(() => calculate(NaN, 1, 1));
    assert.throws(() => calculate(1, Infinity, 1));
    assert.throws(() => calculate(1, 1, 'invalid'));
    assert.throws(() => calculate('99999999.99', '99999999.99', '0.01'));
  }
});

test('Rounded row sums and parent safety margin remain unchanged', () => {
  const first = calculateIngredientCost('1.00', '1.00', '200.00');
  const second = calculateIngredientCost('1.00', '1.00', '200.00');
  assert.equal(sumDecimals([first, second]), 0.02);
  assert.equal(applySafetyMargin(sumDecimals([first, second]), 25), 0.03);
  assert.equal(calculateSubRecipePortion('4.03', '60.00', '120.00'), 2.02);
});

test('Exact helper remains available for price displays and raw ingredient nutrition', () => {
  assert.equal(calculatePortion('4.00', '1000.00', '1000.00'), 4);
  assert.equal(calculatePortion('0.50', '1.00', '100.00'), 0.01);
  assert.equal(calculatePortion('1.50', '1.00', '100.00'), 0.02);
  assert.equal(calculatePortion('2.50', '1.00', '100.00'), 0.03);
  assert.equal(calculatePortion('3.50', '1.00', '100.00'), 0.04);
});

test('Weighted orders continue exact scaling: 13 kg at 1 ruble per 3000 g costs 4.33', () => {
  const recipe = {
    id: 'recipe', total_weight: '1000.00', safety_margin_percent: '0.00',
    items: [{ ingredient_id: 'ingredient', amount_grams: '1000.00' }],
  };
  const ingredient = {
    id: 'ingredient', purchase_price: '1.00', package_weight: '3000.00',
    calories: '15.00', proteins: '1.00', fats: '1.00', carbs: '1.00',
  };
  assert.deepEqual(calculateWeightedRecipe(recipe.id, 13000, [recipe], [ingredient]), {
    plannedCost: 4.33, macros: { calories: 1950, proteins: 130, fats: 130, carbs: 130 },
  });
});

test('Weighted order half-cent stays exact instead of inheriting standard recipe Decimal rounding', () => {
  const recipe = {
    id: 'recipe', total_weight: '0.24', safety_margin_percent: '0.00',
    items: [{ ingredient_id: 'ingredient', amount_grams: '0.24' }],
  };
  const ingredient = { id: 'ingredient', purchase_price: '1.00', package_weight: '48.00' };
  assert.equal(calculateWeightedRecipe(recipe.id, 0.24, [recipe], [ingredient]).plannedCost, 0.01);
  assert.equal(calculateIngredientCost('1.00', '0.24', '48.00'), 0);
});

const referencePath = process.env.FOODCALC_DECIMAL_REFERENCE
  || path.join(__dirname, 'fixtures/decimal-prec28-reference.json');
test('Reproducible Python Decimal(prec=28, HALF_EVEN) reference grid', () => {
  const reference = JSON.parse(fs.readFileSync(referencePath, 'utf8'));
  for (const row of reference.cases) {
    const calculate = row.kind === 'ingredient' ? calculateIngredientCost : calculateSubRecipePortion;
    const describe = `${row.kind}: ${row.value}, ${row.amount}, ${row.weight}`;
    if (row.exceeds_safe_number) {
      assert.throws(() => calculate(row.value, row.amount, row.weight), undefined, describe);
    } else {
      assert.equal(calculate(row.value, row.amount, row.weight), Number(row.expected) || 0, describe);
    }
  }
  console.log(`Compared ${reference.cases.length} independent Python Decimal reference cases`);
});
