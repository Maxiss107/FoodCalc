from itertools import batched


def fill_recipe_links(apps, schema_editor, read_recipe_id):
    OrderItem = apps.get_model("orders", "OrderItem")
    Recipe = apps.get_model("recipes", "Recipe")
    alias = schema_editor.connection.alias
    unlinked = OrderItem.objects.using(alias).filter(recipe_id__isnull=True)
    pending = unlinked.select_related("order").order_by("pk")

    for batch in batched(pending.iterator(chunk_size=500), 500):
        candidates = [(item, read_recipe_id(item)) for item in batch]
        recipe_ids = {recipe_id for _, recipe_id in candidates if recipe_id is not None}
        recipes = Recipe.objects.using(alias).select_related("owner").in_bulk(recipe_ids)
        updated = []
        for item, recipe_id in candidates:
            recipe = recipes.get(recipe_id)
            if recipe and (recipe.owner_id == item.order.owner_id or recipe.owner.is_system):
                item.recipe_id = recipe.pk
                updated.append(item)
        unlinked.bulk_update(updated, ["recipe"])
