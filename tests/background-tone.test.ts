import assert from 'node:assert/strict'
import { test } from 'node:test'
import { averageColor, contrastRatio, coverMapping, inkFor, inkForCells, overWhite, relativeLuminance, toImageRect } from '../src/background-tone.ts'

test('cover layout maps a shell rectangle onto the image pixels behind it', () => {
  const mapping = coverMapping(1000, 500, 500, 500)
  assert.deepEqual(mapping, { scale: 1, offsetX: -250, offsetY: 0 })
  assert.deepEqual(toImageRect({ x: 0, y: 0, width: 500, height: 500 }, mapping, 1000, 500), { x: 250, y: 0, width: 500, height: 500 })
  assert.deepEqual(toImageRect({ x: -400, y: -400, width: 100, height: 100 }, mapping, 1000, 500), { x: 0, y: 0, width: 1, height: 1 })
})

test('a region average ignores transparency and stays inside the image', () => {
  const data = new Uint8ClampedArray([
    10, 20, 30, 255,
    40, 50, 60, 255,
    0, 0, 0, 0,
    255, 255, 255, 255,
  ])
  assert.deepEqual(averageColor(data, 2, 2, { x: 0, y: 0, width: 2, height: 2 }), { r: 140, g: 145, b: 150 })
  assert.deepEqual(averageColor(data, 2, 2, { x: 5, y: 5, width: 4, height: 4 }), { r: 255, g: 255, b: 255 })
})

test('luminance follows the sRGB curve', () => {
  assert.equal(relativeLuminance({ r: 255, g: 255, b: 255 }), 1)
  assert.equal(relativeLuminance({ r: 0, g: 0, b: 0 }), 0)
  assert.ok(Math.abs(relativeLuminance({ r: 128, g: 128, b: 128 }) - 0.216) < 0.005)
  assert.ok(contrastRatio(1, 0) > 20)
})

test('ink flips with the brightness that is actually on screen', () => {
  const forest = { r: 20, g: 60, b: 25 }
  assert.equal(inkFor(relativeLuminance(forest)), 'light')
  assert.equal(inkFor(relativeLuminance(overWhite(forest, 0.1))), 'light')
  assert.equal(inkFor(relativeLuminance(overWhite({ r: 0, g: 0, b: 0 }, 0.8))), 'dark')
  assert.equal(inkFor(relativeLuminance({ r: 240, g: 240, b: 240 })), 'dark')
})

test('a surface that spans bright and dark areas is judged by its worst cell', () => {
  assert.equal(inkForCells([0.02, 0.5]), 'light')
  assert.equal(inkForCells([0.1, 0.6]), 'dark')
  assert.equal(inkForCells([0.05, 0.05, 0.25]), 'light')
  assert.equal(inkForCells([]), 'dark')
})
