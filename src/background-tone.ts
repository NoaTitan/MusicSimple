export interface Rgb { r: number; g: number; b: number }
export interface Rect { x: number; y: number; width: number; height: number }
export interface ToneImage { width: number; height: number; data: Uint8ClampedArray }

export const toneSurfaces = '.sidebar, .topbar, .search-form, .account-button, .account-panel, .player, .queue-panel, .player-notice, #main, .track-table, .empty-state, .notice, .section-header, .page-intro, .page-symbol'

/** Opaque content that can sit between the wallpaper and a floating panel. */
export const toneOccluders: { selector: string; color: Rgb }[] = [{ selector: '.hero', color: { r: 28, g: 28, b: 32 } }]

/** Average white fill the glass material adds on top of whatever is behind it. */
const glassFill = 0.08

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

/** How the background image is laid out by `center / cover` inside the shell box. */
export function coverMapping(imageWidth: number, imageHeight: number, boxWidth: number, boxHeight: number) {
  const scale = Math.max(boxWidth / imageWidth, boxHeight / imageHeight)
  return { scale, offsetX: (boxWidth - imageWidth * scale) / 2, offsetY: (boxHeight - imageHeight * scale) / 2 }
}

/** Convert a rectangle of the shell box into the image pixels that show through it. */
export function toImageRect(rect: Rect, mapping: ReturnType<typeof coverMapping>, imageWidth: number, imageHeight: number): Rect {
  const x = clamp((rect.x - mapping.offsetX) / mapping.scale, 0, imageWidth)
  const y = clamp((rect.y - mapping.offsetY) / mapping.scale, 0, imageHeight)
  const right = clamp((rect.x + rect.width - mapping.offsetX) / mapping.scale, 0, imageWidth)
  const bottom = clamp((rect.y + rect.height - mapping.offsetY) / mapping.scale, 0, imageHeight)
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) }
}

/** Mean colour of a region; fully transparent pixels count as the page colour behind them. */
export function averageColor(data: Uint8ClampedArray, width: number, height: number, rect: Rect): Rgb {
  const left = clamp(Math.floor(rect.x), 0, width - 1)
  const top = clamp(Math.floor(rect.y), 0, height - 1)
  const right = clamp(Math.ceil(rect.x + rect.width), left + 1, width)
  const bottom = clamp(Math.ceil(rect.y + rect.height), top + 1, height)
  const step = Math.max(1, Math.floor(Math.max(right - left, bottom - top) / 48))
  let r = 0
  let g = 0
  let b = 0
  let count = 0
  for (let y = top; y < bottom; y += step) {
    for (let x = left; x < right; x += step) {
      const index = (y * width + x) * 4
      const alpha = data[index + 3] / 255
      r += data[index] * alpha + 255 * (1 - alpha)
      g += data[index + 1] * alpha + 255 * (1 - alpha)
      b += data[index + 2] * alpha + 255 * (1 - alpha)
      count++
    }
  }
  return count ? { r: r / count, g: g / count, b: b / count } : { r: 255, g: 255, b: 255 }
}

function linearChannel(value: number) {
  const channel = value / 255
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

export function relativeLuminance(color: Rgb) {
  return 0.2126 * linearChannel(color.r) + 0.7152 * linearChannel(color.g) + 0.0722 * linearChannel(color.b)
}

export function overWhite(color: Rgb, alpha: number): Rgb {
  const a = clamp(alpha, 0, 1)
  return { r: color.r + (255 - color.r) * a, g: color.g + (255 - color.g) * a, b: color.b + (255 - color.b) * a }
}

export function contrastRatio(a: number, b: number) {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** Luminance of the two ink colours the stylesheet uses. */
const inkLuminance = {
  light: relativeLuminance({ r: 245, g: 245, b: 247 }),
  dark: relativeLuminance({ r: 29, g: 29, b: 31 }),
}

/** Pick the ink whose worst cell still reads better than the other ink's worst cell. */
export function inkForCells(luminances: number[]): 'light' | 'dark' {
  if (!luminances.length) return 'dark'
  let light = Infinity
  let dark = Infinity
  for (const luminance of luminances) {
    light = Math.min(light, contrastRatio(luminance, inkLuminance.light))
    dark = Math.min(dark, contrastRatio(luminance, inkLuminance.dark))
  }
  return light > dark ? 'light' : 'dark'
}

export function inkFor(luminance: number): 'light' | 'dark' {
  return inkForCells([luminance])
}

export async function loadToneImage(url: string): Promise<ToneImage | null> {
  try {
    const image = new Image()
    image.decoding = 'async'
    image.src = url
    await image.decode()
    const scale = Math.min(1, 128 / Math.max(image.naturalWidth, image.naturalHeight))
    const width = Math.max(1, Math.round(image.naturalWidth * scale))
    const height = Math.max(1, Math.round(image.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return null
    context.drawImage(image, 0, 0, width, height)
    return { width, height, data: context.getImageData(0, 0, width, height).data }
  } catch { return null }
}

/**
 * Give every surface the ink that reads best against what is actually behind it.
 * The backdrop is sampled cell by cell, so a panel that spans bright and dark
 * areas is judged by its worst cell instead of by an average that hides both.
 */
export function applySurfaceTones(shell: HTMLElement, image: ToneImage, veil: number, surfaces: string = toneSurfaces) {
  const box = shell.getBoundingClientRect()
  if (!box.width || !box.height) return
  const mapping = coverMapping(image.width, image.height, box.width, box.height)
  const occluders = toneOccluders.flatMap(occluder => [...shell.querySelectorAll(occluder.selector)].map(element => ({
    rect: element.getBoundingClientRect(),
    color: occluder.color,
  })))
  for (const element of shell.querySelectorAll<HTMLElement>(surfaces)) {
    const bounds = element.getBoundingClientRect()
    if (!bounds.width || !bounds.height) continue
    const fill = element.classList.contains('glass') ? glassFill : 0
    const columns = clamp(Math.round(bounds.width / 28), 1, 14)
    const rows = clamp(Math.round(bounds.height / 28), 1, 10)
    const cellWidth = bounds.width / columns
    const cellHeight = bounds.height / rows
    const luminances: number[] = []
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const left = bounds.left + cellWidth * column
        const top = bounds.top + cellHeight * row
        const centerX = left + cellWidth / 2
        const centerY = top + cellHeight / 2
        const covered = occluders.find(occluder => centerX >= occluder.rect.left && centerX <= occluder.rect.right && centerY >= occluder.rect.top && centerY <= occluder.rect.bottom)
        const backdrop = covered
          ? covered.color
          : overWhite(averageColor(image.data, image.width, image.height, toImageRect({ x: left - box.left, y: top - box.top, width: cellWidth, height: cellHeight }, mapping, image.width, image.height)), veil)
        luminances.push(relativeLuminance(overWhite(backdrop, fill)))
      }
    }
    element.dataset.ink = inkForCells(luminances)
  }
}

export function clearSurfaceTones(shell: HTMLElement, surfaces: string = toneSurfaces) {
  for (const element of shell.querySelectorAll<HTMLElement>(surfaces)) delete element.dataset.ink
}
