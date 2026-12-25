import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointer } from 'react'
import { follow } from './Reel'
import { fmtT } from './time'

const H = 68
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))

/** Draws evenly spaced frames of the video into one wide picture, a few at a time. */
function useFrames(url: string, duration: number, count: number) {
  const [frames, setFrames] = useState('')
  useEffect(() => {
    setFrames('')
    if (!count) return
    const v = document.createElement('video'), c = document.createElement('canvas'), g = c.getContext('2d')
    let i = 0, off = false
    c.width = count * 160; c.height = 120
    v.muted = true; v.playsInline = true; v.preload = 'auto'
    const seek = () => { v.currentTime = Math.min(duration - 0.05, (i + 0.5) / count * duration) }
    v.onloadeddata = seek
    v.onseeked = () => {
      if (off || !g) return
      const s = Math.max(160 / v.videoWidth, 120 / v.videoHeight), w = 160 / s, h = 120 / s
      g.drawImage(v, (v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h, i * 160, 0, 160, 120)
      g.fillStyle = '#1d0d52'; g.fillRect((i + 1) * 160 - 5, 0, 5, 120)
      i++
      if (i % 4 === 0 || i === count) setFrames(c.toDataURL('image/jpeg', 0.75))
      if (i < count) seek()
    }
    v.src = url
    return () => { off = true; v.removeAttribute('src'); v.load() }
  }, [url, duration, count])
  return frames
}

type Props = { url: string; duration: number; start: number; end: number; cur: number; back: boolean; live: boolean; grab: () => void; onTrim: (p: { start?: number; end?: number }) => void; onSeek: (t: number) => void }

/** The film itself. Pull an end to snip it, or slide the marker to look through it. */
export default function Strip({ url, duration, start, end, cur, back, live, grab, onTrim, onSeek }: Props) {
  const box = useRef<HTMLDivElement>(null), [count, setCount] = useState(0)
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setCount(Math.max(4, Math.round(e.contentRect.width / (H * 1.33)))))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  const frames = useFrames(url, duration, count)
  const pct = (t: number) => t / duration * 100, s = pct(start), e = pct(end)
  const set = (which: 'start' | 'end' | 'seek', t: number) => {
    if (which === 'seek') return onSeek(clamp(t, 0, duration))
    const v = which === 'start' ? clamp(t, 0, end - 0.1) : clamp(t, start + 0.1, duration)
    onTrim({ [which]: v }); onSeek(v)
  }
  const drag = (which: 'start' | 'end' | 'seek') => (ev: RPointer) => {
    if (!live) return
    ev.preventDefault(); ev.stopPropagation()
    const b = box.current!.getBoundingClientRect(), at = (x: number) => (x - b.left) / b.width * duration
    const slip = which === 'seek' ? 0 : at(ev.clientX) - (which === 'start' ? start : end)
    if (which === 'seek') set('seek', at(ev.clientX)); else grab()
    follow(m => set(which, at(m.clientX) - slip))
  }
  const keys = (which: 'start' | 'end' | 'seek', now: number) => (ev: KeyboardEvent) => {
    const by = ev.shiftKey ? 1 : 0.1
    const t = { ArrowLeft: now - by, ArrowDown: now - by, ArrowRight: now + by, ArrowUp: now + by, Home: 0, End: duration }[ev.key]
    if (t === undefined || !live) return
    ev.preventDefault(); if (which !== 'seek') grab(); set(which, t)
  }
  const slider = (which: 'start' | 'end' | 'seek', label: string, now: number) => ({
    role: 'slider', tabIndex: live ? 0 : -1, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': +duration.toFixed(2), 'aria-valuenow': +now.toFixed(2), 'aria-valuetext': fmtT(now), onPointerDown: drag(which), onKeyDown: keys(which, now), style: { left: `${pct(now)}%` },
  })
  const film = { backgroundImage: frames ? `url(${frames})` : undefined }
  return (
    <div className="strip" ref={box} onPointerDown={drag('seek')} data-live={live || undefined}>
      <div className="film off" style={{ clipPath: `inset(0 ${100 - s}% 0 0)`, transformOrigin: `${s}% 100%`, transform: s > 0.1 ? 'translateY(16px) rotate(-.7deg)' : 'none' }}><i style={film} /></div>
      <div className="film off" style={{ clipPath: `inset(0 0 0 ${e}%)`, transformOrigin: `${e}% 100%`, transform: e < 99.9 ? 'translateY(16px) rotate(.7deg)' : 'none' }}><i style={film} /></div>
      <div className="film" style={{ clipPath: `inset(0 ${100 - e}% 0 ${s}%)` }}><i style={film} /></div>
      <div className="mark" {...slider('seek', 'Position in the clip', cur)}><b data-back={back || undefined} /></div>
      <div className="end" {...slider('start', 'Start of the clip', start)}><b /></div>
      <div className="end right" {...slider('end', 'End of the clip', end)}><b /></div>
    </div>
  )
}
