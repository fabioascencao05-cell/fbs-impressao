export const GARMENTS = {
  basic: { label: 'Camiseta básica', width: 55, height: 76, sleeve: 19, column: 0 },
  polo: { label: 'Polo', width: 55, height: 76, sleeve: 20, column: 1 },
  baby: { label: 'Baby look', width: 43, height: 62, sleeve: 16, column: 2 },
} as const

export type Garment = keyof typeof GARMENTS
export const VIEWS = { front: 'Frente', back: 'Costas', left: 'Manga esquerda', right: 'Manga direita' } as const
export type View = keyof typeof VIEWS
export const VIEW_KEYS = Object.keys(VIEWS) as View[]

export type Colors = Record<'body' | 'collar' | 'left' | 'right', string>
export type PoloColors = Colors & { trim?: string; cuffs?: string; buttons?: string }
export const DEFAULT_COLORS: Colors = { body: '#f7f7f7', collar: '#f7f7f7', left: '#f7f7f7', right: '#f7f7f7' }

export const POLO_PLACKET = { left: .44, right: .57, depth: .29 }
export const POLO_NAVY_TURQUOISE: PoloColors = { body: '#102343', collar: '#102343', left: '#102343', right: '#102343', trim: '#10d4d5' }

export const PHOTO_WIDTH = 418
export const PHOTO_HEIGHT = 627
export const PHOTO_URL = '/mockup/modelos.webp'

export interface Rect { x: number; y: number; w: number; h: number }
interface Panel {
  body: string
  collar: string
  screenLeft: string
  screenRight: string
  area: Rect
  leftSleeve: Rect
  rightSleeve: Rect
}

// The paths follow the seams in the source photos. Printable rectangles are
// normalized separately, so a textile measurement never depends on photo DPI.
const PANELS: Record<Garment, Record<'front' | 'back', Panel>> = {
  basic: {
    front: {
      body: 'M66 96 Q110 70 164 48 Q210 120 268 48 Q325 72 361 96 Q344 169 328 250 Q320 374 340 505 Q210 519 81 504 Q101 372 99 251 Q87 168 66 96Z',
      collar: 'M163 47 Q210 102 269 46 L280 56 Q224 123 152 56Z',
      screenLeft: 'M66 96 Q46 119 25 234 Q61 248 98 254 Q107 186 66 96Z',
      screenRight: 'M361 96 Q379 117 401 232 Q369 247 328 254 Q321 187 361 96Z',
      area: { x: 103, y: 107, w: 216, h: 379 },
      leftSleeve: { x: 48, y: 157, w: 40, h: 62 },
      rightSleeve: { x: 347, y: 157, w: 39, h: 62 },
    },
    back: {
      body: 'M69 98 Q117 68 158 53 L272 52 Q322 66 362 98 Q340 157 331 249 Q329 385 346 509 Q216 529 85 511 Q100 399 102 251 Q95 167 69 98Z',
      collar: 'M159 53 L174 43 Q216 48 263 44 L274 53 Q219 65 159 61Z',
      screenLeft: 'M69 98 Q48 121 24 236 Q62 252 102 258 Q111 181 69 98Z',
      screenRight: 'M362 98 Q379 119 408 235 Q368 252 331 258 Q322 177 362 98Z',
      area: { x: 105, y: 81, w: 223, h: 409 },
      leftSleeve: { x: 49, y: 166, w: 40, h: 60 },
      rightSleeve: { x: 348, y: 166, w: 40, h: 60 },
    },
  },
  polo: {
    front: {
      body: 'M66 96 Q108 74 151 56 L171 34 Q172 66 200 79 L210 88 L222 76 Q249 64 258 34 L276 56 Q324 70 359 98 Q340 172 328 251 Q328 391 341 505 Q220 520 78 505 Q105 365 95 252 Q85 169 66 96Z',
      collar: 'M149 56 Q158 43 171 33 Q171 66 200 79 L209 88 L222 76 Q249 64 258 33 Q279 44 280 65 L268 98 L227 84 L226 167 L200 166 L198 86 L161 98Z',
      screenLeft: 'M66 96 Q41 111 28 241 Q61 254 95 254 Q109 183 66 96Z',
      screenRight: 'M359 98 Q382 129 393 244 Q365 255 329 255 Q319 177 359 98Z',
      area: { x: 103, y: 111, w: 218, h: 376 },
      leftSleeve: { x: 47, y: 166, w: 38, h: 58 },
      rightSleeve: { x: 345, y: 166, w: 36, h: 58 },
    },
    back: {
      body: 'M62 99 Q100 71 148 59 L277 59 Q325 76 361 100 Q343 169 326 260 Q324 374 340 509 Q218 535 77 510 Q97 399 98 258 Q89 171 62 99Z',
      collar: 'M146 59 Q163 48 170 34 Q215 27 255 33 Q267 44 278 60 Q215 66 146 59Z',
      screenLeft: 'M62 99 Q43 111 24 247 Q55 263 98 259 Q106 185 62 99Z',
      screenRight: 'M361 100 Q382 128 398 255 Q366 268 326 265 Q315 177 361 100Z',
      area: { x: 104, y: 84, w: 215, h: 408 },
      leftSleeve: { x: 42, y: 169, w: 40, h: 60 },
      rightSleeve: { x: 346, y: 171, w: 40, h: 60 },
    },
  },
  baby: {
    front: {
      body: 'M83 89 Q123 73 158 63 Q211 141 270 63 Q305 75 348 87 Q327 137 322 201 Q312 275 310 343 Q328 402 343 462 Q221 494 82 462 Q96 402 117 341 Q112 263 106 200 Q97 138 83 89Z',
      collar: 'M153 64 Q213 138 269 64 L280 69 Q224 153 144 73Z',
      screenLeft: 'M83 89 Q63 99 48 176 Q70 188 106 200 Q121 136 83 89Z',
      screenRight: 'M348 87 Q361 100 378 174 Q358 186 322 202 Q310 136 348 87Z',
      area: { x: 119, y: 122, w: 189, h: 321 },
      leftSleeve: { x: 62, y: 122, w: 33, h: 49 },
      rightSleeve: { x: 336, y: 123, w: 31, h: 47 },
    },
    back: {
      body: 'M88 90 Q123 76 165 59 L265 60 Q307 72 343 89 Q323 124 320 200 Q297 303 307 351 Q320 409 347 455 Q220 478 87 457 Q102 404 119 350 Q124 303 104 198 Q101 135 88 90Z',
      collar: 'M160 61 L169 57 Q212 66 257 59 L268 64 Q220 80 153 67Z',
      screenLeft: 'M88 90 Q64 97 52 177 Q77 193 104 198 Q112 137 88 90Z',
      screenRight: 'M343 89 Q363 102 374 174 Q355 188 320 198 Q308 136 343 89Z',
      area: { x: 120, y: 91, w: 184, h: 347 },
      leftSleeve: { x: 65, y: 122, w: 29, h: 49 },
      rightSleeve: { x: 331, y: 121, w: 32, h: 48 },
    },
  },
}

