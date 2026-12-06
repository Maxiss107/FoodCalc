from collections.abc import Iterator
from decimal import ROUND_HALF_UP, Decimal
from fractions import Fraction
from typing import Any
from uuid import UUID

from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from apps.catalog.models import Ingredient
from core.models import CoreModel, OwnedModel

TWO_PLACES = Decimal("0.01")
HUNDRED = Decimal("100.00")
USED_COMPONENT_MESSAGE = "Этот полуфабрикат входит в состав другого рецепта."


class RecipeOutputWeightError(ValueError):
    """Невозможно рассчитать рецепт на заданный вес без веса выхода."""


def _snapshot_decimal(value: Decimal | Fraction) -> str:
    if isinstance(value, Decimal):
        return str(value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP))
    whole, hundredths = divmod(int(abs(value) * 100 + Fraction(1, 2)), 100)
    sign = "-" if value < 0 else ""
    return f"{sign}{whole}.{hundredths:02d}"


def recipe_path_exists(start_ids: set[UUID], target_id: UUID) -> bool:
    pending = start_ids
    visited: set[UUID] = set()
    while pending:
        if target_id in pending:
            return True
        visited |= pending
        pending = (
            set(
                RecipeIngredient.objects.filter(
                    recipe_id__in=pending, sub_recipe_id__isnull=False
                ).values_list("sub_recipe_id", flat=True)
            )
            - visited
        )
    return False


