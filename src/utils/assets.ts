export const STORE_ASSETS = {
  storefront: '/src/assets/images/smart_dukaan_storefront_1796966143007.jpg',
  grocery: '/src/assets/images/category_grocery_grains_1796966142473.jpg',
  spices: '/src/assets/images/category_spices_masala_1796966143362.jpg',
  dairy: '/src/assets/images/category_dairy_beverages_1796966144814.jpg',
  snacks: '/src/assets/images/category_snacks_household_1796966146873.jpg',
} as const;

export function getCategoryImage(categoryName: string): string {
  const key = categoryName.toLowerCase();
  if (key.includes('spice') || key.includes('masala')) return STORE_ASSETS.spices;
  if (key.includes('dairy') || key.includes('beverage') || key.includes('milk') || key.includes('tea')) {
    return STORE_ASSETS.dairy;
  }
  if (key.includes('snack') || key.includes('biscuit') || key.includes('household') || key.includes('clean')) {
    return STORE_ASSETS.snacks;
  }
  return STORE_ASSETS.grocery;
}
