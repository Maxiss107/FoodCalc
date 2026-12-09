from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

from ninja import Schema
from pydantic import Field, field_validator, model_validator


class RecipeIngredientWeightSchema(Schema):
    amount_grams: Decimal = Field(
        ...,
        gt=Decimal("0.00"),
        max_digits=10,
        decimal_places=2,
        description="Вес позиции в граммах",
    )


class RecipeIngredientCreateSchema(RecipeIngredientWeightSchema):
    """Позиция из каталога или полуфабрикат с указанной граммовкой."""

    ingredient_id: UUID | None = Field(default=None, description="UUID ингредиента")
    sub_recipe_id: UUID | None = Field(default=None, description="UUID полуфабриката")

    @model_validator(mode="after")
    def validate_component(self) -> "RecipeIngredientCreateSchema":
        if (self.ingredient_id is None) == (self.sub_recipe_id is None):
            raise ValueError("Укажите один ингредиент или полуфабрикат.")
        return self


def _validate_unique_items(items: list[RecipeIngredientCreateSchema]) -> None:
    components = {(item.ingredient_id, item.sub_recipe_id) for item in items}
    if len(components) != len(items):
        raise ValueError("Повторяющиеся позиции в составе рецепта недопустимы.")


class RecipeIngredientOutSchema(Schema):
    """
    Pydantic-схема для вывода позиции состава рецепта в ответах API.
    Содержит расчетную стоимость и КБЖУ для указанной граммовки.
    """

    id: UUID
    ingredient_id: UUID | None = None
    ingredient_name: str | None = None
    sub_recipe_id: UUID | None = None
    sub_recipe_name: str | None = None
    amount_grams: Decimal
    cost: Decimal
    calories: Decimal
    proteins: Decimal
    fats: Decimal
    carbs: Decimal

    @staticmethod
    def resolve_ingredient_name(obj: Any) -> str | None:
        if isinstance(obj, dict):
            return obj.get("ingredient_name")
        return obj.ingredient.name if obj.ingredient_id else None

    @staticmethod
    def resolve_sub_recipe_name(obj: Any) -> str | None:
        if isinstance(obj, dict):
            return obj.get("sub_recipe_name")
        return obj.sub_recipe.name if obj.sub_recipe_id else None


