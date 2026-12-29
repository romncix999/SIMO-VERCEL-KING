(() => {
  const css = document.createElement("style");
  css.textContent = `
.hero-dragon,.pedestal-crown,.crown-fire,.dmodal-dragon{display:none!important}.hero-stage{height:130px}

/* ===== BLUE FIRE MODE ===== */
html.blue{--bg:#020617;--gold:#4cc9ff;--gold-2:#1e7bff;--gold-edge:#08368f;--mut:#9cbcf0}
html.blue body{background:radial-gradient(ellipse 90% 50% at 50% 0%,rgba(30,123,255,.38),transparent 65%),radial-gradient(ellipse 90% 60% at 50% 100%,rgba(0,190,255,.34),transparent 65%),var(--bg)}
html.blue .floor-grid,html.blue .ceil-grid{background-image:linear-gradient(rgba(76,201,255,.3) 1px,transparent 1px),linear-gradient(90deg,rgba(30,123,255,.28) 1px,transparent 1px)}
html.blue .horizon-glow{background:linear-gradient(#020617,transparent 30%,rgba(30,123,255,.18) 48%,transparent 68%,#020617)}
html.blue .cube i{border-color:rgba(76,201,255,.75);background:rgba(30,123,255,.14)}
html.blue .top,html.blue .stat,html.blue .st{border-color:rgba(76,201,255,.65)}
html.blue .card{background:linear-gradient(165deg,rgba(12,30,68,.95),rgba(4,10,28,.97));border-color:#3db8ff;animation:fadeSlideUp .7s var(--ease) .08s both,blaze 1.1s ease-in-out infinite alternate}
@keyframes blaze{from{box-shadow:0 8px 0 #03102e,0 0 14px #1e7bff,0 -4px 22px rgba(0,200,255,.4)}to{box-shadow:0 8px 0 #03102e,0 0 30px #00b7ff,0 -10px 44px rgba(30,123,255,.75)}}
html.blue .brand h1{animation:blueTitle .8s ease-in-out infinite alternate}
@keyframes blueTitle{from{color:#bfeaff;text-shadow:0 3px 0 #1565d8,0 6px 0 #08368f,0 -4px 14px #00b7ff}to{color:#fff;text-shadow:0 3px 0 #1e7bff,0 6px 0 #0a44b0,0 -10px 28px #00d4ff,0 -18px 40px #1e5bff}}
html.blue h2{color:#c9eeff;text-shadow:0 2px 0 #08368f,0 0 14px #00b7ff}
html.blue .tilt-badge{background:rgba(76,201,255,.14);border-color:rgba(76,201,255,.5)}
html.blue input:focus,html.blue select:focus{box-shadow:0 0 0 3px rgba(76,201,255,.3)}
html.blue :is(#rb,#rk,#cf button,#gf button,.seg button.on,.btn.wa,.av){background:linear-gradient(#9be4ff,#1e8cff 55%,#0b56d0);border-color:#c8f0ff;color:#fff;text-shadow:0 1px 3px #03204f;box-shadow:0 5px 0 #08368f,0 0 22px rgba(0,183,255,.55)}
`;
  document.head.append(css);
  document.head.append(Object.assign(document.createElement("script"), { src: "/terux.js" }));

  const TAU = Math.PI * 2, lerp = (a, b, k) => a + (b - a) * k, rnd = (a, b) => a + Math.random() * (b - a);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ===== Blue flames ===== */
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  const sg = sprite.getContext("2d"), rg = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
  [[0, "rgba(220,250,255,1)"], [.25, "rgba(60,195,255,.85)"], [.6, "rgba(20,80,255,.35)"], [1, "rgba(10,20,180,0)"]].forEach((s) => rg.addColorStop(...s));
  sg.fillStyle = rg; sg.fillRect(0, 0, 64, 64);

  const spark = (list, x, y, r, vy, life, o) => list.push({ x, y, r, vy, life, o, a: 0, p: rnd(0, TAU) });
  function flames(x, list, dt) {
    x.globalCompositeOperation = "lighter";
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i]; p.a += dt; const k = p.a / p.life;
      if (k >= 1) { list.splice(i, 1); continue; }
      p.x += Math.sin(p.a * 9 + p.p) * 16 * dt; p.y += p.vy * dt;
      const r = p.r * (1 - k * .7);
      x.globalAlpha = (1 - k) * p.o;
      x.drawImage(sprite, p.x - r, p.y - r * 1.7, r * 2, r * 3.4);
    }
    x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
  }

  // full screen fire (behind the content) + ignition flash
  const sky = document.createElement("canvas"), sx = sky.getContext("2d"), skyFire = [];
  sky.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;opacity:0;transition:opacity 1.4s";
  const flash = document.createElement("div");
  flash.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60;opacity:0;background:radial-gradient(circle at 50% 180px,#fff,#2ab8ff 25%,rgba(20,60,255,.6) 60%,transparent)";
  document.body.append(sky, flash);

  let lit = false;
  function ignite() {
    lit = true;
    document.documentElement.classList.add("blue");
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#041a55");
    sky.style.opacity = 1;
    flash.style.background = "radial-gradient(circle at 50% 180px,#fff,#2ab8ff 25%,rgba(20,60,255,.6) 60%,transparent)";
    flash.animate([{ opacity: 0 }, { opacity: .9, offset: .15 }, { opacity: 0 }], { duration: 1000, easing: "ease-out" });
    navigator.vibrate?.(120);
  }

  function extinguish() {
    lit = false;
    document.documentElement.classList.remove("blue");
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#06070c");
    sky.style.opacity = 0;
    flash.style.background = "radial-gradient(circle at 50% 180px,#fff,#ffcc33 25%,rgba(255,130,0,.45) 60%,transparent)";
    flash.animate([{ opacity: 0 }, { opacity: .8, offset: .2 }, { opacity: 0 }], { duration: 900, easing: "ease-out" });
  }

  function screenFire(dt) {
    const w = Math.round(innerWidth / 2), h = Math.round(innerHeight / 2);
    if (sky.width !== w || sky.height !== h) { sky.width = w; sky.height = h; }
    sx.clearRect(0, 0, w, h);
    if (lit) {
    for (let i = 0; i < 3; i++) spark(skyFire, rnd(0, w), h + 8, rnd(14, 34), -rnd(45, 140), rnd(.7, 1.5), .6);
    spark(skyFire, Math.random() < .5 ? rnd(-4, 8) : rnd(w - 8, w + 4), rnd(h * .35, h), rnd(9, 19), -rnd(50, 110), rnd(.7, 1.3), .65);
    }
    flames(sx, skyFire, dt);
  }

  /* ===== Dragon + crown ===== */
  function makeCanvas(parent, h, top) {
    const c = document.createElement("canvas"), x = c.getContext("2d");
    c.style.cssText = `position:absolute;left:0;top:${top}px;width:100%;height:${h}px;pointer-events:none`;
    parent.append(c);
    return { x, h, fit() {
      const d = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth;
      if (c.width !== Math.round(w * d)) { c.width = Math.round(w * d); c.height = h * d; }
      x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
      return w;
    } };
  }

  function shape(x, fill, pts) {
    x.beginPath(); x.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 4) x.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3]);
    x.fillStyle = fill; x.fill();
  }

  // tapered limb/neck/tail made of overlapping scaled segments
  function chain(x, p0, p1, p2, r0, r1, color, belly) {
    for (let i = 0; i <= 22; i++) {
      const k = i / 22, m = 1 - k;
      const px = m * m * p0[0] + 2 * m * k * p1[0] + k * k * p2[0];
      const py = m * m * p0[1] + 2 * m * k * p1[1] + k * k * p2[1];
      const r = lerp(r0, r1, k);
      x.fillStyle = color; x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill();
      if (belly) { x.fillStyle = belly; x.beginPath(); x.ellipse(px, py + r * .55, r * .7, r * .38, 0, 0, TAU); x.fill(); }
      if (i % 3 === 0 && r > 2.5) shape(x, "#2a0710", [px - 3, py - r + 1, px - 3, py - r - 4, px - 7, py - r - 6, px, py - r - 2, px + 3, py - r + 1]);
    }
  }

  function wing(x, phase, far) {
    const f = Math.sin(phase), lag = Math.sin(phase - .8);
    const s = [6, -8], e = [-8, -30 - f * 14], w = [8, -46 - f * 30];
    const t = [[-16, -52 - lag * 42], [-46, -30 - lag * 36], [-52, -4 - lag * 22]];
    x.save();
    if (far) { x.translate(14, -4); x.scale(.9, .9); }
    const g = x.createLinearGradient(8, -50, -40, 0);
    g.addColorStop(0, far ? "#4a0a18" : "#b3172f"); g.addColorStop(1, far ? "#24050d" : "#4d0816");
    x.beginPath(); x.moveTo(...s); x.lineTo(...e); x.lineTo(...w);
    let prev = w;
    [...t, [-20, 2]].forEach((p, i) => {
      if (i === 0) x.quadraticCurveTo((w[0] + p[0]) / 2, (w[1] + p[1]) / 2 - 3, ...p);
      else x.quadraticCurveTo((prev[0] + p[0]) / 2 + 12, (prev[1] + p[1]) / 2 + 4, ...p);
      prev = p;
    });
    x.closePath(); x.fillStyle = g; x.fill();
    x.strokeStyle = far ? "#5c1220" : "#f0803c"; x.lineCap = "round";
    x.lineWidth = 3.2; x.beginPath(); x.moveTo(...s); x.lineTo(...e); x.lineTo(...w); x.stroke();
    x.lineWidth = 1.2;
    t.forEach((p) => { x.beginPath(); x.moveTo(...w); x.quadraticCurveTo((w[0] + p[0]) / 2, (w[1] + p[1]) / 2 - 6, ...p); x.stroke(); });
    x.restore();
  }

  function leg(x, hx, hy, sw, color) {
    chain(x, [hx, hy], [hx - 9, hy + 12], [hx + 2 + sw, hy + 22], 6, 2.6, color);
    x.strokeStyle = "#ffd98a"; x.lineWidth = 1.8;
    for (let i = -1; i <= 1; i++) { x.beginPath(); x.moveTo(hx + 2 + sw, hy + 22); x.quadraticCurveTo(hx + 8 + sw + i * 4, hy + 24, hx + 5 + sw + i * 5, hy + 31); x.stroke(); }
  }

  function dragon(x, X, Y, s, face, t, mouth) {
    const ph = t * 7, bob = -Math.sin(ph) * 3, sw = Math.sin(t * 3) * 2;
    x.save(); x.translate(X, Y + bob * s); x.scale(s * face, s);
    wing(x, ph - .15, true);
    leg(x, 18, 4, sw, "#54101c"); leg(x, -12, 4, -sw, "#54101c");
    chain(x, [-18, 2], [-52, 20 + Math.sin(t * 3) * 14], [-82, 2 + Math.sin(t * 3 - 1.4) * 18], 11, 1.5, "#8e1425", "#c9782f");
    const ex = -82, ey = 2 + Math.sin(t * 3 - 1.4) * 18;
    shape(x, "#d4202f", [ex + 3, ey, ex - 7, ey - 10, ex - 16, ey, ex - 7, ey + 10, ex + 3, ey]);
    const body = x.createLinearGradient(0, -16, 0, 18);
    body.addColorStop(0, "#e23a3a"); body.addColorStop(.55, "#94162a"); body.addColorStop(1, "#3d0712");
    x.fillStyle = body; x.beginPath(); x.ellipse(2, 0, 27, 15, -.12, 0, TAU); x.fill();
    const hy = -20 + Math.sin(t * 3.5) * 2;
    chain(x, [18, -3], [38, 4], [44, hy + 3], 11, 6.5, "#a81a2c", "#e0913a");
    // jaw, head, horns, eye
    x.save(); x.translate(44, hy);
    x.save(); x.rotate(mouth * .45); shape(x, "#7a0f1f", [0, 3, 12, 11, 27, 6, 14, 3, 0, 3]); x.restore();
    shape(x, "#f3d9a0", [-2, -4, -14, -18, -27, -17, -12, -10, 3, -7]);
    shape(x, "#c9a86a", [5, -6, -2, -18, -12, -23, 1, -13, 10, -7]);
    shape(x, "#c2202f", [-6, 0, -3, -12, 11, -8, 17, -3, 29, -2, 33, 2, 27, 5, 12, 4, -2, 7, -8, 5, -6, 0]);
    for (let i = 0; i < 4; i++) shape(x, "#fff3d0", [11 + i * 4, 4, 12 + i * 4, 7, 13 + i * 4, 9, 14 + i * 4, 6, 14 + i * 4, 4]);
    x.shadowColor = "#ffb300"; x.shadowBlur = 8; x.fillStyle = "#ffd21f";
    x.beginPath(); x.ellipse(9, -3, 3.2, 1.9, .25, 0, TAU); x.fill();
    x.shadowBlur = 0; x.fillStyle = "#1a0000"; x.fillRect(8.6, -4.8, 1, 3.6);
    x.restore();
    leg(x, 14, 8, -sw, "#8e1425"); leg(x, -16, 6, sw, "#8e1425");
    wing(x, ph, false);
    x.restore();
    return { mx: X + 74 * s * face, my: Y + (bob + hy + 4) * s, fx: X + 2 * s * face, fy: Y + (bob + 34) * s };
  }

  function crown(x, X, Y, a, glow) {
    x.save(); x.translate(X, Y); x.rotate(a);
    const g = x.createLinearGradient(-22, -16, 22, 14);
    (lit ? ["#08368f", "#4cc9ff", "#f0fcff", "#1e7bff", "#041a55"] : ["#8a5600", "#ffe27a", "#fffbe0", "#f0ae14", "#7a4700"]).forEach((c, i) => g.addColorStop(i / 4, c));
    x.shadowColor = lit ? "#00c8ff" : "#ffae00"; x.shadowBlur = lit ? 30 : 8 + glow * 22; x.fillStyle = g;
    x.beginPath(); [[-22, 12], [-24, -12], [-11, -1], [0, -18], [11, -1], [24, -12], [22, 12]].forEach((p) => x.lineTo(...p)); x.fill();
    x.shadowBlur = 0; x.fillRect(-23, 11, 46, 6);
    [[-24, -13], [0, -19], [24, -13]].forEach((p) => { x.fillStyle = lit ? "#e5faff" : "#fff6c8"; x.beginPath(); x.arc(...p, 3, 0, TAU); x.fill(); });
    [[-11, "#ff2d55"], [0, "#00e5ff"], [11, "#22f59a"]].forEach(([p, c]) => { x.fillStyle = lit ? "#fff" : c; x.beginPath(); x.ellipse(p, 6, 3, 4, 0, 0, TAU); x.fill(); });
    x.restore();
  }

  // dragon breath (blue)
  const fire = [], crownFire = [];
  function burn(x, dt, from, to) {
    if (from) for (let i = 0; i < 5; i++) {
      const life = rnd(.35, .55);
      fire.push({ x: from.mx, y: from.my, vx: (to[0] - from.mx) / life + rnd(-30, 30), vy: (to[1] - from.my) / life + rnd(-30, 30), a: 0, life });
    }
    x.globalCompositeOperation = "lighter";
    for (let i = fire.length - 1; i >= 0; i--) {
      const p = fire[i]; p.a += dt; const k = p.a / p.life;
      if (k >= 1) { fire.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt - k * 25 * dt;
      x.fillStyle = `rgba(${Math.round(150 * (1 - k))},${Math.round(230 - 180 * k)},255,${(1 - k) * .6})`;
      x.beginPath(); x.arc(p.x, p.y, 2 + k * 10, 0, TAU); x.fill();
    }
    x.globalCompositeOperation = "source-over";
  }

  // [time, x (fraction of width), y]
  const K = [[0, .84, 62], [.12, .7, 48], [.25, .49, 106], [.38, .2, 62], [.5, .42, 46], [.65, .49, 106], [.75, .8, 92], [.9, .82, 88]];
  const key = (i) => { const n = K.length, p = K[(i + n) % n]; return [p[0] + Math.floor(i / n), p[1], p[2]]; };
  function path(u) {
    let i = K.length - 1; while (K[i][0] > u) i--;
    const a = key(i - 1), b = key(i), c = key(i + 1), d = key(i + 2), span = c[0] - b[0], k = (u - b[0]) / span, k2 = k * k, k3 = k2 * k;
    return [1, 2].map((j) => (2 * k3 - 3 * k2 + 1) * b[j] + (k3 - 2 * k2 + k) * span * (c[j] - a[j]) / (c[0] - a[0]) +
      (-2 * k3 + 3 * k2) * c[j] + (k3 - k2) * span * (d[j] - b[j]) / (d[0] - b[0]));
  }

  const stage = document.querySelector(".hero-stage"), track = document.querySelector(".dmodal-dragon-track");
  const hero = stage && makeCanvas(stage, 180, -44), alertC = track && makeCanvas(track, 120, -62);
  let face = -1, mFace = 1, swing = 0, vel = 0, last = performance.now(), t = 0;

  if (stage) stage.lastChild.style.cssText += ";left:-16px;width:calc(100% + 32px)";

  // one cycle: gold -> blue fire -> T-Rex -> gold again
  const CYCLE = 18, BLUE_ON = 8.8, BITE = 14.2, BLUE_OFF = 16.2;
  const BACK = [[9.9, .82, 88], [11.4, .12, 50], [13, .47, 106], [BITE, .55, 90]];
  const smooth = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
  let drop = null;

  function frame(now) {
    const dt = Math.max(0, Math.min((now - last) / 1000, .05)); last = now; t += dt;
    const c = t % CYCLE, blue = c > BLUE_ON && c < BLUE_OFF;
    if (blue && !lit) ignite(); else if (!blue && lit) extinguish();
    if (lit || skyFire.length) screenFire(dt);
    const open = document.querySelector(".dmodal-backdrop.open");
    if (open && alertC) {
      const w = alertC.fit(), a = t * 1.1;
      mFace = lerp(mFace, Math.cos(a) >= 0 ? 1 : -1, 1 - Math.exp(-dt * 6));
      const f = Math.sign(mFace || 1) * Math.max(.3, Math.abs(mFace));
      dragon(alertC.x, w / 2 + Math.sin(a) * (w / 2 - 55), 68 + Math.sin(a * 2) * 6, .55, f, t, 0);
    } else if (hero) {
      const x = hero.x, w = hero.fit(), rest = [w / 2, 146];
      let X, y, want, carried = false, breath = false, move = 0;
      if (c < 9.9) {
        const u = c / 11, [px, py] = path(u), next = path(u + .01)[0];
        const intro = Math.max(0, 1 - c / 1.2);
        move = next - px; breath = u > .76; carried = u > .25 && u < .65;
        X = px * w + intro * intro * w * .45; y = py;
        want = u > .7 || move < 0 ? -1 : 1;
      } else {
        let i = 0; while (i < BACK.length - 2 && c > BACK[i + 1][0]) i++;
        const a = BACK[i], b = BACK[i + 1], k = smooth((c - a[0]) / (b[0] - a[0]));
        X = lerp(a[1], b[1], k) * w; y = lerp(a[2], b[2], k);
        want = c < 11.4 ? -1 : 1; carried = c > 13 && c < BITE;
      }
      face = lerp(face, want, 1 - Math.exp(-dt * 5));
      const f = Math.sign(face || 1) * Math.max(.3, Math.abs(face));
      const d = c < BITE ? dragon(x, X, y, .72, f, t, breath ? 1 : 0) : null;
      vel += ((carried ? -move * w * 14 / 368 : 0) - swing) * 40 * dt; vel *= Math.exp(-3 * dt); swing += vel * dt;

      let [cx, cy] = rest;
      if (carried && d) { cx = d.fx; cy = d.fy + 10; drop = { x: cx, y: cy, v: 0 }; }
      else if (drop) { // the crown falls back to its place
        drop.v += 600 * dt; drop.y += drop.v * dt; drop.x = lerp(drop.x, rest[0], 1 - Math.exp(-dt * 5));
        if (drop.y > 146) { drop.y = 146; drop.v *= -.35; }
        cx = drop.x; cy = drop.y;
      }
      if (lit) for (let i = 0; i < 3; i++) spark(crownFire, cx + rnd(-22, 22), cy + rnd(4, 14), rnd(6, 13), -rnd(30, 75), rnd(.35, .75), .9);
      flames(x, crownFire, dt);
      crown(x, cx, cy, swing, breath ? 1 : 0);
      if (carried && d) { // talons drawn over the crown so it is really held
        x.strokeStyle = "#ffd98a"; x.lineWidth = 2.4; x.lineCap = "round";
        [-12, 10].forEach((o) => { x.beginPath(); x.moveTo(d.fx + o, d.fy - 8); x.quadraticCurveTo(d.fx + o + 7, d.fy - 1, d.fx + o + 1, d.fy + 6); x.stroke(); });
      }
      burn(x, dt, breath && d, [rest[0], rest[1] - 6]);

      if (c > 12.6 && c < BLUE_OFF && window.drawTerux) {
        const meet = w * .55 + 62, out = Math.max(0, (c - 14.7) / (BLUE_OFF - 14.7));
        const rx = c < BITE ? lerp(w + 120, meet, (c - 12.6) / (BITE - 12.6)) : lerp(meet, -180, out * out);
        const bitten = c >= BITE;
        window.drawTerux(x, rx, 126, -1, t, !bitten || c > 14.7, bitten ? .35 + Math.abs(Math.sin(t * 10)) * .15 : .9,
          bitten && ((mx, my) => {
            x.save(); x.translate(mx, my); x.rotate(Math.sin(t * 24) * .3);
            dragon(x, 0, 0, .72, 1, t, 1); x.restore();
          }));
      }
    }
    if (!still) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
