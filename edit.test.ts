import { describe, expect, it } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildArgs, dragRect, fitRect, outDims, turnRect, type Edit, type Out } from './edit'
import { parseT } from './time'
const FF = process.env.FFMPEG || 'ffmpeg'
const has = spawnSync(FF, ['-version']).status === 0
const meta = { duration: 4, w: 320, h: 240 }
const out: Out = { fmt: 'mp4', q: 'small', maxH: 0, audio: true }
const base: Edit = { start: 0, end: 4, rev: 'none', rot: 0, crop: null }
const probe = (dir: string, f: string) => { const t = spawnSync(FF, ['-i', join(dir, f)], { encoding: 'utf8' }).stderr; const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(t)!; const v = /Video:.*?(\d{2,5})x(\d{2,5})/.exec(t)!; return { dur: +d[1] * 3600 + +d[2] * 60 + +d[3], w: +v[1], h: +v[2] } }
function run(e: Edit, o: Out) { const dir = mkdtempSync(join(tmpdir(), 'ct-')); execFileSync(FF, ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=10:duration=4', '-f', 'lavfi', '-i', 'sine=d=4', '-c:v', 'libx264', '-c:a', 'aac', '-f', 'mp4', join(dir, 'in')], { stdio: 'ignore' }); execFileSync(FF, ['-y', ...buildArgs(meta, e, o)], { cwd: dir, stdio: 'ignore' }); expect(existsSync(join(dir, `out.${o.fmt}`))).toBe(true); writeFileSync(join(dir, 'ok'), ''); return probe(dir, `out.${o.fmt}`) }
describe('helpers', () => {
  it('parses times', () => { expect(parseT('1:05.5')).toBe(65.5); expect(parseT('0:00:12.500')).toBe(12.5); expect(parseT('abc')).toBeNull(); expect(parseT('-1')).toBeNull() })
  it('swaps dimensions on 90° rotation and keeps crop even', () => { expect(outDims(meta, { ...base, rot: 90 }, out)).toEqual({ w: 240, h: 320 }); expect(outDims(meta, { ...base, crop: { x: 0, y: 0, w: 101, h: 51 } }, out)).toEqual({ w: 100, h: 50 }); expect(outDims({ ...meta, h: 2160, w: 3840 }, base, { ...out, maxH: 720 }).h).toBe(720) })
  it('keeps a crop on the same part of the picture when it turns', () => {
    const c = { x: 10, y: 20, w: 100, h: 50 }
    expect(turnRect(c, 320, 240, 1)).toEqual({ x: 170, y: 10, w: 50, h: 100 })
    expect(turnRect(c, 320, 240, 2)).toEqual({ x: 210, y: 170, w: 100, h: 50 })
    expect(turnRect(turnRect(c, 320, 240, 1), 240, 320, 3)).toEqual(c)
  })
  it('drags a crop without leaving the frame or losing a locked shape', () => {
    const c = { x: 20, y: 20, w: 160, h: 90 }
    expect(dragRect(c, 'm', 999, -999, 320, 240, null)).toEqual({ x: 160, y: 0, w: 160, h: 90 })
    expect(dragRect(c, 'nw', 999, 999, 320, 240, null)).toEqual({ x: 164, y: 94, w: 16, h: 16 })
    for (const mode of ['nw', 'ne', 'sw', 'se', 'n', 'e', 's', 'w']) for (const d of [-999, -40, 40, 999]) {
      const r = dragRect(c, mode, d, d, 320, 240, 16 / 9)
      expect(Math.abs(r.w / r.h - 16 / 9)).toBeLessThan(0.06)
      expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= 320 && r.y + r.h <= 240).toBe(true)
    }
  })
  it('fits the largest crop of a shape', () => { expect(fitRect(320, 240, 1)).toEqual({ x: 40, y: 0, w: 240, h: 240 }); expect(fitRect(320, 240, 16 / 9)).toEqual({ x: 0, y: 30, w: 320, h: 180 }) })
})
describe.skipIf(!has)('ffmpeg end-to-end', () => {
  it('trims accurately', () => { const r = run({ ...base, start: 1, end: 3 }, out); expect(r.dur).toBeCloseTo(2, 0) }, 60000)
  it('rotates 90° and swaps size', () => { const r = run({ ...base, rot: 90 }, out); expect([r.w, r.h]).toEqual([240, 320]) }, 60000)
  it('trim + reverse + rotate + crop combined', () => { const r = run({ start: 1, end: 3, rev: 'both', rot: 270, crop: { x: 10, y: 20, w: 100, h: 200 } }, out); expect([r.w, r.h]).toEqual([100, 200]); expect(r.dur).toBeCloseTo(2, 0) }, 60000)
  it('reverse with forward audio and remove-audio', () => { run({ ...base, rev: 'fwd' }, out); run({ ...base, rev: 'video' }, { ...out, audio: false }) }, 60000)
  it('webm output', () => { const r = run({ ...base, end: 2 }, { ...out, fmt: 'webm' }); expect(r.dur).toBeCloseTo(2, 0) }, 90000)
})
