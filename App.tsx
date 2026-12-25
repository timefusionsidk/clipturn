import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, Maximize, Pause, Play, Redo2, RefreshCw, Undo2, Volume2, VolumeX } from 'lucide-react'
import Reel, { follow } from './Reel'
import Strip from './Strip'
import Legal from './Legal'
import AdSlot from './AdSlot'
import { Footer, Header, Notes } from './Page'
import { NumInput, TimeInput } from './Fields'
import { track } from './analytics'
import { fitRect, outDims, rotDims, turnRect, type Edit, type Meta, type Out, type Rect } from './edit'
import { fmtT } from './time'
import { killFFmpeg, runExport } from './ffmpeg'

const OK_EXT = /\.(mp4|mov|webm|mkv|avi|m4v|mpe?g)$/i
const fmtSize = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${(b / 1e3).toFixed(0)} KB`)
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
type Tool = 'trim' | 'reverse' | 'rotate' | 'crop' | 'save'
type Stage = 'edit' | 'busy' | 'done' | 'error' | 'cancelled'
const TOOLS: [Tool, string][] = [['trim', 'Trim'], ['reverse', 'Reverse'], ['rotate', 'Rotate'], ['crop', 'Crop'], ['save', 'Save as']]
const RATIOS: [string, number][] = [['1:1', 1], ['4:5', 4 / 5], ['3:4', 3 / 4], ['16:9', 16 / 9], ['9:16', 9 / 16]]
const REVERSE: [Edit['rev'], string][] = [['none', 'Forwards'], ['both', 'Backwards'], ['fwd', 'Backwards, sound forwards'], ['video', 'Backwards, no sound']]
const ROTATE: [Edit['rot'], string][] = [[0, 'As filmed'], [90, 'Quarter turn right'], [270, 'Quarter turn left'], [180, 'Upside down']]
const TURNED = { 0: '', 90: 'turned a quarter right', 180: 'turned upside down', 270: 'turned a quarter left' }
const NO_PREVIEW = 'Your browser can’t play this video, so it can’t be edited here. Try an MP4 file.'

export default function App() {
  const [stage, setStage] = useState<Stage>('edit')
  const [file, setFile] = useState<File | null>(null)
  const [sample, setSample] = useState(true)
  const [url, setUrl] = useState('')
  const [meta, setMeta] = useState<Meta | null>(null)
  const [msg, setMsg] = useState('')
  const [warn, setWarn] = useState('')
  const [tool, setTool] = useState<Tool>('trim')
  const [edit, setEdit] = useState<Edit>({ start: 0, end: 0, rev: 'none', rot: 0, crop: null })
  const [past, setPast] = useState<Edit[]>([])
  const [future, setFuture] = useState<Edit[]>([])
  const [out, setOut] = useState<Out>({ fmt: 'mp4', q: 'balanced', maxH: 0, audio: true })
  const [step, setStep] = useState('')
  const [prog, setProg] = useState(0)
  const [secs, setSecs] = useState(0)
  const [res, setRes] = useState<{ url: string; size: number; name: string } | null>(null)
  const [locked, setLocked] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [cur, setCur] = useState(0)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [rate, setRate] = useState(1)
  const [over, setOver] = useState(false)
  const [tilt, setTilt] = useState(-14)
  const [hash, setHash] = useState(location.hash)
  const vid = useRef<HTMLVideoElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const run = useRef(0) // goes up on every export and every cancel, so a stopped export can't report back
  const busy = useRef(false)
  const wanted = useRef<number | null>(null)
  const loads = useRef(0)

  useEffect(() => { const f = () => setHash(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => {
    if (stage !== 'busy') return
    const t0 = Date.now(); setSecs(0); const id = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 500)
    return () => clearInterval(id)
  }, [stage])
  useEffect(() => { const v = vid.current; if (v) { v.volume = volume; v.playbackRate = rate } }, [volume, rate, url, stage])

  // ---------- history ----------
  const grab = () => { setPast(p => [...p.slice(-49), edit]); setFuture([]) }
  const commit = (patch: Partial<Edit>) => { grab(); setEdit({ ...edit, ...patch }) }
  const undo = () => { if (!past.length) return; setFuture(f => [edit, ...f]); setEdit(past[past.length - 1]); setPast(past.slice(0, -1)) }
  const redo = () => { if (!future.length) return; setPast(p => [...p, edit]); setEdit(future[0]); setFuture(future.slice(1)) }

  // ---------- opening a clip ----------
  const clearResult = () => { if (res) URL.revokeObjectURL(res.url); setRes(null) }
  const load = useCallback((f: File, isSample: boolean, fail: (m: string) => void) => {
    const turn = ++loads.current
    const u = URL.createObjectURL(f), v = document.createElement('video'); v.preload = 'metadata'
    const bad = () => { URL.revokeObjectURL(u); if (turn === loads.current) fail(NO_PREVIEW) }
    v.onloadedmetadata = () => {
      if (turn !== loads.current) return URL.revokeObjectURL(u)
      if (!isFinite(v.duration) || !v.videoWidth) return bad()
      const m = { duration: v.duration, w: v.videoWidth, h: v.videoHeight }
      killFFmpeg()
      setUrl(old => { if (old) URL.revokeObjectURL(old); return u })
      setRes(old => { if (old) URL.revokeObjectURL(old.url); return null })
      setFile(f); setSample(isSample); setMeta(m); setPast([]); setFuture([]); setLocked(false); setMsg(''); setPlaying(false); setTool('trim'); setStage('edit')
      setEdit({ start: isSample ? 0.7 : 0, end: isSample ? 4.4 : m.duration, rev: 'none', rot: 0, crop: isSample ? { x: 100, y: 0, w: 450, h: 360 } : null })
      setCur(isSample ? 2 : 0); wanted.current = isSample ? 2 : null; setTilt(isSample ? -14 : 0)
      setWarn(f.size > 5e8 ? 'This is a big file for a browser. If it fails, keep a shorter piece, pick a lower resolution, or use a computer.' : '')
      if (!isSample) track('video_selected')
    }
    v.onerror = bad
    v.src = u
  }, [])
  const openSample = useCallback(async () => {
    const type = document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"') ? 'mp4' : 'webm'
    const turn = loads.current
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}sample.${type}`)
      if (!r.ok) return
      const blob = await r.blob()
      if (turn === loads.current) load(new File([blob], `sample.${type}`, { type: `video/${type}` }), true, () => {})
    } catch { /* the page still works without the sample */ }
  }, [load])
  useEffect(() => { void openSample() }, [openSample])

  function pick(f?: File) {
    if (!f || busy.current) return
    setMsg('')
    if (typeof WebAssembly === 'undefined' || typeof Worker === 'undefined') return setMsg('This browser can’t run the video engine. Use a recent version of Chrome, Edge, Firefox or Safari.')
    if (!OK_EXT.test(f.name) && !f.type.startsWith('video/')) return setMsg('That isn’t a video file. Choose an MP4, MOV, WEBM, MKV, AVI, M4V, MPEG or MPG.')
    if (f.size === 0) return setMsg('This file is empty. Choose another video.')
    if (f.size > 2e9) return setMsg('This video is over 2 GB, which is too big to edit in a browser.')
    load(f, false, setMsg)
  }
  const pickRef = useRef(pick); pickRef.current = pick
  useEffect(() => {
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const on = (e: DragEvent) => { if (has(e)) { e.preventDefault(); setOver(true) } }
    const off = (e: DragEvent) => { if (!e.relatedTarget) setOver(false) }
    const drop = (e: DragEvent) => { if (has(e)) { e.preventDefault(); setOver(false); pickRef.current(e.dataTransfer!.files[0]) } }
    addEventListener('dragover', on); addEventListener('dragleave', off); addEventListener('drop', drop)
    return () => { removeEventListener('dragover', on); removeEventListener('dragleave', off); removeEventListener('drop', drop) }
  }, [])
  const choose = () => picker.current?.click()

  // ---------- playing ----------
  const back = edit.rev !== 'none'
  const seek = useCallback((t: number) => { setCur(t); const v = vid.current; if (!v) return; if (v.seeking || v.readyState < 1) wanted.current = t; else { wanted.current = null; v.currentTime = t } }, [])
  const settle = () => { const v = vid.current; if (v && wanted.current !== null) { v.currentTime = wanted.current; wanted.current = null } }
  const live = stage === 'edit'
  useEffect(() => {
    const v = vid.current
    if (!playing || !v || !live) return
    const { start, end } = edit
    let t = v.currentTime, was = performance.now(), id = 0
    if (back ? t <= start + 0.05 || t > end : t >= end - 0.05 || t < start) { t = back ? end - 0.02 : start; seek(t) }
    if (!back) v.play().catch(() => setPlaying(false))
    const tick = (now: number) => {
      if (back) { t = Math.max(start, t - (now - was) / 1000 * rate); if (!v.seeking) v.currentTime = t; setCur(t) }
      else if (!v.seeking) { t = v.currentTime; setCur(Math.min(t, end)) }
      was = now
      if (back ? t <= start : t >= end || v.ended) { if (!back) seek(end); return setPlaying(false) }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(id); v.pause() }
  }, [playing, live, back, edit.start, edit.end, rate, seek]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- export ----------
  async function doExport() {
    if (!file || !meta || busy.current) return
    if (back && edit.end - edit.start > 60) { setTool('trim'); return setMsg('Playing backwards works for up to 60 seconds. Pull the ends of the film to keep a shorter piece.') }
    track('export_started'); busy.current = true; const mine = ++run.current; clearResult(); setMsg(''); setProg(0); setPlaying(false); setTilt(0); setStep('Getting ready'); setStage('busy'); scrollTo({ top: 0 })
    try {
      const blob = await runExport(file, meta, edit, out, setStep, setProg)
      if (mine !== run.current) return
      const base = file.name.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '_') || 'video'
      setRes({ url: URL.createObjectURL(blob), size: blob.size, name: `${base}-edited.${out.fmt}` }); setStage('done'); track('export_completed')
    } catch (e) {
      if (mine === run.current) {
        track('export_failed'); const m = String((e as Error)?.message ?? e)
        setMsg(/memory|alloc|abort|out of bounds|RangeError/i.test(m) ? 'Your browser ran out of memory. Keep a shorter piece or pick a lower resolution.' : m.startsWith('Video') || m.startsWith('The video engine') ? m : 'The video could not be processed. Try a smaller file, or save as MP4.')
        setStage('error'); killFFmpeg()
      }
    } finally { if (mine === run.current) busy.current = false }
  }
  function cancel() { track('export_cancelled'); run.current++; busy.current = false; killFFmpeg(); setStage('cancelled') }
  const again = () => { clearResult(); setMsg(''); setStage('edit'); if (stage === 'done') wanted.current = cur }
  const startNew = () => { setMsg(''); clearResult(); void openSample() }
  const downloadResult = (event: React.MouseEvent<HTMLAnchorElement>) => {
    track('video_downloaded')
    // iOS Safari often ignores a[download] for Blob URLs. Opening the Blob URL
    // synchronously from this tap keeps the Share sheet's Save Video/Files flow available.
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (ios && res) { event.preventDefault(); window.open(res.url, '_blank') }
  }

  const legalPath = location.pathname.match(/^\/(privacy|terms|copyright|contact)\/?$/)?.[1]
  if ((legalPath || /^#\/(privacy|terms|copyright|contact)$/.test(hash)) && stage !== 'busy') return <Legal page={legalPath ?? hash.slice(2)} />

  // ---------- edits ----------
  const rd = meta ? rotDims(meta, edit.rot) : { w: 0, h: 0 }
  const full: Rect = { x: 0, y: 0, w: rd.w, h: rd.h }, box = edit.crop ?? full
  const whole = (c: Rect) => (c.x === 0 && c.y === 0 && c.w === rd.w && c.h === rd.h ? null : c)
  const setRot = (rot: Edit['rot']) => { track('rotation_selected'); commit({ rot, crop: edit.crop && turnRect(edit.crop, rd.w, rd.h, (rot - edit.rot) / 90) }) }
  const setCrop = (c: Partial<Rect>) => {
    const n = { ...box, ...c }, ratio = box.w / box.h
    if (locked && c.w) n.h = n.w / ratio
    if (locked && c.h) n.w = n.h * ratio
    n.w = clamp(Math.round(n.w), 2, rd.w); n.h = clamp(Math.round(n.h), 2, rd.h); n.x = clamp(Math.round(n.x), 0, rd.w - n.w); n.y = clamp(Math.round(n.y), 0, rd.h - n.h)
    commit({ crop: whole(n) })
  }
  const shape = (r: number) => { setLocked(true); track('crop_applied'); commit({ crop: whole(fitRect(rd.w, rd.h, r)) }) }
  const resetTool = () => {
    if (!meta) return
    if (tool === 'crop') setLocked(false)
    if (tool === 'save') return setOut({ fmt: 'mp4', q: 'balanced', maxH: 0, audio: true })
    commit(tool === 'trim' ? { start: 0, end: meta.duration } : tool === 'reverse' ? { rev: 'none' } : tool === 'rotate' ? { rot: 0, crop: edit.crop && turnRect(edit.crop, rd.w, rd.h, -edit.rot / 90) } : { crop: null })
  }
  const startOver = () => { if (meta) { setLocked(false); commit({ start: 0, end: meta.duration, rev: 'none', rot: 0, crop: null }) } }

  const od = meta ? outDims(meta, edit, out) : { w: 0, h: 0 }
  const len = edit.end - edit.start
  const changes = meta ? [len < meta.duration - 0.05 && `trimmed from ${fmtT(meta.duration)}`, back && 'played backwards', TURNED[edit.rot], edit.crop && `cropped to ${edit.crop.w} × ${edit.crop.h}`].filter(Boolean).join(', ') : ''
  const summary = changes ? changes[0].toUpperCase() + changes.slice(1) + '.' : 'Nothing changed yet.'
  const sound = out.audio && edit.rev !== 'video'

  // One turn of the crank winds two seconds of film, or more on long clips.
  const perTurn = meta ? Math.max(2, meta.duration / 12) : 2
  const wind = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!live || !meta) return
    e.preventDefault(); setPlaying(false)
    const b = e.currentTarget.getBoundingClientRect(), at = (x: number, y: number) => Math.atan2(y - b.top - b.height / 2, x - b.left - b.width / 2)
    let last = at(e.clientX, e.clientY), t = cur
    follow(m => { const a = at(m.clientX, m.clientY); let d = a - last; last = a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; t = clamp(t + d / (2 * Math.PI) * perTurn, 0, meta.duration); seek(t) })
  }

  const result = stage === 'done' && res
  const asleep = live ? {} : { inert: '' } // React 18 only passes inert through as a string
  const resultMeta = { duration: len, ...od }
  const alert = msg && stage === 'edit' && <p role="alert" className="alert">{msg}</p>

  return (
    <div className={over ? 'app over' : 'app'}>
      <a className="skip" href="#tools">Skip to the editing controls</a>
      <Header />
      <main onPointerDownCapture={() => tilt && setTilt(0)} onKeyDownCapture={() => tilt && setTilt(0)}>
        <section className="stage">
          <div className="words">
            {live && sample && <>
              <h1>Turn your clip around.</h1>
              <p>ClipTurn trims, reverses, rotates and crops video on your own device. Your clip is never uploaded.</p>
              <div className="row"><button type="button" className="primary" onClick={choose}>Choose a video</button><span className="hint">or drop one anywhere</span></div>
              {alert}
              <p className="small">This is our sample clip. Anything orange moves.</p>
            </>}
            {live && !sample && <>
              <h1 className="name" title={file?.name}>{file?.name}</h1>
              <p className="big">{fmtT(len)}</p>
              <p className="sum">{summary}</p>
              {alert}{warn && <p className="alert">{warn}</p>}
              <div className="row"><button type="button" className="line" onClick={choose}>Change video</button><button type="button" className="line" onClick={startNew}>Remove</button></div>
            </>}
            {stage === 'busy' && <div role="status">
              <h1>{step}</h1>
              <p className="big">{Math.round(prog * 100)}%</p>
              <p>{secs} {secs === 1 ? 'second' : 'seconds'} so far. The first export takes longer because the video engine has to load. Keep this tab open.</p>
              <div className="row"><button type="button" className="line" onClick={cancel}>Cancel</button></div>
            </div>}
            {result && <>
              <h1>Your video is ready.</h1>
              <p className="sum">{fmtSize(res.size)} {out.fmt.toUpperCase()}, {od.w} × {od.h}, {fmtT(len)} long. {summary}</p>
              <div className="row"><a className="primary" onClick={downloadResult} href={res.url} download={res.name}><Download aria-hidden="true" />Download</a><button type="button" className="line" onClick={again}>Edit again</button><button type="button" className="line" onClick={startNew}>Start new video</button></div>
            </>}
            {(stage === 'error' || stage === 'cancelled') && <div role="alert">
              <h1>{stage === 'cancelled' ? 'Export cancelled.' : 'That didn’t work.'}</h1>
              <p>{stage === 'cancelled' ? 'Nothing was saved. Your edits are still here.' : msg}</p>
              <div className="row"><button type="button" className="primary" onClick={again}>Back to editing</button>{stage === 'error' && <button type="button" className="line" onClick={doExport}><RefreshCw aria-hidden="true" />Try again</button>}</div>
            </div>}
          </div>

          <div className="holder" ref={screen}>
            {meta && !result && <Reel meta={meta} edit={edit} tilt={tilt} locked={locked} live={live} progress={stage === 'busy' ? prog : null} onRotate={setRot} grab={grab} onCrop={c => setEdit(e => ({ ...e, crop: whole(c) }))}>
              <video ref={vid} src={url} playsInline muted={muted} preload="auto" onLoadedData={settle} onSeeked={settle} aria-label={file?.name} />
            </Reel>}
            {result && <Reel key="result" meta={resultMeta} edit={{ start: 0, end: len, rev: 'none', rot: 0, crop: null }} tilt={0} locked={false} live={false} progress={1} onRotate={() => {}} grab={() => {}} onCrop={() => {}}>
              <video src={res.url} controls playsInline aria-label="Your finished video" />
            </Reel>}
          </div>

          <div className="deck" {...asleep}>
            <div className="crank" onPointerDown={wind}>
              <svg viewBox="-60 -60 120 120" aria-hidden="true" style={{ transform: `rotate(${cur / perTurn * 360 - 50}deg)` }}><circle r="46" className="hub" /><path d="M0 0H46" className="arm" /><circle cx="46" r="13" className="knob" /></svg>
              <button type="button" aria-label={playing ? 'Pause' : 'Play'} onPointerDown={e => e.stopPropagation()} onClick={() => setPlaying(!playing)}>{playing ? <Pause /> : <Play />}</button>
            </div>
            <div className="dials">
              <p className="clock"><b>{fmtT(cur)}</b> of {fmtT(meta?.duration ?? 0)}</p>
              <div>
                <button type="button" className="icon" aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => setMuted(!muted)}>{muted ? <VolumeX /> : <Volume2 />}</button>
                <input className="volume" aria-label="Volume" type="range" min={0} max={1} step="0.05" value={volume} onChange={e => setVolume(+e.target.value)} />
                <select aria-label="Preview speed" value={rate} onChange={e => setRate(+e.target.value)}>{[0.5, 1, 1.5, 2].map(r => <option key={r} value={r}>{r}×</option>)}</select>
                {document.fullscreenEnabled && <button type="button" className="icon" aria-label="Full screen" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void screen.current?.requestFullscreen() }}><Maximize /></button>}
              </div>
            </div>
          </div>
        </section>

        <div className="film-row" {...asleep}>{meta ? <Strip url={url} duration={meta.duration} start={edit.start} end={edit.end} cur={cur} back={back} live={live} grab={() => { setPlaying(false); grab() }} onTrim={p => setEdit(e => ({ ...e, ...p }))} onSeek={t => { setPlaying(false); seek(t) }} /> : <div className="strip"><div className="film"><i /></div></div>}</div>

        <section className="band" id="tools" aria-label="Editing controls" {...asleep}>
          <div className="tabs">
            <div role="tablist" aria-label="Tools" onKeyDown={e => {
              const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!by) return
              const i = (TOOLS.findIndex(([t]) => t === tool) + by + TOOLS.length) % TOOLS.length
              setTool(TOOLS[i][0]); (e.currentTarget.children[i] as HTMLElement).focus()
            }}>{TOOLS.map(([id, label]) => <button key={id} type="button" role="tab" id={`tab-${id}`} aria-controls="panel" aria-selected={tool === id} tabIndex={tool === id ? 0 : -1} onClick={() => { setTool(id); if (id !== 'save') track('tool_selected', { tool: id }) }}>{label}</button>)}</div>
            <div className="acts">
              <button type="button" className="icon" aria-label="Undo" disabled={!past.length} onClick={undo}><Undo2 /></button>
              <button type="button" className="icon" aria-label="Redo" disabled={!future.length} onClick={redo}><Redo2 /></button>
              <button type="button" className="line" onClick={startOver}>Start over</button>
              <button type="button" className="go" disabled={!meta} onClick={doExport}>Export video</button>
            </div>
          </div>
          <div className="panel" role="tabpanel" id="panel" aria-labelledby={`tab-${tool}`}>
            {tool === 'trim' && meta && <>
              <div className="pair"><TimeInput label="Start" value={edit.start} onCommit={n => n >= edit.end ? 'The start must come before the end.' : (commit({ start: n }), seek(n), null)} /><button type="button" className="chip" onClick={() => commit({ start: clamp(cur, 0, edit.end - 0.1) })}>Start at marker</button></div>
              <div className="pair"><TimeInput label="End" value={edit.end} onCommit={n => n > meta.duration + 0.001 ? `The video is only ${fmtT(meta.duration)} long.` : n <= edit.start ? 'The end must come after the start.' : (commit({ end: Math.min(n, meta.duration) }), seek(n), null)} /><button type="button" className="chip" onClick={() => commit({ end: clamp(cur, edit.start + 0.1, meta.duration) })}>End at marker</button></div>
              <p className="note">Keeping {fmtT(len)}, cutting {fmtT(meta.duration - len)}. Pull the orange ends of the film to snip it.</p>
            </>}
            {tool === 'reverse' && <>
              <fieldset className="chips"><legend className="sr">Direction</legend>{REVERSE.map(([v, l]) => <label key={v} className="chip"><input type="radio" name="rev" checked={edit.rev === v} onChange={() => { if (v !== 'none') track('reverse_enabled'); commit({ rev: v }) }} />{l}</label>)}</fieldset>
              <p className="note">Works for up to 60 seconds, because it needs a lot of memory. The preview runs backwards without sound.</p>
            </>}
            {tool === 'rotate' && <>
              <fieldset className="chips"><legend className="sr">Rotation</legend>{ROTATE.map(([v, l]) => <label key={v} className="chip"><input type="radio" name="rot" checked={edit.rot === v} onChange={() => setRot(v)} />{l}</label>)}</fieldset>
              <p className="note">Or grab the reel and spin it. The frame is now {rd.w} × {rd.h}.</p>
            </>}
            {tool === 'crop' && <>
              <div className="chips" role="group" aria-label="Shape">
                <button type="button" className="chip" aria-pressed={!edit.crop && !locked} onClick={() => { setLocked(false); commit({ crop: null }) }}>Free</button>
                <button type="button" className="chip" aria-pressed={locked && Math.abs(box.w / box.h - rd.w / rd.h) < 0.01} onClick={() => shape(rd.w / rd.h)}>Original</button>
                {RATIOS.map(([l, r]) => <button key={l} type="button" className="chip" aria-pressed={locked && Math.abs(box.w / box.h - r) < 0.01} onClick={() => shape(r)}><i style={{ aspectRatio: r, [r > 1 ? 'width' : 'height']: 18 }} />{l}</button>)}
                <label className="chip"><input type="checkbox" checked={locked} onChange={e => setLocked(e.target.checked)} />Lock shape</label>
              </div>
              <div className="nums">{(['w', 'h', 'x', 'y'] as const).map(k => <NumInput key={k} label={{ w: 'Width', h: 'Height', x: 'Left', y: 'Top' }[k]} value={box[k]} onCommit={n => setCrop({ [k]: n })} />)}
                <button type="button" className="chip" disabled={!edit.crop} onClick={() => setCrop({ x: Math.floor((rd.w - box.w) / 2), y: Math.floor((rd.h - box.h) / 2) })}>Centre</button></div>
            </>}
            {tool === 'save' && <>
              <label className="field">Format<select value={out.fmt} onChange={e => setOut({ ...out, fmt: e.target.value as Out['fmt'] })}><option value="mp4">MP4</option><option value="webm">WEBM</option></select></label>
              <label className="field">Quality<select value={out.q} onChange={e => setOut({ ...out, q: e.target.value as Out['q'] })}><option value="small">Smaller file</option><option value="balanced">Balanced</option><option value="high">High quality</option></select></label>
              <label className="field">Resolution<select value={out.maxH} onChange={e => setOut({ ...out, maxH: +e.target.value })}><option value={0}>Keep as it is</option><option value={1080}>1080p at most</option><option value={720}>720p at most</option><option value={480}>480p at most</option></select></label>
              <label className="chip"><input type="checkbox" checked={!out.audio} onChange={e => setOut({ ...out, audio: !e.target.checked })} />Remove sound</label>
              <p className="note">You’ll get {fmtT(len)} of {out.fmt.toUpperCase()} at {od.w} × {od.h}, {sound ? 'with' : 'without'} sound.</p>
            </>}
            <button type="button" className="reset" onClick={resetTool}>Reset {TOOLS.find(([t]) => t === tool)![1].toLowerCase()}</button>
          </div>
        </section>
        <input ref={picker} id="file-input" type="file" accept="video/*,.mkv,.avi,.m4v,.mpg,.mpeg" hidden onChange={e => { pick(e.target.files?.[0]); e.target.value = '' }} />
        <AdSlot key={stage + sample} slot={result ? import.meta.env.VITE_AD_SLOT_RESULT : sample ? import.meta.env.VITE_AD_SLOT_UPLOAD : import.meta.env.VITE_AD_SLOT_EDITOR} />
        <Notes />
      </main>
      <Footer />
    </div>
  )
}
