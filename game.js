(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  // Storage keys and safe persistence helpers
  const STORAGE = {
    best: 'traffic_dash_3d_best_v1',
    theme: 'traffic_dash_3d_theme_v1',
    paint: 'traffic_dash_3d_paint_v1',
    muted: 'traffic_dash_3d_muted_v1',
  };

  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }

  // DOM references
  const canvasHost = $('game-canvas-host');
  const hudEl = $('hud');
  const screenHome = $('screen-home');
  const screenPause = $('screen-pause');
  const screenGameOver = $('screen-gameover');
  const crashFlash = $('crash-flash');
  const webglFallback = $('webgl-fallback');

  const hudScore = $('hud-score');
  const hudBest = $('hud-best');
  const hudOvertakes = $('hud-overtakes');
  const speedValue = $('speed-value');
  const speedGear = $('speed-gear');
  const speedArc = $('speed-arc');

  const homeBest = $('home-best');
  const pauseScore = $('pause-score');
  const pauseBest = $('pause-best');
  const pauseSpeed = $('pause-speed');
  const pauseOvertakes = $('pause-overtakes');

  const gameOverKicker = $('gameover-kicker');
  const gameOverScore = $('gameover-score');
  const gameOverBest = $('gameover-best');
  const gameOverTopSpeed = $('gameover-topspeed');
  const gameOverOvertakes = $('gameover-overtakes');

  const btnStart = $('btn-start');
  const btnPause = $('btn-pause');
  const btnRestartHud = $('btn-restart-hud');
  const btnMute = $('btn-mute');
  const btnHomeMute = $('btn-home-mute');
  const muteIconOn = $('mute-icon-on');
  const muteIconOff = $('mute-icon-off');
  const muteLabel = $('mute-label');

  const btnResume = $('btn-resume');
  const btnPauseRestart = $('btn-pause-restart');
  const btnPauseHome = $('btn-pause-home');
  const btnGameOverRestart = $('btn-gameover-restart');
  const btnGameOverHome = $('btn-gameover-home');

  const touchLeft = $('touch-left');
  const touchRight = $('touch-right');

  const themeButtons = Array.from(document.querySelectorAll('.theme-btn'));
  const paintButtons = Array.from(document.querySelectorAll('.paint-btn'));

  // Game state constants
  const STATE = {
    HOME: 'home',
    PLAYING: 'playing',
    PAUSED: 'paused',
    GAMEOVER: 'gameover',
  };

  const LANES = [-3.33, 0, 3.33];
  const ROAD_WIDTH = 10.6;
  const MIN_SPEED = 20;
  const MAX_SPEED = 60;
  const SCENERY_SPAN = 180;
  const PLAYER_CLAMP_X = 4;

  const SPEED_ARC_LENGTH = (() => {
    try {
      return speedArc.getTotalLength() || 176;
    } catch {
      return 176;
    }
  })();
  speedArc.setAttribute('stroke-dasharray', String(SPEED_ARC_LENGTH));
  speedArc.setAttribute('stroke-dashoffset', String(SPEED_ARC_LENGTH));

  // Persistent preferences & stats
  let best = Math.max(0, parseInt(readStorage(STORAGE.best, '0'), 10) || 0);
  let currentTheme = readStorage(STORAGE.theme, 'sunset');
  if (!['day', 'sunset', 'night'].includes(currentTheme)) currentTheme = 'sunset';
  let playerColorHex = readStorage(STORAGE.paint, '#e63946');
  if (!/^#[0-9a-f]{6}$/i.test(playerColorHex)) playerColorHex = '#e63946';
  let muted = readStorage(STORAGE.muted, '0') === '1';

  // Live run variables
  let state = STATE.HOME;
  let traffic = [];
  let speed = MIN_SPEED;
  let score = 0;
  let topSpeed = 0;
  let overtakes = 0;
  let spawnTimer = 1;
  let roadScroll = 0;
  let cruiseTime = 0;
  let steerVisual = 0;
  let cameraShake = 0;
  let flashTimer = 0;
  let lastHudScore = -1;
  let lastHudBest = -1;
  let lastHudOvertakes = -1;
  let lastHudKmh = -1;
  let lastHudGear = -1;
  let contextLost = false;
  let frameId = 0;

  // Input state
  const keys = {
    left: false,
    right: false,
  };
  const leftPointerIds = new Set();
  const rightPointerIds = new Set();
  const canvasPointers = new Map();

  function getSteerInput() {
    const left = keys.left || leftPointerIds.size > 0 || hasCanvasDir(-1);
    const right = keys.right || rightPointerIds.size > 0 || hasCanvasDir(1);
    return (right ? 1 : 0) - (left ? 1 : 0);
  }

  function hasCanvasDir(dir) {
    for (const v of canvasPointers.values()) {
      if (v === dir) return true;
    }
    return false;
  }

  function clearAllInputs() {
    keys.left = false;
    keys.right = false;
    leftPointerIds.clear();
    rightPointerIds.clear();
    canvasPointers.clear();
    touchLeft.classList.remove('pressed');
    touchRight.classList.remove('pressed');
  }

  // Time-of-day presets
  const THEMES = {
    day: {
      skyTop: 0x2f75c9,
      skyMid: 0x84bff2,
      skyHorizon: 0xdcebf7,
      sunColor: 0xfff6dc,
      sunGlow: 0xffe49e,
      sunDir: new THREE.Vector3(-0.32, 0.42, -1).normalize(),
      fogColor: 0xcbe0f2,
      fogNear: 46,
      fogFar: 175,
      hemiSky: 0xd6ebff,
      hemiGround: 0x4f6d3b,
      hemiIntensity: 0.95,
      keyColor: 0xfff4df,
      keyIntensity: 1.35,
      rimColor: 0x99ccff,
      rimIntensity: 0.45,
      grassBase: '#4c7c3e',
      grassStripe: '#457137',
      mountainColor: 0x5d7a94,
      lampGlow: 0.0,
      headlightAlpha: 0.0,
      exposure: 1.02,
      envTop: 0x7cb8f0,
      envBottom: 0x486239,
    },
    sunset: {
      skyTop: 0x1d2b57,
      skyMid: 0x944b6d,
      skyHorizon: 0xf6a05c,
      sunColor: 0xffe7b8,
      sunGlow: 0xff863b,
      sunDir: new THREE.Vector3(0.14, 0.14, -1).normalize(),
      fogColor: 0xdc8c61,
      fogNear: 44,
      fogFar: 170,
      hemiSky: 0xffbe94,
      hemiGround: 0x2c3834,
      hemiIntensity: 0.82,
      keyColor: 0xffba78,
      keyIntensity: 1.45,
      rimColor: 0x6f8be6,
      rimIntensity: 0.55,
      grassBase: '#3a5734',
      grassStripe: '#324d2e',
      mountainColor: 0x473957,
      lampGlow: 0.85,
      headlightAlpha: 0.18,
      exposure: 1.08,
      envTop: 0xd9836a,
      envBottom: 0x2d323d,
    },
    night: {
      skyTop: 0x050914,
      skyMid: 0x0e1a36,
      skyHorizon: 0x203258,
      sunColor: 0xdbe9ff,
      sunGlow: 0x5f86d4,
      sunDir: new THREE.Vector3(-0.24, 0.30, -1).normalize(),
      fogColor: 0x111c34,
      fogNear: 38,
      fogFar: 155,
      hemiSky: 0x3b5b96,
      hemiGround: 0x141821,
      hemiIntensity: 0.72,
      keyColor: 0x9fbdf5,
      keyIntensity: 0.95,
      rimColor: 0xffb36b,
      rimIntensity: 0.38,
      grassBase: '#1a2820',
      grassStripe: '#16231c',
      mountainColor: 0x0f182c,
      lampGlow: 1.9,
      headlightAlpha: 0.42,
      exposure: 1.15,
      envTop: 0x2c4a82,
      envBottom: 0x12151f,
    },
  };

  // Detect WebGL capability & software renderer (only used for rendering cost)
  if (typeof THREE === 'undefined') {
    webglFallback.hidden = false;
    return;
  }

  const isSoftwareGl = (() => {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  })();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
  } catch {
    webglFallback.hidden = false;
    return;
  }

  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = THEMES[currentTheme].exposure;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvasHost.appendChild(renderer.domElement);

  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1);

  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    if (state === STATE.PLAYING) setPaused();
  });

  renderer.domElement.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    buildEnvironmentMap(THEMES[currentTheme]);
  });

  // Scene & camera
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(THEMES[currentTheme].fogColor);
  scene.fog = new THREE.Fog(
    THEMES[currentTheme].fogColor,
    THEMES[currentTheme].fogNear,
    THEMES[currentTheme].fogFar
  );

  const camera = new THREE.PerspectiveCamera(62, 1, 0.2, 320);
  camera.position.set(0, 4.4, 8.8);
  camera.lookAt(0, 1.0, -10);

  function resize() {
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  window.addEventListener('resize', resize);
  resize();

  // Reusable math helper
  function damp(current, target, lambda, dt) {
    return current + (target - current) * (1 - Math.exp(-lambda * dt));
  }

  // Lighting rig (warm key + cool sky/ground fill + rim)
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x333333, 0.85);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
  keyLight.position.set(16, 26, -12);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  keyLight.shadow.camera.near = 4;
  keyLight.shadow.camera.far = 90;
  keyLight.shadow.camera.left = -22;
  keyLight.shadow.camera.right = 22;
  keyLight.shadow.camera.top = 36;
  keyLight.shadow.camera.bottom = -20;
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x88aaff, 0.45);
  rimLight.position.set(-14, 12, 18);
  scene.add(rimLight);

  // Procedural environment reflections via PMREMGenerator (zero external files)
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  let currentEnvRT = null;

  function buildEnvironmentMap(theme) {
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(theme.envTop);

    const upper = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshBasicMaterial({ color: theme.sunColor, side: THREE.DoubleSide })
    );
    upper.position.set(0, 10, -8);
    upper.rotation.x = Math.PI * 0.35;
    envScene.add(upper);

    const sideA = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 16),
      new THREE.MeshBasicMaterial({ color: theme.skyHorizon, side: THREE.DoubleSide })
    );
    sideA.position.set(-12, 3, 0);
    sideA.rotation.y = Math.PI * 0.5;
    envScene.add(sideA);

    const sideB = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 16),
      new THREE.MeshBasicMaterial({ color: theme.rimColor, side: THREE.DoubleSide })
    );
    sideB.position.set(12, 3, 0);
    sideB.rotation.y = -Math.PI * 0.5;
    envScene.add(sideB);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 50),
      new THREE.MeshBasicMaterial({ color: theme.envBottom, side: THREE.DoubleSide })
    );
    floor.position.set(0, -6, 0);
    floor.rotation.x = -Math.PI * 0.5;
    envScene.add(floor);

    const nextRT = pmremGenerator.fromScene(envScene, 0.04);
    if (currentEnvRT) currentEnvRT.dispose();
    currentEnvRT = nextRT;
    scene.environment = nextRT.texture;

    envScene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
  }

  // Sky dome shader with vertical gradient & glowing sun/moon disc
  const skyUniforms = {
    uTopColor: { value: new THREE.Color(THEMES[currentTheme].skyTop) },
    uMidColor: { value: new THREE.Color(THEMES[currentTheme].skyMid) },
    uHorizonColor: { value: new THREE.Color(THEMES[currentTheme].skyHorizon) },
    uSunColor: { value: new THREE.Color(THEMES[currentTheme].sunColor) },
    uSunGlow: { value: new THREE.Color(THEMES[currentTheme].sunGlow) },
    uSunDir: { value: THEMES[currentTheme].sunDir.clone() },
  };

  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(240, 28, 18),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunGlow;
        uniform vec3 uSunDir;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.24, 0.85, h));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunGlow * pow(sunDot, 12.0) * 0.45;
          col += uSunColor * smoothstep(0.9965, 0.9990, sunDot) * 1.35;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  scene.add(skyDome);

  // Subtle starfield visible during night preset
  const starGeo = new THREE.BufferGeometry();
  const starCount = 240;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.42 + 0.08;
    const r = 215;
    starPositions[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
    starPositions[i * 3 + 1] = Math.cos(phi) * r + 10;
    starPositions[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xe6f0ff,
    size: 1.15,
    transparent: true,
    opacity: currentTheme === 'night' ? 0.85 : 0,
    fog: false,
    depthWrite: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  // Procedural Canvas Textures
  function createAsphaltTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#2d3138';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle aggregate grain
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const v = 34 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Subtle tire wear tracks inside the 3 lanes
    const laneCentersPx = [96, 256, 416];
    ctx.fillStyle = 'rgba(14, 16, 20, 0.24)';
    for (const cx of laneCentersPx) {
      ctx.fillRect(cx - 26, 0, 14, 512);
      ctx.fillRect(cx + 12, 0, 14, 512);
    }

    // Crisp outer shoulder lines (amber left, white right)
    ctx.fillStyle = '#e8aa38';
    ctx.fillRect(10, 0, 8, 512);
    ctx.fillStyle = '#e6eaf0';
    ctx.fillRect(494, 0, 8, 512);

    // Dashed lane dividers matching LANES [-3.33, 0, 3.33]
    ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
    const divX = [174, 332];
    for (const x of divX) {
      ctx.fillRect(x, 28, 7, 110);
      ctx.fillRect(x, 284, 7, 110);
    }

    // Subtle shoulder rumble strip dots
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (let y = 0; y < 512; y += 32) {
      ctx.fillRect(0, y, 6, 12);
      ctx.fillRect(506, y, 6, 12);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 22);
    tex.anisotropy = maxAnisotropy;
    return tex;
  }

  function createGrassTexture(base, stripe) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);

    // Mowed highway verge stripes
    ctx.fillStyle = stripe;
    for (let y = 0; y < 256; y += 64) {
      ctx.fillRect(0, y, 256, 32);
    }

    // Subtle organic speckle
    for (let i = 0; i < 1600; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
      ctx.fillRect(x, y, 2, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(22, 32);
    tex.anisotropy = maxAnisotropy;
    return tex;
  }

  function createContactShadowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function createHeadlightBeamTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createLinearGradient(0, 256, 0, 0);
    grad.addColorStop(0, 'rgba(255, 244, 204, 0.85)');
    grad.addColorStop(0.45, 'rgba(255, 236, 178, 0.28)');
    grad.addColorStop(1, 'rgba(255, 236, 178, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(42, 256);
    ctx.lineTo(86, 256);
    ctx.lineTo(126, 0);
    ctx.lineTo(2, 0);
    ctx.closePath();
    ctx.fill();
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  const roadTexture = createAsphaltTexture();
  let grassTexture = createGrassTexture(THEMES[currentTheme].grassBase, THEMES[currentTheme].grassStripe);
  const shadowTexture = createContactShadowTexture();
  const beamTexture = createHeadlightBeamTexture();

  // Road, verges, and distant mountain horizon
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTexture,
    roughness: 0.86,
    metalness: 0.05,
  });
  const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 280), roadMat);
  roadMesh.rotation.x = -Math.PI / 2;
  roadMesh.position.set(0, 0, -105);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // Raised gravel shoulders
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: 0x55585e,
    roughness: 0.96,
    metalness: 0.02,
  });
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 280), shoulderMat);
    shoulder.rotation.x = -Math.PI / 2;
    shoulder.position.set(side * (ROAD_WIDTH / 2 + 0.85), -0.01, -105);
    shoulder.receiveShadow = true;
    scene.add(shoulder);
  }

  // Terrain grass plain extending far to fog
  const grassMat = new THREE.MeshStandardMaterial({
    map: grassTexture,
    roughness: 0.95,
    metalness: 0,
  });
  const grassMesh = new THREE.Mesh(new THREE.PlaneGeometry(340, 320), grassMat);
  grassMesh.rotation.x = -Math.PI / 2;
  grassMesh.position.set(0, -0.04, -110);
  grassMesh.receiveShadow = true;
  scene.add(grassMesh);

  // Continuous highway metallic guardrails
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xb9c2cc,
    roughness: 0.42,
    metalness: 0.72,
  });
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 280), railMat);
    rail.position.set(side * (ROAD_WIDTH / 2 + 1.0), 0.56, -105);
    scene.add(rail);
    const railLow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 280), railMat);
    railLow.position.set(side * (ROAD_WIDTH / 2 + 1.0), 0.28, -105);
    scene.add(railLow);
  }

  // Distant mountain silhouette range anchored on the horizon
  const mountainMat = new THREE.MeshStandardMaterial({
    color: THEMES[currentTheme].mountainColor,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
  });
  const mountains = new THREE.Group();
  const mountainSpecs = [
    [-95, -165, 58, 34, 42],
    [-48, -172, 46, 24, 34],
    [-8, -176, 36, 18, 28],
    [36, -172, 48, 26, 36],
    [88, -162, 62, 38, 44],
    [-125, -125, 42, 22, 34],
    [125, -125, 44, 24, 36],
  ];
  for (const [x, z, w, h, d] of mountainSpecs) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(w * 0.62, h, 6), mountainMat);
    m.scale.set(1.2, 1, d / w);
    m.position.set(x, h * 0.42 - 2, z);
    m.rotation.y = x * 0.05;
    mountains.add(m);
  }
  scene.add(mountains);

  // Shared materials for scenery & vehicles
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    roughness: 0.88,
    metalness: 0.08,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd0d7e2,
    roughness: 0.24,
    metalness: 0.88,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x172436,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1e222a,
    roughness: 0.65,
    metalness: 0.35,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xfff1c2,
    emissiveIntensity: 1.35,
    roughness: 0.15,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff2b2b,
    emissive: 0xff1a1a,
    emissiveIntensity: 1.55,
    roughness: 0.2,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const headlightBeamMat = new THREE.MeshBasicMaterial({
    map: beamTexture,
    transparent: true,
    depthWrite: false,
    opacity: THEMES[currentTheme].headlightAlpha,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff1cc,
    emissive: 0xffc66e,
    emissiveIntensity: THEMES[currentTheme].lampGlow,
    roughness: 0.2,
  });
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x5c6470,
    roughness: 0.45,
    metalness: 0.7,
  });
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x5e3c24,
    roughness: 0.92,
    metalness: 0,
  });
  const foliageMats = [
    new THREE.MeshStandardMaterial({ color: 0x265941, roughness: 0.88, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x2f6b47, roughness: 0.88, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x3b7a46, roughness: 0.88, flatShading: true }),
  ];

  // Shared geometries for wheels & scenery
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.30, 8);
  rimGeo.rotateZ(Math.PI / 2);
  const postGeo = new THREE.BoxGeometry(0.14, 0.74, 0.14);
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1.5, 6);
  const pineLowerGeo = new THREE.ConeGeometry(1.5, 2.7, 7);
  const pineUpperGeo = new THREE.ConeGeometry(1.1, 2.2, 7);
  const crownGeo = new THREE.DodecahedronGeometry(1.35, 0);
  const shadowPlaneGeo = new THREE.PlaneGeometry(2.5, 4.3);
  shadowPlaneGeo.rotateX(-Math.PI / 2);

  // Scenery pool (guardrail posts, street lamps, trees, overhead highway sign gantries)
  const scenery = [];

  function makeTree(x, z, index) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.75;
    trunk.castShadow = !isSoftwareGl;
    tree.add(trunk);

    const fMat = foliageMats[index % foliageMats.length];
    if (index % 2 === 0) {
      const c1 = new THREE.Mesh(pineLowerGeo, fMat);
      c1.position.y = 2.45;
      c1.castShadow = !isSoftwareGl;
      tree.add(c1);
      const c2 = new THREE.Mesh(pineUpperGeo, fMat);
      c2.position.y = 3.85;
      c2.castShadow = !isSoftwareGl;
      tree.add(c2);
    } else {
      const crown = new THREE.Mesh(crownGeo, fMat);
      crown.position.y = 2.55;
      crown.scale.set(1.05, 1.12, 1.0);
      crown.rotation.y = index * 0.7;
      crown.castShadow = !isSoftwareGl;
      tree.add(crown);
    }

    const s = 0.85 + Math.random() * 0.45;
    tree.scale.set(s, s, s);
    tree.position.set(x, 0, z);
    scene.add(tree);
    return tree;
  }

  function makeStreetLamp(side, z) {
    const group = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6), poleMat);
    pole.position.set(0, 3.1, 0);
    group.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 0.14), poleMat);
    arm.position.set(-side * 0.82, 6.1, 0);
    group.add(arm);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.14, 0.28), trimMat);
    housing.position.set(-side * 1.55, 6.02, 0);
    group.add(housing);

    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.22), lampBulbMat);
    bulb.position.set(-side * 1.55, 5.93, 0);
    group.add(bulb);

    group.position.set(side * (ROAD_WIDTH / 2 + 1.45), 0, z);
    scene.add(group);
    return group;
  }

  function makeGantry(z) {
    const g = new THREE.Group();
    const halfSpan = ROAD_WIDTH / 2 + 1.85;
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, 7.6, 0.32), poleMat);
      col.position.set(side * halfSpan, 3.8, 0);
      g.add(col);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(halfSpan * 2 + 0.5, 0.36, 0.32), poleMat);
    beam.position.set(0, 7.4, 0);
    g.add(beam);

    // Overhead dark-green highway sign panel (pure geometry, crisp accent stripe)
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 1.35, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x16533e, roughness: 0.65, metalness: 0.15 })
    );
    signBoard.position.set(0, 7.4, 0.2);
    g.add(signBoard);

    const border = new THREE.Mesh(
      new THREE.BoxGeometry(6.45, 0.08, 0.04),
      new THREE.MeshBasicMaterial({ color: 0xf1f5f9 })
    );
    border.position.set(0, 6.86, 0.29);
    g.add(border);

    // Subtle reflective lane arrows on the sign
    const chevronMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    for (const lx of [-2.0, 0, 2.0]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 0.04), chevronMat);
      bar.position.set(lx, 7.36, 0.29);
      g.add(bar);
    }

    g.position.set(0, 0, z);
    scene.add(g);
    return g;
  }

  for (let i = 0; i < 30; i++) {
    const z = 12 - i * 6;
    for (const side of [-1, 1]) {
      // Guardrail posts
      const post = new THREE.Mesh(postGeo, poleMat);
      post.position.set(side * (ROAD_WIDTH / 2 + 1.05), 0.37, z);
      scene.add(post);
      scenery.push(post);

      // Trees staggered naturally behind the guardrail
      const treeX = side * (ROAD_WIDTH / 2 + 4.2 + Math.random() * 14);
      scenery.push(makeTree(treeX, z + (Math.random() - 0.5) * 3, i + (side > 0 ? 1 : 0)));

      // Distant outer treeline for fuller depth
      if (i % 2 === 0) {
        const farX = side * (ROAD_WIDTH / 2 + 19 + Math.random() * 16);
        scenery.push(makeTree(farX, z + 2, i + 3));
      }

      // Highway street lamps every 24 units
      if (i % 4 === 0) {
        scenery.push(makeStreetLamp(side, z));
      }
    }

    // Overhead highway gantry twice along the stretch
    if (i === 10 || i === 25) {
      scenery.push(makeGantry(z));
    }
  }

  // Composite Multi-Part Vehicle Builders
  function addWheelSet(parent, wheelsArr, positions) {
    for (const [x, y, z] of positions) {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.castShadow = !isSoftwareGl;
      pivot.add(tire);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      pivot.add(rim);
      parent.add(pivot);
      wheelsArr.push(pivot);
    }
  }

  function makePlayerCar(colorHex) {
    const car = new THREE.Group();
    const wheels = [];

    const paintMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      metalness: 0.42,
      roughness: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.14,
    });

    // Contact shadow
    const shadow = new THREE.Mesh(shadowPlaneGeo, shadowMat);
    shadow.position.set(0, 0.03, 0);
    car.add(shadow);

    // Lower body chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.48, 3.62), paintMat);
    chassis.position.set(0, 0.52, 0);
    chassis.castShadow = !isSoftwareGl;
    chassis.receiveShadow = true;
    car.add(chassis);

    // Front splitter & rear diffuser
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.12, 0.55), trimMat);
    splitter.position.set(0, 0.27, -1.62);
    car.add(splitter);

    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.16, 0.36), trimMat);
    diffuser.position.set(0, 0.30, 1.72);
    car.add(diffuser);

    // Sculpted hood wedge
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.16, 1.25), paintMat);
    hood.position.set(0, 0.78, -1.06);
    hood.rotation.x = 0.07;
    car.add(hood);

    // Tapered cabin / greenhouse
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.48, 1.68), glassMat);
    cabin.position.set(0, 0.99, 0.18);
    cabin.castShadow = !isSoftwareGl;
    car.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.09, 1.26), paintMat);
    roof.position.set(0, 1.24, 0.26);
    car.add(roof);

    // Side mirrors
    for (const side of [-1, 1]) {
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.16), paintMat);
      mirror.position.set(side * 0.94, 0.88, -0.45);
      car.add(mirror);
    }

    // Rear racing wing spoiler
    for (const side of [-0.56, 0.56]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.18), trimMat);
      strut.position.set(side, 0.88, 1.56);
      car.add(strut);
    }
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.08, 0.32), trimMat);
    wing.position.set(0, 1.04, 1.60);
    wing.rotation.x = 0.08;
    car.add(wing);

    // Dual metallic exhaust tips
    for (const x of [-0.46, 0.46]) {
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.18, 10), rimMat);
      exhaust.rotation.x = Math.PI / 2;
      exhaust.position.set(x, 0.29, 1.88);
      car.add(exhaust);
    }

    // LED taillight bar + side lamps
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.11, 0.06), taillightMat);
    tailBar.position.set(0, 0.62, 1.82);
    car.add(tailBar);

    // Front headlights + glowing road cones (visible in Sunset/Night)
    for (const x of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.06), headlightMat);
      hl.position.set(x, 0.56, -1.82);
      car.add(hl);

      const beam = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 9.0), headlightBeamMat);
      beam.rotation.x = -Math.PI / 2;
      beam.position.set(x, 0.04, -6.2);
      car.add(beam);
    }

    // 4 spinning wheels with metallic rims
    addWheelSet(car, wheels, [
      [-0.88, 0.36, -1.12],
      [0.88, 0.36, -1.12],
      [-0.88, 0.36, 1.12],
      [0.88, 0.36, 1.12],
    ]);

    car.userData = { paintMat, wheels };
    scene.add(car);
    return car;
  }

  const TRAFFIC_COLORS = [0x3b82f6, 0xf4a261, 0x8b5cf6, 0xe2e8f0, 0x14b8a6, 0xeab308];

  function makeTrafficCar(kind) {
    const car = new THREE.Group();
    const wheels = [];
    const color = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color,
      metalness: kind === 'van' ? 0.18 : 0.36,
      roughness: kind === 'van' ? 0.45 : 0.32,
      clearcoat: kind === 'van' ? 0.35 : 0.85,
      clearcoatRoughness: 0.22,
    });

    const shadow = new THREE.Mesh(shadowPlaneGeo, shadowMat);
    shadow.position.set(0, 0.03, 0);

    let halfW = 1.7;
    let halfL = 2.9;

    if (kind === 'van') {
      shadow.scale.set(1.06, 1.08, 1);
      car.add(shadow);

      const cargo = new THREE.Mesh(
        new THREE.BoxGeometry(1.88, 1.62, 3.85),
        new THREE.MeshStandardMaterial({ color: 0xebeef2, roughness: 0.52, metalness: 0.1 })
      );
      cargo.position.set(0, 1.24, 0.18);
      cargo.castShadow = !isSoftwareGl;
      car.add(cargo);

      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.92, 1.02), bodyMat);
      cab.position.set(0, 0.84, -1.52);
      cab.castShadow = !isSoftwareGl;
      car.add(cab);

      const wind = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.46, 0.88), glassMat);
      wind.position.set(0, 1.26, -1.42);
      car.add(wind);

      for (const x of [-0.62, 0.62]) {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.06), taillightMat);
        tl.position.set(x, 0.72, 2.11);
        car.add(tl);
      }

      addWheelSet(car, wheels, [
        [-0.92, 0.36, -1.28],
        [0.92, 0.36, -1.28],
        [-0.92, 0.36, 1.32],
        [0.92, 0.36, 1.32],
      ]);
      halfW = 1.78;
      halfL = 3.25;
    } else if (kind === 'suv') {
      shadow.scale.set(1.04, 1.04, 1);
      car.add(shadow);

      const base = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.62, 3.65), bodyMat);
      base.position.set(0, 0.64, 0);
      base.castShadow = !isSoftwareGl;
      car.add(base);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.62, 2.38), glassMat);
      cabin.position.set(0, 1.24, 0.24);
      car.add(cabin);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 2.18), bodyMat);
      roof.position.set(0, 1.56, 0.24);
      car.add(roof);

      for (const x of [-0.64, 0.64]) {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.06), taillightMat);
        tl.position.set(x, 0.74, 1.84);
        car.add(tl);
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.06), headlightMat);
        hl.position.set(x, 0.68, -1.84);
        car.add(hl);
      }

      addWheelSet(car, wheels, [
        [-0.9, 0.36, -1.16],
        [0.9, 0.36, -1.16],
        [-0.9, 0.36, 1.16],
        [0.9, 0.36, 1.16],
      ]);
      halfW = 1.74;
      halfL = 3.05;
    } else {
      car.add(shadow);

      const base = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.52, 3.25), bodyMat);
      base.position.set(0, 0.56, 0);
      base.castShadow = !isSoftwareGl;
      car.add(base);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.48, 1.62), glassMat);
      cabin.position.set(0, 1.04, 0.16);
      car.add(cabin);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 1.24), bodyMat);
      roof.position.set(0, 1.29, 0.18);
      car.add(roof);

      for (const x of [-0.56, 0.56]) {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.06), taillightMat);
        tl.position.set(x, 0.64, 1.64);
        car.add(tl);
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.06), headlightMat);
        hl.position.set(x, 0.58, -1.64);
        car.add(hl);
      }

      addWheelSet(car, wheels, [
        [-0.84, 0.36, -1.04],
        [0.84, 0.36, -1.04],
        [-0.84, 0.36, 1.04],
        [0.84, 0.36, 1.04],
      ]);
      halfW = 1.7;
      halfL = 2.9;
    }

    car.userData = { wheels, halfW, halfL, kind, bodyMat };
    scene.add(car);
    return car;
  }

  function disposeTrafficCar(car) {
    scene.remove(car);
    if (car.userData && car.userData.bodyMat) {
      car.userData.bodyMat.dispose();
    }
    car.traverse((child) => {
      if (
        child.isMesh &&
        child.geometry &&
        child.geometry !== wheelGeo &&
        child.geometry !== rimGeo &&
        child.geometry !== shadowPlaneGeo
      ) {
        child.geometry.dispose();
      }
      if (
        child.isMesh &&
        child.material &&
        child.material !== tireMat &&
        child.material !== rimMat &&
        child.material !== glassMat &&
        child.material !== headlightMat &&
        child.material !== taillightMat &&
        child.material !== shadowMat &&
        child.material !== car.userData.bodyMat
      ) {
        child.material.dispose();
      }
    });
  }

  const player = makePlayerCar(playerColorHex);

  // Subtle high-speed air streaks rushing past the car
  const streakCount = 46;
  const streakPositions = new Float32Array(streakCount * 6);
  const streakSpeeds = new Float32Array(streakCount);
  for (let i = 0; i < streakCount; i++) {
    const x = (Math.random() - 0.5) * 20;
    const y = 0.6 + Math.random() * 5.2;
    const z = -Math.random() * 90 + 10;
    const len = 2.2 + Math.random() * 2.8;
    streakSpeeds[i] = 1.1 + Math.random() * 0.7;
    const idx = i * 6;
    streakPositions[idx] = x;
    streakPositions[idx + 1] = y;
    streakPositions[idx + 2] = z;
    streakPositions[idx + 3] = x;
    streakPositions[idx + 4] = y;
    streakPositions[idx + 5] = z + len;
  }
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3));
  const streakMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const speedStreaks = new THREE.LineSegments(streakGeo, streakMat);
  scene.add(speedStreaks);

  // Crash spark particles
  const SPARK_COUNT = 28;
  const sparkGeo = new THREE.BufferGeometry();
  const sparkPos = new Float32Array(SPARK_COUNT * 3);
  const sparkVel = Array.from({ length: SPARK_COUNT }, () => new THREE.Vector3());
  let sparkLife = 0;
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: 0xffb347,
    size: 0.36,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  scene.add(sparks);

  function triggerCrashSparks(x, z) {
    sparkLife = 1.0;
    for (let i = 0; i < SPARK_COUNT; i++) {
      sparkPos[i * 3] = x + (Math.random() - 0.5) * 1.1;
      sparkPos[i * 3 + 1] = 0.7 + Math.random() * 0.5;
      sparkPos[i * 3 + 2] = z - 0.6 + (Math.random() - 0.5) * 1.2;
      sparkVel[i].set(
        (Math.random() - 0.5) * 10,
        3.5 + Math.random() * 6,
        (Math.random() - 0.2) * 8
      );
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkMat.opacity = 1;
  }

  // Theme & paint switching
  function applyTheme(themeName) {
    const t = THEMES[themeName] || THEMES.sunset;
    currentTheme = themeName in THEMES ? themeName : 'sunset';
    writeStorage(STORAGE.theme, currentTheme);

    scene.background.setHex(t.fogColor);
    scene.fog.color.setHex(t.fogColor);
    scene.fog.near = t.fogNear;
    scene.fog.far = t.fogFar;

    skyUniforms.uTopColor.value.setHex(t.skyTop);
    skyUniforms.uMidColor.value.setHex(t.skyMid);
    skyUniforms.uHorizonColor.value.setHex(t.skyHorizon);
    skyUniforms.uSunColor.value.setHex(t.sunColor);
    skyUniforms.uSunGlow.value.setHex(t.sunGlow);
    skyUniforms.uSunDir.value.copy(t.sunDir);

    hemiLight.color.setHex(t.hemiSky);
    hemiLight.groundColor.setHex(t.hemiGround);
    hemiLight.intensity = t.hemiIntensity;

    keyLight.color.setHex(t.keyColor);
    keyLight.intensity = t.keyIntensity;

    rimLight.color.setHex(t.rimColor);
    rimLight.intensity = t.rimIntensity;

    mountainMat.color.setHex(t.mountainColor);
    lampBulbMat.emissiveIntensity = t.lampGlow;
    headlightBeamMat.opacity = t.headlightAlpha;
    starMat.opacity = currentTheme === 'night' ? 0.85 : 0;
    renderer.toneMappingExposure = t.exposure;

    const oldGrass = grassTexture;
    grassTexture = createGrassTexture(t.grassBase, t.grassStripe);
    grassMat.map = grassTexture;
    grassMat.needsUpdate = true;
    oldGrass.dispose();

    buildEnvironmentMap(t);

    for (const btn of themeButtons) {
      const active = btn.dataset.theme === currentTheme;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function applyPaint(hex) {
    playerColorHex = hex;
    writeStorage(STORAGE.paint, hex);
    player.userData.paintMat.color.set(hex);
    for (const btn of paintButtons) {
      const active = btn.dataset.color.toLowerCase() === hex.toLowerCase();
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  // Synthesized Web Audio API engine & effects (zero external audio files)
  let audio = null;
  let master = null;
  let engine = null;
  let engineGain = null;

  function initAudio() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (audio) {
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      return;
    }
    try {
      audio = new AudioCtx();
      master = audio.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(audio.destination);

      engine = audio.createOscillator();
      engine.type = 'sawtooth';
      engine.frequency.value = 55;

      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 380;

      engineGain = audio.createGain();
      engineGain.gain.value = 0;

      engine.connect(filter).connect(engineGain).connect(master);
      engine.start();
    } catch {
      audio = null;
    }
  }

  function setEngineAudio(active, currentSpeed) {
    if (!audio || !engine || !engineGain) return;
    const t = audio.currentTime;
    if (!active || muted) {
      engineGain.gain.setTargetAtTime(0, t, 0.06);
      return;
    }
    const kmhRatio = (currentSpeed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED);
    const gear = Math.min(6, Math.floor(kmhRatio * 5.99) + 1);
    const gearBase = (kmhRatio * 6) - (gear - 1);
    const freq = 48 + gear * 12 + gearBase * 34 + currentSpeed * 0.9;
    engine.frequency.setTargetAtTime(freq, t, 0.05);
    engineGain.gain.setTargetAtTime(0.085, t, 0.08);
  }

  function tone(freq, endFreq, secs, type, peak = 0.25) {
    if (!audio || !master || muted) return;
    try {
      const o = audio.createOscillator();
      const g = audio.createGain();
      const t = audio.currentTime;
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + secs);
      g.gain.setValueAtTime(peak, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + secs);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + secs + 0.02);
    } catch {
      // Ignore audio timing edge cases
    }
  }

  function crashNoise() {
    if (!audio || !master || muted) return;
    try {
      const dur = 0.45;
      const sampleRate = audio.sampleRate;
      const length = Math.floor(sampleRate * dur);
      const buffer = audio.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 1.8);
      }
      const src = audio.createBufferSource();
      src.buffer = buffer;
      const filter = audio.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 650;
      const g = audio.createGain();
      g.gain.value = 0.34;
      src.connect(filter).connect(g).connect(master);
      src.start();
    } catch {
      // Ignore audio errors
    }
  }

  function updateMuteUI() {
    muteIconOn.hidden = muted;
    muteIconOff.hidden = !muted;
    muteLabel.textContent = muted ? 'Muted' : 'Sound';
    btnMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btnHomeMute.textContent = muted ? 'Sound Off' : 'Sound On';
    btnHomeMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    if (master && audio) {
      master.gain.setTargetAtTime(muted ? 0 : 1, audio.currentTime, 0.03);
    }
  }

  function toggleMute() {
    muted = !muted;
    writeStorage(STORAGE.muted, muted ? '1' : '0');
    updateMuteUI();
    if (!muted) {
      initAudio();
      tone(520, 680, 0.07, 'sine', 0.14);
    }
  }

  // UI sync helpers
  function syncHud(force = false) {
    const intScore = Math.floor(score);
    const intBest = Math.max(best, intScore);
    const kmh = Math.round(speed * 3);
    const ratio = Math.max(0, Math.min(1, (speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)));
    const gear = Math.min(6, Math.floor(ratio * 5.99) + 1);

    if (force || intScore !== lastHudScore) {
      hudScore.textContent = intScore.toLocaleString();
      lastHudScore = intScore;
    }
    if (force || intBest !== lastHudBest) {
      hudBest.textContent = intBest.toLocaleString();
      homeBest.textContent = intBest.toLocaleString();
      lastHudBest = intBest;
    }
    if (force || overtakes !== lastHudOvertakes) {
      hudOvertakes.textContent = String(overtakes);
      lastHudOvertakes = overtakes;
    }
    if (force || kmh !== lastHudKmh) {
      speedValue.textContent = String(kmh);
      const fillRatio = 0.28 + ratio * 0.72;
      speedArc.setAttribute('stroke-dashoffset', String(SPEED_ARC_LENGTH * (1 - fillRatio)));
      speedArc.classList.toggle('redline', ratio > 0.82);
      lastHudKmh = kmh;
    }
    if (force || gear !== lastHudGear) {
      speedGear.textContent = String(gear);
      lastHudGear = gear;
    }
  }

  function showScreen(targetState) {
    hudEl.hidden = targetState === STATE.HOME;
    screenHome.hidden = targetState !== STATE.HOME;
    screenPause.hidden = targetState !== STATE.PAUSED;
    screenGameOver.hidden = targetState !== STATE.GAMEOVER;
  }

  // Traffic spawning with fair lane availability
  function spawnTrafficCar() {
    const occupiedNear = new Set();
    for (const c of traffic) {
      if (c.position.z < -86) {
        const idx = LANES.reduce((bestIdx, lx, i) =>
          Math.abs(c.position.x - lx) < Math.abs(c.position.x - LANES[bestIdx]) ? i : bestIdx,
        0);
        occupiedNear.add(idx);
      }
    }

    const candidates = [0, 1, 2].filter((i) => !occupiedNear.has(i));
    if (candidates.length === 0) return;
    // Always keep at least one lane open near spawn line
    if (occupiedNear.size >= 2) {
      return;
    }

    const laneIdx = candidates[Math.floor(Math.random() * candidates.length)];
    const r = Math.random();
    const kind = r < 0.56 ? 'sedan' : r < 0.84 ? 'suv' : 'van';
    const car = makeTrafficCar(kind);
    car.position.set(LANES[laneIdx], 0, -128);
    traffic.push(car);
  }

  function clearTraffic() {
    for (const c of traffic) disposeTrafficCar(c);
    traffic = [];
  }

  // State transitions
  const clock = new THREE.Clock();

  function startGame() {
    initAudio();
    tone(440, 660, 0.12, 'triangle', 0.18);
    clearTraffic();
    speed = MIN_SPEED;
    score = 0;
    topSpeed = Math.round(speed * 3);
    overtakes = 0;
    spawnTimer = 0.85;
    steerVisual = 0;
    cameraShake = 0;
    flashTimer = 0;
    sparkLife = 0;
    sparkMat.opacity = 0;
    crashFlash.classList.remove('active');

    player.position.set(0, 0, 0);
    player.rotation.set(0, 0, 0);
    clearAllInputs();

    state = STATE.PLAYING;
    showScreen(state);
    syncHud(true);
    clock.getDelta();
  }

  function setPaused() {
    if (state !== STATE.PLAYING) return;
    state = STATE.PAUSED;
    clearAllInputs();
    setEngineAudio(false, speed);

    pauseScore.textContent = Math.floor(score).toLocaleString();
    pauseBest.textContent = Math.max(best, Math.floor(score)).toLocaleString();
    pauseSpeed.textContent = `${Math.round(speed * 3)} km/h`;
    pauseOvertakes.textContent = String(overtakes);

    showScreen(state);
  }

  function resumeGame() {
    if (state !== STATE.PAUSED) return;
    initAudio();
    tone(500, 620, 0.08, 'sine', 0.14);
    clearAllInputs();
    state = STATE.PLAYING;
    showScreen(state);
    clock.getDelta();
  }

  function goHome() {
    clearTraffic();
    clearAllInputs();
    setEngineAudio(false, speed);
    crashFlash.classList.remove('active');
    sparkLife = 0;
    sparkMat.opacity = 0;
    speed = MIN_SPEED;
    player.position.set(0, 0, 0);
    player.rotation.set(0, 0, 0);
    state = STATE.HOME;
    showScreen(state);
    homeBest.textContent = best.toLocaleString();
    clock.getDelta();
  }

  function crashGame() {
    state = STATE.GAMEOVER;
    clearAllInputs();
    setEngineAudio(false, 0);
    tone(190, 32, 0.72, 'square', 0.24);
    crashNoise();

    cameraShake = 0.75;
    flashTimer = 0.35;
    crashFlash.classList.add('active');
    triggerCrashSparks(player.position.x, player.position.z);

    const finalScore = Math.floor(score);
    const isNewBest = finalScore > best;
    if (isNewBest) {
      best = finalScore;
      writeStorage(STORAGE.best, String(best));
    }

    gameOverKicker.textContent = isNewBest ? 'New High Score' : 'Run Finished';
    gameOverKicker.classList.toggle('highlight', isNewBest);
    gameOverScore.textContent = finalScore.toLocaleString();
    gameOverBest.textContent = best.toLocaleString();
    gameOverTopSpeed.textContent = `${topSpeed} km/h`;
    gameOverOvertakes.textContent = String(overtakes);

    showScreen(state);
    syncHud(true);
  }

  // Event listeners
  btnStart.addEventListener('click', startGame);
  btnPause.addEventListener('click', () => {
    if (state === STATE.PLAYING) setPaused();
    else if (state === STATE.PAUSED) resumeGame();
  });
  btnRestartHud.addEventListener('click', startGame);
  btnResume.addEventListener('click', resumeGame);
  btnPauseRestart.addEventListener('click', startGame);
  btnPauseHome.addEventListener('click', goHome);
  btnGameOverRestart.addEventListener('click', startGame);
  btnGameOverHome.addEventListener('click', goHome);
  btnMute.addEventListener('click', toggleMute);
  btnHomeMute.addEventListener('click', toggleMute);

  for (const btn of themeButtons) {
    btn.addEventListener('click', () => applyTheme(btn.dataset.theme));
  }
  for (const btn of paintButtons) {
    btn.addEventListener('click', () => applyPaint(btn.dataset.color));
  }

  // Keyboard controls
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    const focusedTag = document.activeElement ? document.activeElement.tagName : '';
    const onButton = focusedTag === 'BUTTON';

    if (k === 'arrowleft' || k === 'a') {
      keys.left = true;
      if (state === STATE.PLAYING) e.preventDefault();
    } else if (k === 'arrowright' || k === 'd') {
      keys.right = true;
      if (state === STATE.PLAYING) e.preventDefault();
    } else if (k === 'm') {
      toggleMute();
    } else if (k === 'p' || k === 'escape') {
      if (state === STATE.PLAYING) {
        e.preventDefault();
        setPaused();
      } else if (state === STATE.PAUSED) {
        e.preventDefault();
        resumeGame();
      }
    } else if (k === 'r') {
      if (state === STATE.PLAYING || state === STATE.PAUSED || state === STATE.GAMEOVER) {
        e.preventDefault();
        startGame();
      }
    } else if ((k === 'enter' || k === ' ') && !onButton) {
      if (state === STATE.HOME) {
        e.preventDefault();
        startGame();
      } else if (state === STATE.PAUSED) {
        e.preventDefault();
        resumeGame();
      } else if (state === STATE.GAMEOVER) {
        e.preventDefault();
        startGame();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') keys.left = false;
    else if (k === 'arrowright' || k === 'd') keys.right = false;
  });

  window.addEventListener('blur', clearAllInputs);

  // Mobile touch button controls (multi-touch safe)
  function bindSteerButton(btn, pointerSet) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      pointerSet.add(e.pointerId);
      btn.classList.add('pressed');
      if (btn.setPointerCapture) {
        try { btn.setPointerCapture(e.pointerId); } catch {}
      }
    });
    const release = (e) => {
      pointerSet.delete(e.pointerId);
      if (pointerSet.size === 0) btn.classList.remove('pressed');
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
  }
  bindSteerButton(touchLeft, leftPointerIds);
  bindSteerButton(touchRight, rightPointerIds);

  // Keep full-side canvas touch steering from original game
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (state !== STATE.PLAYING) return;
    const dir = e.clientX < window.innerWidth / 2 ? -1 : 1;
    canvasPointers.set(e.pointerId, dir);
  });
  window.addEventListener('pointerup', (e) => {
    canvasPointers.delete(e.pointerId);
  });
  window.addEventListener('pointercancel', (e) => {
    canvasPointers.delete(e.pointerId);
  });

  // Pause automatically if user switches browser tabs while racing
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === STATE.PLAYING) {
      setPaused();
    }
  });

  // Apply initial theme, paint, audio UI, and high score
  applyTheme(currentTheme);
  applyPaint(playerColorHex);
  updateMuteUI();
  homeBest.textContent = best.toLocaleString();
  showScreen(STATE.HOME);

  // Scroll scenery & textures seamlessly
  function scrollWorld(dist) {
    roadScroll += dist;
    roadTexture.offset.y = roadScroll * 0.0785;
    grassTexture.offset.y = roadScroll * 0.1;

    for (const s of scenery) {
      s.position.z += dist;
      if (s.position.z > 18) s.position.z -= SCENERY_SPAN;
    }

    // Wind streak lines
    const pos = streakGeo.attributes.position.array;
    for (let i = 0; i < streakCount; i++) {
      const idx = i * 6;
      const step = dist * streakSpeeds[i] * 1.45;
      pos[idx + 2] += step;
      pos[idx + 5] += step;
      if (pos[idx + 2] > 14) {
        const x = (Math.random() - 0.5) * 20;
        const y = 0.6 + Math.random() * 5.2;
        const z = -90 - Math.random() * 20;
        const len = 2.2 + Math.random() * 2.8;
        pos[idx] = x;
        pos[idx + 1] = y;
        pos[idx + 2] = z;
        pos[idx + 3] = x;
        pos[idx + 4] = y;
        pos[idx + 5] = z + len;
      }
    }
    streakGeo.attributes.position.needsUpdate = true;
  }

  function spinWheels(wheels, angleDelta) {
    for (const w of wheels) w.rotation.x -= angleDelta;
  }

  // Main update & render loop
  function update(dt) {
    // Update crash flash & spark particles regardless of state
    if (flashTimer > 0) {
      flashTimer = Math.max(0, flashTimer - dt);
      if (flashTimer === 0) crashFlash.classList.remove('active');
    }

    if (sparkLife > 0) {
      sparkLife = Math.max(0, sparkLife - dt * 1.45);
      for (let i = 0; i < SPARK_COUNT; i++) {
        sparkVel[i].y -= 16 * dt;
        sparkPos[i * 3] += sparkVel[i].x * dt;
        sparkPos[i * 3 + 1] = Math.max(0.05, sparkPos[i * 3 + 1] + sparkVel[i].y * dt);
        sparkPos[i * 3 + 2] += sparkVel[i].z * dt;
      }
      sparkGeo.attributes.position.needsUpdate = true;
      sparkMat.opacity = sparkLife;
    }

    if (state === STATE.HOME) {
      cruiseTime += dt;
      const cruiseSpeed = 16;
      scrollWorld(cruiseSpeed * dt);
      spinWheels(player.userData.wheels, cruiseSpeed * dt * 1.6);

      // Gentle scenic weaving behind the home overlay
      const targetX = Math.sin(cruiseTime * 0.55) * 1.45;
      const dx = targetX - player.position.x;
      player.position.x = targetX;
      player.rotation.y = -dx * 2.2;
      player.rotation.z = dx * 0.9;

      // Framing places the car on the right third of desktop viewports
      const desktopOffset = window.innerWidth >= 820 ? -2.2 : 0;
      const targetCamX = desktopOffset + Math.sin(cruiseTime * 0.35) * 0.65;
      camera.position.x = damp(camera.position.x, targetCamX, 3, dt);
      camera.position.y = damp(camera.position.y, 2.95, 3, dt);
      camera.position.z = damp(camera.position.z, 7.6, 3, dt);
      camera.fov = damp(camera.fov, 58, 3, dt);
      camera.updateProjectionMatrix();
      camera.lookAt(desktopOffset * 0.45, 0.9, -12);

      streakMat.opacity = 0.08;
      return;
    }

    if (state === STATE.PAUSED) {
      return;
    }

    if (state === STATE.GAMEOVER) {
      // Gentle settle after impact shake
      if (cameraShake > 0) {
        cameraShake = Math.max(0, cameraShake - dt * 2.2);
      }
      player.rotation.y = damp(player.rotation.y, 0.24, 5, dt);
      player.rotation.z = damp(player.rotation.z, 0.06, 5, dt);
      const sx = (Math.random() - 0.5) * cameraShake * 0.7;
      const sy = (Math.random() - 0.5) * cameraShake * 0.45;
      camera.position.x = damp(camera.position.x, player.position.x * 0.6 + sx, 4, dt);
      camera.position.y = damp(camera.position.y, 4.9 + sy, 4, dt);
      camera.position.z = damp(camera.position.z, 10.6, 4, dt);
      camera.lookAt(player.position.x * 0.4, 0.8, -6);
      streakMat.opacity = damp(streakMat.opacity, 0, 6, dt);
      return;
    }

    // ACTIVE PLAYING LOOP (preserves original speed, score, lane, and overtake mechanics)
    speed = Math.min(speed + dt * 0.8, MAX_SPEED);
    score += speed * dt;
    const kmh = Math.round(speed * 3);
    if (kmh > topSpeed) topSpeed = kmh;

    const steer = getSteerInput();
    player.position.x = Math.max(-PLAYER_CLAMP_X, Math.min(PLAYER_CLAMP_X, player.position.x + steer * 9 * dt));
    steerVisual = damp(steerVisual, steer, 12, dt);
    player.rotation.y = -steerVisual * 0.14;
    player.rotation.z = -steerVisual * 0.055;

    scrollWorld(speed * dt);
    spinWheels(player.userData.wheels, speed * dt * 1.9);

    // Speed-responsive camera choreography (smooth follow, FOV widening, subtle banking)
    const speedRatio = (speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED);
    const targetFov = 62 + speedRatio * 12;
    camera.fov = damp(camera.fov, targetFov, 4, dt);
    camera.updateProjectionMatrix();

    camera.position.x = damp(camera.position.x, player.position.x * 0.56, 7.5, dt);
    camera.position.y = damp(camera.position.y, 4.35 - speedRatio * 0.3, 5, dt);
    camera.position.z = damp(camera.position.z, 8.7 + speedRatio * 0.65, 5, dt);
    camera.lookAt(player.position.x * 0.32, 0.95, -14);
    camera.rotation.z += -steerVisual * 0.018;

    streakMat.opacity = Math.max(0, (speedRatio - 0.12) * 0.34);

    // Traffic spawning & movement
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTrafficCar();
      spawnTimer = 22 / speed;
    }

    for (let i = traffic.length - 1; i >= 0; i--) {
      const c = traffic[i];
      const before = c.position.z;
      c.position.z += speed * 0.8 * dt;
      spinWheels(c.userData.wheels, speed * 0.45 * dt);

      if (before < 3 && c.position.z >= 3) {
        overtakes += 1;
        tone(620, 940, 0.11, 'sine', 0.22);
      }

      if (
        Math.abs(c.position.x - player.position.x) < c.userData.halfW &&
        Math.abs(c.position.z - player.position.z) < c.userData.halfL
      ) {
        crashGame();
        return;
      }

      if (c.position.z > 18) {
        disposeTrafficCar(c);
        traffic.splice(i, 1);
      }
    }

    setEngineAudio(true, speed);
    syncHud(false);
  }

  // Pace software WebGL loops with afterDraw so the UI thread stays responsive
  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const s = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (s === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      if (gl && gl.finish) gl.finish();
      frameId = window.setTimeout(cb, 80);
    }
  }

  function loop() {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!contextLost) {
      update(dt);
      renderer.render(scene, camera);
    }
    if (isSoftwareGl) {
      afterDraw(loop);
    } else {
      frameId = window.requestAnimationFrame(loop);
    }
  }

  clock.start();
  loop();

  window.addEventListener('beforeunload', () => {
    window.cancelAnimationFrame(frameId);
    window.clearTimeout(frameId);
  });
})();
