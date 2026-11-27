export const getNumber = (value: number | string | null | undefined): number =>
  value ? (isNaN(Number(value)) ? 0 : Number(value)) : 0

export const checkNumber = (value: number | string | null | undefined): boolean => getNumber(value) > 0

export const capitalizeFirstLetter = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s)
