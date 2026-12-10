// Starter menus per shop type, so a new shop can bill within a minute. Every price and
// GST rate is a placeholder: the owner edits them (and confirms GST with their CA).
import type { Category, Item, Portion, SellBy, Shop, ShopType } from '../core/types'
import { db, newId } from './db'
import { defaultTables, type TableLabel } from './tables'

type SeedItem = [name: string, sellBy: SellBy, rupees: number | [label: string, rupees: number][]]
type SeedMenu = { category: string; items: SeedItem[] }[]

const half = (h: number, f: number): [string, number][] => [['Half', h], ['Full', f]]

const MENUS: Record<ShopType, SeedMenu> = {
  bakery: [
    { category: 'Cakes', items: [['Black Forest cake', 'weight', 600], ['Pineapple cake', 'weight', 500], ['Chocolate truffle cake', 'weight', 800]] },
    { category: 'Pastries', items: [['Black Forest pastry', 'piece', 60], ['Chocolate pastry', 'piece', 80], ['Pineapple pastry', 'piece', 60]] },
    { category: 'Breads & puffs', items: [['Bread loaf', 'piece', 45], ['Pav (pack of 6)', 'piece', 30], ['Veg puff', 'piece', 25], ['Paneer puff', 'piece', 35]] },
    { category: 'Cookies', items: [['Butter cookies', 'weight', 400], ['Nankhatai', 'weight', 360]] },
  ],
  sweets: [
    { category: 'Sweets', items: [['Kaju katli', 'weight', 1200], ['Motichoor ladoo', 'weight', 480], ['Peda', 'weight', 600], ['Barfi', 'weight', 560]] },
    { category: 'By piece', items: [['Gulab jamun', 'piece', 20], ['Rasgulla', 'piece', 20], ['Jalebi (plate)', 'piece', 40]] },
    { category: 'Namkeen', items: [['Mixture', 'weight', 320], ['Bhujia', 'weight', 300]] },
    { category: 'Snacks', items: [['Samosa', 'piece', 20], ['Kachori', 'piece', 25], ['Dhokla (plate)', 'piece', 40]] },
  ],
  dhaba: [
    { category: 'Main course', items: [['Dal tadka', 'portion', half(90, 160)], ['Paneer butter masala', 'portion', half(130, 240)], ['Chicken curry', 'portion', half(160, 300)], ['Mix veg', 'portion', half(90, 160)]] },
    { category: 'Roti & rice', items: [['Tandoori roti', 'piece', 15], ['Butter naan', 'piece', 40], ['Jeera rice', 'portion', half(80, 140)]] },
    { category: 'Thali', items: [['Veg thali', 'piece', 150], ['Special thali', 'piece', 220]] },
    { category: 'Drinks', items: [['Chai', 'piece', 15], ['Lassi', 'piece', 40], ['Water bottle', 'piece', 20]] },
  ],
  restaurant: [
    { category: 'Starters', items: [['Paneer tikka', 'portion', half(140, 260)], ['Veg manchurian', 'portion', half(110, 200)]] },
    { category: 'Main course', items: [['Dal makhani', 'portion', half(120, 220)], ['Paneer butter masala', 'portion', half(140, 260)], ['Butter chicken', 'portion', half(180, 340)]] },
    { category: 'Breads & rice', items: [['Butter naan', 'piece', 45], ['Tandoori roti', 'piece', 20], ['Veg biryani', 'portion', half(120, 220)]] },
    { category: 'Drinks', items: [['Sweet lassi', 'piece', 60], ['Fresh lime soda', 'piece', 50], ['Water bottle', 'piece', 20]] },
  ],
  cafe: [
    { category: 'Hot drinks', items: [['Cutting chai', 'piece', 15], ['Masala chai', 'piece', 25], ['Filter coffee', 'piece', 30]] },
    { category: 'Cold drinks', items: [['Cold coffee', 'piece', 80], ['Lemon iced tea', 'piece', 70]] },
    { category: 'Snacks', items: [['Veg sandwich', 'piece', 60], ['Cheese grilled sandwich', 'piece', 90], ['Masala Maggi', 'piece', 50], ['Vada pav', 'piece', 20]] },
  ],
  other: [{ category: 'Items', items: [] }],
}

export function starterMenu(type: ShopType): { categories: Category[]; items: Item[] } {
  const categories: Category[] = []
  const items: Item[] = []
  MENUS[type].forEach((group, ci) => {
    const categoryId = newId()
    categories.push({ id: categoryId, name: group.category, sortOrder: ci })
    group.items.forEach(([name, sellBy, price], ii) => {
      const portions: Portion[] | undefined = Array.isArray(price) ? price.map(([label, r]) => ({ id: newId(), label, price: r * 100 })) : undefined
      items.push({
        id: newId(), name, categoryId, sellBy,
        price: Array.isArray(price) ? 0 : price * 100,
        portions, gstRateBp: 500, favourite: ii < 2, active: true, sortOrder: ii,
      })
    })
  })
  return { categories, items }
}

/** Shop types that usually serve at tables (the owner can change it in setup and Settings) */
export const servesAtTables = (type: ShopType): boolean => type === 'dhaba' || type === 'restaurant'

/** First-time setup: the shop profile, (optionally) a starter menu for its type, and
 *  10 tables when the shop serves at tables. */
export async function createShop(shop: Omit<Shop, 'id' | 'createdAt'>, withStarterMenu: boolean, tableCount = 10, tableLabel?: TableLabel): Promise<void> {
  const { categories, items } = withStarterMenu ? starterMenu(shop.type) : starterMenu('other')
  await db.transaction('rw', [db.shop, db.categories, db.items, db.diningTables], async () => {
    await db.shop.put({ ...shop, id: 'shop', createdAt: new Date().toISOString() })
    await db.categories.bulkPut(categories)
    await db.items.bulkPut(items)
    if (shop.tablesEnabled) await db.diningTables.bulkPut(defaultTables(tableCount, 1, tableLabel))
  })
}
