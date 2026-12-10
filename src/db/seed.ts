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

/** The starter menu in Hindi and Marathi, [hi, mr], keyed by the English name. Thermal
 *  printers get these in Latin letters (core/translit.ts). */
const LOCAL_NAMES: Record<string, [hi: string, mr: string]> = {
  'Cakes': ['केक', 'केक'],
  'Pastries': ['पेस्ट्री', 'पेस्ट्री'],
  'Breads & puffs': ['ब्रेड और पफ़', 'ब्रेड आणि पफ'],
  'Cookies': ['कुकीज़', 'कुकीज'],
  'Sweets': ['मिठाई', 'मिठाई'],
  'By piece': ['प्रति नग', 'नगानुसार'],
  'Namkeen': ['नमकीन', 'फरसाण'],
  'Snacks': ['नाश्ता', 'नाश्ता'],
  'Main course': ['मेन कोर्स', 'मेन कोर्स'],
  'Roti & rice': ['रोटी और चावल', 'रोटी आणि भात'],
  'Thali': ['थाली', 'थाळी'],
  'Drinks': ['पेय', 'पेये'],
  'Starters': ['स्टार्टर', 'स्टार्टर'],
  'Breads & rice': ['रोटी और चावल', 'रोटी आणि भात'],
  'Hot drinks': ['गरम पेय', 'गरम पेये'],
  'Cold drinks': ['ठंडे पेय', 'थंड पेये'],
  'Items': ['आइटम', 'पदार्थ'],
  'Black Forest cake': ['ब्लैक फ़ॉरेस्ट केक', 'ब्लॅक फॉरेस्ट केक'],
  'Pineapple cake': ['पाइनएप्पल केक', 'पायनॅपल केक'],
  'Chocolate truffle cake': ['चॉकलेट ट्रफ़ल केक', 'चॉकलेट ट्रफल केक'],
  'Black Forest pastry': ['ब्लैक फ़ॉरेस्ट पेस्ट्री', 'ब्लॅक फॉरेस्ट पेस्ट्री'],
  'Chocolate pastry': ['चॉकलेट पेस्ट्री', 'चॉकलेट पेस्ट्री'],
  'Pineapple pastry': ['पाइनएप्पल पेस्ट्री', 'पायनॅपल पेस्ट्री'],
  'Bread loaf': ['ब्रेड', 'ब्रेड'],
  'Pav (pack of 6)': ['पाव (6 का पैकेट)', 'पाव (6 चे पाकीट)'],
  'Veg puff': ['वेज पफ़', 'व्हेज पफ'],
  'Paneer puff': ['पनीर पफ़', 'पनीर पफ'],
  'Butter cookies': ['बटर कुकीज़', 'बटर कुकीज'],
  'Nankhatai': ['नानखटाई', 'नानकटाई'],
  'Kaju katli': ['काजू कतली', 'काजू कतली'],
  'Motichoor ladoo': ['मोतीचूर लड्डू', 'मोतीचूर लाडू'],
  'Peda': ['पेड़ा', 'पेढा'],
  'Barfi': ['बर्फ़ी', 'बर्फी'],
  'Gulab jamun': ['गुलाब जामुन', 'गुलाबजाम'],
  'Rasgulla': ['रसगुल्ला', 'रसगुल्ला'],
  'Jalebi (plate)': ['जलेबी (प्लेट)', 'जिलेबी (प्लेट)'],
  'Mixture': ['मिक्सचर', 'चिवडा'],
  'Bhujia': ['भुजिया', 'शेव'],
  'Samosa': ['समोसा', 'सामोसा'],
  'Kachori': ['कचौरी', 'कचोरी'],
  'Dhokla (plate)': ['ढोकला (प्लेट)', 'ढोकळा (प्लेट)'],
  'Dal tadka': ['दाल तड़का', 'दाल तडका'],
  'Paneer butter masala': ['पनीर बटर मसाला', 'पनीर बटर मसाला'],
  'Chicken curry': ['चिकन करी', 'चिकन करी'],
  'Mix veg': ['मिक्स वेज', 'मिक्स व्हेज'],
  'Tandoori roti': ['तंदूरी रोटी', 'तंदुरी रोटी'],
  'Butter naan': ['बटर नान', 'बटर नान'],
  'Jeera rice': ['जीरा राइस', 'जिरा राईस'],
  'Veg thali': ['वेज थाली', 'व्हेज थाळी'],
  'Special thali': ['स्पेशल थाली', 'स्पेशल थाळी'],
  'Chai': ['चाय', 'चहा'],
  'Lassi': ['लस्सी', 'लस्सी'],
  'Water bottle': ['पानी की बोतल', 'पाण्याची बाटली'],
  'Paneer tikka': ['पनीर टिक्का', 'पनीर टिक्का'],
  'Veg manchurian': ['वेज मंचूरियन', 'व्हेज मंचुरियन'],
  'Dal makhani': ['दाल मखनी', 'दाल मखनी'],
  'Butter chicken': ['बटर चिकन', 'बटर चिकन'],
  'Veg biryani': ['वेज बिरयानी', 'व्हेज बिर्याणी'],
  'Sweet lassi': ['मीठी लस्सी', 'गोड लस्सी'],
  'Fresh lime soda': ['फ़्रेश लाइम सोडा', 'फ्रेश लाइम सोडा'],
  'Cutting chai': ['कटिंग चाय', 'कटिंग चहा'],
  'Masala chai': ['मसाला चाय', 'मसाला चहा'],
  'Filter coffee': ['फ़िल्टर कॉफ़ी', 'फिल्टर कॉफी'],
  'Cold coffee': ['कोल्ड कॉफ़ी', 'कोल्ड कॉफी'],
  'Lemon iced tea': ['लेमन आइस्ड टी', 'लेमन आइस्ड टी'],
  'Veg sandwich': ['वेज सैंडविच', 'व्हेज सँडविच'],
  'Cheese grilled sandwich': ['चीज़ ग्रिल्ड सैंडविच', 'चीज ग्रिल्ड सँडविच'],
  'Masala Maggi': ['मसाला मैगी', 'मसाला मॅगी'],
  'Vada pav': ['वड़ा पाव', 'वडा पाव'],
  'Half': ['हाफ़', 'हाफ'],
  'Full': ['फ़ुल', 'फुल'],
}
type MenuLanguage = Shop['language']
const named = (english: string, language: MenuLanguage): string =>
  language === 'en' ? english : (LOCAL_NAMES[english]?.[language === 'hi' ? 0 : 1] ?? english)

/** The starter menu, named in the shop's language (English by default) */
export function starterMenu(type: ShopType, language: MenuLanguage = 'en'): { categories: Category[]; items: Item[] } {
  const categories: Category[] = []
  const items: Item[] = []
  MENUS[type].forEach((group, ci) => {
    const categoryId = newId()
    categories.push({ id: categoryId, name: named(group.category, language), sortOrder: ci })
    group.items.forEach(([name, sellBy, price], ii) => {
      const portions: Portion[] | undefined = Array.isArray(price) ? price.map(([label, r]) => ({ id: newId(), label: named(label, language), price: r * 100 })) : undefined
      items.push({
        id: newId(), name: named(name, language), categoryId, sellBy,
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
  const { categories, items } = withStarterMenu ? starterMenu(shop.type, shop.language) : starterMenu('other', shop.language)
  await db.transaction('rw', [db.shop, db.categories, db.items, db.diningTables], async () => {
    await db.shop.put({ ...shop, id: 'shop', createdAt: new Date().toISOString() })
    await db.categories.bulkPut(categories)
    await db.items.bulkPut(items)
    if (shop.tablesEnabled) await db.diningTables.bulkPut(defaultTables(tableCount, 1, tableLabel))
  })
}