export function panelFor(garment: Garment, view: 'front' | 'back') {
  return PANELS[garment][view]
}

export function isSleeve(view: View): view is 'left' | 'right' {
  return view === 'left' || view === 'right'
}

export interface SleeveMeasurements { width?: number; height?: number; hemGap?: number }

export interface Measurements {
  width: number; height: number; sleeve: number; sleeveWidth?: number; sleeveHeight?: number; sleeveHemGap?: number
  sleeveBySide?: Partial<Record<'left' | 'right', SleeveMeasurements>>
  frontNeckGap?: number; backNeckGap?: number
}

export function sleeveMeasurements(measurements: Measurements, side: 'left' | 'right'): SleeveMeasurements {
  const sideMeasures = measurements.sleeveBySide?.[side]
  return {
    width: sideMeasures?.width ?? measurements.sleeveWidth,
    height: sideMeasures?.height ?? measurements.sleeveHeight,
    hemGap: sideMeasures?.hemGap ?? measurements.sleeveHemGap,
  }
}

export function sizeFor(measurements: Measurements, view: View) {
  if (isSleeve(view)) {
    const sleeve = sleeveMeasurements(measurements, view)
    return { w: sleeve.width ?? measurements.sleeve * 0.76, h: sleeve.height ?? measurements.sleeve * 0.62 }
  }
  return { w: measurements.width * 0.84, h: measurements.height * 0.83 }
}

// Largura da peça aberta e altura em centímetros, conforme a tabela FBS.
export const SIZE_CHART = {
  basic: { P:[52,72], M:[55,76], G:[57,78], GG:[60,80], EXG:[65,84], EXGG:[76,88] },
  polo: {
    P:[52,72], M:[55,76], G:[57,78], GG:[60,80], EXG:[65,84], EXGG:[76,88],
    'Feminina P':[40,63], 'Feminina M':[43,65], 'Feminina G':[45,67], 'Feminina GG':[48,69], 'Feminina EXG':[51,73],
  },
  baby: { P:[41,59], M:[43,62], G:[45,64], GG:[48,67], EXG:[52,68], '48':[57,69], '50':[62,72] },
} as const satisfies Record<Garment, Record<string, readonly [number, number]>>

export function chartSize(garment: Garment, measurements: Measurements) {
  return Object.entries(SIZE_CHART[garment]).find(([, [width, height]]) =>
    width === measurements.width && height === measurements.height)?.[0]
}
