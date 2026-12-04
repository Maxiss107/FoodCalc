export interface Ingredient {
    id: number;
    apiId?: string;
    name: string;
    category: string;
    unit?: 'г' | 'мл' | 'шт';
    pricePerUnit: number;
    purchasePrice?: number;
    packageWeight?: number;
    stockAmount: number;
    caloriesPer100g: number;
    proteinsPer100g: number;
    fatsPer100g: number;
    carbsPer100g: number;
    nutrientLabel?: string;
}