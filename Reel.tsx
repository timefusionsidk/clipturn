import { useEffect, useRef, useState, type PointerEvent as RPointer, type ReactNode } from 'react'
import { RotateCw } from 'lucide-react'
import { dragRect, turnRect, type Edit, type Meta, type Rect } from './edit'

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const HOLES = [0, 60, 120, 180, 240, 300]

/** Follows a pointer until it lifts. */
export function follow(move: (e: PointerEvent) => void, end?: () => void) {
  const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); end?.() }
  addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop)
}

type Props = {
  meta: Meta; edit: Edit; tilt: number; locked: boolean; live: boolean; progress: number | null
  onRotate: (rot: Edit['rot']) => void; grab: () => void; onCrop: (c: Rect) => void; children: ReactNode
}

/** The film reel. The picture rides on it, so turning the reel turns the video and pulling a corner crops it. */
export default function Reel({ meta, edit, tilt, locked, live, progress, onRotate, grab, onCrop, children }: Props) {
  const reel = useRef<HTMLDivElement>(null), picture = useRef<HTMLDivElement>(null)
  // The spin angle keeps counting past 360 so the reel always takes the short way round.
  const [spin, setSpin] = useState<number>(edit.rot)
  const [held, setHeld] = useState(false)
  useEffect(() => { setSpin(s => s + ((((edit.rot - s) % 360) + 540) % 360) - 180) }, [edit.rot])

  const quarters = edit.rot / 90
  const turned = quarters % 2 ? { w: meta.h, h: meta.w } : { w: meta.w, h: meta.h }
  const base = edit.crop ? turnRect(edit.crop, turned.w, turned.h, -quarters) : { x: 0, y: 0, w: meta.w, h: meta.h }
  const diagonal = Math.hypot(meta.w, meta.h) / 0.95

  function turn(e: RPointer) {
    if (!live) return
    e.preventDefault()
    const box = reel.current!.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2
    const at = (ev: { clientX: number; clientY: number }) => Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180 / Math.PI
    let last = at(e), now = spin + tilt
    setHeld(true)
    follow(ev => { const a = at(ev); now += ((a - last + 540) % 360) - 180; last = a; setSpin(now) }, () => {
      setHeld(false)
      const to = Math.round(now / 90) * 90, rot = (((to % 360) + 360) % 360) as Edit['rot']
      setSpin(to)
      if (rot !== edit.rot) onRotate(rot)
    })
  }

  function crop(e: RPointer, mode: string) {
    if (!live) return
    e.preventDefault(); e.stopPropagation(); grab()
    const k = meta.w / picture.current!.offsetWidth, a = -edit.rot * Math.PI / 180
    const ratio = locked ? base.w / base.h : null, x0 = e.clientX, y0 = e.clientY
    follow(ev => {
      const sx = (ev.clientX - x0) * k, sy = (ev.clientY - y0) * k
      const r = dragRect(base, mode, sx * Math.cos(a) - sy * Math.sin(a), sx * Math.sin(a) + sy * Math.cos(a), meta.w, meta.h, ratio)
      onCrop(turnRect(r, meta.w, meta.h, quarters))
    })
  }

  const at = { left: `${base.x / meta.w * 100}%`, top: `${base.y / meta.h * 100}%`, width: `${base.w / meta.w * 100}%`, height: `${base.h / meta.h * 100}%` }
  const angle = { transform: `rotate(${held ? spin : spin + tilt}deg)`, transition: held ? 'none' : undefined }
  return (
    <div className="reel" ref={reel} data-live={live || undefined}>
      <div className="wheel" onPointerDown={turn}>
        <svg viewBox="-100 -100 200 200" aria-hidden="true" className="spin" style={angle}>
          <mask id="holes"><circle r="100" fill="#fff" />{HOLES.map(a => <circle key={a} cx="0" cy="-67" r="20" transform={`rotate(${a})`} />)}</mask>
          <circle r="100" mask="url(#holes)" className="disc" />
          <circle r="93" className="groove" />
        </svg>
      </div>
      {progress !== null && <svg viewBox="-104 -104 208 208" className="progress" aria-hidden="true"><circle r="100" /><circle r="100" pathLength="100" className="far" strokeDasharray={progress < 1 ? `${Math.max(1, progress * 100)} 200` : undefined} /></svg>}
      <div className="spin rider" style={angle}>
        <div className="picture" ref={picture} style={{ width: `${meta.w / diagonal * 100}%`, height: `${meta.h / diagonal * 100}%` }}>
          <div className="screen">{children}{(live || edit.crop) && <div className="cut" style={at} />}</div>
          {live && <div className="crop" data-sideways={quarters % 2 || undefined} data-full={!edit.crop || undefined} style={at} onPointerDown={e => crop(e, 'm')}>
            {HANDLES.map(m => <span key={m} data-m={m} className={m.length > 1 ? 'corner' : 'side'} onPointerDown={e => crop(e, m)} />)}
          </div>}
        </div>
        {live && <span className="grip" onPointerDown={turn}><RotateCw aria-hidden="true" /></span>}
      </div>
    </div>
  )
}
