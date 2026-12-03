import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { TYPES, TYPE_NAMES, blankFor } from '../credentials.js'
import { FIELD_DEFS, FONTS, PAGE, defaultTemplate, fieldText, loadTemplates, saveTemplates } from '../templates.js'
import { buildCertificatePdf, download } from '../certificate.js'

const PREVIEW_W = 760
const CSS_FONT = {
  sans: ['Helvetica, Arial, sans-serif', 400],
  sansBold: ['Helvetica, Arial, sans-serif', 700],
  serif: ['"Times New Roman", Times, serif', 400],
  serifBold: ['"Times New Roman", Times, serif', 700],
  mono: ['"Courier New", Courier, monospace', 400],
  custom: ['PLCustomFont, Helvetica, Arial, sans-serif', 400],
}
const readDataUrl = (file) =>
  new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result)
    r.onerror = () => rej(r.error)
    r.readAsDataURL(file)
  })
const imageSize = (src) =>
  new Promise((res) => {
    const i = new Image()
    i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight })
    i.src = src
  })

/** Sample certificate data for the preview and the test PDF. */
function sample(type, issuerName) {
  const f = { ...blankFor(type), credType: type, issuerName, studentName: 'Priya Sharma', rollNo: '1BM22CS102', student: '0x00347817437993f779D6a270FB46cE1a15255A07', certId: '0x' + '7a3f'.repeat(16) }
  for (const fd of TYPES[type].fields) f[fd.k] = fd.type === 'select' ? fd.options[0] : fd.type === 'date' ? '2026-06-15' : fd.type === 'number' ? '40' : fd.type === 'cgpa' ? '8.6' : fd.ph || 'Sample'
  return f
}

