// Grocery sections, in the order people usually walk a store.
// The frontend keeps the same ids and labels (CATEGORIES in script.js).
const CATEGORIES = [
  'produce', 'bakery', 'meat', 'dairy', 'frozen', 'pantry', 'snacks', 'beverages', 'household', 'other'
];
const DEFAULT_CATEGORY = 'other';

// Keywords are singular and lowercase. Multi-word keywords match consecutive words.
const KEYWORDS = {
  produce: [
    'apple', 'banana', 'orange', 'lemon', 'lime', 'grape', 'grapefruit', 'clementine', 'tangerine',
    'strawberry', 'blueberry', 'raspberry', 'blackberry', 'berry', 'cherry', 'peach', 'pear', 'plum',
    'apricot', 'nectarine', 'mango', 'pineapple', 'watermelon', 'melon', 'cantaloupe', 'kiwi', 'fig',
    'pomegranate', 'avocado', 'tomato', 'potato', 'sweet potato', 'yam', 'onion', 'green onion',
    'scallion', 'shallot', 'garlic', 'ginger', 'carrot', 'celery', 'cucumber', 'lettuce', 'romaine',
    'spinach', 'kale', 'arugula', 'cabbage', 'broccoli', 'cauliflower', 'zucchini', 'squash', 'pumpkin',
    'eggplant', 'pepper', 'bell pepper', 'jalapeno', 'chili', 'mushroom', 'corn', 'green bean',
    'asparagus', 'beet', 'radish', 'turnip', 'parsnip', 'leek', 'cilantro', 'parsley', 'basil', 'mint',
    'dill', 'rosemary', 'thyme', 'herb', 'salad', 'sprout', 'bok choy', 'okra', 'tofu', 'fruit',
    'vegetable', 'veggie', 'produce'
  ],
  bakery: [
    'bread', 'baguette', 'bagel', 'bun', 'dinner roll', 'croissant', 'muffin', 'english muffin', 'tortilla',
    'pita', 'naan', 'sourdough', 'brioche', 'loaf', 'cake', 'cupcake', 'pie', 'donut', 'doughnut',
    'pastry', 'danish', 'scone'
  ],
  meat: [
    'meat', 'chicken', 'chicken breast', 'chicken thigh', 'wing', 'drumstick', 'beef', 'ground beef',
    'steak', 'pork', 'pork chop', 'bacon', 'ham', 'sausage', 'turkey', 'lamb', 'veal', 'mince', 'rib',
    'brisket', 'chorizo', 'salami', 'pepperoni', 'prosciutto', 'hot dog', 'meatball', 'patty', 'deli',
    'fish', 'salmon', 'tuna', 'cod', 'tilapia', 'halibut', 'shrimp', 'prawn', 'crab', 'lobster',
    'scallop', 'mussel', 'clam', 'seafood'
  ],
  dairy: [
    'milk', 'butter', 'cheese', 'cheddar', 'mozzarella', 'parmesan', 'feta', 'brie', 'cream cheese',
    'cottage cheese', 'yogurt', 'yoghurt', 'cream', 'sour cream', 'heavy cream', 'whipping cream',
    'half and half', 'egg', 'kefir', 'ghee', 'margarine', 'creamer', 'almond milk', 'oat milk', 'soy milk'
  ],
  frozen: [
    'ice cream', 'gelato', 'sorbet', 'popsicle', 'ice pop', 'ice', 'pizza', 'waffle', 'french fry',
    'fry', 'nugget', 'tater tot'
  ],
  pantry: [
    'rice', 'pasta', 'spaghetti', 'penne', 'macaroni', 'mac and cheese', 'macaroni and cheese', 'noodle',
    'ramen', 'flour', 'sugar', 'brown sugar', 'salt', 'black pepper', 'peppercorn', 'oil', 'olive oil',
    'vinegar', 'sauce', 'soy sauce', 'hot sauce', 'sriracha', 'ketchup', 'mustard', 'mayo', 'mayonnaise',
    'salsa', 'honey', 'syrup', 'maple syrup', 'jam', 'jelly', 'peanut butter', 'nutella', 'cereal',
    'corn flake', 'oat', 'oatmeal', 'granola', 'bean', 'lentil', 'chickpea', 'soup', 'broth', 'stock',
    'bouillon', 'gravy', 'spice', 'seasoning', 'cinnamon', 'cumin', 'paprika', 'oregano', 'turmeric',
    'chili powder', 'garlic powder', 'onion powder', 'baking soda', 'baking powder', 'yeast', 'vanilla',
    'cocoa', 'chocolate chip', 'quinoa', 'couscous', 'breadcrumb', 'bread crumb', 'dressing',
    'salad dressing', 'pickle', 'olive', 'coconut milk', 'sardine', 'raisin'
  ],
  snacks: [
    'snack', 'chip', 'tortilla chip', 'crisp', 'cracker', 'cookie', 'popcorn', 'pretzel', 'nut',
    'almond', 'cashew', 'peanut', 'pistachio', 'walnut', 'trail mix', 'granola bar', 'protein bar', 'bar',
    'candy', 'jelly bean', 'chocolate', 'gum', 'jerky'
  ],
  beverages: [
    'water', 'sparkling water', 'juice', 'soda', 'cola', 'coffee', 'espresso', 'tea', 'beer', 'wine',
    'coffee bean', 'kombucha', 'lemonade', 'seltzer', 'drink', 'energy drink', 'sports drink', 'gatorade'
  ],
  household: [
    'paper towel', 'toilet paper', 'tissue', 'napkin', 'soap', 'dish soap', 'hand soap', 'detergent',
    'laundry', 'bleach', 'cleaner', 'sponge', 'trash bag', 'garbage bag', 'foil', 'aluminum foil',
    'plastic wrap', 'cling film', 'ziploc', 'battery', 'light bulb', 'shampoo', 'conditioner',
    'toothpaste', 'toothbrush', 'floss', 'deodorant', 'razor', 'lotion', 'sunscreen', 'diaper', 'wipe',
    'vitamin', 'medicine', 'pet food', 'dog food', 'cat food', 'cat litter', 'litter'
  ]
};

