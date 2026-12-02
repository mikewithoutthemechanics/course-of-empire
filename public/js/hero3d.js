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
  let buildHall;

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
    /* white 1px placeholder so the hall renders with base colours before real textures load */
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
    white.needsUpdate = true;
    const placeholder = { marble: white, plaster: white, floor: white, frame: white, frameNormal: white, frameArm: white, bustMap: white, bustNormal: white, bust: new Uint32Array([0, 0]) };
    hall.setAssets(placeholder);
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
    function animate() { if (!running) return; requestAnimationFrame(animate); renderer.render(scene, camera); }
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

    /* ---- Enter: preloader lets go, hall opens ----------------------------- */
    elEnterBtn.addEventListener('click', () => {
      elPreloader.classList.add('is-ready');
      setTimeout(() => {
        elPreloader.classList.add('is-dissolve', 'is-done');
        enterHall();
      }, 1400);
    });

    /* ---- Sound [on/off] --------------------------------------------------- */
    let soundOn = true;
    function toggleSound() { soundOn = !soundOn; updateSoundUI(); }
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

    /* ---- placeholder: the film, pose, interface and sound loops follow ---- */
    } catch(e) { window.__startError = String(e); }
  }
})();
