export type Edit = { start: number; end: number; rev: 'none' | 'both' | 'video' | 'fwd'; rot: 0 | 90 | 180 | 270; crop: Rect | null }
export type Out = { fmt: 'mp4' | 'webm'; q: 'small' | 'balanced' | 'high'; maxH: number; audio: boolean }
export type Meta = { duration: number; w: number; h: number }
export type Rect = { x: number; y: number; w: number; h: number }
const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2)
export const rotDims = (m: Meta, rot: number) => (rot === 90 || rot === 270 ? { w: m.h, h: m.w } : { w: m.w, h: m.h })
export function outDims(m: Meta, e: Edit, o: Out) {
  const r = rotDims(m, e.rot)
  let w = e.crop ? e.crop.w : r.w, h = e.crop ? e.crop.h : r.h
  if (o.maxH > 0 && h > o.maxH) { w = w * o.maxH / h; h = o.maxH }
  return { w: even(w), h: even(h) }
}
/** Turns a rectangle inside a w x h frame clockwise by a number of quarter turns, so a crop stays on the same part of the picture. */
export function turnRect(c: Rect, w: number, h: number, quarters: number): Rect {
  let r = c
  for (let i = ((quarters % 4) + 4) % 4; i > 0; i--) { r = { x: h - r.y - r.h, y: r.x, w: r.h, h: r.w }; [w, h] = [h, w] }
  return r
}
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
export const MIN_CROP = 16
/** Moves ('m') or resizes (any mix of n, e, s, w) a crop inside a w x h frame. With a ratio, the shape is kept and the opposite side stays put. */
export function dragRect(o: Rect, mode: string, dx: number, dy: number, w: number, h: number, ratio: number | null): Rect {
  const round = (r: Rect): Rect => { const n = { w: Math.round(r.w), h: Math.round(r.h), x: 0, y: 0 }; n.x = clamp(Math.round(r.x), 0, w - n.w); n.y = clamp(Math.round(r.y), 0, h - n.h); return n }
  if (mode === 'm') return round({ ...o, x: clamp(o.x + dx, 0, w - o.w), y: clamp(o.y + dy, 0, h - o.h) })
  const has = (k: string) => mode.includes(k)
  let l = o.x, t = o.y, r = o.x + o.w, b = o.y + o.h
  if (!ratio) {
    if (has('w')) l = clamp(l + dx, 0, r - MIN_CROP)
    if (has('e')) r = clamp(r + dx, l + MIN_CROP, w)
    if (has('n')) t = clamp(t + dy, 0, b - MIN_CROP)
    if (has('s')) b = clamp(b + dy, t + MIN_CROP, h)
    return round({ x: l, y: t, w: r - l, h: b - t })
  }
  const want = has('e') ? o.w + dx : has('w') ? o.w - dx : (has('s') ? o.h + dy : o.h - dy) * ratio
  const most = Math.min(has('w') ? r : w - l, (has('n') ? b : h - t) * ratio)
  const nw = clamp(want, Math.min(most, MIN_CROP * Math.max(1, ratio)), most), nh = nw / ratio
  if (has('w')) l = r - nw
  if (has('n')) t = b - nh
  return round({ x: l, y: t, w: nw, h: nh })
}
/** The largest crop of a given shape, centred. */
export function fitRect(w: number, h: number, ratio: number): Rect {
  let cw = w, ch = w / ratio
  if (ch > h) { ch = h; cw = h * ratio }
  cw = even(cw); ch = even(ch)
  return { w: cw, h: ch, x: Math.floor((w - cw) / 2), y: Math.floor((h - ch) / 2) }
}
const CRF = { mp4: { small: 28, balanced: 23, high: 18 }, webm: { small: 40, balanced: 33, high: 26 } }
const AB = { small: '96k', balanced: '128k', high: '192k' }
export function buildArgs(m: Meta, e: Edit, o: Out) {
  const vf: string[] = []
  if (e.rev !== 'none') vf.push('reverse')
  if (e.rot === 90) vf.push('transpose=1'); else if (e.rot === 270) vf.push('transpose=2'); else if (e.rot === 180) vf.push('hflip,vflip')
  if (e.crop) { const c = e.crop; vf.push(`crop=${even(c.w)}:${even(c.h)}:${c.x}:${c.y}`) }
  if (o.maxH > 0) vf.push(`scale=-2:'min(ih,${o.maxH})'`)
  vf.push('scale=trunc(iw/2)*2:trunc(ih/2)*2', 'format=yuv420p')
  const args = ['-ss', e.start.toFixed(3), '-t', (e.end - e.start).toFixed(3), '-i', 'in', '-vf', vf.join(',')]
  if (!o.audio || e.rev === 'video') args.push('-an'); else if (e.rev === 'both') args.push('-af', 'areverse')
  if (o.fmt === 'mp4') args.push('-c:v', 'libx264', '-preset', o.q === 'high' ? 'fast' : 'veryfast', '-crf', String(CRF.mp4[o.q]), '-movflags', '+faststart', '-c:a', 'aac', '-b:a', AB[o.q])
  else args.push('-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(CRF.webm[o.q]), '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libopus', '-b:a', AB[o.q])
  args.push(`out.${o.fmt}`)
  return args
}