class Recipe(OwnedModel):
    """
    Модель технологической карты рецепта или переиспользуемого полуфабриката.

    Наследование от OwnedModel обеспечивает:
    - первичный ключ id (UUID v4), метки времени created_at и updated_at;
    - поле owner (ссылка на аккаунт мастера или системного пользователя
      для встроенных шаблонов рецептов).

    Обеспечивает автоматический расчет итогового веса, базовой и плановой
    себестоимости (с учетом процента запаса), пищевой ценности (КБЖУ) на
    весь выход и на 100 грамм, а также генерацию снимка данных (snapshot)
    для фиксации параметров при создании заказа.
    """

    name = models.CharField(
        max_length=255,
        verbose_name="Recipe name",
    )
    instructions = models.TextField(
        blank=True,
        default="",
        verbose_name="Cooking instructions",
    )
    is_semi_finished = models.BooleanField(
        default=False,
        verbose_name="Is semi-finished product",
    )
    output_weight = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0.01"))],
        verbose_name="Custom output weight (grams)",
    )
    safety_margin_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
        blank=True,
        validators=[
            MinValueValidator(Decimal("0.00")),
            MaxValueValidator(Decimal("100.00")),
        ],
        verbose_name="Price safety margin (%)",
    )

    ingredients = models.ManyToManyField(
        Ingredient,
        through="RecipeIngredient",
        through_fields=("recipe", "ingredient"),
        related_name="recipes",
        verbose_name="Ingredients",
    )

    class Meta(OwnedModel.Meta):
        verbose_name = "Recipe"
        verbose_name_plural = "Recipes"
        constraints = (
            models.CheckConstraint(
                condition=(
                    models.Q(output_weight__isnull=True)
                    | models.Q(output_weight__gt=Decimal("0.00"))
                ),
                name="recipe_output_weight_gt_0_or_null",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(safety_margin_percent__gte=Decimal("0.00"))
                    & models.Q(safety_margin_percent__lte=HUNDRED)
                ),
                name="recipe_safety_margin_between_0_and_100",
            ),
        )

    def __str__(self) -> str:
        kind = "Semi-finished" if self.is_semi_finished else "Recipe"
        return f"{self.name} ({kind})"

    def clean(self) -> None:
        super().clean()
        if not self.is_semi_finished and self.sub_recipe_usages.exists():
            raise ValidationError({"is_semi_finished": USED_COMPONENT_MESSAGE})

    @property
    def items_list(self) -> list["RecipeIngredient"]:
        if hasattr(self, "prefetched_items"):
            return self.prefetched_items
        return list(self.recipe_ingredients.select_related("ingredient", "sub_recipe"))

    @property
    def calculated_weight(self) -> Decimal:
        """Сумма граммовок всех входящих в рецепт ингредиентов."""
        total = sum(
            (item.amount_grams for item in self.items_list),
            start=Decimal("0.00"),
        )
        return total.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    @property
    def total_weight(self) -> Decimal:
        """
        Итоговый вес готового изделия в граммах.
        Если задан ручной вес выхода (output_weight), возвращает его;
        иначе возвращает сумму граммовок ингредиентов (calculated_weight).
        """
        if self.output_weight and self.output_weight > Decimal("0.00"):
            return self.output_weight.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
        return self.calculated_weight

    @property
    def base_cost(self) -> Decimal:
        """Чистая себестоимость всех ингредиентов рецепта без учета процента запаса."""
        total = sum(
            (item.cost for item in self.items_list),
            start=Decimal("0.00"),
        )
        return total.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    @property
    def planned_cost(self) -> Decimal:
        """
        Плановая себестоимость рецепта с учетом процента запаса (safety_margin_percent)
        для защиты от скачков цен на сырье.
        """
        multiplier = Decimal("1.00") + (self.safety_margin_percent / HUNDRED)
        return (self.base_cost * multiplier).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    @property
    def total_calories(self) -> Decimal:
        """Суммарная калорийность всего блюда (ккал)."""
        total = sum((item.calories for item in self.items_list), start=Decimal("0.00"))
        return total.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    @property
    def total_proteins(self) -> Decimal:
        """Суммарное количество белков во всем блюде (г)."""
        total = sum((item.proteins for item in self.items_list), start=Decimal("0.00"))
        return total.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    @property
    def total_fats(self) -> Decimal:
        """Суммарное количество жиров во всем блюде (г)."""
        total = sum((item.fats for item in self.items_list), start=Decimal("0.00"))
        return total.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    @property
    def total_carbs(self) -> Decimal:
        """Суммарное количество углеводов во всем блюде (г)."""
        total = sum((item.carbs for item in self.items_list), start=Decimal("0.00"))
        return total.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    @property
    def calories_per_100g(self) -> Decimal:
        """Калорийность на 100 грамм готового продукта (ккал)."""
        weight = self.total_weight
        if weight <= Decimal("0.00"):
            return Decimal("0.00")
        return ((self.total_calories / weight) * HUNDRED).quantize(
            TWO_PLACES, rounding=ROUND_HALF_UP
        )

    @property
    def proteins_per_100g(self) -> Decimal:
        """Белки на 100 грамм готового продукта (г)."""
        weight = self.total_weight
        if weight <= Decimal("0.00"):
            return Decimal("0.00")
        return ((self.total_proteins / weight) * HUNDRED).quantize(
            TWO_PLACES, rounding=ROUND_HALF_UP
        )

    @property
    def fats_per_100g(self) -> Decimal:
        """Жиры на 100 грамм готового продукта (г)."""
        weight = self.total_weight
        if weight <= Decimal("0.00"):
            return Decimal("0.00")
        return ((self.total_fats / weight) * HUNDRED).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    @property
    def carbs_per_100g(self) -> Decimal:
        """Углеводы на 100 грамм готового продукта (г)."""
        weight = self.total_weight
        if weight <= Decimal("0.00"):
            return Decimal("0.00")
        return ((self.total_carbs / weight) * HUNDRED).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    def _ingredient_amounts[Amount: (Decimal, Fraction)](
        self, factor: Amount
    ) -> Iterator[tuple[Ingredient, Amount]]:
        number = type(factor)
        for item in self.items_list:
            if item.ingredient_id is not None:
                yield item.ingredient, number(item.amount_grams) * factor
            else:
                yield from item.sub_recipe._ingredient_amounts(
                    factor * item._sub_recipe_factor(number)
                )

    def _ingredient_totals[Amount: (Decimal, Fraction)](
        self, factor: Amount
    ) -> list[tuple[Ingredient, Amount]]:
        totals: dict[UUID, tuple[Ingredient, Amount]] = {}
        zero = type(factor)(0)
        for ingredient, amount in self._ingredient_amounts(factor):
            _, previous = totals.get(ingredient.id, (ingredient, zero))
            totals[ingredient.id] = (ingredient, previous + amount)
        return list(totals.values())

    @staticmethod
    def _snapshot_items(
        priced_ingredients: list[tuple[Ingredient, Decimal | Fraction, Decimal | Fraction]],
    ) -> list[dict[str, str]]:
        return [
            {
                "ingredient_id": str(ingredient.id),
                "ingredient_name": ingredient.name,
                "amount_grams": _snapshot_decimal(amount),
                "purchase_price": str(ingredient.purchase_price),
                "package_weight": str(ingredient.package_weight),
                "item_cost": _snapshot_decimal(cost),
            }
            for ingredient, amount, cost in priced_ingredients
        ]

    def _weighted_snapshot_fields(self, weight_grams: Decimal) -> dict[str, Any]:
        recipe_weight = self.total_weight
        if recipe_weight <= 0:
            raise RecipeOutputWeightError(
                "Для расчёта по весу у рецепта должен быть указан вес выхода."
            )

        # Ratios of Decimal inputs can repeat. Keep them exact through half-cent rounding.
        weight = Fraction(weight_grams)
        ingredient_totals = self._ingredient_totals(weight / Fraction(recipe_weight))
        priced_ingredients = [
            (
                ingredient,
                amount,
                amount * Fraction(ingredient.purchase_price) / Fraction(ingredient.package_weight),
            )
            for ingredient, amount in ingredient_totals
        ]
        base_cost = sum((cost for _, _, cost in priced_ingredients), start=Fraction(0))
        cost_multiplier = 1 + Fraction(self.safety_margin_percent) / 100
        nutrition_total = {
            name: sum(
                (
                    Fraction(getattr(ingredient, name)) * amount
                    for ingredient, amount in ingredient_totals
                ),
                start=Fraction(0),
            )
            / 100
            for name in ("calories", "proteins", "fats", "carbs")
        }
        return {
            "total_weight": _snapshot_decimal(weight_grams),
            "base_cost": _snapshot_decimal(base_cost),
            "planned_cost": _snapshot_decimal(base_cost * cost_multiplier),
            "nutrition_total": {
                name: _snapshot_decimal(value) for name, value in nutrition_total.items()
            },
            "nutrition_per_100g": {
                name: _snapshot_decimal(value * 100 / weight)
                for name, value in nutrition_total.items()
            },
            "items": self._snapshot_items(priced_ingredients),
        }

    def to_snapshot(self, *, weight_grams: Decimal | None = None) -> dict[str, Any]:
        """
        Формирует неизменяемый снимок (snapshot) рецепта и его состава со всеми
        текущими ценами, граммовками и КБЖУ для сохранения в карточке заказа (OrderItem).
        Гарантирует, что будущие изменения цен или рецептуры в каталоге не исказят
        историю и план-факт созданного заказа.
        """
        metadata = {
            "recipe_id": str(self.id),
            "name": self.name,
            "is_semi_finished": self.is_semi_finished,
            "instructions": self.instructions,
            "safety_margin_percent": str(self.safety_margin_percent),
        }
        if weight_grams is not None:
            return metadata | self._weighted_snapshot_fields(weight_grams)

        return metadata | {
            "total_weight": str(self.total_weight),
            "base_cost": str(self.base_cost),
            "planned_cost": str(self.planned_cost),
            "nutrition_total": {
                "calories": str(self.total_calories),
                "proteins": str(self.total_proteins),
                "fats": str(self.total_fats),
                "carbs": str(self.total_carbs),
            },
            "nutrition_per_100g": {
                "calories": str(self.calories_per_100g),
                "proteins": str(self.proteins_per_100g),
                "fats": str(self.fats_per_100g),
                "carbs": str(self.carbs_per_100g),
            },
            "items": self._snapshot_items(
                [
                    (ingredient, amount, ingredient.price_per_gram * amount)
                    for ingredient, amount in self._ingredient_totals(Decimal("1.00"))
                ]
            ),
        }


