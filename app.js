;(function () {
  const fileInput = document.getElementById('fileInput')
  const quality = document.getElementById('quality')
  const qLabel = document.getElementById('qualityLabel')
  const maxW = document.getElementById('maxW')
  const maxH = document.getElementById('maxH')
  const formatSel = document.getElementById('format')
  const startBtn = document.getElementById('start')
  const saveAllBtn = document.getElementById('saveAll')
  const bar = document.getElementById('bar')
  const grid = document.getElementById('previewGrid')
  const summary = document.getElementById('summary')

  let files = []
  let results = [] // { name, blob, before, after, previewUrl }

  qLabel.textContent = quality.value
  quality.addEventListener('input', () => (qLabel.textContent = quality.value))

  fileInput.addEventListener('change', () => {
    files = Array.from(fileInput.files || [])
    if (files.length > 100) {
      alert('Limit is 100 images at once. Only the first 100 will be used.')
      files = files.slice(0, 100)
    }
    results = []
    renderPreviews(files)
    startBtn.disabled = files.length === 0
    saveAllBtn.disabled = true
    bar.style.width = '0%'
    summary.textContent = files.length
      ? `${files.length} file(s) selected.`
      : 'Select some images to begin.'
  })

  async function renderPreviews(list) {
    grid.innerHTML = ''
    for (const f of list) {
      const url = URL.createObjectURL(f)
      const item = document.createElement('div')
      item.className = 'thumb'
      item.innerHTML = `
			<img src="${url}" alt="${escapeHtml(f.name)} preview" />
			<div class="meta"><span class="pill">${humanBytes(f.size)}</span><span class="pill">${escapeHtml(
        f.type || 'image'
      )}</span></div>
			<div class="meta"><span title="Filename" class="stat">${escapeHtml(f.name)}</span></div>
		`
      grid.appendChild(item)
    }
  }

  startBtn.addEventListener('click', async () => {
    if (!files.length) return
    startBtn.disabled = true
    saveAllBtn.disabled = true
    results = []

    const opts = {
      quality: Math.max(1, Math.min(100, parseInt(quality.value, 10))) / 100,
      maxW: parseInt(maxW.value, 10) || null,
      maxH: parseInt(maxH.value, 10) || null,
      type: formatSel.value,
    }

    let i = 0
    let totalBefore = 0
    let totalAfter = 0
    for (const f of files) {
      try {
        const out = await compressImage(f, opts)
        results.push(out)
        totalBefore += out.before
        totalAfter += out.after
      } catch (err) {
        console.error('Failed to process', f.name, err)
      }
      i++
      bar.style.width = `${Math.round((i / files.length) * 100)}%`
    }

    const saved = totalBefore - totalAfter
    const pct = totalBefore ? Math.round((saved / totalBefore) * 100) : 0
    summary.textContent = `Done. Saved ${humanBytes(saved)} total (${pct}% smaller).`

    // show after thumbnails
    grid.innerHTML = ''
    for (const r of results) {
      const item = document.createElement('div')
      item.className = 'thumb'
      const afterUrl = URL.createObjectURL(r.blob)
      item.innerHTML = `
			<img src="${afterUrl}" alt="${escapeHtml(r.name)} compressed preview" />
			<div class="meta"><span class="pill" title="Before">${humanBytes(
        r.before
      )}</span><span class="pill" title="After">${humanBytes(r.after)}</span></div>
			<div class="meta"><span class="stat">${escapeHtml(r.name)}</span></div>
		`
      grid.appendChild(item)
    }

    saveAllBtn.disabled = results.length === 0
    startBtn.disabled = files.length === 0
  })

  saveAllBtn.addEventListener('click', async () => {
    if (!results.length) return
    try {
      // Requires a Chromium-based browser for best support.
      const dirHandle = await window.showDirectoryPicker({
        id: 'local-image-compressor',
        mode: 'readwrite',
      })
      for (const r of results) {
        const fileHandle = await dirHandle.getFileHandle(r.name, { create: true })
        const writable = await fileHandle.createWritable()
        await writable.write(r.blob)
        await writable.close()
      }
      alert('Saved compressed images to the selected folder.')
    } catch (err) {
      if (err && err.name !== 'AbortError') {
        console.error(err)
        alert('Unable to save files. Your browser might not support the File System Access API.')
      }
    }
  })

  async function compressImage(file, { quality, maxW, maxH, type }) {
    const origBytes = await file.arrayBuffer()
    const origSize = origBytes.byteLength

    // decode image
    const bitmap = await createImageBitmap(file)
    let { width, height } = bitmap

    if (maxW || maxH) {
      const scaleW = maxW ? Math.min(1, maxW / width) : 1
      const scaleH = maxH ? Math.min(1, maxH / height) : 1
      const scale = Math.min(scaleW, scaleH)
      if (scale < 1) {
        width = Math.max(1, Math.round(width * scale))
        height = Math.max(1, Math.round(height * scale))
      }
    }

    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d', {
      alpha: true,
      colorSpace: 'display-p3' in CSS.supports ? 'display-p3' : 'srgb',
    })
    ctx.drawImage(bitmap, 0, 0, width, height)

    // PNG ignores quality. Use WebP/JPEG for better control.
    const blob = await canvas.convertToBlob({
      type,
      quality: type === 'image/png' ? undefined : quality,
    })

    // name with format change
    const ext = type === 'image/jpeg' ? '.jpg' : type === 'image/webp' ? '.webp' : '.png'
    const base = file.name.replace(/\.[^.]+$/, '')
    const outName = `${base}-compressed${ext}`

    return { name: outName, blob, before: origSize, after: blob.size }
  }

  function humanBytes(n) {
    if (!Number.isFinite(n)) return '—'
    const units = ['B', 'KB', 'MB', 'GB']
    let i = 0
    let val = n
    while (val >= 1024 && i < units.length - 1) {
      val /= 1024
      i++
    }
    return `${val.toFixed(val < 10 && i > 0 ? 1 : 0)} ${units[i]}`
  }

  function escapeHtml(s) {
    return String(s).replace(
      /[&<>\"]+/g,
      ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])
    )
  }
})()
