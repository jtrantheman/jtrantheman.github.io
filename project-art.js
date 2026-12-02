/* Project card backgrounds.
   One small 2D canvas scene per project, drawn only while its card is open.
   Monochrome, low alpha, paused when off-screen, still under reduced motion.
   Usage: ProjectArt.mount(cardEl, id) / ProjectArt.unmount(cardEl) */
(() => {
    'use strict';

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const TAU = Math.PI * 2;
    const D = Math.PI / 180;
    const ink = a => 'rgba(250,250,250,' + a.toFixed(3) + ')';
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

    function rng(seed) {
        return () => {
            seed = (seed + 0x6D2B79F5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /* ---------------- sphere helpers ---------------- */
    const vec = (lat, lon) => { const c = Math.cos(lat); return [c * Math.sin(lon), Math.sin(lat), c * Math.cos(lon)]; };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

    // spin about the vertical axis, then tilt toward the viewer
    function rotate(v, ry, tilt) {
        const cy = Math.cos(ry), sy = Math.sin(ry);
        const x = v[0] * cy + v[2] * sy, z = -v[0] * sy + v[2] * cy;
        const ct = Math.cos(tilt), st = Math.sin(tilt);
        return [x, v[1] * ct - z * st, v[1] * st + z * ct];
    }

    function slerp(a, b, s) {
        const om = Math.acos(clamp(dot(a, b), -1, 1));
        if (om < 1e-4) return a.slice();
        const so = Math.sin(om), k1 = Math.sin((1 - s) * om) / so, k2 = Math.sin(s * om) / so;
        return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
    }

    function arc(a, b, n, lift = 0) {
        const out = [];
        for (let k = 0; k <= n; k++) {
            const s = k / n, v = slerp(a, b, s), m = 1 + lift * Math.sin(Math.PI * s);
            out.push([v[0] * m, v[1] * m, v[2] * m]);
        }
        return out;
    }

    // a point (already in view space) is visible unless it is behind the globe's disc
    const seen = r => r[2] > 0 || r[0] * r[0] + r[1] * r[1] > 1;

    // add a polyline to the current path, breaking it where it goes out of sight
    function poly(ctx, pts, g, spin = true) {
        let pen = false;
        for (const v of pts) {
            const r = rotate(v, spin ? g.rot : 0, g.tilt);
            if (seen(r)) {
                const X = g.cx + r[0] * g.R, Y = g.cy - r[1] * g.R;
                pen ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
                pen = true;
            } else pen = false;
        }
    }

    let GRATICULE = null;
    function graticule() {
        if (GRATICULE) return GRATICULE;
        const lines = [];
        for (let lat = -60; lat <= 60; lat += 30) {
            const l = [];
            for (let i = 0; i <= 72; i++) l.push(vec(lat * D, (i / 72) * TAU));
            lines.push(l);
        }
        for (let lon = 0; lon < 180; lon += 30) {
            const u = [Math.sin(lon * D), 0, Math.cos(lon * D)], l = [];
            for (let i = 0; i <= 96; i++) {
                const a = (i / 96) * TAU;
                l.push([u[0] * Math.cos(a), Math.sin(a), u[2] * Math.cos(a)]);
            }
            lines.push(l);
        }
        return (GRATICULE = lines);
    }

    function sphere(ctx, g, gridAlpha) {
        const grad = ctx.createRadialGradient(g.cx - g.R * 0.35, g.cy - g.R * 0.4, g.R * 0.05, g.cx, g.cy, g.R);
        grad.addColorStop(0, 'rgba(255,255,255,0.07)');
        grad.addColorStop(1, 'rgba(255,255,255,0.008)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(g.cx, g.cy, g.R, 0, TAU); ctx.fill();
        ctx.strokeStyle = ink(0.2); ctx.lineWidth = 1; ctx.stroke();
        ctx.strokeStyle = ink(gridAlpha); ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (const l of graticule()) poly(ctx, l, g);
        ctx.stroke();
    }

    function glowDot(ctx, x, y, r, a) {
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r * 5);
        grad.addColorStop(0, ink(a * 0.55));
        grad.addColorStop(1, ink(0));
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.arc(x, y, r * 5, 0, TAU); ctx.fill();
        ctx.fillStyle = ink(a);
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }

    /* ======================================================================
       Scenes. Each factory gets the card size and returns { draw(ctx, t, dt) }.
       ====================================================================== */
    const SCENES = {};

    /* 1. Data transfer: fiber paths across a globe, one lit with a moving pulse */
    SCENES.transfer = (w, h, opts = {}) => {
        const narrow = w < 700;
        const g = opts.fill
            ? { cx: w * 0.5, cy: h * 0.5, R: Math.min(w, h) * 0.4, rot: 0, tilt: 0.38 }
            : narrow
            ? { cx: w * 0.62, cy: h * 0.52, R: Math.min(w * 0.5, h * 0.42), rot: 0, tilt: 0.38 }
            : { cx: w * 0.75, cy: h * 0.56, R: Math.min(h * 0.46, w * 0.25), rot: 0, tilt: 0.38 };

        const hubs = [
            [38.9, -77.4], [47.6, -122.3], [51.5, -0.1], [50.1, 8.7], [35.7, 139.7], [1.35, 103.8],
            [-33.9, 151.2], [25.2, 55.3], [21.3, -157.9], [64.8, -147.7], [-23.5, -46.6], [37.5, 127]
        ].map(([a, b]) => vec(a * D, b * D));
        const pairs = [[0, 2], [0, 1], [2, 3], [3, 7], [7, 5], [5, 4], [4, 11], [1, 8], [8, 4], [5, 6], [0, 10], [1, 9], [3, 5], [0, 8], [2, 10]];
        const N = 64;
        const paths = pairs.map(([i, j]) => {
            const ang = Math.acos(clamp(dot(hubs[i], hubs[j]), -1, 1));
            return { i, j, pts: arc(hubs[i], hubs[j], N, 0.05 + ang * 0.08) };
        });

        const CYCLE = 3.2;
        let lit = 0, start = -Infinity;

        function pick(t) {
            let best = lit, bestZ = -2;
            for (let k = 0; k < 8; k++) {
                const c = Math.floor(Math.random() * paths.length);
                if (c === lit) continue;
                const z = rotate(paths[c].pts[N >> 1], g.rot, g.tilt)[2];
                if (z > bestZ) { bestZ = z; best = c; }
            }
            lit = best; start = t;
        }

        return {
            draw(ctx, t) {
                g.rot = 0.75 + t * 0.05;
                if (t - start > CYCLE) pick(t);
                sphere(ctx, g, 0.06);

                // every fiber, faint
                ctx.strokeStyle = ink(0.14); ctx.lineWidth = 1;
                ctx.beginPath();
                for (const p of paths) poly(ctx, p.pts, g);
                ctx.stroke();

                // the active fiber
                const P = paths[lit];
                ctx.strokeStyle = ink(0.3); ctx.lineWidth = 1.2;
                ctx.beginPath(); poly(ctx, P.pts, g); ctx.stroke();

                // rAF timestamps can trail performance.now() slightly, so never go below 0
                const prog = Math.max(0, (t - start) / (CYCLE * 0.72));   // 0 -> ~1.4
                const k1 = clamp(Math.floor(prog * N), 0, N), k0 = Math.max(0, k1 - 18);
                ctx.lineWidth = 1.8; ctx.lineCap = 'round';
                for (let k = k0; k < k1; k++) {
                    const a = rotate(P.pts[k], g.rot, g.tilt), b = rotate(P.pts[k + 1], g.rot, g.tilt);
                    if (!seen(a) || !seen(b)) continue;
                    ctx.strokeStyle = ink(0.12 + 0.85 * ((k - k0) / Math.max(1, k1 - k0)));
                    ctx.beginPath();
                    ctx.moveTo(g.cx + a[0] * g.R, g.cy - a[1] * g.R);
                    ctx.lineTo(g.cx + b[0] * g.R, g.cy - b[1] * g.R);
                    ctx.stroke();
                }
                ctx.lineCap = 'butt';
                if (prog < 1) {
                    const hd = rotate(P.pts[k1], g.rot, g.tilt);
                    if (seen(hd)) glowDot(ctx, g.cx + hd[0] * g.R, g.cy - hd[1] * g.R, 2, 0.95);
                }

                // hubs, with rings on the two ends of the active fiber
                hubs.forEach((v, i) => {
                    const r = rotate(v, g.rot, g.tilt);
                    if (r[2] <= 0) return;
                    const X = g.cx + r[0] * g.R, Y = g.cy - r[1] * g.R;
                    ctx.fillStyle = ink(i === P.i || i === P.j ? 0.9 : 0.5);
                    ctx.beginPath(); ctx.arc(X, Y, 1.7, 0, TAU); ctx.fill();
                    if (i === P.i || (i === P.j && prog >= 1)) {
                        const k = i === P.i ? ((t - start) % 1.2) / 1.2 : clamp((prog - 1) / 0.4, 0, 1);
                        ctx.strokeStyle = ink(0.5 * (1 - k)); ctx.lineWidth = 1;
                        ctx.beginPath(); ctx.arc(X, Y, 3 + k * 12, 0, TAU); ctx.stroke();
                    }
                });
            }
        };
    };

    /* 2. Infrastructure: globe with networks on the surface and satellites in orbit */
    SCENES.geo = (w, h, opts = {}) => {
        const narrow = w < 700;
        // fill: centred, sized so the outermost orbit (1.55 R) stays inside the host
        const g = opts.fill
            ? { cx: w * 0.5, cy: h * 0.5, R: Math.min(w, h) * 0.3, rot: 0, tilt: 0.32 }
            : narrow
            ? { cx: w * 0.6, cy: h * 0.5, R: Math.min(w * 0.32, h * 0.3), rot: 0, tilt: 0.32 }
            : { cx: w * 0.74, cy: h * 0.52, R: Math.min(h * 0.34, w * 0.19), rot: 0, tilt: 0.32 };
        const rand = rng(11);
        const nodes = [], lines = [], centers = [];

        for (let c = 0; c < 8; c++) {
            const clat = (rand() * 110 - 50) * D, clon = rand() * TAU, local = [];
            for (let i = 0; i < 11; i++) {
                const v = vec(clat + (rand() - 0.5) * 0.34, clon + (rand() - 0.5) * 0.46);
                local.push(v);
                nodes.push({ v, ph: rand() * TAU, big: i === 0 });
            }
            for (let i = 1; i < local.length; i++) {
                let best = 0, bd = -2;
                for (let j = 0; j < i; j++) { const d = dot(local[i], local[j]); if (d > bd) { bd = d; best = j; } }
                lines.push(arc(local[best], local[i], 5));
            }
            centers.push(local[0]);
        }
        for (let c = 0; c < centers.length; c++) lines.push(arc(centers[c], centers[(c + 3) % centers.length], 30));

        const rotX = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
        const rotY = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
        const orbits = [
            { r: 1.3, inc: 0.95, raan: 0.3, n: 3, speed: 0.32 },
            { r: 1.55, inc: -0.45, raan: 1.9, n: 4, speed: 0.2 },
            { r: 1.18, inc: 1.45, raan: -0.7, n: 2, speed: 0.46 }
        ].map(o => {
            const u = rotY(rotX([1, 0, 0], o.inc), o.raan), v = rotY(rotX([0, 0, 1], o.inc), o.raan);
            const at = a => [o.r * (Math.cos(a) * u[0] + Math.sin(a) * v[0]), o.r * (Math.cos(a) * u[1] + Math.sin(a) * v[1]), o.r * (Math.cos(a) * u[2] + Math.sin(a) * v[2])];
            const ring = [];
            for (let i = 0; i <= 120; i++) ring.push(at((i / 120) * TAU));
            return { ...o, at, ring };
        });

        return {
            draw(ctx, t) {
                g.rot = t * 0.07;
                sphere(ctx, g, 0.05);

                ctx.strokeStyle = ink(0.28); ctx.lineWidth = 0.8;
                ctx.beginPath();
                for (const l of lines) poly(ctx, l, g);
                ctx.stroke();

                for (const n of nodes) {
                    const r = rotate(n.v, g.rot, g.tilt);
                    if (r[2] <= 0.02) continue;
                    const X = g.cx + r[0] * g.R, Y = g.cy - r[1] * g.R;
                    const flash = Math.pow(Math.max(0, Math.sin(t * 0.9 + n.ph)), 14);
                    ctx.fillStyle = ink((0.35 + 0.6 * flash) * (0.4 + 0.6 * r[2]));
                    const s = n.big ? 2.6 : 1.6;
                    ctx.fillRect(X - s / 2, Y - s / 2, s, s);
                    if (flash > 0.3) {
                        ctx.strokeStyle = ink(0.35 * flash); ctx.lineWidth = 1;
                        ctx.beginPath(); ctx.arc(X, Y, 3 + (1 - flash) * 8, 0, TAU); ctx.stroke();
                    }
                }

                for (const o of orbits) {
                    ctx.strokeStyle = ink(0.09); ctx.lineWidth = 0.8;
                    ctx.setLineDash([2, 4]);
                    ctx.beginPath(); poly(ctx, o.ring, g, false); ctx.stroke();
                    ctx.setLineDash([]);
                    for (let k = 0; k < o.n; k++) {
                        const a = o.speed * t + (k / o.n) * TAU;
                        const r = rotate(o.at(a), 0, g.tilt);
                        if (!seen(r)) continue;
                        const X = g.cx + r[0] * g.R, Y = g.cy - r[1] * g.R;
                        // short trail
                        ctx.strokeStyle = ink(0.3); ctx.lineWidth = 1;
                        ctx.beginPath();
                        for (let s = 0; s <= 6; s++) {
                            const q = rotate(o.at(a - s * 0.04), 0, g.tilt);
                            const qx = g.cx + q[0] * g.R, qy = g.cy - q[1] * g.R;
                            s ? ctx.lineTo(qx, qy) : ctx.moveTo(qx, qy);
                        }
                        ctx.stroke();
                        glowDot(ctx, X, Y, 1.8, 0.9);
                        // downlink to the point beneath the first satellite of each orbit
                        if (k === 0) {
                            const len = Math.hypot(r[0], r[1], r[2]);
                            const sub = [r[0] / len, r[1] / len, r[2] / len];
                            if (sub[2] > 0.15) {
                                ctx.strokeStyle = ink(0.16); ctx.setLineDash([2, 3]);
                                ctx.beginPath(); ctx.moveTo(X, Y); ctx.lineTo(g.cx + sub[0] * g.R, g.cy - sub[1] * g.R); ctx.stroke();
                                ctx.setLineDash([]);
                            }
                        }
                    }
                }
            }
        };
    };

    /* 3. Drone Dominance: a swarm that flies in shifting formations */
    SCENES.ddp = (w, h) => {
        const n = Math.round(clamp((w * h) / 2600, 70, 190));
        const S = Math.min(w, h) * 0.3;
        const ps = Array.from({ length: n }, (_, k) => ({
            x: Math.random() * w, y: Math.random() * h, vx: 0, vy: 0,
            a: Math.random() * TAU, r: Math.sqrt(Math.random()), s: 0.55 + Math.random() * 0.9, k
        }));
        const cols = Math.ceil(Math.sqrt(n * 1.8)), rows = Math.ceil(n / cols), gap = (S * 2.1) / cols;
        const half = Math.ceil(n / 2);

        function offset(p, f, t) {
            switch (f) {
                case 1: { const a = (p.k / n) * TAU + t * 0.25; return [Math.cos(a) * S, Math.sin(a) * S * 0.72]; }
                case 2: return [((p.k % cols) - (cols - 1) / 2) * gap, (Math.floor(p.k / cols) - (rows - 1) / 2) * gap];
                case 3: {
                    const side = p.k < half ? -1 : 1, d = ((p.k % half) / half) * S * 1.7;
                    return [S * 0.8 - d, side * d * 0.55 + ((p.k % 3) - 1) * 4];
                }
                default: { const a = p.a + t * 0.18, r = p.r * S; return [Math.cos(a) * r, Math.sin(a) * r * 0.7]; }
            }
        }

        function step(t, dt) {
            const k = clamp(dt * 60, 0.2, 3);
            const f = Math.floor(t / 6) % 4;
            const cx = w < 700 ? w * 0.5 : w * 0.62;
            const tx = cx + w * (w < 700 ? 0.12 : 0.18) * Math.sin(t * 0.31);
            const ty = h * 0.5 + h * 0.14 * Math.sin(t * 0.47 + 1.3);
            for (const p of ps) {
                const [ox, oy] = offset(p, f, t);
                p.vx = (p.vx + ((tx + ox - p.x) * 0.0032 * p.s + (Math.random() - 0.5) * 0.12) * k) * Math.pow(0.9, k);
                p.vy = (p.vy + ((ty + oy - p.y) * 0.0032 * p.s + (Math.random() - 0.5) * 0.12) * k) * Math.pow(0.9, k);
                p.x += p.vx * k; p.y += p.vy * k;
            }
        }

        return {
            settle() { for (let i = 0; i < 260; i++) step(2 + i / 60, 1 / 60); },
            draw(ctx, t, dt) {
                step(t, dt);
                // faint links between neighbours in formation order
                ctx.strokeStyle = ink(0.07); ctx.lineWidth = 0.8;
                ctx.beginPath();
                for (let i = 1; i < n; i++) {
                    const a = ps[i - 1], b = ps[i];
                    const dx = a.x - b.x, dy = a.y - b.y;
                    if (dx * dx + dy * dy < 900) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
                }
                ctx.stroke();
                // motion tails
                ctx.strokeStyle = ink(0.3); ctx.lineWidth = 1;
                ctx.beginPath();
                for (const p of ps) { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 4, p.y - p.vy * 4); }
                ctx.stroke();
                ctx.fillStyle = ink(0.75);
                for (const p of ps) ctx.fillRect(p.x - 0.9, p.y - 0.9, 1.8, 1.8);
            }
        };
    };

    /* 4. CDS3 / Snowball Edge: one-way flow from low side to high side through a diode */
    SCENES.cds = (w, h) => {
        const narrow = w < 700;
        const x0 = narrow ? w * 0.1 : w * 0.56, x1 = narrow ? w * 0.9 : w * 0.95;
        const xm = (x0 + x1) / 2, yMid = h * 0.5;
        const lanes = 5, laneX = i => x0 + ((x1 - x0) * (i + 0.5)) / lanes;
        const inPath = i => [[laneX(i), h + 8], [laneX(i), h * 0.78], [xm, h * 0.64], [xm, yMid]];
        const outPath = i => [[xm, yMid], [xm, h * 0.36], [laneX(i), h * 0.22], [laneX(i), -8]];
        const packets = [];
        let flash = 0, spawnIn = 0;

        function spawn() {
            const pts = inPath(Math.floor(Math.random() * lanes)).concat(outPath(Math.floor(Math.random() * lanes)).slice(1));
            const cum = [0];
            for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
            packets.push({ pts, cum, d: 0, v: 50 + Math.random() * 30, crossed: false });
        }
        function at(p) {
            let i = 1;
            while (i < p.cum.length - 1 && p.cum[i] < p.d) i++;
            const s = clamp((p.d - p.cum[i - 1]) / (p.cum[i] - p.cum[i - 1] || 1), 0, 1);
            return [p.pts[i - 1][0] + (p.pts[i][0] - p.pts[i - 1][0]) * s, p.pts[i - 1][1] + (p.pts[i][1] - p.pts[i - 1][1]) * s];
        }
        const lane = pts => { ctx_.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx_.lineTo(pts[i][0], pts[i][1]); };
        let ctx_;

        return {
            settle() { for (let i = 0; i < 9; i++) { spawn(); packets[i].d = i * 70; } },
            draw(ctx, t, dt) {
                ctx_ = ctx;
                // classification boundary and labels
                ctx.strokeStyle = ink(0.16); ctx.lineWidth = 1; ctx.setLineDash([3, 5]);
                ctx.beginPath(); ctx.moveTo(x0 - 24, yMid); ctx.lineTo(x1 + 24, yMid); ctx.stroke();
                ctx.setLineDash([]);
                ctx.font = '500 10px "Geist Mono", ui-monospace, monospace';
                ctx.fillStyle = ink(0.34);
                ctx.fillText('HIGH', x0 - 20, yMid - 10);
                ctx.fillText('LOW', x0 - 20, yMid + 19);

                ctx.strokeStyle = ink(0.1);
                ctx.beginPath();
                for (let i = 0; i < lanes; i++) { lane(inPath(i)); lane(outPath(i)); }
                ctx.stroke();

                // packets
                spawnIn -= dt;
                if (spawnIn <= 0 && packets.length < 18) { spawn(); spawnIn = 0.35 + Math.random() * 0.4; }
                for (let i = packets.length - 1; i >= 0; i--) {
                    const p = packets[i];
                    p.d += p.v * dt;
                    if (p.d >= p.cum[p.cum.length - 1]) { packets.splice(i, 1); continue; }
                    const [x, y] = at(p);
                    if (!p.crossed && y <= yMid) { p.crossed = true; flash = 1; }
                    if (y > yMid) {               // JSON on the low side
                        ctx.strokeStyle = ink(0.6); ctx.lineWidth = 1;
                        ctx.strokeRect(x - 2.5, y - 2.5, 5, 5);
                    } else {                      // validated XML on the high side
                        ctx.fillStyle = ink(0.85);
                        ctx.beginPath(); ctx.moveTo(x, y - 3.5); ctx.lineTo(x + 3.5, y); ctx.lineTo(x, y + 3.5); ctx.lineTo(x - 3.5, y); ctx.closePath(); ctx.fill();
                    }
                }

                // diode symbol: triangle pointing up with a bar, low -> high only
                flash = Math.max(0, flash - dt * 2.4);
                if (flash > 0) {
                    ctx.strokeStyle = ink(0.4 * flash);
                    ctx.beginPath(); ctx.arc(xm, yMid - 1, 14 + (1 - flash) * 12, 0, TAU); ctx.stroke();
                }
                ctx.fillStyle = '#121214';
                ctx.strokeStyle = ink(0.5 + 0.45 * flash); ctx.lineWidth = 1.3;
                ctx.beginPath(); ctx.moveTo(xm, yMid - 8); ctx.lineTo(xm + 8, yMid + 6); ctx.lineTo(xm - 8, yMid + 6); ctx.closePath();
                ctx.fill(); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(xm - 9, yMid - 9); ctx.lineTo(xm + 9, yMid - 9); ctx.stroke();
            }
        };
    };

    /* 5. EEG headband: sweeping heartbeat monitor with a slow-wave trace beneath */
    SCENES.eeg = (w, h) => {
        const speed = w / 5;
        const yE = h * 0.5, aE = Math.min(h * 0.17, 80);
        const yS = h * 0.8, aS = Math.min(h * 0.06, 24);
        const g = (p, c, wd, a) => a * Math.exp(-(((p - c) / wd) ** 2));
        const ecg = tau => {
            const p = (((tau % 1.05) + 1.05) % 1.05) / 1.05;
            return g(p, 0.12, 0.035, 0.12) + g(p, 0.215, 0.012, -0.14) + g(p, 0.24, 0.016, 1) + g(p, 0.268, 0.016, -0.28) + g(p, 0.45, 0.05, 0.26);
        };
        const sws = tau => Math.sin(tau * TAU * 0.75) * 0.7 + Math.sin(tau * TAU * 1.9 + 1) * 0.22 + Math.sin(tau * TAU * 5.3) * 0.08;
        const STEP = 2, BUCKETS = 14, SPAN = 0.9;

        function trace(ctx, t, head, y0, amp, f, lw, maxA) {
            const segs = Array.from({ length: BUCKETS }, () => []);
            for (let x = 0; x < w; x += STEP) {
                const x2 = x + STEP;
                const age = (head - x + w) % w, age2 = (head - x2 + w) % w;
                if (age > w * SPAN || age2 > age) continue;   // erase gap / the segment the head is on
                const b = Math.min(BUCKETS - 1, Math.floor((age / (w * SPAN)) * BUCKETS));
                segs[b].push(x, y0 - f(t - age / speed) * amp, x2, y0 - f(t - age2 / speed) * amp);
            }
            ctx.lineWidth = lw; ctx.lineJoin = 'round';
            for (let b = 0; b < BUCKETS; b++) {
                const s = segs[b];
                if (!s.length) continue;
                ctx.strokeStyle = ink(maxA * (1 - b / BUCKETS));
                ctx.beginPath();
                for (let i = 0; i < s.length; i += 4) { ctx.moveTo(s[i], s[i + 1]); ctx.lineTo(s[i + 2], s[i + 3]); }
                ctx.stroke();
            }
        }

        return {
            draw(ctx, t) {
                ctx.strokeStyle = ink(0.035); ctx.lineWidth = 1;
                ctx.beginPath();
                for (let x = 0.5; x < w; x += 28) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
                for (let y = 0.5; y < h; y += 28) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
                ctx.stroke();

                const head = (t * speed) % w;
                trace(ctx, t, head, yE, aE, ecg, 1.4, 0.5);
                trace(ctx, t, head, yS, aS, sws, 1, 0.28);
                glowDot(ctx, head, yE - ecg(t) * aE, 2.2, 0.85);
                glowDot(ctx, head, yS - sws(t) * aS, 1.4, 0.5);
            }
        };
    };

    /* 6. Infusion pump: IV bag, drip chamber and a peristaltic rotor moving fluid */
    SCENES.pump = (w, h) => {
        const narrow = w < 700;
        const S = Math.min(h, narrow ? w * 1.1 : w * 0.55);
        const cx = narrow ? w * 0.7 : w * 0.8;
        const bag = { x: cx - S * 0.12, y: h * 0.05, w: S * 0.24, h: S * 0.27 };
        const ch = { w: S * 0.075, h: S * 0.17 };
        ch.x = cx - ch.w / 2; ch.y = bag.y + bag.h + S * 0.07;
        const surface = ch.y + ch.h * 0.68;
        const rotorR = S * 0.085, rr = rotorR + 3;
        const ry = ch.y + ch.h + S * 0.2, rcx = cx + rr;

        const round = (ctx, x, y, ww, hh, r) => {
            ctx.beginPath();
            ctx.moveTo(x + r, y); ctx.arcTo(x + ww, y, x + ww, y + hh, r); ctx.arcTo(x + ww, y + hh, x, y + hh, r);
            ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + ww, y, r); ctx.closePath();
        };
        const tube = ctx => {
            ctx.beginPath();
            ctx.moveTo(cx, ch.y + ch.h);
            ctx.lineTo(cx, ry);
            ctx.arc(rcx, ry, rr, Math.PI, 0, true);
            ctx.lineTo(rcx + rr, ry - rr * 0.9);
            ctx.quadraticCurveTo(rcx + rr, ry - rr * 1.7, rcx + rr * 1.8, ry - rr * 1.7);
            ctx.lineTo(w + 10, ry - rr * 1.7);
        };

        return {
            draw(ctx, t) {
                // bag: hanger, outline, falling fluid level, graduations
                ctx.strokeStyle = ink(0.3); ctx.lineWidth = 1;
                ctx.beginPath(); ctx.arc(cx, bag.y + 2, 4, 0, TAU); ctx.stroke();
                const level = 0.3 + 0.5 * (1 - ((t / 40) % 1));
                const top = bag.y + bag.h * (1 - level);
                ctx.save();
                round(ctx, bag.x, bag.y + 8, bag.w, bag.h - 8, 10); ctx.clip();
                ctx.fillStyle = ink(0.06); ctx.fillRect(bag.x, top, bag.w, bag.h);
                ctx.strokeStyle = ink(0.22); ctx.beginPath(); ctx.moveTo(bag.x, top); ctx.lineTo(bag.x + bag.w, top); ctx.stroke();
                ctx.restore();
                ctx.strokeStyle = ink(0.3);
                round(ctx, bag.x, bag.y + 8, bag.w, bag.h - 8, 10); ctx.stroke();
                ctx.strokeStyle = ink(0.18); ctx.beginPath();
                for (let i = 1; i <= 5; i++) { const y = bag.y + 8 + ((bag.h - 8) * i) / 6; ctx.moveTo(bag.x + bag.w - 10, y); ctx.lineTo(bag.x + bag.w - 4, y); }
                ctx.stroke();

                // line from bag to drip chamber
                ctx.strokeStyle = ink(0.2); ctx.lineWidth = 2;
                ctx.beginPath(); ctx.moveTo(cx, bag.y + bag.h); ctx.lineTo(cx, ch.y); ctx.stroke();

                // drip chamber with fluid at the bottom
                ctx.fillStyle = ink(0.07); ctx.fillRect(ch.x + 1, surface, ch.w - 2, ch.y + ch.h - surface - 1);
                ctx.strokeStyle = ink(0.36); ctx.lineWidth = 1;
                round(ctx, ch.x, ch.y, ch.w, ch.h, 5); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(cx - 2, ch.y + 2); ctx.lineTo(cx, ch.y + 7); ctx.lineTo(cx + 2, ch.y + 2); ctx.stroke();

                // the drop: forms, falls, ripples
                const P = 1.5, ph = (t % P) / P, y0 = ch.y + 8;
                ctx.fillStyle = ink(0.8);
                if (ph < 0.6) {
                    const r = 3.2 * (ph / 0.6);
                    ctx.beginPath(); ctx.arc(cx, y0 + r, r, 0, TAU); ctx.fill();
                } else if (ph < 0.82) {
                    const s = ((ph - 0.6) / 0.22) ** 2, y = y0 + 3.2 + (surface - y0 - 6) * s;
                    ctx.beginPath(); ctx.ellipse(cx, y, 2.6, 3.4, 0, 0, TAU); ctx.fill();
                } else {
                    const k = (ph - 0.82) / 0.18;
                    ctx.strokeStyle = ink(0.5 * (1 - k));
                    ctx.beginPath(); ctx.ellipse(cx, surface, 2 + k * ch.w * 0.38, 1 + k * 1.6, 0, 0, TAU); ctx.stroke();
                }

                // tube, with fluid moving through it
                ctx.lineCap = 'round';
                ctx.strokeStyle = ink(0.16); ctx.lineWidth = 3.5; tube(ctx); ctx.stroke();
                ctx.strokeStyle = ink(0.55); ctx.lineWidth = 1.2;
                ctx.setLineDash([2, 10]); ctx.lineDashOffset = -t * 26; tube(ctx); ctx.stroke();
                ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.lineCap = 'butt';

                // peristaltic rotor, turning so the rollers push fluid along the tube
                ctx.strokeStyle = ink(0.24); ctx.lineWidth = 1;
                ctx.beginPath(); ctx.arc(rcx, ry, rotorR, 0, TAU); ctx.stroke();
                ctx.beginPath(); ctx.arc(rcx, ry, 3, 0, TAU); ctx.stroke();
                const rollerR = rotorR * 0.22;
                for (let k = 0; k < 3; k++) {
                    const a = -t * 1.5 + (k * TAU) / 3;
                    const x = rcx + Math.cos(a) * (rotorR - rollerR), y = ry + Math.sin(a) * (rotorR - rollerR);
                    ctx.strokeStyle = ink(0.14);
                    ctx.beginPath(); ctx.moveTo(rcx, ry); ctx.lineTo(x, y); ctx.stroke();
                    ctx.strokeStyle = ink(0.5);
                    ctx.beginPath(); ctx.arc(x, y, rollerR, 0, TAU); ctx.stroke();
                }
            }
        };
    };

    /* 7. Elder Research: an insider-threat knowledge graph. People, devices,
          files and email are linked; one person is flagged and the analyst's
          traversal lights a path from them to a file leaving the network. */
    SCENES.elder = (w, h) => {
        const narrow = w < 700;
        const x0 = narrow ? w * 0.06 : w * 0.5, x1 = w * 0.96, y0 = h * 0.1, y1 = h * 0.9;
        const rand = rng(23);
        const TYPES = ['person', 'device', 'file', 'email'];
        const nodes = [];
        // people first, then the things they touch, clustered around them
        const people = narrow ? 7 : 9;
        for (let i = 0; i < people; i++) {
            nodes.push({ t: 'person', x: x0 + (x1 - x0) * (0.1 + rand() * 0.8), y: y0 + (y1 - y0) * (0.1 + rand() * 0.8), links: [], ph: rand() * TAU });
        }
        for (let i = 0; i < people; i++) {
            const p = nodes[i], n = 3 + Math.floor(rand() * 3);
            for (let k = 0; k < n; k++) {
                const a = rand() * TAU, d = 28 + rand() * 46;
                nodes.push({ t: TYPES[1 + Math.floor(rand() * 3)], x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.8, links: [], ph: rand() * TAU });
                const j = nodes.length - 1;
                p.links.push(j); nodes[j].links.push(i);
            }
        }
        // a few relationships between people and shared resources
        for (let i = 0; i < people; i++) {
            const j = Math.floor(rand() * people);
            if (j !== i && !nodes[i].links.includes(j)) { nodes[i].links.push(j); nodes[j].links.push(i); }
            const r = people + Math.floor(rand() * (nodes.length - people));
            if (!nodes[i].links.includes(r)) { nodes[i].links.push(r); nodes[r].links.push(i); }
        }
        // gentle repulsion so labels-free glyphs don't overlap, kept inside the box
        for (let it = 0; it < 90; it++) {
            for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
                const a = nodes[i], b = nodes[j], dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy + 0.01;
                if (d2 < 900) { const f = (900 - d2) / 900 * 0.6, d = Math.sqrt(d2); a.x += dx / d * f; a.y += dy / d * f; b.x -= dx / d * f; b.y -= dy / d * f; }
            }
            for (const n of nodes) { n.x = clamp(n.x, x0, x1); n.y = clamp(n.y, y0, y1); }
        }
        const edges = [];
        nodes.forEach((n, i) => n.links.forEach(j => { if (j > i) edges.push([i, j]); }));

        // breadth-first path from a person to an email node (exfiltration)
        function pathFrom(s) {
            const prev = new Map([[s, -1]]), q = [s];
            while (q.length) {
                const u = q.shift();
                if (nodes[u].t === 'email' && u !== s) {
                    const out = []; for (let v = u; v !== -1; v = prev.get(v)) out.unshift(v);
                    return out.length >= 3 ? out : null;
                }
                for (const v of nodes[u].links) if (!prev.has(v)) { prev.set(v, u); q.push(v); }
            }
            return null;
        }
        let suspect = 0, path = null, start = -Infinity;
        const CYCLE = 4.5;
        function pick(t) {
            for (let k = 0; k < 12; k++) {
                const s = Math.floor(Math.random() * people), p = pathFrom(s);
                if (p && p.length <= 6) { suspect = s; path = p; start = t; return; }
            }
            start = t;
        }

        function glyph(ctx, n, a, size) {
            ctx.fillStyle = ink(a); ctx.strokeStyle = ink(a);
            if (n.t === 'person') { ctx.beginPath(); ctx.arc(n.x, n.y, size * 1.25, 0, TAU); ctx.fill(); }
            else if (n.t === 'device') ctx.strokeRect(n.x - size, n.y - size, size * 2, size * 2);
            else if (n.t === 'file') { ctx.beginPath(); ctx.moveTo(n.x, n.y - size * 1.2); ctx.lineTo(n.x + size, n.y); ctx.lineTo(n.x, n.y + size * 1.2); ctx.lineTo(n.x - size, n.y); ctx.closePath(); ctx.stroke(); }
            else { ctx.beginPath(); ctx.arc(n.x, n.y, size, 0, TAU); ctx.stroke(); }
        }

        return {
            draw(ctx, t) {
                if (t - start > CYCLE) pick(t);
                const onPath = new Set(path || []);

                ctx.lineWidth = 0.8; ctx.strokeStyle = ink(0.12);
                ctx.beginPath();
                for (const [i, j] of edges) { ctx.moveTo(nodes[i].x, nodes[i].y); ctx.lineTo(nodes[j].x, nodes[j].y); }
                ctx.stroke();

                // traversal: each hop lights in turn, with a pulse travelling along it
                if (path) {
                    const prog = (t - start) / (CYCLE * 0.7) * (path.length - 1);
                    ctx.lineWidth = 1.5;
                    for (let k = 0; k < path.length - 1; k++) {
                        const a = nodes[path[k]], b = nodes[path[k + 1]], s = clamp(prog - k, 0, 1);
                        if (s <= 0) break;
                        ctx.strokeStyle = ink(0.7);
                        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (b.x - a.x) * s, a.y + (b.y - a.y) * s); ctx.stroke();
                        if (s < 1) glowDot(ctx, a.x + (b.x - a.x) * s, a.y + (b.y - a.y) * s, 1.8, 0.95);
                    }
                    // the end of the path: data leaving through email
                    if (prog >= path.length - 1) {
                        const e = nodes[path[path.length - 1]], k = clamp((prog - (path.length - 1)) / 0.8, 0, 1);
                        ctx.strokeStyle = ink(0.5 * (1 - k)); ctx.lineWidth = 1;
                        ctx.beginPath(); ctx.arc(e.x, e.y, 5 + k * 16, 0, TAU); ctx.stroke();
                    }
                }

                for (let i = 0; i < nodes.length; i++) {
                    const n = nodes[i], lit = onPath.has(i);
                    const breathe = 0.04 * Math.sin(t * 1.3 + n.ph);
                    glyph(ctx, n, lit ? 0.95 : (n.t === 'person' ? 0.55 : 0.35) + breathe, n.t === 'person' ? 2.6 : 2.2);
                }

                // the flagged person: a slow double ring
                const s = nodes[suspect];
                for (let r = 0; r < 2; r++) {
                    const k = ((t * 0.6 + r * 0.5) % 1);
                    ctx.strokeStyle = ink(0.45 * (1 - k)); ctx.lineWidth = 1;
                    ctx.beginPath(); ctx.arc(s.x, s.y, 6 + k * 18, 0, TAU); ctx.stroke();
                }
            }
        };
    };

    /* ======================================================================
       Mounting
       ====================================================================== */
    function unmount(card) {
        const c = card.querySelector(':scope > .project-art');
        if (c) { c._stop && c._stop(); c.remove(); }
    }

    // opts.fill: centre the drawing in the host instead of the card layout (used by the Home hero)
    function mount(card, id, opts = {}) {
        const existing = card.querySelector(':scope > .project-art');
        if (existing && existing.dataset.scene === id) return;
        unmount(card);
        const make = SCENES[id];
        if (!make) return;

        const canvas = document.createElement('canvas');
        canvas.className = 'project-art';
        canvas.dataset.scene = id;
        canvas.setAttribute('aria-hidden', 'true');
        card.prepend(canvas);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let w = 0, h = 0, scene = null, raf = 0, running = false, onScreen = true;
        const t0 = performance.now();
        let last = t0;
        const STILL_T = 3.4;

        function render(t, dt) {
            ctx.clearRect(0, 0, w, h);
            scene.draw(ctx, t, dt);
        }

        function size() {
            const r = card.getBoundingClientRect();
            const nw = Math.max(1, Math.round(r.width)), nh = Math.max(1, Math.round(r.height));
            if (nw === w && nh === h && scene) return;
            w = nw; h = nh;
            const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
            canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            scene = make(w, h, opts);
            if (reduce.matches && scene.settle) scene.settle();
            render(reduce.matches ? STILL_T : (performance.now() - t0) / 1000, 1 / 60);
        }

        function frame(now) {
            if (!canvas.isConnected) { stop(); return; }
            if (!running) return;
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            render((now - t0) / 1000, dt);
            raf = requestAnimationFrame(frame);
        }

        function sync() {
            const should = onScreen && !document.hidden && !reduce.matches && canvas.isConnected;
            if (should && !running) { running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
            else if (!should && running) { running = false; cancelAnimationFrame(raf); }
        }

        const ro = new ResizeObserver(() => size());
        ro.observe(card);
        const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); });
        io.observe(card);
        const onVis = () => sync();
        const onMotion = () => { if (reduce.matches) { if (scene.settle) scene.settle(); render(STILL_T, 1 / 60); } sync(); };
        document.addEventListener('visibilitychange', onVis);
        reduce.addEventListener('change', onMotion);

        function stop() {
            running = false;
            cancelAnimationFrame(raf);
            ro.disconnect(); io.disconnect();
            document.removeEventListener('visibilitychange', onVis);
            reduce.removeEventListener('change', onMotion);
        }
        canvas._stop = stop;

        size();   // draws the first frame now, so view-transition snapshots include it
        sync();
    }

    window.ProjectArt = { mount, unmount };
})();
