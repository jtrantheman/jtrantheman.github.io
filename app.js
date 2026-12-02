/* Justin Tran - portfolio
   Hash router that injects templates/<page>.html, plus the interactive layer. */
(() => {
    'use strict';

    const ORDER = ['home', 'about', 'experience', 'projects', 'skills', 'resume', 'contact'];
    const TITLES = {
        home: 'Justin Tran | Full Stack Data Scientist & Software Engineer',
        about: 'About | Justin Tran',
        experience: 'Experience | Justin Tran',
        projects: 'Projects | Justin Tran',
        skills: 'Skills | Justin Tran',
        resume: 'Resume | Justin Tran',
        contact: 'Contact | Justin Tran'
    };
    const EMAIL = 'justin1448393@gmail.com';

    const $ = (s, r = document) => r.querySelector(s);
    const $$ = (s, r = document) => [...r.querySelectorAll(s)];
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    const content = $('#content');
    const nav = $('.tabs');
    const tabs = $$('.tab', nav);
    const bar = $('.load-bar');

    /* ------------------------------------------------------------------
       Template loading
       ------------------------------------------------------------------ */
    const cache = new Map();
    function fetchPage(page) {
        if (!cache.has(page)) {
            // no-cache = revalidate with the server (a cheap 304), so edits show up after a deploy
            const p = fetch('templates/' + page + '.html', { cache: 'no-cache' })
                .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
                .catch(err => { cache.delete(page); throw err; });
            cache.set(page, p);
        }
        return cache.get(page);
    }

    // Shown when a template fails to load (offline, or a bad deploy). Visitors get a retry
    // and the two things they most likely came for, without any developer jargon.
    const errorHtml = page =>
        '<div class="page"><header class="page-head"><h1 class="reveal">This section didn\u2019t load.</h1>' +
        '<p class="page-intro reveal">Check your connection and try again. You can still open the resume or send an email.</p></header>' +
        '<div class="actions reveal">' +
        '<button class="btn btn-primary" type="button" data-retry="' + page + '">Try again</button>' +
        '<a class="btn" href="templates/Resume.pdf" target="_blank" rel="noopener">Open resume (PDF)</a>' +
        '<a class="btn" href="mailto:' + EMAIL + '">Email Justin</a></div></div>';

    function runScripts(root) {
        $$('script', root).forEach(old => {
            const s = document.createElement('script');
            if (old.src) s.src = old.src; else s.textContent = old.textContent;
            old.replaceWith(s);
        });
    }

    let current = null;
    let token = 0;

    // Routes look like "#projects" or "#projects/geo" (page / item to open)
    function route(hash) {
        const [page, item = null] = hash.replace(/^#/, '').split('/');
        return { page, item };
    }

    // Open the project card named in the route (or close all when none)
    function openItem(item, delay) {
        const list = $('#project-list', content);
        if (!list || !list._open) return;
        if (delay) setTimeout(() => list._open(item), delay); else list._open(item);
    }

    async function go(page, initial = false, item = null) {
        if (!ORDER.includes(page)) { page = 'home'; item = null; }
        if (page === current) { openItem(item); return; }
        const mine = ++token;
        setActiveTab(page, initial);

        bar.classList.remove('is-done');
        bar.classList.add('is-loading');

        let html;
        try {
            const leaving = initial || reduce.matches ? null : leave();
            [html] = await Promise.all([fetchPage(page), leaving]);
        } catch (err) {
            console.error('Could not load ' + page, err);
            html = errorHtml(page);
        }
        if (mine !== token) return;

        bar.classList.remove('is-loading');
        bar.classList.add('is-done');

        content.innerHTML = html;
        runScripts(content);
        current = page;
        document.body.dataset.page = page;
        document.title = TITLES[page];
        content.classList.remove('is-leaving');

        if (!initial) {
            window.scrollTo({ top: 0, behavior: 'instant' });
            content.focus({ preventScroll: true });
        }
        enhance(content);
        // let the page's entrance play, then open the requested card
        if (item) openItem(item, reduce.matches ? 0 : 450);
    }

    function leave() {
        content.classList.add('is-leaving');
        return new Promise(r => setTimeout(r, 170));
    }

    /* The address bar always shows the bare site URL. The current tab lives in
       history.state, so Back/Forward still step between tabs and a refresh
       stays on the same tab. Links inside the site still use "#page" or
       "#projects/<id>" hrefs; clicks on them are intercepted below. */
    const CLEAN = () => location.pathname + location.search;

    function navigate(page, item = null) {
        if (!ORDER.includes(page)) { page = 'home'; item = null; }
        const s = history.state || {};
        if (s.page !== page || (s.item || null) !== item) history.pushState({ page, item }, '', CLEAN());
        go(page, false, item);
    }
    window.navigate = navigate;

    document.addEventListener('click', e => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const a = e.target.closest && e.target.closest('a[href^="#"]');
        if (!a || a.hasAttribute('data-skip')) return;
        const r = route(a.getAttribute('href'));
        if (!ORDER.includes(r.page)) return;
        e.preventDefault();
        navigate(r.page, r.item);
    });

    window.addEventListener('popstate', e => {
        const s = e.state || { page: 'home', item: null };
        go(s.page, false, s.item || null);
    });

    // Someone typed or pasted a "#page" address: honour it, then tidy the URL
    window.addEventListener('hashchange', () => {
        const r = route(location.hash);
        history.replaceState({ page: r.page, item: r.item }, '', CLEAN());
        go(r.page, false, r.item);
    });

    // "Try again" on the load-failure page
    content.addEventListener('click', e => {
        const b = e.target.closest('[data-retry]');
        if (!b) return;
        cache.delete(b.dataset.retry);
        current = null;
        go(b.dataset.retry);
    });

    // Skip link should focus content, not change the route
    $('[data-skip]').addEventListener('click', e => { e.preventDefault(); content.focus(); });

    /* ------------------------------------------------------------------
       Tabs: sliding active indicator and hover pill
       ------------------------------------------------------------------ */
    const indicator = $('.tab-indicator', nav);
    const hoverPill = $('.tab-hover', nav);

    function place(el, target) {
        el.style.width = target.offsetWidth + 'px';
        el.style.transform = 'translateX(' + target.offsetLeft + 'px)';
    }

    function setActiveTab(page, instant) {
        const active = tabs.find(t => t.dataset.page === page) || tabs[0];
        tabs.forEach(t => t === active ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current'));
        if (instant) indicator.classList.add('no-anim');
        place(indicator, active);
        indicator.style.opacity = 1;
        if (instant) requestAnimationFrame(() => requestAnimationFrame(() => indicator.classList.remove('no-anim')));
        // keep the active tab visible when the bar scrolls on phones
        const l = active.offsetLeft, r = l + active.offsetWidth;
        if (l < nav.scrollLeft || r > nav.scrollLeft + nav.clientWidth) {
            nav.scrollTo({ left: l - 16, behavior: reduce.matches ? 'auto' : 'smooth' });
        }
    }

    tabs.forEach(t => {
        t.addEventListener('pointerenter', () => {
            if (!hoverPill.classList.contains('is-on')) {
                hoverPill.classList.add('no-anim');
                place(hoverPill, t);
                hoverPill.offsetWidth;
                hoverPill.classList.remove('no-anim');
            }
            place(hoverPill, t);
            hoverPill.classList.add('is-on');
        });
        // prefetch on hover so the swap feels instant
        t.addEventListener('pointerenter', () => fetchPage(t.dataset.page).catch(() => {}), { once: true });
    });
    nav.addEventListener('pointerleave', () => hoverPill.classList.remove('is-on'));

    const realign = () => {
        const active = tabs.find(t => t.hasAttribute('aria-current'));
        if (active) { indicator.classList.add('no-anim'); place(indicator, active); requestAnimationFrame(() => indicator.classList.remove('no-anim')); }
    };
    window.addEventListener('resize', realign);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(realign);

    // On narrow screens the tab strip scrolls: fade whichever edge has more tabs past it
    const fadeTabs = () => {
        nav.classList.toggle('fade-r', nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2);
        nav.classList.toggle('fade-l', nav.scrollLeft > 2);
    };
    nav.addEventListener('scroll', fadeTabs, { passive: true });
    window.addEventListener('resize', fadeTabs);
    requestAnimationFrame(fadeTabs);

    /* ------------------------------------------------------------------
       Enhancers for injected content
       ------------------------------------------------------------------ */
    function enhance(root) {
        $$('.reveal', root).forEach((el, i) => el.style.setProperty('--i', Math.min(i, 14)));
        filters(root);
        expanders(root);
        skillSearch(root);
        copyButtons(root);
        heroArt(root);
        resumeFrame(root);
    }

    // Home hero: the fiber-transfer globe from the Projects tab
    function heroArt(root) {
        if (!window.ProjectArt) return;
        $$('[data-art]', root).forEach(el => ProjectArt.mount(el, el.dataset.art, { fill: true }));
    }

    // Resume viewer: show a loading note until the PDF has rendered
    function resumeFrame(root) {
        const wrap = $('[data-resume-frame]', root);
        if (!wrap) return;
        const frame = $('iframe', wrap);
        wrap.classList.add('is-loading');
        const done = () => wrap.classList.remove('is-loading');
        frame.addEventListener('load', done, { once: true });
        setTimeout(done, 6000);   // never leave the frame hidden if load doesn't fire
    }

    // Segmented filter (projects)
    function filters(root) {
        $$('[data-filter-group]', root).forEach(group => {
            const list = $(group.dataset.filterGroup, root);
            const pill = $('.seg-pill', group);
            const buttons = $$('[data-filter]', group);
            const items = $$('[data-cat]', list);
            const movePill = b => place(pill, b);
            const snap = () => {
                const active = buttons.find(b => b.getAttribute('aria-pressed') === 'true') || buttons[0];
                pill.classList.add('no-anim');
                movePill(active);
                requestAnimationFrame(() => pill.classList.remove('no-anim'));
            };
            requestAnimationFrame(snap);
            window.addEventListener('resize', function onResize() {
                if (!group.isConnected) { window.removeEventListener('resize', onResize); return; }
                snap();
            });

            group.addEventListener('click', e => {
                const b = e.target.closest('[data-filter]');
                if (!b || b.getAttribute('aria-pressed') === 'true') return;
                buttons.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
                movePill(b);
                const f = b.dataset.filter;
                const animated = morph(() => {
                    setOpen(list, null);
                    items.forEach(it => { it.hidden = !(f === 'all' || it.dataset.cat === f); });
                    balance(list);
                });
                if (!animated) {
                    let n = 0;
                    items.filter(it => !it.hidden).forEach(it => {
                        it.style.setProperty('--i', n++);
                        it.classList.remove('pop');
                        void it.offsetWidth;
                        it.classList.add('pop');
                    });
                }
            });
        });
    }

    // Animate a DOM change with the View Transitions API when available.
    // Returns false when the change was applied without animation.
    function morph(update) {
        if (!document.startViewTransition || reduce.matches) { update(); return false; }
        const html = document.documentElement;
        html.classList.add('vt-projects');
        const t = document.startViewTransition(update);
        t.finished.finally(() => html.classList.remove('vt-projects'));
        return t;
    }

    // Two cards per row leaves a hole when an odd number are showing: stretch the last one
    function balance(list) {
        const cards = $$('.project', list);
        cards.forEach(c => c.classList.remove('is-wide'));
        if (list.classList.contains('has-open')) return;
        const shown = cards.filter(c => !c.hidden);
        if (shown.length % 2 === 1) shown[shown.length - 1].classList.add('is-wide');
    }

    // Open one project card (or none); the rest shrink to compact tiles
    function setOpen(list, card) {
        $$('.project', list).forEach(c => {
            const open = c === card;
            const btn = $('[data-expand]', c);
            c.classList.toggle('is-open', open);
            c.classList.toggle('is-compact', !!card && !open);
            btn.setAttribute('aria-expanded', String(open));
            $('.btn-label', btn).textContent = open ? 'Close' : 'Details';
        });
        list.classList.toggle('has-open', !!card);
        balance(list);

        // themed background drawing for the open card only
        if (window.ProjectArt) {
            $$('.project', list).forEach(c => {
                if (c === card) ProjectArt.mount(c, $('.details', c).id.replace(/^d-/, ''));
                else ProjectArt.unmount(c);
            });
        }
    }

    function expanders(root) {
        const list = $('#project-list', root);
        if (!list) return;
        $$('.project', list).forEach((c, i) => {
            c.style.viewTransitionName = 'project-' + i;
            c.style.viewTransitionClass = 'project';
        });
        balance(list);

        const idOf = card => { const d = $('.details', card); return d ? d.id.replace(/^d-/, '') : ''; };

        // Open a card by id (null closes everything). Used by #projects/<id> links.
        list._open = id => {
            const card = id ? $('#d-' + CSS.escape(id), list)?.closest('.project') : null;
            const open = $('.project.is-open', list);
            if (card === open) return;
            if (card && card.hidden) {
                // the active filter hides it: switch back to "All" first
                const all = $('[data-filter="all"]', content);
                if (all) all.click();
            }
            toggle(card || open);
        };

        const toggle = card => {
            const target = card && card.classList.contains('is-open') ? null : card;
            // remember the open card so Back/refresh bring it back (URL stays clean)
            history.replaceState({ page: 'projects', item: target ? idOf(target) : null }, '', location.pathname + location.search);
            const t = morph(() => setOpen(list, target));
            const settle = () => {
                if (!target) return;
                const r = target.getBoundingClientRect();
                const top = $('.site-header').offsetHeight + 16;
                if (r.top < top || r.top > window.innerHeight * 0.55) {
                    window.scrollTo({ top: window.scrollY + r.top - top, behavior: reduce.matches ? 'auto' : 'smooth' });
                }
                $('[data-expand]', target).focus({ preventScroll: true });
            };
            t ? t.finished.then(settle, settle) : settle();
        };

        list.addEventListener('click', e => {
            const btn = e.target.closest('[data-expand]');
            if (btn) { toggle(btn.closest('.project')); return; }
            // a compact tile opens when you click anywhere on it
            const tile = e.target.closest('.project.is-compact');
            if (tile && !e.target.closest('a')) toggle(tile);
        });

        document.addEventListener('keydown', function onKey(e) {
            if (!list.isConnected) { document.removeEventListener('keydown', onKey); return; }
            if (e.key === 'Escape' && list.classList.contains('has-open') && !$('.palette').open) {
                const open = $('.project.is-open', list);
                toggle(open);
            }
        });
    }

    // Live skill search
    function skillSearch(root) {
        const input = $('[data-skill-search]', root);
        if (!input) return;
        const groups = $$('.skill-group', root);
        const chips = $$('.skill-group .chip', root);
        const count = $('[data-skill-count]', root);
        const empty = $('[data-skill-empty]', root);
        chips.forEach(c => { c.dataset.label = c.textContent; });
        const total = chips.length;
        count.textContent = total + ' tools';

        const run = () => {
            const q = input.value.trim().toLowerCase();
            let matches = 0;
            groups.forEach(g => {
                let n = 0;
                $$('.chip', g).forEach(c => {
                    const t = c.dataset.label;
                    const at = t.toLowerCase().indexOf(q);
                    const hit = !q || at > -1;
                    c.hidden = !hit;
                    if (hit) {
                        n++;
                        c.innerHTML = q
                            ? esc(t.slice(0, at)) + '<mark>' + esc(t.slice(at, at + q.length)) + '</mark>' + esc(t.slice(at + q.length))
                            : esc(t);
                    }
                });
                g.hidden = n === 0;
                matches += n;
            });
            count.textContent = q ? matches + (matches === 1 ? ' match' : ' matches') : total + ' tools';
            empty.hidden = matches > 0;
        };
        input.addEventListener('input', run);
        input.addEventListener('keydown', e => { if (e.key === 'Escape') { input.value = ''; run(); } });
    }

    // Copy-to-clipboard
    function copyButtons(root) {
        $$('[data-copy]', root).forEach(btn => {
            btn.addEventListener('click', async () => {
                try {
                    await navigator.clipboard.writeText(btn.dataset.copy);
                    toast('Copied ' + btn.dataset.copy);
                    btn.classList.add('is-copied');
                    setTimeout(() => btn.classList.remove('is-copied'), 1600);
                } catch {
                    toast('Copy failed. Email: ' + btn.dataset.copy);
                }
            });
        });
    }

    /* ------------------------------------------------------------------
       Toast
       ------------------------------------------------------------------ */
    const toastEl = $('.toast');
    let toastTimer;
    function toast(msg) {
        toastEl.textContent = msg;
        toastEl.classList.add('is-on');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toastEl.classList.remove('is-on'), 2200);
    }

    /* ------------------------------------------------------------------
       Cursor spotlight on cards (delegated, works for injected content)
       ------------------------------------------------------------------ */
    document.addEventListener('pointermove', e => {
        const card = e.target.closest && e.target.closest('.spot');
        if (!card) return;
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });

    /* ------------------------------------------------------------------
       Command menu (Ctrl/Cmd + K)
       ------------------------------------------------------------------ */
    const palette = $('.palette');
    const pInput = $('input', palette);
    const pList = $('#palette-list');
    $$('[data-mod]').forEach(k => { k.textContent = isMac ? '\u2318 K' : 'Ctrl K'; });

    const COMMANDS = [
        ...ORDER.map(p => ({ group: 'Pages', label: p[0].toUpperCase() + p.slice(1), hint: 'Go to', run: () => navigate(p) })),
        ...[
            ['transfer', 'Zero-Trust Data Transfer Platform'],
            ['geo', 'Geospatial Infrastructure Analytics'],
            ['ddp', 'Drone Dominance Program Website'],
            ['cds', 'CDS3 Pipeline & Snowball Edge Tooling'],
            ['elder', 'Insider Threat Knowledge Graph'],
            ['eeg', 'Wearable EEG Sleep Headband'],
            ['pump', 'Linear Peristaltic Infusion Pump']
        ].map(([id, label]) => ({ group: 'Projects', label, hint: 'Open', run: () => navigate('projects', id) })),
        { group: 'Actions', label: 'Copy email address', hint: EMAIL, run: () => navigator.clipboard.writeText(EMAIL).then(() => toast('Copied ' + EMAIL), () => toast(EMAIL)) },
        { group: 'Actions', label: 'Send an email', hint: 'mailto', run: () => { location.href = 'mailto:' + EMAIL; } },
        { group: 'Actions', label: 'Open resume PDF', hint: 'New tab', run: () => window.open('templates/Resume.pdf', '_blank', 'noopener') },
        { group: 'Links', label: 'LinkedIn', hint: 'justin-tran', run: () => window.open('https://www.linkedin.com/in/justin-tran-5117151b5', '_blank', 'noopener') },
        { group: 'Links', label: 'GitHub', hint: 'jtrantheman', run: () => window.open('https://github.com/jtrantheman', '_blank', 'noopener') }
    ];

    let shown = [];
    let sel = 0;

    function renderPalette() {
        const q = pInput.value.trim().toLowerCase();
        shown = COMMANDS.filter(c => !q || (c.label + ' ' + c.group + ' ' + c.hint).toLowerCase().includes(q));
        sel = Math.min(sel, Math.max(0, shown.length - 1));
        let html = '', lastGroup = '';
        shown.forEach((c, i) => {
            if (c.group !== lastGroup) { html += '<li class="palette-group" role="presentation">' + c.group + '</li>'; lastGroup = c.group; }
            html += '<li id="cmd-' + i + '" role="option" class="palette-item" data-i="' + i + '" aria-selected="' + (i === sel) + '">' +
                '<span>' + esc(c.label) + '</span><span class="palette-hint">' + esc(c.hint) + '</span></li>';
        });
        if (!shown.length) html = '<li class="palette-empty" role="presentation">No matches for \u201c' + esc(pInput.value.trim()) + '\u201d. Try \u201cresume\u201d, \u201cemail\u201d or a project name.</li>';
        pList.innerHTML = html;
        pInput.setAttribute('aria-activedescendant', shown.length ? 'cmd-' + sel : '');
        const active = $('[aria-selected="true"]', pList);
        if (active) active.scrollIntoView({ block: 'nearest' });
    }

    function openPalette() {
        if (palette.open) return;
        pInput.value = '';
        sel = 0;
        renderPalette();
        palette.showModal();
        pInput.focus();
    }
    function closePalette() { if (palette.open) palette.close(); }
    function runCmd(i) { const c = shown[i]; if (!c) return; closePalette(); c.run(); }

    $$('[data-palette-open]').forEach(b => b.addEventListener('click', openPalette));
    pInput.addEventListener('input', () => { sel = 0; renderPalette(); });
    pInput.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, shown.length); renderPalette(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + shown.length) % Math.max(1, shown.length); renderPalette(); }
        else if (e.key === 'Enter') { e.preventDefault(); runCmd(sel); }
    });
    pList.addEventListener('pointermove', e => {
        const it = e.target.closest('.palette-item');
        if (it && +it.dataset.i !== sel) { sel = +it.dataset.i; renderPalette(); }
    });
    pList.addEventListener('click', e => { const it = e.target.closest('.palette-item'); if (it) runCmd(+it.dataset.i); });
    palette.addEventListener('click', e => { if (e.target === palette) closePalette(); });

    document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            palette.open ? closePalette() : openPalette();
            return;
        }
        const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
        if (e.key === '/' && !typing && !palette.open) {
            const s = $('[data-skill-search]');
            if (s) { e.preventDefault(); s.focus(); }
        }
    });

    $('#year').textContent = new Date().getFullYear();

    /* ------------------------------------------------------------------
       Background: drifting node graph that reacts to the pointer
       ------------------------------------------------------------------ */
    (function network() {
        const canvas = $('#bg');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        let w = 0, h = 0, nodes = [], running = false, raf = 0;
        const mouse = { x: -9999, y: -9999 };
        const LINK = 150, REACH = 200;

        function resize() {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            w = window.innerWidth; h = window.innerHeight;
            canvas.width = w * dpr; canvas.height = h * dpr;
            canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const n = Math.max(24, Math.min(95, Math.round((w * h) / 15000)));
            nodes = Array.from({ length: n }, () => ({
                x: Math.random() * w, y: Math.random() * h,
                vx: (Math.random() - 0.5) * 0.22, vy: (Math.random() - 0.5) * 0.22,
                r: Math.random() * 1.3 + 0.5
            }));
            draw();
        }

        function draw() {
            ctx.clearRect(0, 0, w, h);
            for (let i = 0; i < nodes.length; i++) {
                const a = nodes[i];
                for (let j = i + 1; j < nodes.length; j++) {
                    const b = nodes[j];
                    const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
                    if (d2 < LINK * LINK) {
                        const alpha = (1 - Math.sqrt(d2) / LINK) * 0.16;
                        ctx.strokeStyle = 'rgba(228,228,231,' + alpha + ')';
                        ctx.lineWidth = 1;
                        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
                    }
                }
                const mx = a.x - mouse.x, my = a.y - mouse.y, md = Math.sqrt(mx * mx + my * my);
                if (md < REACH) {
                    ctx.strokeStyle = 'rgba(250,250,250,' + (1 - md / REACH) * 0.45 + ')';
                    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
                }
                ctx.fillStyle = md < REACH ? 'rgba(250,250,250,0.9)' : 'rgba(212,212,216,0.45)';
                ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2); ctx.fill();
            }
        }

        function frame() {
            if (!running) return;
            for (const n of nodes) {
                const dx = mouse.x - n.x, dy = mouse.y - n.y, d = Math.sqrt(dx * dx + dy * dy);
                if (d < REACH && d > 1) { n.vx += (dx / d) * 0.006; n.vy += (dy / d) * 0.006; }
                n.vx *= 0.995; n.vy *= 0.995;
                const sp = Math.hypot(n.vx, n.vy);
                if (sp < 0.06) { n.vx += (Math.random() - 0.5) * 0.02; n.vy += (Math.random() - 0.5) * 0.02; }
                if (sp > 0.6) { n.vx *= 0.6 / sp; n.vy *= 0.6 / sp; }
                n.x += n.vx; n.y += n.vy;
                if (n.x < -20) n.x = w + 20; else if (n.x > w + 20) n.x = -20;
                if (n.y < -20) n.y = h + 20; else if (n.y > h + 20) n.y = -20;
            }
            draw();
            raf = requestAnimationFrame(frame);
        }

        // Off on Home, where the hero globe takes over; fades via CSS on body[data-page]
        let active = true;
        function start() { if (running || reduce.matches || !active || document.hidden) return; running = true; raf = requestAnimationFrame(frame); }
        function stop() { running = false; cancelAnimationFrame(raf); }
        window.__bgActive = on => { active = on; on ? start() : stop(); };

        window.addEventListener('resize', resize);
        window.addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; if (reduce.matches && active) draw(); }, { passive: true });
        document.addEventListener('pointerleave', () => { mouse.x = mouse.y = -9999; });
        document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
        reduce.addEventListener('change', () => reduce.matches ? (stop(), draw()) : start());

        resize();
        start();
    })();

    /* ------------------------------------------------------------------
       Boot
       ------------------------------------------------------------------ */
    {
        // An old "#about"-style link opens that tab; a refresh restores the saved tab
        let s = history.state && history.state.page ? history.state : { page: 'home', item: null };
        if (location.hash) s = route(location.hash);
        if (!ORDER.includes(s.page)) s = { page: 'home', item: null };
        history.replaceState({ page: s.page, item: s.item || null }, '', CLEAN());
        go(s.page, true, s.item || null);
    }

    // Warm the cache for the rest of the pages once idle
    const warm = () => ORDER.forEach(p => fetchPage(p).catch(() => {}));
    ('requestIdleCallback' in window) ? requestIdleCallback(warm, { timeout: 3000 }) : setTimeout(warm, 1500);
})();
