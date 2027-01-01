// Tasty (via RapidAPI), reshaped to look like Spoonacular so the planner and
// shopping list work unchanged. Tasty ids are stored as negative numbers.
const HOST = 'tasty.p.rapidapi.com'

async function tasty(path: string, params: Record<string, string>) {
  const r = await fetch(`https://${HOST}/${path}?${new URLSearchParams(params)}`, {
    headers: { 'x-rapidapi-host': HOST, 'x-rapidapi-key': process.env.RAPIDAPI_KEY?.trim() ?? '' },
  })
  if (!r.ok) {
    const body: any = await r.json().catch(() => ({}))
    throw new Error(`Tasty says: ${body.message ?? r.status}`)
  }
  return r.json()
}

const FRACTIONS: Record<string, number> = { '½': .5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': .25, '¾': .75, '⅛': .125 }

// handles "2", "1 ½", "1 1/2" and "¾"
const number = (text: string) => String(text).trim().split(/\s+|(?=[½⅓⅔¼¾⅛])/).reduce((sum, part) => {
  const [top, bottom] = part.split('/')
  return sum + (FRACTIONS[part] ?? (bottom ? +top / +bottom : +top) ?? 0)
}, 0) || 0

const shape = (r: any) => ({
  id: -r.id,
  title: r.name,
  sourceUrl: `https://tasty.co/recipe/${r.slug}`,
  image: r.thumbnail_url,
  servings: r.num_servings || 1,
  nutrition: { nutrients: [{ name: 'Calories', amount: r.nutrition?.calories ?? 0 }] },
  extendedIngredients: (r.sections ?? []).flatMap((s: any) => s.components ?? []).map((c: any) => {
    const m = c.measurements?.find((x: any) => x.unit?.system === 'imperial') ?? c.measurements?.[0]
    return {
      name: c.ingredient?.name ?? '',
      measures: { us: { amount: number(m?.quantity ?? '0'), unitShort: m?.unit?.abbreviation ?? '' } },
    }
  }).filter((i: any) => i.name && i.name !== 'n/a'),
})

const MEAL_TAGS = ['breakfast', 'under_30_minutes', 'dinner']
const DIET_TAGS: Record<string, string> = {
  Vegetarian: 'vegetarian', Pescetarian: 'pescatarian', Keto: 'keto',
  'Gluten-free': 'gluten_free', 'High-protein': 'high_protein',
}

export async function browseTasty(meal: number, diet: string, category: string, avoid: string) {
  const params: Record<string, string> = {
    from: String(Math.floor(Math.random() * 3) * 20),
    size: '20',
    tags: [MEAL_TAGS[meal], DIET_TAGS[diet]].filter(Boolean).join(','),
  }
  if (category) {
    params.q = category
    params.from = '0'
  }
  const found: any = await tasty('recipes/list', params)
  const banned = avoid.toLowerCase().split(',').map(w => w.trim()).filter(Boolean)
  return (found.results ?? [])
    .filter((r: any) => r.nutrition?.calories > 0 && r.num_servings > 0)
    .map(shape)
    .filter((r: any) => !banned.some(word =>
      [r.title, ...r.extendedIngredients.map((i: any) => i.name)].join(' ').toLowerCase().includes(word)))
}

export const getTasty = async (ids: number[]) =>
  Promise.all(ids.map(async id => shape(await tasty('recipes/get-more-info', { id: String(-id) }))))