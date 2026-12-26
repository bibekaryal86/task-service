import type { Page } from '@playwright/test'

/**
 * The visible texts that stand out too little from what is behind them, with their contrast ratio. A gradient counts as
 * its least favourable color. Disabled controls are left out, as they are meant to be faint.
 */
export const faintTexts = (page: Page, minimum: number): Promise<string[]> =>
  page.evaluate((minRatio) => {
    type Rgba = [number, number, number, number]
    const colorsIn = (css: string): Rgba[] =>
      [...css.matchAll(/rgba?\(([^)]+)\)/g)].map(([, parts]) => {
        const [r, g, b, a = 1] = parts.split(/[\s,/]+/).map(Number)
        return [r, g, b, a]
      })
    const over = (top: Rgba, below: Rgba): Rgba => {
      const mix = (i: number) => top[i] * top[3] + below[i] * (1 - top[3])
      return [mix(0), mix(1), mix(2), 1]
    }
    const luminance = (color: Rgba) => {
      const [r, g, b] = color.slice(0, 3).map((value) => {
        const c = value / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const contrast = (a: Rgba, b: Rgba) => {
      const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x)
      return (high + 0.05) / (low + 0.05)
    }
    /** Every color that can be behind an element, from the page up to the element itself. */
    const backgroundsOf = (element: Element): Rgba[] => {
      const chain: Element[] = []
      for (let e: Element | null = element; e; e = e.parentElement) chain.unshift(e)
      return chain.reduce<Rgba[]>(
        (below, e) => {
          const { backgroundColor, backgroundImage } = getComputedStyle(e)
          const [plain] = colorsIn(backgroundColor)
          const solid = plain ? below.map((b) => over(plain, b)) : below
          const stops = colorsIn(backgroundImage)
          return stops.length > 0 ? stops.flatMap((stop) => solid.map((b) => over(stop, b))) : solid
        },
        [[255, 255, 255, 1]],
      )
    }

    const found = new Set<string>()
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const text = texts.currentNode.textContent?.trim()
      const element = texts.currentNode.parentElement
      if (!text || !element?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      if (element.closest('script, style, :disabled, .Mui-disabled')) continue
      const [color] = colorsIn(getComputedStyle(element).color)
      if (!color) continue
      const ratio = Math.min(...backgroundsOf(element).map((b) => contrast(over(color, b), b)))
      if (ratio < minRatio) found.add(`${text.slice(0, 40)} (${ratio.toFixed(1)})`)
    }
    return [...found]
  }, minimum)
