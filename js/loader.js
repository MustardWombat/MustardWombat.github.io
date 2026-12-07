/**
 * Home-page loading screen.
 *
 * A tractor pulls a planter across a soil strip while index.html's images,
 * autoplay videos and fonts download: its position is the load progress, and
 * crops sprout behind it. Once everything has loaded (or MAX_WAIT_MS passes,
 * or the visitor hits Skip / Esc) it drives off and the screen wipes away like
 * the page-transition curtain in js/transitions.js.
 *
 * Shown once per browser-tab session: the inline <head> script in index.html
 * adds html.ww-loading unless sessionStorage.wwLoaderShown is set, and arms a
 * 20 s fallback (window.__wwLoaderFallback) that unhides the page if this file
 * never gets to reveal it.
 */
(function () {
    var root = document.documentElement;
    var loader = document.getElementById('site-loader');
    if (!loader) return;
    if (!root.classList.contains('ww-loading')) {
        loader.remove();
        return;
    }

    var MAX_WAIT_MS   = 15000; // reveal the site anyway this long after navigation start
    var MIN_CROSS_S   = 1.4;   // fastest the tractor may cross, so the animation always reads
    var SKIP_AFTER_MS = 2500;
    var RIG_SVG_W     = 150;   // viewBox width of the tractor svg
    var reduceMotion  = window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var field   = loader.querySelector('.sl-field');
    var rig     = loader.querySelector('.sl-tractor');
    var tilled  = loader.querySelector('.sl-tilled');
    var cropBox = loader.querySelector('.sl-crops');
    var msgEl   = loader.querySelector('.sl-msg');
    var pctEl   = loader.querySelector('.sl-pct');
    var countEl = loader.querySelector('.sl-count');
    var confEl  = loader.querySelector('.sl-conf');
    var skipBtn = loader.querySelector('.sl-skip');
    var rearWheel  = loader.querySelector('.sl-wheel-rear');
    var frontWheel = loader.querySelector('.sl-wheel-front');
    var discs      = loader.querySelectorAll('.sl-disc');

    var STAGES = [
        [0.00, 'WARMING UP ENGINE'],
        [0.15, 'CALIBRATING SENSORS'],
        [0.32, 'LOCKING GPS SIGNAL'],
        [0.50, 'PLOTTING CROP ROWS'],
        [0.68, 'ENGAGING AUTOSTEER'],
        [0.86, 'PLANTING LAST ROW']
    ];

    var SPROUT =
        '<svg viewBox="0 0 16 20" aria-hidden="true">' +
        '<path d="M8 20V9" stroke="#5aae46" stroke-width="2" stroke-linecap="round"/>' +
        '<path d="M8 12C3 12 1 8 1 5c4 0 7 2 7 7z" fill="#6cc24a"/>' +
        '<path d="M8 10c5 0 7-4 7-7-4 0-7 2-7 7z" fill="#8fd86b"/>' +
        '</svg>';

    // ── Asset tracking ──────────────────────────────────────────────────────
    var total = 0;
    var loaded = 0;
    var lastLoadAt = performance.now();
    var pageLoaded = document.readyState === 'complete';
    var forced = false;

    function track(alreadyDone, subscribe) {
        total++;
        if (alreadyDone) { loaded++; return; }
        var counted = false;
        subscribe(function () {
            if (counted) return;
            counted = true;
            loaded++;
            lastLoadAt = performance.now();
        });
    }

    function trackImage(img) {
        track(img.complete, function (done) {
            img.addEventListener('load', done);
            img.addEventListener('error', done);
        });
    }

    function collect() {
        Array.prototype.forEach.call(document.images, trackImage);

        // Education stickers are created later by script.js but preloaded in <head>
        document.querySelectorAll('link[rel="preload"][as="image"]').forEach(function (link) {
            var img = new Image();
            img.src = link.href;
            trackImage(img);
        });

        document.querySelectorAll('video[autoplay]').forEach(function (video) {
            track(video.readyState >= 2, function (done) {
                video.addEventListener('loadeddata', done);
                video.addEventListener('error', done);
                var sources = video.querySelectorAll('source');
                if (sources.length) sources[sources.length - 1].addEventListener('error', done);
            });
        });

        if (document.fonts && document.fonts.ready) {
            track(false, function (done) { document.fonts.ready.then(done, done); });
        }
    }

    // Runs after index.html's DOMContentLoaded handler that builds the Skills
    // icons, so those images are counted too.
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', collect);
    } else {
        collect();
    }
    window.addEventListener('load', function () { pageLoaded = true; });

    function targetProgress(now) {
        if (forced || now > MAX_WAIT_MS) { forced = true; return 1; }
        if (!total) return 0;
        if (loaded >= total && pageLoaded) return 1;
        // Creep part-way into the next file's share so the tractor never sits dead still
        var creep = loaded < total ? Math.min(0.85, (now - lastLoadAt) / 3000) : 0;
        return Math.min(0.97, (Math.min(loaded, total) + creep) / total);
    }

    // ── Scene layout & rendering ────────────────────────────────────────────
    var fieldW = 0;
    var rigW = RIG_SVG_W;
    var scale = 1;
    var crops = [];
    var rigX = 0;

    function layout() {
        fieldW = field.clientWidth;
        rigW = rig.offsetWidth || RIG_SVG_W;
        scale = rigW / RIG_SVG_W;

        cropBox.innerHTML = '';
        crops = [];
        var gap = 34 * Math.max(scale, 0.85);
        for (var x = 18; x < fieldW - 10; x += gap) {
            var el = document.createElement('span');
            el.className = 'sl-crop';
            el.style.left = x.toFixed(1) + 'px';
            el.innerHTML = SPROUT;
            cropBox.appendChild(el);
            crops.push({ el: el, x: x, grown: false });
        }
    }

    function placeRig(x, instant) {
        rigX = x;
        rig.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,0)';
        tilled.style.width = Math.max(0, Math.min(fieldW, x + 30 * scale)).toFixed(1) + 'px';

        // Wheels roll without slipping: angle = distance / radius
        var deg = 180 / Math.PI;
        rearWheel.style.transform  = 'rotate(' + (x / (22 * scale) * deg).toFixed(1) + 'deg)';
        frontWheel.style.transform = 'rotate(' + (x / (12 * scale) * deg).toFixed(1) + 'deg)';
        for (var d = 0; d < discs.length; d++) {
            discs[d].style.transform = 'rotate(' + (x / (7 * scale) * deg).toFixed(1) + 'deg)';
        }

        // Seeds drop from the planter discs at the back of the rig
        var seedX = x + 18 * scale;
        for (var i = 0; i < crops.length; i++) {
            var c = crops[i];
            if (!c.grown && c.x < seedX) {
                c.grown = true;
                c.el.classList.add('grown');
                if (instant) c.el.classList.add('instant');
            }
        }
    }

    var lastMsg = '';
    function setMsg(text) {
        if (text !== lastMsg) { msgEl.textContent = text; lastMsg = text; }
    }

    function render(p) {
        placeRig(p * Math.max(0, fieldW - rigW));
        pctEl.textContent = Math.floor(p * 100) + '%';
        // Tick up with the tractor, but never claim more files than have really arrived
        var shownFiles = Math.min(loaded, total, Math.floor(p * total));
        countEl.textContent = shownFiles + ' / ' + total + ' FILES LOADED';
        for (var i = STAGES.length - 1; i >= 0; i--) {
            if (p >= STAGES[i][0]) { setMsg(STAGES[i][1]); break; }
        }
    }

    layout();

    var shown = 0;
    var lastFrame = performance.now(); // bumped by every animation frame, tick or drive-off
    var finished = false;

    function tick(now) {
        if (finished) return;
        var dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
        lastFrame = now;

        var goal = targetProgress(now);
        var diff = goal - shown;
        if (diff > 0) {
            shown += Math.min(diff, Math.max(diff * 3.5 * dt, 0.12 * dt), dt / MIN_CROSS_S);
        }
        render(shown);

        if (goal >= 1 && shown >= 0.999) { finish(); return; }
        requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);

    window.addEventListener('resize', function () {
        if (!loader.parentNode) return;
        layout();
        var x = (finished ? 1 : shown) * Math.max(0, fieldW - rigW);
        placeRig(x, true);
    });

    // Detection confidence flickers like a live model readout
    var confTimer = setInterval(function () {
        confEl.textContent = (0.93 + Math.random() * 0.06).toFixed(2);
    }, 450);

    // ── Finish & exit ───────────────────────────────────────────────────────
    function markSeen() {
        try { sessionStorage.setItem('wwLoaderShown', '1'); } catch (e) { /* private mode */ }
    }

    function finish() {
        if (finished) return;
        finished = true;
        render(1);
        setMsg('FIELD READY');
        countEl.textContent = total + ' / ' + total + ' FILES LOADED';
        clearInterval(confTimer);
        confEl.textContent = '0.99';
        loader.classList.add('sl-done');
        markSeen();

        if (reduceMotion) { setTimeout(reveal, 400); return; }
        setTimeout(driveOff, 450);
    }

    function driveOff() {
        var startX = rigX;
        // Off the right edge of the viewport (the field is centred in it)
        var endX = fieldW + (window.innerWidth - fieldW) / 2 + 40;
        var duration = 950;
        var t0 = performance.now();
        var revealed = false;

        requestAnimationFrame(function step(now) {
            lastFrame = now;
            var t = Math.min(1, (now - t0) / duration);
            placeRig(startX + (endX - startX) * t * t); // accelerate away
            if (!revealed && t >= 0.45) { revealed = true; reveal(); }
            if (t < 1 && loader.parentNode) requestAnimationFrame(step);
        });
    }

    var revealing = false;
    function reveal(instant) {
        if (revealing) return;
        revealing = true;
        clearTimeout(window.__wwLoaderFallback);
        clearInterval(confTimer);

        // Nobody is watching (background tab), or the <head> fallback already
        // unhid the page: drop the loader without replaying the wipe over it.
        if (instant || document.hidden || !root.classList.contains('ww-loading')) {
            root.classList.remove('ww-loading');
            loader.remove();
            return;
        }

        loader.classList.add('sl-exit');
        root.classList.remove('ww-loading');

        function cleanup() {
            if (loader.parentNode) loader.remove();
        }
        loader.addEventListener('animationend', function (e) {
            if (e.target === loader) cleanup();
        });
        setTimeout(cleanup, 1200);
    }

    function skip() {
        if (revealing) return;
        finished = true;
        markSeen();
        reveal();
    }

    // Background tabs pause requestAnimationFrame, so the loop above can't
    // enforce MAX_WAIT_MS there. Timers still run: past the cap, if the tab is
    // hidden or frames have stalled, reveal the page outright.
    var watchdog = setInterval(function () {
        if (revealing) { clearInterval(watchdog); return; }
        var now = performance.now();
        if (now > MAX_WAIT_MS && (document.hidden || now - lastFrame > 1000)) {
            clearInterval(watchdog);
            finished = true;
            markSeen();
            reveal(true);
        }
    }, 1000);

    setTimeout(function () { skipBtn.classList.add('show'); }, SKIP_AFTER_MS);
    skipBtn.addEventListener('click', skip);
    document.addEventListener('keydown', function onKey(e) {
        if (e.key === 'Escape' && loader.parentNode) {
            document.removeEventListener('keydown', onKey);
            skip();
        }
    });
})();
