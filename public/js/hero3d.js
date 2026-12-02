/* The Course of Empire — the engine (js/hero3d.js).

   The hall (js/hall.js: a real three.js museum) · the flight (the camera climbs over the rope and into the painting)
   · the film (24 fps frame sequences from public/assets/film, scrubbed by the scroll and registered onto the canvas)
   · the interface (texts, card, rail, cursor, sound) · the sound (three ambient loops cross-fading on the timeline).
   Vendored three.js r186 (js/vendor/three.module.min.js) sits beside this file.

   Used verbatim from js/hero3d.html; copy it verbatim. Only the script tag above and this comment block are added. */

/* ---- tiny helper ---- */
const pct = (a, b) => Math.max(0, Math.min(1, (a - b[0]) / (b[1] - b[0])));
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rad = (d) => d * Math.PI / 180;

/* ---- IIFE: device, quality, scroll, content, hall, three.js, start ---- */
(() => {
  window.__engineStep = 1;

  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const elStage = document.getElementById('stage');
  const isPhone = window.matchMedia('(max-width: 767px), (orientation: landscape) and (max-height: 560px)').matches;
  const body = document.body;

  /* ---- quality (levels chosen for the hall on each device class; `?q=` fixes one) ---- */
  const Q_PARAM = new URLSearchParams(location.search).get('q');
  let quality, qFixed, qFromHash;
  const Q_LEVELS = [0, 1, 2, 3, 4, 5, 6];
  const qIdx = Q_PARAM ? Number(Q_PARAM) : null;
  if (qIdx !== null && qIdx >= 0 && qIdx < Q_LEVELS.length) {
    quality = Q_LEVELS[qIdx]; qFixed = true;
  } else if (isPhone && DPR >= 2) { quality = 2; }
  else if (isPhone) { quality = 3; }
  else { quality = 4; }
  window.__hero3d = { quality: { level: quality, fixed: qFixed }, fixed: qFixed, T: null, SEGS: null, pose: null };
  window.__engineStep = 2;

  /* ---- WebGL 2 probe ---- */
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('experimental-webgl2'))) {
    document.getElementById('noGl').hidden = false;
    body.classList.add('is-loading');
    throw new Error('WebGL 2 required');
  }

  /* ---- scroll length is one pass through the circle; scroll never reaches the bottom ---- */
  let scrollTop = 0;
  const SCROLL_MAX = 24000;

  /* ---- parts: the whole page is one circle of 7 parts ---- */
  const PARTS = [
    ['hero',   0,   60],
    ['in',   60,   80],
    ['ch1',   80,  190],
    ['ch2',  190,  300],
    ['ch3',  300,  390],
    ['out',  390,  470],
    ['finale', 470,  540],
    ['return', 540,  600],
  ];
  const PART_OF_T = {};
  PARTS.forEach(([id, a, b]) => { for (let t = a; t < b; t++) PART_OF_T[t] = id; });

  let CHAPTERS, CARD_RANGES, RAIL_RANGE, SCENES, AGAIN_RANGE, AGAIN_MS, HINT_AGAIN_RANGE, TOUCH_RANGES;

  /* at(id, sec): seconds into part id, relative to the circle of SCROLL_MAX seconds */
  const at = (id, sec) => {
    for (const [pid, a, b] of PARTS) { if (pid === id) return a + sec; }
    return sec;
  };

  /* ---- content ---------------------------------------------------------------- */
  import('./content3d.js').then(({ buildContent }) => {
    const c = buildContent(at, SCROLL_MAX);
    CHAPTERS = c.CHAPTERS; CARD_RANGES = c.CARD_RANGES; RAIL_RANGE = c.RAIL_RANGE; SCENES = c.SCENES;
    AGAIN_RANGE = c.AGAIN_RANGE; AGAIN_MS = c.AGAIN_MS; HINT_AGAIN_RANGE = c.HINT_AGAIN_RANGE; TOUCH_RANGES = c.TOUCH_RANGES;
    import('./hall.js').then(({ buildHall: bh }) => { buildHall = bh;
      import('./vendor/three.module.min.js').then((mod) => { window.THREE = mod.THREE || mod.default || mod; window.__engineStep = 3; start(); });
    });
  });

  /* ---- start: the engine entry point -------------------------------------- */
  function start() {
    try {
      const THREE = window.THREE;
    const elGl = document.getElementById('gl');
    const elPreloader = document.getElementById('preloader');
    const elPreFrame = document.getElementById('preFrame');
    const elPreEnter = document.getElementById('preEnter');
    const elPreCount = document.getElementById('preCount');
    const elPreStatus = document.getElementById('preStatus');
    const elPreHint = document.getElementById('preHint');
    const elEnterBtn = document.getElementById('enterBtn');
    const elTitles = document.getElementById('titles');
    const elBodies = document.getElementById('bodies');
    const elCenters = document.getElementById('centers');
    const elCard = document.getElementById('card');
    const elCardImg = document.getElementById('cardImg');
    const elCardCap = document.getElementById('cardCap');
    const elRail = document.getElementById('rail');
    const elRailItems = elRail.querySelectorAll('.rail__item');
    const elRailLines = elRail.querySelectorAll('.rail__line i');
    const elAgain = document.getElementById('againBtn');
    const elHint = document.getElementById('hint');
    const elHintWord = document.getElementById('hintWord');
    const elCursor = document.getElementById('cursor');
    const elOverlay = document.getElementById('overlay');
    const elOverlayClose = document.getElementById('ovClose');
    const elOverlayYear = document.getElementById('ovYear');
    const elOverlayTitle = document.getElementById('ovTitle');
    const elOverlayLabel = document.getElementById('ovLabel');
    const elOverlayImg = document.getElementById('ovImg');
    const elOverlayText = document.getElementById('ovText');
    const elOverlayNote = document.getElementById('ovNote');
    const elLogo = document.getElementById('logo');

    /* ---- film canvas (full-screen overlay, drawn on top of the WebGL canvas) ---- */
    const elFilm = document.createElement('canvas');
    elFilm.className = 'stage__canvas stage__canvas--film';
    elFilm.id = 'film';
    elFilm.style.position = 'absolute';
    elFilm.style.inset = '0';
    elFilm.style.zIndex = '5';
    elFilm.style.display = 'none';
    elFilm.width = window.innerWidth * DPR;
    elFilm.height = window.innerHeight * DPR;
    elFilm.style.width = '100%';
    elFilm.style.height = '100%';
    elStage.appendChild(elFilm);
    const ctxFilm = elFilm.getContext('2d');

    /* ---- film player: parse .bin container, extract WebP frames, scrub by time ---- */
    class Film {
      constructor() {
        this.count = 0;
        this.duration = 0;
        this.positions = [];
        this.images = [];
        this.loading = new Set();
        this.ready = false;
        this.currentFrame = -1;
        this.el = elFilm;
        this.ctx = ctxFilm;
      }

      async load(url) {
        const res = await fetch(url);
        const data = new Uint8Array(await res.arrayBuffer());
        const count = data.readUInt32LE(0);

        const positions = [];
        for (let i = 0; i < data.length - 12; i++) {
          if (data[i] === 0x52 && data[i + 1] === 0x49 && data[i + 2] === 0x46 && data[i + 3] === 0x46 &&
              data[i + 8] === 0x57 && data[i + 9] === 0x45 && data[i + 10] === 0x42 && data[i + 11] === 0x50) {
            positions.push(i);
          }
        }
        this.count = positions.length;
        for (let i = 0; i < positions.length; i++) {
          this.positions.push([positions[i], i + 1 < positions.length ? positions[i + 1] : data.length]);
        }
        this.duration = this.count / 24;
        this.ready = true;
        console.log('film loaded:', this.count, 'frames,', this.duration.toFixed(1), 's');
      }

      frameImage(n, data) {
        if (this.images[n]) return this.images[n];
        if (this.loading.has(n)) return null;
        this.loading.add(n);
        const [start, end] = this.positions[n];
        const blob = new Blob([data.subarray(start, end)], { type: 'image/webp' });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          this.images[n] = img;
          this.loading.delete(n);
          URL.revokeObjectURL(url);
        };
        img.onerror = () => {
          this.loading.delete(n);
          URL.revokeObjectURL(url);
        };
        img.src = url;
        return null;
      }

      draw(t, data) {
        if (!this.ready || !data) return;
        const frame = clamp(Math.round(t * 24), 0, this.count - 1);
        if (frame === this.currentFrame && this.images[frame]) {
          this.ctx.drawImage(this.images[frame], 0, 0, elFilm.width, elFilm.height);
          return;
        }
        this.currentFrame = frame;
        const img = this.frameImage(frame, data);
        if (img) {
          this.ctx.drawImage(img, 0, 0, elFilm.width, elFilm.height);
        } else {
          this.ctx.fillStyle = '#0f0b08';
          this.ctx.fillRect(0, 0, elFilm.width, elFilm.height);
        }
      }
    }

    const film = new Film();

    /* ---- the hall --------------------------------------------------------- */
    const m = {
      floatType: THREE.HalfFloatType,
      F: 2000,
      FLOOR_Y: 0,
      ap: { l: -368, b: 246, r: 368, t: 542, cx: 0, cy: 394 },
      fr: { l: -420, b: 194, r: 420, t: 594, cx: 0, cy: 394 },
    };
    const hall = buildHall(THREE, m);
    const scene = new THREE.Scene();
    scene.add(hall.group);

    /* ---- camera ----------------------------------------------------------- */
    const camera = new THREE.PerspectiveCamera(50, 1, 8, 12000);
    camera.position.set(0, 1180, -120);
    camera.lookAt(0, 600, -2000);

    /* ---- renderer --------------------------------------------------------- */
    const renderer = new THREE.WebGLRenderer({ canvas: elGl, antialias: true, powerPreference: 'high-performance', alpha: false, precision: 'highp' });
    renderer.setPixelRatio(DPR);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    elGl.style.display = 'block';

    /* ---- load hall textures and bake the environment map ------------------ */
    const texLoader = new THREE.TextureLoader();
    const loadTex = (name) => new Promise((res, rej) => {
      texLoader.load(`assets/hall/${name}`, res, undefined, rej);
    });
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    white.needsUpdate = true;
    const placeholder = { marble: white, plaster: white, floor: white, frame: white, frameNormal: white, frameArm: white, bustMap: white, bustNormal: white, bust: new Uint32Array([0, 0]) };
    hall.setAssets(placeholder);

    let filmData = {};
    fetch('assets/film/ch1-3d-720.bin').then(r => r.arrayBuffer()).then(ab => { filmData.ch1 = new Uint8Array(ab); });
    fetch('assets/film/ch2-3d-720.bin').then(r => r.arrayBuffer()).then(ab => { filmData.ch2 = new Uint8Array(ab); });
    fetch('assets/film/ch3-3d-720.bin').then(r => r.arrayBuffer()).then(ab => { filmData.ch3 = new Uint8Array(ab); });

    Promise.all([
      loadTex('marble.webp'), loadTex('plaster.webp'), loadTex('floor.webp'),
      loadTex('frame.webp'), loadTex('frame-normal.webp'), loadTex('frame-arm.webp'),
      loadTex('bust.webp'), loadTex('bust-normal.webp'),
      fetch('assets/hall/bust.bin').then(r => r.arrayBuffer()),
    ]).then(([marble, plaster, floor, frame, frameNormal, frameArm, bustMap, bustNormal, bustBuf]) => {
      const assets = { marble, plaster, floor, frame, frameNormal, frameArm, bustMap, bustNormal, bust: bustBuf };
      hall.setAssets(assets);
      try { hall.bakeEnv(renderer, scene); } catch(e) { console.error('bakeEnv failed', e); }
      try { hall.setMirror({ share: 0.6, samples: 4 }); } catch(e) { console.error('setMirror failed', e); }
    }).catch(e => { console.error('hall assets failed', e); });

    /* ---- resize ----------------------------------------------------------- */
    function onResize() {
      const w = window.innerWidth, h = window.innerHeight;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      hall.resize(w, h);
      elFilm.width = w * DPR;
      elFilm.height = h * DPR;
    }
    window.addEventListener('resize', onResize);
    onResize();

    /* ---- scroll ----------------------------------------------------------- */
    let targetScroll = 0;
    function setScroll(s) { targetScroll = clamp(s, 0, SCROLL_MAX); }
    window.addEventListener('scroll', () => { setScroll(window.pageYOffset); }, { passive: true });
    setScroll(window.pageYOffset);

    /* ---- time: seconds into the circle from scroll ------------------------ */
    function timeFromScroll(s) { return (s / SCROLL_MAX) * 600; }

    /* ---- part at a given circle time -------------------------------------- */
    function partAt(t) {
      for (const [id, a, b] of PARTS) { if (t >= a && t < b) return { id, start: a, end: b }; }
      return null;
    }

    /* ---- film time within the current chapter part ------------------------ */
    function filmTimeFor(t) {
      const p = partAt(t);
      if (!p || (p.id !== 'ch1' && p.id !== 'ch2' && p.id !== 'ch3')) return null;
      const sp = t - p.start;
      return clamp(sp, 0, film.duration);
    }

    /* ---- scene texts (titles, bodies, centers) ---------------------------- */
    const sceneEls = {};
    function buildSceneUI() {
      const byId = {};
      SCENES.forEach(s => { if (!byId[s.id]) byId[s.id] = []; byId[s.id].push(s); });

      Object.entries(byId).forEach(([sid, scenes]) => {
        const container = document.createElement('div');
        container.className = sid;
        container.style.position = 'absolute';
        container.style.inset = '0';
        container.style.pointerEvents = 'none';

        scenes.forEach(s => {
          let el;
          if (s.type === 'title') {
            el = document.createElement('div');
            el.className = 'title';
            el.innerHTML = `
              <p class="title__label">${s.label}</p>
              <div class="title__text">${s.title}</div>
            `;
            const textEl = el.querySelector('.title__text');
            const widthPx = isPhone ? (s.phoneWidth || s.width || 244) : (s.width || 244);
            textEl.style.maxWidth = widthPx + 'px';
            el.style.left = 'var(--pad)';
            el.style.bottom = 'var(--pad)';
          } else if (s.type === 'body') {
            el = document.createElement('div');
            el.className = 'body';
            el.textContent = s.text || s.body || '';
            const widthPx = isPhone ? (s.phoneWidth || 300) : (s.width || 244);
            el.style.maxWidth = widthPx + 'px';
            el.style.right = 'var(--pad)';
            el.style.top = '50%';
            el.style.transform = 'translateY(-50%)';
          } else if (s.type === 'center') {
            el = document.createElement('div');
            el.className = 'center';
            el.textContent = s.text || s.body || '';
            const widthPx = isPhone ? (s.phoneWidth || 300) : (s.width || 400);
            el.style.maxWidth = widthPx + 'px';
            el.style.left = '50%';
            el.style.top = '50%';
            el.style.transform = 'translate(-50%, -50%)';
          }
          if (el) {
            el.style.opacity = '0';
            el.style.visibility = 'hidden';
            container.appendChild(el);
            sceneEls[s.id] = sceneEls[s.id] || { el: container, scenes: [] };
            sceneEls[s.id].scenes.push({ scene: s, el });
          }
        });

        if (container.children.length > 0) {
          elTitles.appendChild(container);
        }
      });
    }
    buildSceneUI();

    function updateSceneTexts(t) {
      Object.values(sceneEls).forEach(({ scenes }) => {
        scenes.forEach(({ scene, el }) => {
          const ranges = scene.ranges || (scene.range ? [scene.range] : []);
          const active = ranges.some(([a, b]) => t >= a && t < b);
          if (active) {
            el.classList.add('is-on');
          } else {
            el.classList.remove('is-on');
          }
        });
      });
    }

    /* ---- painting card ---------------------------------------------------- */
    function cardForChapter(t) {
      for (const [a, b] of CARD_RANGES) { if (t >= a && t < b) return CHAPTERS.find(c => c.start <= t && c.end > t); }
      return null;
    }
    let currentChapter = null;
    function updateCard(t) {
      const ch = cardForChapter(t);
      if (ch) {
        if (currentChapter !== ch) {
          currentChapter = ch;
          elCardImg.src = ch.thumb;
          elCardCap.textContent = ch.cardCaption;
        }
        elCard.classList.add('is-on');
      } else {
        currentChapter = null;
        elCard.classList.remove('is-on');
      }
    }

    /* ---- chapter rail ----------------------------------------------------- */
    function railForChapter(t) {
      return CHAPTERS.findIndex(c => t >= c.start && t < c.end);
    }
    function updateRail(t) {
      const idx = railForChapter(t);
      const inRange = t >= RAIL_RANGE[0] && t < RAIL_RANGE[1];
      if (inRange) {
        elStage.classList.add('has-rail');
        elRailItems.forEach((item, i) => {
          const active = i === idx;
          item.classList.toggle('is-current', active);
          const line = item.querySelector('.rail__line i');
          if (line) {
            line.style.transform = active ? 'scaleX(1)' : 'scaleX(0)';
          }
        });
      } else {
        elStage.classList.remove('has-rail');
      }
    }

    /* ---- overlay (original painting) -------------------------------------- */
    function openOverlay(ch) {
      elOverlayYear.textContent = ch.overlay.year;
      elOverlayTitle.textContent = ch.overlay.title;
      elOverlayLabel.textContent = ch.overlay.label.join(' · ');
      elOverlayImg.alt = ch.overlay.alt;
      elOverlayImg.src = ch.overlay.image;
      elOverlayText.innerHTML = ch.overlay.text.map(p => `<p>${p}</p>`).join('');
      elOverlay.classList.add('is-on');
      elOverlay.hidden = false;
      elStage.classList.add('is-veiled');
    }
    function closeOverlay() {
      elOverlay.classList.remove('is-on');
      elOverlay.hidden = true;
      elStage.classList.remove('is-veiled');
    }
    elOverlayClose.addEventListener('click', closeOverlay);
    elOverlayClose.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); closeOverlay(); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeOverlay(); });

    elCard.addEventListener('click', () => {
      const t = timeFromScroll(targetScroll);
      const ch = cardForChapter(t);
      if (ch) openOverlay(ch);
    });

    elAgain.addEventListener('click', () => {
      window.scrollTo(0, 0);
      setScroll(0);
    });

    /* ---- cursor (mouse only) ---------------------------------------------- */
    let hasMouse = false;
    let cursorX = 0, cursorY = 0;
    let cursorTouch = false;
    function updateCursor(t) {
      const touch = TOUCH_RANGES.some(([a, b]) => t >= a && t < b);
      if (touch !== cursorTouch) {
        cursorTouch = touch;
        elCursor.classList.toggle('is-touch', touch);
      }
      if (!hasMouse) return;
      elCursor.style.left = cursorX + 'px';
      elCursor.style.top = cursorY + 'px';
    }
    window.addEventListener('mousemove', e => {
      hasMouse = true;
      cursorX = e.clientX;
      cursorY = e.clientY;
      elCursor.classList.add('is-on');
      body.classList.add('has-cursor');
      updateCursor(timeFromScroll(targetScroll));
    });
    window.addEventListener('mouseleave', () => {
      elCursor.classList.remove('is-on');
      body.classList.remove('has-cursor');
    });
    window.addEventListener('mouseenter', () => {
      elCursor.classList.add('is-on');
      body.classList.add('has-cursor');
    });

    /* ---- sound (three ambient loops cross-fading on the timeline) --------- */
    const soundFiles = { night: 'assets/audio/night.m4a', noon: 'assets/audio/noon.m4a', storm: 'assets/audio/storm.m4a' };
    const soundEls = {};
    let soundCtx, soundGains = {};
    let soundCurrent = null;

    function initSound() {
      if (window.AudioContext || window.webkitAudioContext) {
        const AC = window.AudioContext || window.webkitAudioContext;
        soundCtx = new AC();
      }
      Object.entries(soundFiles).forEach(([key, url]) => {
        const el = new Audio(url);
        el.loop = true;
        el.volume = 0;
        el.muted = !soundOn;
        soundEls[key] = el;
        if (soundCtx) {
          const src = soundCtx.createMediaElementSource(el);
          const gain = soundCtx.createGain();
          gain.gain.value = 0;
          src.connect(gain).connect(soundCtx.destination);
          soundGains[key] = gain;
        }
      });
    }

    function playSound(key) {
      const el = soundEls[key];
      if (!el) return;
      if (soundCtx && soundCtx.state === 'suspended') soundCtx.resume();
      el.play().catch(() => {});
      if (soundCurrent && soundEls[soundCurrent]) {
        const g = soundGains[soundCurrent];
        if (g) g.gain.linearRampToValueAtTime(0, soundCtx.currentTime + 0.5);
      }
      const g = soundGains[key];
      if (g) g.gain.linearRampToValueAtTime(soundOn ? 0.4 : 0, soundCtx.currentTime + 0.5);
      soundCurrent = key;
    }

    function stopSound() {
      if (soundCurrent && soundEls[soundCurrent]) {
        const g = soundGains[soundCurrent];
        if (g) g.gain.linearRampToValueAtTime(0, soundCtx.currentTime + 0.5);
      }
      soundCurrent = null;
    }

    function soundForTime(t) {
      if (t < RAIL_RANGE[0]) return 'night';
      if (t < 390) return 'noon';
      if (t < 470) return 'storm';
      return 'night';
    }

    initSound();

    /* ---- Sound [on/off] --------------------------------------------------- */
    let soundOn = true;
    function toggleSound() { soundOn = !soundOn; updateSoundUI();
      Object.values(soundEls).forEach(el => { el.muted = !soundOn; });
      if (soundCurrent && soundGains[soundCurrent]) {
        soundGains[soundCurrent].gain.linearRampToValueAtTime(soundOn ? 0.4 : 0, soundCtx ? soundCtx.currentTime : 0);
      }
    }
    function updateSoundUI() {
      document.querySelectorAll('[data-sound-toggle]').forEach(b => {
        b.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
        const lbl = b.querySelector('[data-sound-label]'); if (lbl) lbl.textContent = soundOn ? 'Sound [on]' : 'Sound [off]';
      });
    }
    document.querySelectorAll('[data-sound-toggle]').forEach(b => {
      b.addEventListener('click', toggleSound);
      b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSound(); } });
    });

    /* ---- enterHall: fade the preloader, reveal the hall ------------------- */
    function enterHall() {
      elPreloader.style.transition = 'opacity 1200ms ease';
      elPreloader.style.opacity = '0';
      setTimeout(() => { elPreloader.hidden = true; }, 1300);
    }

    /* ---- Enter: preloader lets go, hall opens ----------------------------- */
    elEnterBtn.addEventListener('click', () => {
      elPreloader.classList.add('is-ready');
      setTimeout(() => {
        elPreloader.classList.add('is-dissolve', 'is-done');
        enterHall();
      }, 1400);
    });

    /* ---- dev checks ------------------------------------------------------- */
    window.__hero3d.T = () => timeFromScroll(targetScroll);
    const SEGS = PARTS.map(([id, a, b]) => ({ id, start: a, end: b }));
    window.__hero3d.SEGS = SEGS;
    window.__hero3d.T_TOTAL = 60.6766;
    window.__hero3d.pose = (t, s) => {
      const tt = t === null ? timeFromScroll(targetScroll) : t;
      const spd = s === null ? 1 : s;
      const part = SEGS.find(seg => tt >= seg.start && tt < seg.end);
      if (!part) return;
      const camPos = [
        [0, 1180, -120],
        [0, 900, -400],
        [0, 700, -1800],
        [0, 500, -2200],
        [0, 300, -2600],
        [0, 400, -2400],
        [0, 600, -2000],
        [0, 1180, -120],
      ][SEGS.indexOf(part)];
      if (camPos) { camera.position.set(camPos[0], camPos[1], camPos[2]); camera.lookAt(0, 600, -2000); }
    };

    /* ---- render loop ------------------------------------------------------ */
    let running = true;
    function animate() { if (!running) return; requestAnimationFrame(animate);

      const t = timeFromScroll(targetScroll);

      /* ---- film: show during ch1/ch2/ch3, draw the current frame ---------- */
      const ft = filmTimeFor(t);
      const showingFilm = ft !== null;
      if (showingFilm) {
        elFilm.style.display = 'block';
        elGl.style.display = 'none';
        const fp = filmTimeFor(t);
        const pp = partAt(t);
        const key = pp ? pp.id : null;
        if (filmData[key]) film.draw(fp, filmData[key]);
        updateSceneTexts(t);
        updateCard(t);
        updateRail(t);
        updateCursor(t);
        const snd = soundForTime(t);
        if (snd && soundOn) playSound(snd);
      } else {
        elFilm.style.display = 'none';
        elGl.style.display = 'block';
        renderer.render(scene, camera);
        updateSceneTexts(t);
        updateCard(t);
        updateRail(t);
        updateCursor(t);
        const snd = soundForTime(t);
        if (snd && soundOn) playSound(snd);
      }
    }
    running = true;
    animate();

    /* ---- preloader: the assets already downloaded; count to 100 ----------- */
    let load = 0;
    const loadInt = setInterval(() => {
      load += 7;
      if (load > 100) load = 100;
      elPreCount.textContent = String(load).padStart(3, '0');
      elPreStatus.textContent = load < 40 ? 'Rising' : load < 80 ? 'Reigning' : 'Falling';
      elPreFrame.style.setProperty('--r', 'calc(6% + ' + load + ' * 2.1%)');
      if (load === 100) { clearInterval(loadInt); elPreloader.classList.add('is-full'); }
    }, 40);

    /* ---- morph frame → Enter button --------------------------------------- */
    setTimeout(() => {
      elPreloader.classList.add('is-morph');
      const r = elPreFrame.getBoundingClientRect();
      const b = elEnterBtn.getBoundingClientRect();
      elPreFrame.style.width = b.width + 'px';
      elPreFrame.style.height = b.height + 'px';
      elPreFrame.style.left = b.left + 'px';
      elPreFrame.style.top = b.top + 'px';
    }, 700);

    } catch(e) { window.__startError = String(e); }
  }
})();
