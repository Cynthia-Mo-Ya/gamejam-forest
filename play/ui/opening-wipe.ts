// A cross-section of the fallen tree grows over the last frame. Once all four
// corners are covered, reveal either the handheld or the playable scene.
export async function woodWipe(dialog:HTMLDialogElement, next:()=>Promise<void>, quick:boolean) {
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return next();
  const canvas = document.createElement('canvas');
  canvas.className = 'rg-wood-wipe';
  canvas.setAttribute('aria-hidden', 'true');
  const context = canvas.getContext('2d');
  if (!context) return next();
  const c = context;
  dialog.append(canvas);
  // Keep zooming on the compositor during the studio's first shader compile.
  canvas.animate?.({transform:['scale(1)', 'scale(1.3)']}, {
    duration:quick ? 570 : 920, easing:'ease-in-out', fill:'forwards'
  });

  // Slightly uneven grain, with the rings sharing the same knots.
  const grain = new Path2D();
  for (let i = 0; i < 144; i++) {
    const a = Math.PI * i / 72;
    const r = 100 + 1.8*Math.sin(3*a) + 1.4*Math.cos(5*a) + .55*Math.sin(13*a);
    grain.lineTo(r*Math.cos(a), r*Math.sin(a));
  }
  grain.closePath();
  const cracks = new Path2D('M-91 -25 L-71 -21 L-74 -19 L-43 -13 L-70 -19 L-68 -22 Z ' +
    'M82 44 L62 29 L61 32 L41 17 L60 35 L63 32 Z M53 -77 L43 -55 L56 -74 Z');
  function ring(size:number, color:string) {
    c.save();
    c.scale(size, size);
    c.fillStyle = color;
    c.fill(grain);
    c.restore();
  }
  function paint(size:number, hole:number) {
    const scale = Math.min(devicePixelRatio, 1600 / Math.max(innerWidth, innerHeight));
    const w = Math.round(innerWidth * scale), h = Math.round(innerHeight * scale);
    if (w !== canvas.width || h !== canvas.height) {
      canvas.width = w;
      canvas.height = h;
    }
    c.clearRect(0, 0, w, h);
    if (size <= 0) return;
    c.save();
    c.translate(w/2, h/2);
    const unit = Math.hypot(w,h) / 190;
    c.scale(unit, unit);
    ring(size, '#492819');
    ring(size*.968, '#a35529');
    ring(size*.93, '#ffebad');
    ring(size*.89, '#ffc86a');
    c.save();
    c.translate(-4*size, 3*size);
    for (const r of [.77, .67, .51, .37, .265, .135]) {
      ring(size*r, '#e79844');
      ring(size*(r-.018), '#ffdb86');
      ring(size*(r-.047), '#ffc86a');
    }
    ring(size*.055, '#d48236');
    c.restore();
    c.save();
    c.scale(size,size);
    c.fillStyle = '#a75927';
    c.fill(cracks);
    c.restore();
    if (hole > 0) {
      c.translate(-4*(1-hole), 3*(1-hole));
      ring(hole+.035, '#ffedb6');
      ring(hole+.016, '#58311b');
      c.globalCompositeOperation = 'destination-out';
      ring(hole, '#000');
    }
    c.restore();
  }

  let last:number|undefined, elapsed = 0, revealing = false;
  for (;;) {
    const now = await new Promise<number>(resolve=>requestAnimationFrame(resolve));
    const dt = last == null ? 0 : Math.max(0, now - last);
    last = now;
    elapsed += revealing ? Math.min(dt, 50) : dt;
    const duration = revealing ? (quick ? 205 : 390) : (quick ? 130 : 310);
    const t = Math.min(1, elapsed / duration);
    if (revealing && t >= 1) return canvas.remove();
    const p = t*t*(3-2*t);
    if (revealing) paint(1, 1.05*p);
    else paint(p, 0);
    if (!revealing && t >= 1) {
      // showModal puts the next screen in the top layer. Move the opaque
      // canvas into it in the same paint, then give its renderer a frame.
      await next();
      (document.querySelector('.face-studio[open]') || document.body).append(canvas);
      revealing = true;
      elapsed = 0;
      last = undefined;
    }
  }
}
