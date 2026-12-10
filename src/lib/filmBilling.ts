export interface FilmBilling {
  unit: 'meter' | 'sheet'
  stepCm: number
  minimumCm: number
}

export const DEFAULT_BILLING: FilmBilling = { unit: 'meter', stepCm: 0, minimumCm: 0 }

export interface FilmProfile {
  widthCm: number
  heightCm: number
  gapCm: number
  rate: number
  allowsExtension: boolean
  fullWidth: boolean
  billing: FilmBilling
}

export function billedLengthCm(usedCm: number, billing: FilmBilling) {
  if (usedCm <= 0) return 0
  const minimum = Math.max(usedCm, billing.minimumCm)
  return billing.stepCm > 0 ? Math.ceil((minimum - 1e-8) / billing.stepCm) * billing.stepCm : minimum
}
