import { useState, type CSSProperties, type JSX } from 'react'
import { Lightbulb, LightbulbOff } from 'lucide-react'

const T = 'M20 10h8v10h9v7h-9v7q0 4 8 2v7q-16 4-16-9v-7h-7v-7h7z'
const HOME = 'https://timefusionsidk.com'
const Brand = () => <a href={HOME} className="brand" aria-label="Timefusionsidk home"><svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="13" /><path d={T} /></svg>timefusionsidk</a>

export function Header() {
  const [off, setOff] = useState(() => document.documentElement.dataset.lights === 'off')
  const flip = () => { document.documentElement.dataset.lights = off ? 'on' : 'off'; try { localStorage.lights = off ? 'on' : 'off' } catch { /* private mode */ } setOff(!off) }
  return (
    <header><Brand />
      <nav aria-label="Main"><a href={`${HOME}/tools`}>Free tools</a><button type="button" className="icon" aria-label={off ? 'Turn the lights on' : 'Turn the lights off'} onClick={flip}>{off ? <LightbulbOff /> : <Lightbulb />}</button></nav>
    </header>
  )
}

// The Timefusionsidk "t", put through each of the four edits.
const JOBS: [string, string, JSX.Element][] = [
  ['Trim video online', 'Cut a clip to exact start and end times. It is re-encoded, so the length is accurate.', <><path d={T} opacity=".3" transform="translate(-3 1.5) rotate(-4 13 47)" clipPath="url(#below)" /><path d={T} clipPath="url(#above)" /><path className="hot" d="M8 30h34" /></>],
  ['Reverse video online', 'Play a clip backwards, with or without reversed sound. It works best on short pieces.', <><path d={T} opacity=".18" transform="translate(9 0)" /><path d={T} opacity=".4" transform="translate(4 0)" /><path d={T} transform="translate(-2 0)" /><path className="hot" d="M9 47l-4 4 4 4M5 51h22" transform="translate(0 -3)" /></>],
  ['Rotate MP4 video', 'Turn a video a quarter either way, or upside down. The turn is saved into the picture itself.', <><path d={T} transform="rotate(90 25 27)" /><path className="hot" d="M31 6a22 22 0 0 1 15 15M46.500 14.500v7h-7" /></>],
  ['Crop video online', 'Drag a crop box or type exact pixels, with square, portrait and widescreen shapes.', <><path d={T} opacity=".3" /><path d={T} clipPath="url(#frame)" /><path className="hot" d="M10 20v-6h6M34 14h6v6M40 32v6h-6M16 38h-6v-6" /></>],
]
const STEPS = ['Choose a video from your device. It opens right here and is not uploaded.', 'Pull, spin and crop until it looks right.', 'Export. The first one loads the video engine, which takes a little longer.', 'Download the finished file.']
const FAQ = [
  ['Is my video uploaded anywhere?', 'No. Editing runs in your browser with FFmpeg WebAssembly. Your file never leaves your device.'],
  ['Which formats can I open?', 'MP4, MOV, WEBM, MKV, AVI, M4V, MPEG and MPG, as long as your browser can play the file. Exports are MP4 or WEBM.'],
  ['Why did a large video fail?', 'Browsers limit memory, especially on phones. Files under 500 MB are best. Try a shorter piece, a lower resolution, or a computer. Reversing needs the most memory.'],
  ['Is it really free?', 'Yes. There is no account, watermark or export limit.'],
]

export function Notes() {
  return (
    <>
      <section className="jobs" id="features" aria-label="What ClipTurn does">
        <svg width="0" height="0" aria-hidden="true"><clipPath id="above"><path d="M0 0h50v30H0z" /></clipPath><clipPath id="below"><path d="M0 31h50v30H0z" /></clipPath><clipPath id="frame"><path d="M10 14h30v24H10z" /></clipPath></svg>
        {JOBS.map(([title, text, art]) => <div key={title}><svg viewBox="2 2 48 52" aria-hidden="true">{art}</svg><h2>{title}</h2><p>{text}</p></div>)}
      </section>
      <section className="how" id="how"><h2>How it works</h2><ol>{STEPS.map(s => <li key={s}>{s}</li>)}</ol></section>
      <section className="faq" id="faq"><h2>Questions</h2><div>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></section>
    </>
  )
}

const TOOLS = [
  ['AudioLift', 'Audio from video', 'https://audiolift.timefusionsidk.com', '#2348ef', '#fff'],
  ['ClearCut', 'Background removal', 'https://clearcut.timefusionsidk.com', '#ff94bb', '#3d0720'],
  ['Tempo', 'Timer and stopwatch', 'https://tempo.timefusionsidk.com', '#ffb41f', '#3b1a00'],
  ['BodyMetric', 'BMI, explained', 'https://bodymetric.timefusionsidk.com', '#0b5a45', '#eafff0'],
  ['VectorMint', 'Image to SVG', 'https://vectormint-wheat.vercel.app', '#a5f0cf', '#04352a'],
]
export function Footer() {
  return (
    <>
      <nav className="tools" aria-label="More free tools by Timefusionsidk">{TOOLS.map(([name, job, href, ground, ink]) => <a key={name} href={href} style={{ '--g': ground, '--i': ink } as CSSProperties}><strong>{name}</strong>{job}</a>)}</nav>
      <footer>
        <Brand />
        <p>Only edit videos that you own or have permission to use.</p>
        <nav aria-label="Footer">{[['privacy', 'Privacy'], ['terms', 'Terms'], ['copyright', 'Copyright'], ['contact', 'Contact']].map(([p, l]) => <a key={p} href={`#/${p}`}>{l}</a>)}</nav>
      </footer>
    </>
  )
}