export default function Designer({ wallet, issuer, onSaved }) {
  const [map, setMap] = useState(null)
  const [target, setTarget] = useState('*')
  const [tpl, setTpl] = useState(null)
  const [sel, setSel] = useState({ kind: 'field', key: 'studentName' })
  const [sampleType, setSampleType] = useState('Degree')
  const [qrSrc, setQrSrc] = useState('')
  const [msg, setMsg] = useState('')
  const drag = useRef(null)

  useEffect(() => {
    loadTemplates(wallet.address).then(setMap)
    QRCode.toDataURL('https://proofledger.example/#/verify', { margin: 4, width: 300 }).then(setQrSrc)
  }, [wallet.address])
  useEffect(() => {
    if (map) setTpl(map[target] ? structuredClone(map[target]) : null)
    if (target !== '*') setSampleType(target)
  }, [map, target])
  useEffect(() => {
    // load an uploaded font for the live preview
    if (!tpl?.customFont) return
    const face = new FontFace('PLCustomFont', `url(${tpl.customFont.src})`)
    face.load().then((f) => document.fonts.add(f)).catch(() => {})
  }, [tpl?.customFont?.src])

  if (!map) return <p className="mono muted">LOADING DESIGNS…</p>
  const flash = (m) => {
    setMsg(m)
    setTimeout(() => setMsg(''), 3500)
  }
  const up = (fn) => setTpl((t) => { const c = structuredClone(t); fn(c); return c })

  // ── start / uploads ──
  const start = (orientation) => setTpl(defaultTemplate(orientation))
  const onBackground = async (file) => {
    if (!/^image\/(png|jpe?g)$/.test(file.type)) return flash('Upload the design as PNG or JPG (in Canva: Share → Download → PNG).')
    const src = await readDataUrl(file)
    const { w, h } = await imageSize(src)
    const orientation = w >= h ? 'landscape' : 'portrait'
    setTpl((t) => {
      const base = t && t.orientation === orientation ? structuredClone(t) : defaultTemplate(orientation)
      base.background = src
      return base
    })
    flash('Design uploaded. Drag the fields into the empty spaces.')
  }
  const addImage = async (file, kind) => {
    if (!/^image\/(png|jpe?g)$/.test(file.type)) return flash('Logos, signatures and seals must be PNG or JPG (PNG keeps transparency).')
    const src = await readDataUrl(file)
    const { w, h } = await imageSize(src)
    const width = kind === 'signature' ? 140 : 90
    up((t) => t.images.push({ kind, src, x: 60, y: 60, w: width, h: (width * h) / w }))
    setSel({ kind: 'image', i: tpl.images.length })
  }
  const onFont = async (file) => {
    if (!/\.(ttf|otf)$/i.test(file.name)) return flash('Upload a TTF or OTF font file.')
    const src = await readDataUrl(file)
    up((t) => (t.customFont = { name: file.name, src }))
    flash(`Font ${file.name} added. Choose “Uploaded font” on a field to use it.`)
  }

  // ── dragging ──
  const scale = tpl ? PREVIEW_W / tpl.page.w : 1
  const itemOf = (t, s) => (s.kind === 'field' ? t.fields[s.key] : s.kind === 'image' ? t.images[s.i] : t.qr)
  const onDown = (s) => (e) => {
    e.preventDefault()
    e.stopPropagation()
    setSel(s)
    e.currentTarget.setPointerCapture?.(e.pointerId) // keep following the pointer even outside the preview
    const it = itemOf(tpl, s)
    drag.current = { s, px: e.clientX, py: e.clientY, x: it.x, y: it.y }
  }
  const onMove = (e) => {
    const d = drag.current
    if (!d) return
    up((t) => {
      const it = itemOf(t, d.s)
      const w = it.w ?? it.size
      const h = it.h ?? it.size ?? it.size
      it.x = Math.round(Math.min(Math.max(0, d.x + (e.clientX - d.px) / scale), t.page.w - (w || 20)))
      it.y = Math.round(Math.min(Math.max(0, d.y + (e.clientY - d.py) / scale), t.page.h - (h || it.size || 20)))
    })
  }
  const onUp = () => (drag.current = null)

  // ── save / test / export ──
  const save = async () => {
    const next = { ...map, [target]: tpl }
    await saveTemplates(wallet.address, next)
    setMap(next)
    onSaved(next)
    flash(`Saved. ${target === '*' ? 'All credential types' : target} will now be issued on this design.`)
  }
  const remove = async () => {
    const next = { ...map }
    delete next[target]
    await saveTemplates(wallet.address, next)
    setMap(next)
    onSaved(next)
    flash('Design removed: the built-in layout is used again.')
  }
  const test = async () => download(await buildCertificatePdf(sample(sampleType, issuer.name), tpl), 'design_test.pdf')
  const exportTpl = () => download(new TextEncoder().encode(JSON.stringify({ proofledgerTemplate: 1, ...tpl })), `${tpl.name.replace(/\W+/g, '_')}.template.json`, 'application/json')
  const importTpl = async (file) => {
    try {
      const j = JSON.parse(await file.text())
      if (!j.proofledgerTemplate || !j.page || !j.fields || !j.qr) throw new Error('not a ProofLedger design file')
      delete j.proofledgerTemplate
      setTpl(j)
      flash('Design imported. Save it to start using it.')
    } catch (e) {
      flash(`Could not import: ${e.message}`)
    }
  }

  const f = sample(sampleType, issuer.name)
  const cur = tpl && sel && itemOf(tpl, sel)
  const def = sel?.kind === 'field' ? FIELD_DEFS.find((d) => d.key === sel.key) : null

  return (
    <div className="stack">
      <div className="card">
        <div className="grid2">
          <label className="lbl">
            <span>Design for</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="*">All credential types {map['*'] ? '· saved' : ''}</option>
              {TYPE_NAMES.map((t) => <option key={t} value={t}>{t} {map[t] ? '· saved' : ''}</option>)}
            </select>
          </label>
          <label className="lbl">
            <span>Preview with sample data for</span>
            <select value={sampleType} onChange={(e) => setSampleType(e.target.value)}>
              {TYPE_NAMES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
        </div>
        <p className="muted">
          Upload your institution’s own certificate artwork (designed in Canva, Photoshop or Word, exported as PNG or JPG with empty spaces), then drag
          each field into place. The QR code and certificate ID are always included: verification depends on them.
        </p>
        {msg && <p className="note">{msg}</p>}
        {!tpl && (
          <div className="row">
            <label className="filebtn">
              <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => e.target.files[0] && onBackground(e.target.files[0])} />
              Upload certificate artwork
            </label>
            <button className="ghost" onClick={() => start('landscape')}>Start from a blank landscape page</button>
            <button className="ghost" onClick={() => start('portrait')}>Start from a blank portrait page</button>
          </div>
        )}
      </div>

      {tpl && (
        <div className="designer">
          <div className="canvas-wrap card">
            <div
              className="canvas"
              style={{ width: tpl.page.w * scale, height: tpl.page.h * scale }}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              {tpl.background ? <img className="bg" src={tpl.background} alt="" draggable={false} /> : <div className="bg blank" />}
              {tpl.images.map((im, i) => (
                <img
                  key={i}
                  src={im.src}
                  alt={im.kind}
                  draggable={false}
                  className={`el ${sel?.kind === 'image' && sel.i === i ? 'on' : ''}`}
                  style={{ left: im.x * scale, top: im.y * scale, width: im.w * scale, height: im.h * scale }}
                  onPointerDown={onDown({ kind: 'image', i })}
                />
              ))}
              {FIELD_DEFS.map((d) => {
                const b = tpl.fields[d.key]
                if (!b || (!b.visible && !d.required)) return null
                const v = fieldText(d.key, f)
                const [family, weight] = CSS_FONT[b.font] || CSS_FONT.sans
                return (
                  <div
                    key={d.key}
                    className={`el text ${sel?.kind === 'field' && sel.key === d.key ? 'on' : ''} ${d.multi ? 'multi' : ''}`}
                    style={{
                      left: b.x * scale, top: b.y * scale, width: b.w * scale, height: d.multi ? (b.h || 100) * scale : undefined,
                      fontSize: b.size * scale, color: b.color, textAlign: b.align, fontFamily: family, fontWeight: weight,
                    }}
                    onPointerDown={onDown({ kind: 'field', key: d.key })}
                    title={d.label}
                  >
                    {Array.isArray(v) ? v.map((line, i) => <div key={i}>{line}</div>) : v}
                  </div>
                )
              })}
              <img
                src={qrSrc}
                alt="QR code position"
                draggable={false}
                className={`el qr ${sel?.kind === 'qr' ? 'on' : ''}`}
                style={{ left: tpl.qr.x * scale, top: tpl.qr.y * scale, width: tpl.qr.size * scale, height: tpl.qr.size * scale }}
                onPointerDown={onDown({ kind: 'qr' })}
              />
            </div>
            <p className="muted small-t">Drag anything to move it. The test PDF shows the exact result.</p>
          </div>

          <div className="stack props">
            <div className="card">
              <h3 className="h-card">DESIGN</h3>
              <label className="lbl"><span>Design name</span><input value={tpl.name} onChange={(e) => up((t) => (t.name = e.target.value))} /></label>
              <div className="row">
                <label className="filebtn small">
                  <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => e.target.files[0] && onBackground(e.target.files[0])} />
                  {tpl.background ? 'Replace artwork' : 'Upload artwork'}
                </label>
                {['logo', 'signature', 'seal'].map((k) => (
                  <label key={k} className="btn small">
                    <input type="file" accept="image/png,image/jpeg" hidden onChange={(e) => e.target.files[0] && addImage(e.target.files[0], k)} />
                    + {k}
                  </label>
                ))}
                <label className="btn small">
                  <input type="file" accept=".ttf,.otf" hidden onChange={(e) => e.target.files[0] && onFont(e.target.files[0])} />
                  {tpl.customFont ? `Font: ${tpl.customFont.name}` : '+ font'}
                </label>
              </div>
            </div>

            <div className="card">
              <h3 className="h-card">FIELDS</h3>
              <div className="chips">
                {FIELD_DEFS.map((d) => (
                  <button key={d.key} className={`small ${sel?.kind === 'field' && sel.key === d.key ? 'on' : 'ghost'}`} onClick={() => setSel({ kind: 'field', key: d.key })}>
                    {d.label}
                    {!tpl.fields[d.key]?.visible && !d.required ? ' (hidden)' : ''}
                  </button>
                ))}
                <button className={`small ${sel?.kind === 'qr' ? 'on' : 'ghost'}`} onClick={() => setSel({ kind: 'qr' })}>QR code</button>
              </div>
            </div>

            {cur && (
              <div className="card">
                <h3 className="h-card">{sel.kind === 'field' ? def.label.toUpperCase() : sel.kind === 'qr' ? 'QR CODE' : (tpl.images[sel.i]?.kind || 'IMAGE').toUpperCase()}</h3>
                {sel.kind === 'field' && (
                  <>
                    {!def.required && (
                      <label className="check-inline"><input type="checkbox" checked={!!cur.visible} onChange={(e) => up((t) => (t.fields[sel.key].visible = e.target.checked))} /> Show on certificate</label>
                    )}
                    <div className="grid2 tight">
                      <label className="lbl"><span>Font</span>
                        <select value={cur.font} onChange={(e) => up((t) => (t.fields[sel.key].font = e.target.value))}>
                          {FONTS.filter(([k]) => k !== 'custom' || tpl.customFont).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      </label>
                      <label className="lbl"><span>Size (pt)</span><input type="number" min="6" max="80" value={cur.size} onChange={(e) => up((t) => (t.fields[sel.key].size = Number(e.target.value) || 6))} /></label>
                      <label className="lbl"><span>Colour</span><input type="color" value={cur.color} onChange={(e) => up((t) => (t.fields[sel.key].color = e.target.value))} /></label>
                      <label className="lbl"><span>Align</span>
                        <select value={cur.align} onChange={(e) => up((t) => (t.fields[sel.key].align = e.target.value))}>
                          <option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option>
                        </select>
                      </label>
                      <label className="lbl"><span>Box width (pt)</span><input type="number" min="40" max={tpl.page.w} value={Math.round(cur.w)} onChange={(e) => up((t) => (t.fields[sel.key].w = Number(e.target.value) || 40))} /></label>
                      {def.multi && <label className="lbl"><span>Box height (pt)</span><input type="number" min="20" max={tpl.page.h} value={Math.round(cur.h || 100)} onChange={(e) => up((t) => (t.fields[sel.key].h = Number(e.target.value) || 20))} /></label>}
                    </div>
                    {!def.multi && <p className="muted small-t">Long text shrinks to fit the box width.</p>}
                  </>
                )}
                {sel.kind === 'qr' && (
                  <>
                    <label className="lbl"><span>Size (pt, at least 110 so phones can scan it)</span>
                      <input type="number" min="110" max="260" value={cur.size} onChange={(e) => up((t) => (t.qr.size = Math.max(110, Number(e.target.value) || 110)))} />
                    </label>
                    <p className="muted small-t">Always printed, with a white background so it scans on any artwork.</p>
                  </>
                )}
                {sel.kind === 'image' && (
                  <>
                    <label className="lbl"><span>Width (pt)</span>
                      <input type="number" min="20" max={tpl.page.w} value={Math.round(cur.w)} onChange={(e) => up((t) => { const im = t.images[sel.i]; const k = (Number(e.target.value) || 20) / im.w; im.w *= k; im.h *= k })} />
                    </label>
                    <button className="ghost small" onClick={() => { up((t) => t.images.splice(sel.i, 1)); setSel({ kind: 'qr' }) }}>Remove {cur.kind}</button>
                  </>
                )}
              </div>
            )}

            <div className="card">
              <div className="row">
                <button className="btn ink" onClick={save}>Save design</button>
                <button className="btn yellow" onClick={test}>Test PDF</button>
              </div>
              <div className="row">
                <button className="ghost small" onClick={exportTpl}>Export design file</button>
                <label className="btn small ghost">
                  <input type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files[0] && importTpl(e.target.files[0])} />
                  Import design file
                </label>
                {map[target] && <button className="ghost small" onClick={remove}>Remove saved design</button>}
                <button className="ghost small" onClick={() => setTpl(null)}>Start over</button>
              </div>
              <p className="muted small-t">Saved in this browser for {issuer.name}. Export the design file to use it on another computer or share it with colleagues.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