class RecipeIngredient(CoreModel):
    """Позиция состава с ингредиентом или полуфабрикатом."""

    recipe = models.ForeignKey(
        Recipe,
        on_delete=models.CASCADE,
        related_name="recipe_ingredients",
        verbose_name="Recipe",
    )
    ingredient = models.ForeignKey(
        Ingredient,
        on_delete=models.CASCADE,
        related_name="recipe_usages",
        null=True,
        blank=True,
        verbose_name="Ingredient",
    )
    sub_recipe = models.ForeignKey(
        "recipes.Recipe",
        on_delete=models.RESTRICT,
        related_name="sub_recipe_usages",
        null=True,
        blank=True,
        verbose_name="Semi-finished recipe",
    )
    amount_grams = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
        verbose_name="Amount in recipe (grams)",
    )

    class Meta(CoreModel.Meta):
        verbose_name = "Recipe ingredient"
        verbose_name_plural = "Recipe ingredients"
        constraints = (
            models.UniqueConstraint(
                fields=["recipe", "ingredient"],
                name="unique_recipe_ingredient",
            ),
            models.UniqueConstraint(
                fields=["recipe", "sub_recipe"],
                name="unique_recipe_sub_recipe",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(ingredient__isnull=False, sub_recipe__isnull=True)
                    | models.Q(ingredient__isnull=True, sub_recipe__isnull=False)
                ),
                name="recipe_item_one_component",
            ),
            models.CheckConstraint(
                condition=models.Q(sub_recipe__isnull=True)
                | ~models.Q(recipe=models.F("sub_recipe")),
                name="recipe_item_not_own_sub_recipe",
            ),
            models.CheckConstraint(
                condition=models.Q(amount_grams__gt=Decimal("0.00")),
                name="recipe_ingredient_amount_grams_gt_0",
            ),
        )

    def __str__(self) -> str:
        component = self.ingredient or self.sub_recipe
        return f"{component.name if component else ''} — {self.amount_grams}g in {self.recipe.name}"

    def clean(self) -> None:
        super().clean()
        if not self.sub_recipe_id or not self.recipe_id:
            return

        child = self.sub_recipe
        if not child.is_semi_finished or (
            child.owner_id != self.recipe.owner_id and not child.owner.is_system
        ):
            raise ValidationError({"sub_recipe": "Выбранный полуфабрикат недоступен."})
        if recipe_path_exists({child.id}, self.recipe_id):
            raise ValidationError({"sub_recipe": "Состав рецепта не должен содержать циклы."})

    @property
    def sub_recipe_factor(self) -> Decimal:
        return self._sub_recipe_factor(Decimal)

    def _sub_recipe_factor[Amount: (Decimal, Fraction)](self, number: type[Amount]) -> Amount:
        weight = number(self.sub_recipe.total_weight)
        return number(self.amount_grams) / weight if weight > 0 else number(0)

    @property
    def cost(self) -> Decimal:
        if self.ingredient_id is not None:
            value = self.ingredient.price_per_gram * self.amount_grams
        else:
            value = self.sub_recipe.base_cost * self.sub_recipe_factor
        return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    def _nutrition(self, name: str) -> Decimal:
        if self.ingredient_id is not None:
            value = getattr(self.ingredient, name) * self.amount_grams / HUNDRED
        else:
            value = getattr(self.sub_recipe, f"total_{name}") * self.sub_recipe_factor
        return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)

    @property
    def calories(self) -> Decimal:
        return self._nutrition("calories")

    @property
    def proteins(self) -> Decimal:
        return self._nutrition("proteins")

    @property
    def fats(self) -> Decimal:
        return self._nutrition("fats")

    @property
    def carbs(self) -> Decimal:
        return self._nutrition("carbs")
