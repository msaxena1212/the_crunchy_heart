export interface ProductCategory {
  name: string;
  slug: string;
}

export interface ProductInventory {
  quantityOnHand: number;
  reservedQuantity: number;
  availableQuantity: number;
}

export interface ProductVariant {
  id: string;
  sku: string;
  name: string;
  weightGrams: number | null;
  flavor: string | null;
  mrp: number;
  sellingPrice: number;
  taxRate: number;
  badge: string | null;
  tone: string;
  /** This variant's own photos and videos, when it has any. Only sent on the product page. */
  media?: ProductMedia[];
  inventory: ProductInventory;
}

export interface ProductSubcategory {
  name: string;
  slug: string;
}

export interface ProductMedia {
  url: string;
  type: 'image' | 'video';
  alt?: string | null;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  shortDescription: string | null;
  brand: string;
  featured: boolean;
  /** Primary product image (an assets/... path or https URL). Managed in the owner console. */
  imageUrl?: string | null;
  /** Product page gallery (images and videos) in display order. Only sent on the product page. */
  media?: ProductMedia[];
  /** Product family inside a category, e.g. Almonds or Whole Spices. */
  subcategory?: ProductSubcategory | null;
  category: ProductCategory;
  variant: ProductVariant;
  variants?: ProductVariant[];
  labelDetails?: ProductLabelDetails | null;
}
/** Pack-label details shown on the product page (values from the physical label). */
export interface ProductNutrition {
  energyKcal: number | null;
  proteinG: number | null;
  carbohydrateG: number | null;
  totalSugarsG: number | null;
  addedSugarsG: number | null;
  totalFatG: number | null;
  saturatedFatG: number | null;
  transFatG: number | null;
  fibreG: number | null;
  sodiumMg: number | null;
}

export interface ProductLabelDetails {
  ingredients: string | null;
  allergens: string | null;
  veg: 'veg' | 'non-veg' | null;
  shelfLifeMonths: number | null;
  storage: string | null;
  manufacturer: string | null;
  countryOfOrigin: string | null;
  servingSizeG: number | null;
  nutrition: ProductNutrition | null;
}

export const NUTRITION_ROWS: { key: keyof ProductNutrition; label: string; unit: string }[] = [
  { key: 'energyKcal', label: 'Energy', unit: 'kcal' },
  { key: 'proteinG', label: 'Protein', unit: 'g' },
  { key: 'carbohydrateG', label: 'Carbohydrate', unit: 'g' },
  { key: 'totalSugarsG', label: 'Total sugars', unit: 'g' },
  { key: 'addedSugarsG', label: 'Added sugars', unit: 'g' },
  { key: 'totalFatG', label: 'Total fat', unit: 'g' },
  { key: 'saturatedFatG', label: 'Saturated fat', unit: 'g' },
  { key: 'transFatG', label: 'Trans fat', unit: 'g' },
  { key: 'fibreG', label: 'Dietary fibre', unit: 'g' },
  { key: 'sodiumMg', label: 'Sodium', unit: 'mg' },
];
