# ClipTurn
A film reel you can edit with your hands: spin the reel to rotate, pull its corners to crop, pull the ends of the film to trim, wind the crank to look through the clip.

Browser-only video trim / reverse / rotate / crop using ffmpeg.wasm (single-threaded, no COOP/COEP headers needed, so ads keep working).
    npm install && npm run dev      # develop
    npm run build                   # typecheck + production build -> dist/
Deploy: push to GitHub, import in Vercel (framework: Vite). `vercel.json` sets long-cache headers for /assets.
Order of operations in one FFmpeg run: trim -> reverse -> rotate -> crop -> scale -> encode.
The checked-in canonical domain is `https://clipturn.timefusionsidk.com`. Ads: copy `.env.example` to `.env` and fill in the publisher and slot IDs; nothing loads without them. Analytics: optional Plausible script, events only, no filenames.
Quality checks: `npm run lint`, `npm test` (unit tests; end-to-end FFmpeg checks run when an `ffmpeg` binary is on PATH or in `FFMPEG`), `npm run build`.
Known limits: reverse is capped at 60 s; very large files can exhaust browser memory (esp. phones); the backwards preview is silent; dark mode is the light bulb in the header.

Files: `App.tsx` holds the state and the controls, `Reel.tsx` the reel, rotation and crop frame, `Strip.tsx` the film and trim ends, `edit.ts` the crop maths and FFmpeg arguments, `Page.tsx` the header, notes and footer.
Look: Timefusionsidk brand, page colour #c4b1ff. Orange (#ff5c2b) is kept for things you can grab and for export progress. `public/sample.*` is a clip from the Timefusionsidk film "The Drawn Bird", with the sound of its first cut, which has no narration (the later voice-over may not be used commercially); the WEBM is only used by browsers without H.264.
