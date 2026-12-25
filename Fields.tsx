import { useEffect, useId, useState } from 'react'
import { fmtHMS, parseT } from './time'

/** A text box that only commits on Enter or blur, and falls back to the last good value. */
function Field({ label, shown, parse, wide }: { label: string; shown: string; parse: (t: string) => string | null; wide?: boolean }) {
  const [t, setT] = useState(shown); const [err, setErr] = useState(''); const id = useId()
  useEffect(() => { setT(shown); setErr('') }, [shown])
  const submit = () => { if (t === shown) return setErr(''); const e = parse(t); setErr(e ?? ''); setT(shown) }
  return (
    <label className={`field${wide ? ' wide' : ''}`}>{label}
      <input value={t} onChange={e => setT(e.target.value)} onBlur={submit} onKeyDown={e => { if (e.key === 'Enter') submit() }} inputMode="decimal" autoComplete="off" aria-invalid={!!err} aria-describedby={err ? id : undefined} />
      {err && <span id={id} role="alert">{err}</span>}
    </label>
  )
}

export function TimeInput({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => string | null }) {
  return <Field wide label={label} shown={fmtHMS(value)} parse={t => { const n = parseT(t); return n === null ? 'Enter a time such as 0:00:12.500.' : onCommit(n) }} />
}

export function NumInput({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  return <Field label={label} shown={String(value)} parse={t => { const n = parseFloat(t); if (!isFinite(n)) return 'Enter a number.'; onCommit(n); return null }} />
}
