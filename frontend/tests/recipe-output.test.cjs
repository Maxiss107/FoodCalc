const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const ts = require('typescript');

// Uses the project's TypeScript compiler and Node's built-in test runner.
const cache = new Map();
function loadTypeScript(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
    fileName: file,
  }).outputText;
  const module = { exports: {} };
  cache.set(file, module);
  const requireLocal = (name) => {
    assert.ok(name.startsWith('.'), 'These helpers must not import runtime packages');
    return loadTypeScript(path.resolve(path.dirname(file), `${name}.ts`));
  };
  vm.runInThisContext(`(function(module, exports, require) {\n${compiled}\n})`, { filename: file })(
    module, module.exports, requireLocal,
  );
  return module.exports;
}

const { buildRecipePayload, RecipeValidationError, MAX_WEIGHT } = loadTypeScript(
  path.resolve(__dirname, '../src/features/recipes/utils/recipePayload.ts'),
);
const form = (overrides = {}) => ({
  title: 'Рецепт', instructions: '', isSemiFinished: false, safetyMarginPercent: 0,
  outputWeight: null,
  rows: [{ ingredientId: 'ingredient', amount: 1000 }],
  availableComponentIds: ['ingredient', 'ingredient2'],
  ...overrides,
});

test('renaming an automatic recipe keeps null rather than freezing its current output', () => {
  const payload = buildRecipePayload(form({ title: 'Новое название' }));
  assert.equal(payload.name, 'Новое название');
  assert.equal(payload.output_weight, null);
  assert.deepEqual(payload.items, [{ ingredient_id: 'ingredient', amount_grams: 1000 }]);
});

test('changing composition keeps output automatic and sends the new ingredient amount', () => {
  const payload = buildRecipePayload(form({ rows: [{ ingredientId: 'ingredient', amount: 250.25 }] }));
  assert.equal(payload.output_weight, null);
  assert.equal(payload.items[0].amount_grams, 250.25);
});

test('decimal automatic output is accepted without floating-point precision errors', () => {
  const payload = buildRecipePayload(form({ rows: [
    { ingredientId: 'ingredient', amount: 0.1 },
    { ingredientId: 'ingredient2', amount: 0.2 },
  ] }));
  assert.equal(payload.output_weight, null);
  assert.deepEqual(payload.items.map((row) => row.amount_grams), [0.1, 0.2]);
});

test('manual output remains explicit even when equal to the sum of ingredient weights', () => {
  assert.equal(buildRecipePayload(form({ outputWeight: 1000 })).output_weight, 1000);
  assert.equal(buildRecipePayload(form({ outputWeight: 123.45 })).output_weight, 123.45);
});

test('manual zero must be rejected instead of selecting automatic output', () => {
  assert.throws(() => buildRecipePayload(form({ outputWeight: 0 })), RecipeValidationError);
});

test('manual output still rejects nonfinite, negative, excessive and overprecise values', () => {
  for (const outputWeight of [NaN, Infinity, -1, MAX_WEIGHT + 0.01, 0.001, 12.345]) {
    assert.throws(() => buildRecipePayload(form({ outputWeight })), RecipeValidationError);
  }
});

test('automatic output rejects the sum exceeding the API weight limit', () => {
  assert.throws(() => buildRecipePayload(form({ rows: [
    { ingredientId: 'ingredient', amount: MAX_WEIGHT },
    { ingredientId: 'ingredient2', amount: 0.01 },
  ] })), RecipeValidationError);
});

test('automatic output still validates empty and invalid ingredient quantities', () => {
  assert.throws(() => buildRecipePayload(form({ rows: [] })), RecipeValidationError);
  for (const amount of [0, -1, NaN, Infinity, MAX_WEIGHT + 0.01, 0.001]) {
    assert.throws(() => buildRecipePayload(form({ rows: [{ ingredientId: 'ingredient', amount }] })), RecipeValidationError);
  }
});

test('automatic output still rejects missing and duplicate components', () => {
  assert.throws(() => buildRecipePayload(form({ rows: [{ ingredientId: 'missing', amount: 100 }] })), RecipeValidationError);
  assert.throws(() => buildRecipePayload(form({ availableComponentIds: [] })), RecipeValidationError);
  assert.throws(() => buildRecipePayload(form({ rows: [
    { ingredientId: 'ingredient', amount: 100 },
    { ingredientId: 'ingredient', amount: 200 },
  ] })), RecipeValidationError);
});