// A word anywhere in the name that decides the section on its own ("frozen peas", "canned tuna").
const MODIFIERS = { frozen: 'frozen', canned: 'pantry', tinned: 'pantry', dried: 'pantry' };

// Leading amounts and packaging are ignored: "2 lbs ground beef", "bag of apples".
const LEADING_FILLER = new Set([
  'a', 'an', 'of', 'x', 'lb', 'lbs', 'kg', 'g', 'oz', 'pack', 'packs', 'bag', 'bags', 'box', 'boxes',
  'bottle', 'bottles', 'can', 'cans', 'jar', 'jars', 'dozen', 'bunch', 'some'
]);

function words(name) {
  const tokens = String(name).toLowerCase().replace(/[^a-z0-9& ]+/g, ' ').split(/\s+/).filter(Boolean);
  while (tokens.length > 1 && (/^\d/.test(tokens[0]) || LEADING_FILLER.has(tokens[0]))) tokens.shift();
  return tokens.map((token) => (token === '&' ? 'and' : token));
}

// Possible singular forms of a word, so "berries", "tomatoes" and "peaches" match their keywords.
function singularForms(word) {
  const forms = new Set([word]);
  if (word.length > 3 && word.endsWith('ies')) forms.add(`${word.slice(0, -3)}y`);
  if (word.length > 3 && word.endsWith('es')) forms.add(word.slice(0, -2));
  if (word.length > 2 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) forms.add(word.slice(0, -1));
  return forms;
}

const KEYWORD_LIST = Object.entries(KEYWORDS).flatMap(([category, keywords]) =>
  keywords.map((keyword) => ({ category, words: keyword.split(' ') }))
);

// Picks the section for an item name. In English the last word usually says what the item is
// ("apple juice" is a drink, "chicken broth" is pantry), so the keyword that ends latest in the
// name wins, then the longer keyword ("peanut butter" beats "butter").
function guessCategory(name) {
  const tokens = words(name);
  const forms = tokens.map(singularForms);

  const modifier = tokens.find((token) => MODIFIERS[token]);
  if (modifier) return MODIFIERS[modifier];

  let best = null;
  for (const keyword of KEYWORD_LIST) {
    const length = keyword.words.length;
    for (let start = 0; start + length <= tokens.length; start += 1) {
      if (!keyword.words.every((word, offset) => forms[start + offset].has(word))) continue;
      const end = start + length;
      if (!best || end > best.end || (end === best.end && length > best.length)) {
        best = { category: keyword.category, end, length };
      }
    }
  }
  return best ? best.category : DEFAULT_CATEGORY;
}

// One spelling for the singular and plural of a word. It only has to be consistent, not a real
// word: "berry" and "berries" both become "berrie", "cookie" and "cookies" both become "cookie".
function keyWord(word) {
  let stem = word;
  if (/(oes|ches|shes|xes)$/.test(stem)) stem = stem.slice(0, -2);
  else if (stem.length > 3 && stem.endsWith('s') && !/(ss|us|is)$/.test(stem)) stem = stem.slice(0, -1);
  return stem.replace(/([^aeiou])y$/, '$1ie');
}

// The key a list uses to remember where someone moved an item: case, punctuation, leading
// amounts and plurals don't matter ("2 Oat Milks" and "oat milk" share a key).
function itemKey(name) {
  return words(name).map(keyWord).join(' ').slice(0, 200);
}

function isCategory(value) {
  return CATEGORIES.includes(value);
}

module.exports = { CATEGORIES, DEFAULT_CATEGORY, guessCategory, itemKey, isCategory };