class RecipeCreateSchema(Schema):
    """
    Pydantic-схема для создания нового рецепта или полуфабриката вместе с составом.
    """

    name: str = Field(
        ...,
        min_length=1,
        max_length=255,
        description="Название рецепта или полуфабриката",
    )
    instructions: str = Field(
        default="",
        description="Пошаговая текстовая инструкция приготовления",
    )
    is_semi_finished: bool = Field(
        default=False,
        description="Флаг полуфабриката (True — полуфабрикат, False — готовое блюдо)",
    )
    output_weight: Decimal | None = Field(
        default=None,
        gt=Decimal("0.00"),
        max_digits=10,
        decimal_places=2,
        description="Вес готового изделия в граммах (если не указан — сумма ингредиентов)",
    )
    safety_margin_percent: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0.00"),
        le=Decimal("100.00"),
        max_digits=5,
        decimal_places=2,
        description="Процент запаса от скачков цен на сырье (например, 5-10%)",
    )
    items: list[RecipeIngredientCreateSchema] = Field(
        default_factory=list,
        description="Список ингредиентов рецепта с граммовками",
    )

    @field_validator("name")
    @classmethod
    def validate_name_not_blank(cls, value: str) -> str:
        """Удаляет пробелы по краям и запрещает пустое название рецепта."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Recipe name cannot be blank.")
        return cleaned

    @field_validator("items")
    @classmethod
    def validate_unique_ingredients(
        cls, value: list[RecipeIngredientCreateSchema]
    ) -> list[RecipeIngredientCreateSchema]:
        _validate_unique_items(value)
        return value


class RecipeUpdateSchema(Schema):
    """
    Pydantic-схема для частичного обновления (PATCH) карточки рецепта и его состава.
    """

    name: str | None = Field(
        default=None,
        min_length=1,
        max_length=255,
        description="Название рецепта или полуфабриката",
    )
    instructions: str | None = Field(
        default=None,
        description="Пошаговая текстовая инструкция приготовления",
    )
    is_semi_finished: bool | None = Field(
        default=None,
        description="Флаг полуфабриката",
    )
    output_weight: Decimal | None = Field(
        default=None,
        gt=Decimal("0.00"),
        max_digits=10,
        decimal_places=2,
        description="Вес готового изделия в граммах",
    )
    safety_margin_percent: Decimal | None = Field(
        default=None,
        ge=Decimal("0.00"),
        le=Decimal("100.00"),
        max_digits=5,
        decimal_places=2,
        description="Процент запаса от скачков цен (%)",
    )
    items: list[RecipeIngredientCreateSchema] | None = Field(
        default=None,
        description="Обновленный состав ингредиентов рецепта",
    )

    @field_validator("name")
    @classmethod
    def validate_optional_name(cls, value: str | None) -> str | None:
        """Проверяет, что переданное название не состоит только из пробелов."""
        if value is not None:
            cleaned = value.strip()
            if not cleaned:
                raise ValueError("Recipe name cannot be blank.")
            return cleaned
        return value

    @field_validator("items")
    @classmethod
    def validate_optional_unique_ingredients(
        cls, value: list[RecipeIngredientCreateSchema] | None
    ) -> list[RecipeIngredientCreateSchema] | None:
        if value is not None:
            _validate_unique_items(value)
        return value


class RecipeOutSchema(Schema):
    """
    Pydantic-схема для сериализации карточки рецепта в ответах API.
    Включает полный блок авторасчета: вес, базовую и плановую себестоимость,
    суммарное КБЖУ, КБЖУ на 100 г и детализированный список ингредиентов.
    """

    id: UUID
    owner_id: UUID
    is_system_template: bool
    name: str
    instructions: str
    is_semi_finished: bool
    output_weight: Decimal | None
    calculated_weight: Decimal
    total_weight: Decimal
    base_cost: Decimal
    safety_margin_percent: Decimal
    planned_cost: Decimal
    total_calories: Decimal
    total_proteins: Decimal
    total_fats: Decimal
    total_carbs: Decimal
    calories_per_100g: Decimal
    proteins_per_100g: Decimal
    fats_per_100g: Decimal
    carbs_per_100g: Decimal
    items: list[RecipeIngredientOutSchema]
    created_at: datetime
    updated_at: datetime

    @staticmethod
    def resolve_is_system_template(obj: Any) -> bool:
        """Возвращает признак системного шаблона рецепта."""
        if isinstance(obj, dict):
            return bool(obj.get("is_system_template", False))
        return bool(obj.owner.is_system)

    @staticmethod
    def resolve_items(obj: Any) -> list[Any]:
        """Возвращает список связанных позиций состава рецепта (RecipeIngredient)."""
        if isinstance(obj, dict):
            return obj.get("items", [])
        return obj.items_list


# =====================================================================
# Схемы Snapshot рецепта (для интеграции с заказами в apps/orders)
# =====================================================================


class NutritionSnapshotSchema(Schema):
    """Схема фиксации показателей КБЖУ внутри снимка рецепта."""

    calories: Decimal
    proteins: Decimal
    fats: Decimal
    carbs: Decimal


class RecipeIngredientSnapshotSchema(Schema):
    """
    Схема фиксации параметров одного ингредиента на момент создания заказа.
    Хранит закупочную цену, фасовку и стоимость граммовки в момент сделки.
    """

    ingredient_id: UUID
    ingredient_name: str
    amount_grams: Decimal
    purchase_price: Decimal
    package_weight: Decimal
    item_cost: Decimal


class RecipeSnapshotSchema(Schema):
    """
    Полная схема неизменяемого снимка (snapshot) рецепта для хранения в OrderItem.
    Используется при создании заказа через метод recipe.to_snapshot().
    """

    recipe_id: UUID
    name: str
    is_semi_finished: bool
    instructions: str
    total_weight: Decimal
    base_cost: Decimal
    safety_margin_percent: Decimal
    planned_cost: Decimal
    nutrition_total: NutritionSnapshotSchema
    nutrition_per_100g: NutritionSnapshotSchema
    items: list[RecipeIngredientSnapshotSchema]
