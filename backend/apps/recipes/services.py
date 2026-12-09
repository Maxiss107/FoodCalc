from uuid import UUID

from django.db import transaction
from django.db.models import Prefetch, Q, QuerySet, RestrictedError
from ninja.errors import HttpError

from apps.accounts.models import User
from apps.catalog.models import Ingredient
from apps.recipes.models import (
    USED_COMPONENT_MESSAGE,
    Recipe,
    RecipeIngredient,
    recipe_path_exists,
)
from apps.recipes.schemas import (
    RecipeCreateSchema,
    RecipeIngredientCreateSchema,
    RecipeIngredientWeightSchema,
    RecipeUpdateSchema,
)


def _recipes_with_items() -> QuerySet[Recipe]:
    return Recipe.objects.select_related("owner").prefetch_related(
        Prefetch(
            "recipe_ingredients",
            queryset=RecipeIngredient.objects.select_related("ingredient", "sub_recipe"),
            to_attr="prefetched_items",
        )
    )


def _validate_recipe_items(
    recipe: Recipe, user: User, items: list[RecipeIngredientCreateSchema]
) -> None:
    accessible = Q(owner=user) | Q(owner__is_system=True)
    ingredient_ids = {item.ingredient_id for item in items if item.ingredient_id is not None}
    sub_recipe_ids = {item.sub_recipe_id for item in items if item.sub_recipe_id is not None}

    if Ingredient.objects.filter(accessible, id__in=ingredient_ids).count() != len(ingredient_ids):
        raise HttpError(400, "Один или несколько выбранных ингредиентов не найдены или недоступны.")

    count = Recipe.objects.filter(accessible, id__in=sub_recipe_ids, is_semi_finished=True).count()
    if count != len(sub_recipe_ids):
        raise HttpError(400, "Один или несколько выбранных полуфабрикатов недоступны.")
    if recipe_path_exists(sub_recipe_ids, recipe.id):
        raise HttpError(400, "Состав рецепта не должен содержать циклы.")


def _replace_recipe_items(
    recipe: Recipe, user: User, items: list[RecipeIngredientCreateSchema]
) -> None:
    _validate_recipe_items(recipe, user, items)
    recipe.recipe_ingredients.all().delete()
    RecipeIngredient.objects.bulk_create(
        [
            RecipeIngredient(
                recipe=recipe,
                ingredient_id=item.ingredient_id,
                sub_recipe_id=item.sub_recipe_id,
                amount_grams=item.amount_grams,
            )
            for item in items
        ]
    )


def list_recipes(
    user: User,
    is_semi_finished: bool | None = None,
    search: str | None = None,
) -> QuerySet[Recipe]:
    """
    Возвращает список технологических карт, доступных пользователю:
    - личные рецепты пользователя;
    - встроенные системные шаблоны.

    Поддерживает фильтрацию по типу (полуфабрикаты/блюда) и поиск по названию.
    """
    qs = _recipes_with_items().filter(Q(owner=user) | Q(owner__is_system=True))

    if is_semi_finished is not None:
        qs = qs.filter(is_semi_finished=is_semi_finished)

    if search:
        cleaned_search = search.strip()
        if cleaned_search:
            qs = qs.filter(name__icontains=cleaned_search)

    return qs.order_by("-created_at")


def get_recipe(user: User, recipe_id: UUID) -> Recipe:
    """
    Возвращает карточку рецепта с составом ингредиентов, если он принадлежит
    пользователю или является системным шаблоном.
    """
    recipe = (
        _recipes_with_items().filter(Q(owner=user) | Q(owner__is_system=True), id=recipe_id).first()
    )
    if not recipe:
        raise HttpError(404, "Рецепт не найден.")
    return recipe


def _get_recipe_for_update(user: User, recipe_id: UUID) -> Recipe:
    # Изменения графа рецептов пользователя проверяются по очереди.
    User.objects.select_for_update().get(pk=user.pk)
    recipe = get_recipe(user=user, recipe_id=recipe_id)
    if recipe.owner_id != user.id:
        raise HttpError(403, "Запрещено редактировать системный шаблон рецепта.")
    return recipe


def _get_recipe_item(recipe: Recipe, item_id: UUID) -> RecipeIngredient:
    for item in recipe.items_list:
        if item.id == item_id:
            return item
    raise HttpError(404, "Позиция состава не найдена.")


def get_recipe_item(user: User, recipe_id: UUID, item_id: UUID) -> RecipeIngredient:
    return _get_recipe_item(get_recipe(user=user, recipe_id=recipe_id), item_id)


@transaction.atomic
def add_recipe_item(user: User, recipe_id: UUID, data: RecipeIngredientCreateSchema) -> Recipe:
    recipe = _get_recipe_for_update(user, recipe_id)
    _validate_recipe_items(recipe, user, [data])
    if recipe.recipe_ingredients.filter(
        ingredient_id=data.ingredient_id, sub_recipe_id=data.sub_recipe_id
    ).exists():
        raise HttpError(409, "Этот компонент уже есть в составе рецепта.")
    recipe.recipe_ingredients.create(**data.model_dump())
    recipe.save(update_fields=["updated_at"])
    return get_recipe(user=user, recipe_id=recipe_id)


@transaction.atomic
def update_recipe_item(
    user: User, recipe_id: UUID, item_id: UUID, data: RecipeIngredientWeightSchema
) -> Recipe:
    recipe = _get_recipe_for_update(user, recipe_id)
    item = _get_recipe_item(recipe, item_id)
    item.amount_grams = data.amount_grams
    item.save(update_fields=["amount_grams", "updated_at"])
    recipe.save(update_fields=["updated_at"])
    return get_recipe(user=user, recipe_id=recipe_id)


@transaction.atomic
def delete_recipe_item(user: User, recipe_id: UUID, item_id: UUID) -> Recipe:
    recipe = _get_recipe_for_update(user, recipe_id)
    _get_recipe_item(recipe, item_id).delete()
    recipe.save(update_fields=["updated_at"])
    return get_recipe(user=user, recipe_id=recipe_id)


@transaction.atomic
def create_recipe(user: User, data: RecipeCreateSchema) -> Recipe:
    """
    Создает новый рецепт или полуфабрикат с привязанным составом ингредиентов.
    Проверяет доступность всех входящих ингредиентов для пользователя.
    """
    User.objects.select_for_update().get(pk=user.pk)
    recipe = Recipe.objects.create(
        owner=user,
        name=data.name,
        instructions=data.instructions,
        is_semi_finished=data.is_semi_finished,
        output_weight=data.output_weight,
        safety_margin_percent=data.safety_margin_percent,
    )

    _replace_recipe_items(recipe, user, data.items)

    return get_recipe(user=user, recipe_id=recipe.id)


@transaction.atomic
def update_recipe(user: User, recipe_id: UUID, data: RecipeUpdateSchema) -> Recipe:
    """
    Обновляет рецепт и его состав (только для личных рецептов пользователя).
    При передаче нового состава `items` текущие позиции заменяются на новые.
    """
    recipe = _get_recipe_for_update(user, recipe_id)

    if data.is_semi_finished is False and recipe.sub_recipe_usages.exists():
        raise HttpError(400, USED_COMPONENT_MESSAGE)

    for field, value in data.model_dump(exclude_unset=True, exclude={"items"}).items():
        if value is not None or field == "output_weight":
            setattr(recipe, field, value)

    recipe.save()

    if data.items is not None:
        _replace_recipe_items(recipe, user, data.items)

    return get_recipe(user=user, recipe_id=recipe.id)


@transaction.atomic
def delete_recipe(user: User, recipe_id: UUID) -> None:
    """Удаляет рецепт пользователя. Системные шаблоны удалять запрещено."""
    User.objects.select_for_update().get(pk=user.pk)
    recipe = Recipe.objects.filter(id=recipe_id).first()
    if not recipe:
        raise HttpError(404, "Рецепт не найден.")

    if recipe.owner_id != user.id:
        if getattr(recipe.owner, "is_system", False):
            raise HttpError(403, "Запрещено удалять системный шаблон рецепта.")
        raise HttpError(404, "Рецепт не найден.")

    try:
        recipe.delete()
    except RestrictedError as error:
        raise HttpError(409, USED_COMPONENT_MESSAGE) from error


def get_recipe_snapshot(user: User, recipe_id: UUID) -> dict:
    """
    Возвращает неизменяемый снимок (snapshot) рецепта со всеми расчетами
    для интеграции с карточками заказов (apps/orders).
    """
    recipe = get_recipe(user=user, recipe_id=recipe_id)
    return recipe.to_snapshot()


@transaction.atomic
def copy_template_recipe(user: User, recipe_id: UUID) -> Recipe:
    """
    Копирует системный шаблон рецепта в личную книгу рецептов пользователя.
    """
    User.objects.select_for_update().get(pk=user.pk)
    template = Recipe.objects.filter(id=recipe_id).prefetch_related("recipe_ingredients").first()
    if not template or not getattr(template.owner, "is_system", False):
        raise HttpError(404, "Системный шаблон рецепта не найден.")

    new_recipe = Recipe.objects.create(
        owner=user,
        name=f"{template.name} (копия)",
        instructions=template.instructions,
        is_semi_finished=template.is_semi_finished,
        output_weight=template.output_weight,
        safety_margin_percent=template.safety_margin_percent,
    )

    for item in template.recipe_ingredients.all():
        RecipeIngredient.objects.create(
            recipe=new_recipe,
            ingredient_id=item.ingredient_id,
            sub_recipe_id=item.sub_recipe_id,
            amount_grams=item.amount_grams,
        )

    return get_recipe(user=user, recipe_id=new_recipe.id)
