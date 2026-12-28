import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ArrowRight } from 'lucide-react';
import {
  AU_PLATE_01_METAL,
  AU_PLATE_02_POUR,
  AU_PLATE_03_CAST,
  AU_PLATE_04_WEIGH,
  AU_PLATE_05_SANCTUM,
} from '../../data/seed-catalog-preview.ts';
import brassAartiBellImg from '../../assets/images/object_brass_aarti_bell_1796442733916.jpg';
import brassUrliBowlImg from '../../assets/images/object_brass_urli_bowl_1796442736542.jpg';
import copperYantraImg from '../../assets/images/object_copper_yantra_amulet_1796360254045.jpg';
import pujaThaliImg from '../../assets/images/object_puja_thali_ensemble_1796360254493.jpg';
import rudrakshaMalaImg from '../../assets/images/object_rudraksha_japa_mala_1796360253681.jpg';
import sandhyaDiyaImg from '../../assets/images/object_sandhya_brass_diya_1796360253927.jpg';
import {
  CIRCLE_RADIUS_KNOTS,
  REEL_TO_STAGE_KNOTS,
  clamp,
  drawBrassBlob,
  drawGlossyBrassRibbon,
  eio,
  eout,
  knot,
  lerp,
  seg,
  smooth,
} from '../../lib/spiral-choreography.ts';

export interface SpiralEdition {
  id: string;
  name: string;
  line1: string;
  line2: string;
  notes: string;
  weight: string;
  priceLabel: string;
  path: string;
  image: string;
  frameColor: string;
  cardColor: string;
  labelColor: string;
  inkColor: string;
  labelInkColor: string;
}

const EDITIONS: SpiralEdition[] = [
  {
    id: 'sandhya-diya',
    name: 'Sandhya Diya',
    line1: 'Sandhya Diya',
    line2: 'Cast Brass · 340 g',
    notes: 'Cast Brass / 340 g',
    weight: '340 g',
    priceLabel: '₹1,290',
    path: '/product/cast-solid-brass-sandhya-diya',
    image: sandhyaDiyaImg,
    frameColor: '#8C6226',
    cardColor: '#5B3F28',
    labelColor: '#CFA454',
    inkColor: '#F4ECE1',
    labelInkColor: '#241A13',
  },
  {
    id: 'rudraksha-mala',
    name: 'Rudraksha Mala',
    line1: 'Rudraksha Mala',
    line2: '108 Beads · 52 g',
    notes: '108 Beads / 52 g',
    weight: '52 g',
    priceLabel: '₹1,650',
    path: '/product/hand-knotted-panchmukhi-rudraksha-mala',
    image: rudrakshaMalaImg,
    frameColor: '#6B4A35',
    cardColor: '#4A3427',
    labelColor: '#A8613A',
    inkColor: '#F2E4D2',
    labelInkColor: '#F6EADB',
  },
  {
    id: 'puja-thali',
    name: 'Puja Thali Set',
    line1: 'Puja Thali Set',
    line2: '6 Pieces · 1,180 g',
    notes: '6 Pieces / 1,180 g',
    weight: '1,180 g',
    priceLabel: '₹3,890',
    path: '/product/hammered-brass-puja-thali-set',
    image: pujaThaliImg,
    frameColor: '#7D6A46',
    cardColor: '#EDE3D3',
    labelColor: '#5C543A',
    inkColor: '#241A13',
    labelInkColor: '#EFE7DA',
  },
  {
    id: 'copper-yantra',
    name: 'Copper Yantra',
    line1: 'Copper Yantra',
    line2: 'Pure Copper · 24 g',
    notes: 'Pure Copper / 24 g',
    weight: '24 g',
    priceLabel: '₹1,150',
    path: '/product/engraved-copper-brass-sacred-pendant',
    image: copperYantraImg,
    frameColor: '#9A5A35',
    cardColor: '#DFCBB8',
    labelColor: '#8C4D2B',
    inkColor: '#241A13',
    labelInkColor: '#F4EAE0',
  },
  {
    id: 'temple-ghanti',
    name: 'Temple Ghanti',
    line1: 'Temple Ghanti',
    line2: 'Bell Metal · 420 g',
    notes: 'Bell Metal / 420 g',
    weight: '420 g',
    priceLabel: '₹1,890',
    path: '/shop?category=brass-diya',
    image: brassAartiBellImg,
    frameColor: '#7E5A30',
    cardColor: '#C5A57F',
    labelColor: '#4F3424',
    inkColor: '#241A13',
    labelInkColor: '#F2E4D2',
  },
  {
    id: 'brass-urli',
    name: 'Brass Urli Bowl',
    line1: 'Brass Urli',
    line2: 'Hand-Beaten · 960 g',
    notes: 'Hand-Beaten / 960 g',
    weight: '960 g',
    priceLabel: '₹3,490',
    path: '/shop?category=puja-thali-set',
    image: brassUrliBowlImg,
    frameColor: '#A98242',
    cardColor: '#E6D6C1',
    labelColor: '#7A5428',
    inkColor: '#241A13',
    labelInkColor: '#F5ECE0',
  },
];

const CRAFT_PLATES = [
  AU_PLATE_01_METAL,
  AU_PLATE_02_POUR,
  AU_PLATE_03_CAST,
  AU_PLATE_04_WEIGH,
  AU_PLATE_05_SANCTUM,
];

interface SpokeSpec {
  text: string;
  a: number;
  rf: number;
  rn: number;
  dn: number;
  w: number;
}

const SPOKE_BARS: SpokeSpec[] = [
  { text: 'SAND-CAST BRASS', a: 17.7, rf: 113, rn: 226, dn: -400, w: 42 },
  { text: 'UNLACQUERED', a: 4.0, rf: 239, rn: 370, dn: -350, w: 36 },
  { text: 'MORADABAD', a: -170.4, rf: 198, rn: 351, dn: -380, w: 40 },
  { text: 'BENCH WEIGHED', a: -27.0, rf: 171, rn: 346, dn: -360, w: 40 },
  { text: '', a: 154, rf: 199, rn: 370, dn: -250, w: 9 },
  { text: '', a: -10, rf: 60, rn: 120, dn: -250, w: 8 },
  { text: '', a: 75, rf: 70, rn: 150, dn: -250, w: 7 },
];

const ACTIVE_START_INDEX = 2; // Puja Thali Set active at landing

function buildSpokeTexture(spec: SpokeSpec): THREE.CanvasTexture {
  const len = Math.hypot(spec.rn - spec.rf, spec.dn);
  const W = 2048;
  const H = Math.max(24, Math.round((W * spec.w) / Math.max(1, len)));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, 'rgba(50,34,22,0)');
  grad.addColorStop(0.03, 'rgba(50,34,22,0.96)');
  grad.addColorStop(0.97, 'rgba(42,28,18,0.96)');
  grad.addColorStop(1, 'rgba(42,28,18,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle brass top sheen
  ctx.fillStyle = 'rgba(235, 200, 130, 0.22)';
  ctx.fillRect(0, 0, W, Math.max(2, Math.round(0.06 * H)));

  if (spec.text) {
    const fontSize = Math.round(0.72 * H);
    ctx.font = `400 ${fontSize}px Anton, "DM Sans", sans-serif`;
    ctx.fillStyle = '#F2E6D6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const measured = ctx.measureText(spec.text).width;
    const maxTextW = W * 0.88;
    const sx = measured > maxTextW ? maxTextW / measured : 1;
    ctx.save();
    ctx.translate(W / 2, H * 0.54);
    ctx.scale(sx, 1);
    ctx.fillText(spec.text, 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function buildEditionCardTexture(ed: SpiralEdition, img?: HTMLImageElement): THREE.CanvasTexture {
  const W = 512;
  const H = 680;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // Rich card body
  ctx.fillStyle = ed.cardColor;
  ctx.fillRect(0, 0, W, H);

  // Subtle brass inner rule frame
  ctx.strokeStyle = 'rgba(207, 164, 84, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, W - 32, H - 32);

  // Editorial brand wordmark at top (mirroring Oat & Ember bag label layout)
  ctx.fillStyle = ed.inkColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 44px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('CHINTAMANI', W / 2, 72);

  // Product photography plate window (edge-to-edge cover crop)
  const px = 38;
  const py = 114;
  const pw = W - 76;
  const ph = 336;
  ctx.save();
  drawRoundedRect(ctx, px, py, pw, ph, 10);
  ctx.clip();
  ctx.fillStyle = '#EAE0D3';
  ctx.fillRect(px, py, pw, ph);
  if (img && img.naturalWidth > 0) {
    const targetRatio = pw / ph;
    const imgRatio = img.naturalWidth / img.naturalHeight;
    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;
    if (imgRatio > targetRatio) {
      sw = img.naturalHeight * targetRatio;
      sx = (img.naturalWidth - sw) / 2;
    } else {
      sh = img.naturalWidth / targetRatio;
      sy = (img.naturalHeight - sh) / 2;
    }
    ctx.drawImage(img, sx, sy, sw, sh, px, py, pw, ph);
  }
  ctx.restore();

  // Rounded tactile label box at bottom (exact Oat & Ember card structure)
  const bx = 42;
  const by = 478;
  const bw = W - 84;
  const bh = 158;
  ctx.fillStyle = ed.labelColor;
  drawRoundedRect(ctx, bx, by, bw, bh, 12);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.fillStyle = ed.labelInkColor;
  ctx.font = '600 32px "DM Sans", sans-serif';
  ctx.fillText(ed.line1, bx + 28, by + 58);
  ctx.font = '500 24px "DM Sans", sans-serif';
  ctx.globalAlpha = 0.88;
  ctx.fillText(`${ed.line2} · ${ed.priceLabel}`, bx + 28, by + 108);
  ctx.globalAlpha = 1;

  // Minimalist stroked circle hallmark motif at right of label box
  const mx = bx + bw - 54;
  const my = by + bh / 2;
  ctx.strokeStyle = ed.labelInkColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(mx, my, 24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(mx, my, 11, 0.4, 1.7 * Math.PI);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export interface ChintamaniSpiralShowcaseProps {
  entranceStarted: boolean;
  onNavigate: (path: string) => void;
  /** Live nav opacity callback so nav fades gently during the vortex swirl and warms back on landing */
  onNavOpacityChange?: (opacity: number) => void;
}

export function ChintamaniSpiralShowcase({
  entranceStarted,
  onNavigate,
  onNavOpacityChange,
}: ChintamaniSpiralShowcaseProps) {
  const filmSectionRef = useRef<HTMLElement | null>(null);
  const filmStageRef = useRef<HTMLDivElement | null>(null);
  const filmVisualRef = useRef<HTMLDivElement | null>(null);
  const streamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ribCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ringWrapRef = useRef<HTMLElement | null>(null);
  const ringStageRef = useRef<HTMLDivElement | null>(null);
  const ringCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const headLine1Ref = useRef<HTMLSpanElement | null>(null);
  const headLine2Ref = useRef<HTMLSpanElement | null>(null);
  const headSpecRef = useRef<HTMLParagraphElement | null>(null);

  const [activeIndex, setActiveIndex] = useState(ACTIVE_START_INDEX);
  const [labelOpacity, setLabelOpacity] = useState(0);
  const [ctaLineOpacity, setCtaLineOpacity] = useState(0);
  const [ctaFill, setCtaFill] = useState(0);
  const [warmFactor, setWarmFactor] = useState(0);
  const [headlineOpacity, setHeadlineOpacity] = useState(1);
  const [outlineOpacity, setOutlineOpacity] = useState(0);
  const [outlineScale, setOutlineScale] = useState(1);
  const [activePlateIdx, setActivePlateIdx] = useState(0);
  const [plateCrossScale, setPlateCrossScale] = useState(1);
  const [videoAvailable, setVideoAvailable] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [isSmall, setIsSmall] = useState(false);
  const [frameVars, setFrameVars] = useState({ r: 1, ox: 0, oy: 0, vw: 1440, vh: 728 });

  const switchFnRef = useRef<(delta: number) => void>(() => {});
  const jumpToIndexRef = useRef<(idx: number) => void>(() => {});
  const onNavOpacityRef = useRef(onNavOpacityChange);
  onNavOpacityRef.current = onNavOpacityChange;

  const prevEdition = EDITIONS[(activeIndex - 1 + EDITIONS.length) % EDITIONS.length];
  const currentEdition = EDITIONS[activeIndex];
  const nextEdition = EDITIONS[(activeIndex + 1) % EDITIONS.length];

  // Probe optional MP4 scroll film without noisy 404 console errors
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let active = true;
    fetch('/media/chintamani-craft-scroll.mp4', { method: 'HEAD' })
      .then((res) => {
        if (!active) return;
        const type = res.headers.get('content-type') ?? '';
        if (res.ok && (type.includes('video') || type.includes('octet-stream'))) {
          setVideoAvailable(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Entrance Web Animations on headline lines once splash hands off
  useEffect(() => {
    if (!entranceStarted) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const anims: Animation[] = [];
    const items: Array<[HTMLElement | null, number]> = [
      [headLine1Ref.current, 220],
      [headLine2Ref.current, 340],
      [headSpecRef.current, 460],
    ];
    for (const [el, delay] of items) {
      if (!el || typeof el.animate !== 'function') continue;
      anims.push(
        el.animate(
          [
            { opacity: 0, transform: 'translateY(18px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          {
            duration: 1000,
            delay,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
            fill: 'backwards',
          },
        ),
      );
    }
    return () => anims.forEach((a) => a.cancel());
  }, [entranceStarted]);

  // Unified Three.js engine: 3D Spoke Tags (#ribCanvas) + 3D Ring Carousel (#ringCanvas) + Glowing Orbit Line + Circle Reveal
  useEffect(() => {
    const ribCanvas = ribCanvasRef.current;
    const ringCanvas = ringCanvasRef.current;
    const streamCanvas = streamCanvasRef.current;
    if (!ribCanvas || !ringCanvas || !streamCanvas) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ------------------------------------------------------------------
    // 1. Three.js Spoke Tags Scene (#ribCanvas)
    // ------------------------------------------------------------------
    const ribRenderer = new THREE.WebGLRenderer({
      canvas: ribCanvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    ribRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    ribRenderer.outputColorSpace = THREE.SRGBColorSpace;
    const ribScene = new THREE.Scene();
    const ribCamera = new THREE.PerspectiveCamera(34, 16 / 9, 1, 20000);
    ribCamera.position.set(0, 0, 0);
    ribCamera.lookAt(0, 0, -1);

    const spokeMeshes: Array<{
      spec: SpokeSpec;
      mesh: THREE.Mesh;
      geo: THREE.BufferGeometry;
      tex: THREE.CanvasTexture;
    }> = [];

    let ribMounted = true;
    const buildSpokes = () => {
      if (!ribMounted || spokeMeshes.length > 0) return;
      for (const spec of SPOKE_BARS) {
        const tex = buildSpokeTexture(spec);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
        geo.setAttribute(
          'uv',
          new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 1, 1, 0]), 2),
        );
        geo.setIndex([0, 1, 2, 1, 3, 2]);
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        ribScene.add(mesh);
        spokeMeshes.push({ spec, mesh, geo, tex });
      }
    };

    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts
        .load('400 40px Anton')
        .catch(() => {})
        .finally(buildSpokes);
    } else {
      buildSpokes();
    }

    // ------------------------------------------------------------------
    // 2. Three.js 3D Ring Carousel Scene (#ringCanvas)
    // ------------------------------------------------------------------
    const ringRenderer = new THREE.WebGLRenderer({
      canvas: ringCanvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    ringRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    ringRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    ringRenderer.toneMappingExposure = 1;
    ringRenderer.outputColorSpace = THREE.SRGBColorSpace;

    const ringScene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(ringRenderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    ringScene.environment = envTex;
    ringScene.environmentIntensity = 0.9;

    const keyLight = new THREE.DirectionalLight('#fff3e4', 1.6);
    keyLight.position.set(-300, 600, 700);
    ringScene.add(keyLight);

    const ringCamera = new THREE.PerspectiveCamera(24, 16 / 9, 10, 10000);
    const carouselGroup = new THREE.Group();
    ringScene.add(carouselGroup);

    // Build 6 architectural brass-framed Chintamani edition plaques
    const cardW = 356;
    const cardH = 472;
    const cardD = 26;
    const editionNodes: Array<{
      group: THREE.Group;
      faceMat: THREE.MeshStandardMaterial;
      frameMat: THREE.MeshStandardMaterial;
      faceTex: THREE.CanvasTexture;
    }> = [];

    const loadedImgs: HTMLImageElement[] = [];
    for (let i = 0; i < EDITIONS.length; i++) {
      const ed = EDITIONS[i];
      const group = new THREE.Group();
      const faceTex = buildEditionCardTexture(ed);

      const frameMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(ed.frameColor),
        metalness: 0.72,
        roughness: 0.34,
        transparent: true,
        opacity: 1,
      });
      const faceMat = new THREE.MeshStandardMaterial({
        map: faceTex,
        roughness: 0.62,
        metalness: 0.06,
        transparent: true,
        opacity: 1,
      });

      const bodyGeo = new THREE.BoxGeometry(cardW, cardH, cardD);
      const bodyMesh = new THREE.Mesh(bodyGeo, [
        frameMat,
        frameMat,
        frameMat,
        frameMat,
        faceMat,
        frameMat,
      ]);
      bodyMesh.position.y = cardH / 2;
      group.add(bodyMesh);

      // Subtle architectural brass rim plinth at the base
      const plinthGeo = new THREE.BoxGeometry(cardW + 24, 14, cardD + 18);
      const plinthMesh = new THREE.Mesh(plinthGeo, frameMat);
      plinthMesh.position.y = -4;
      group.add(plinthMesh);

      carouselGroup.add(group);
      editionNodes.push({ group, faceMat, frameMat, faceTex });

      // Load actual high-res studio product photograph into the card texture
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (!ribMounted) return;
        const freshTex = buildEditionCardTexture(ed, img);
        editionNodes[i].faceTex.dispose();
        editionNodes[i].faceTex = freshTex;
        editionNodes[i].faceMat.map = freshTex;
        editionNodes[i].faceMat.needsUpdate = true;
        scheduleRender();
      };
      img.src = ed.image;
      loadedImgs.push(img);
    }

    // Glowing molten-brass orbit line (exact Oat & Ember Catmull-Rom + 3 TubeGeometry layers + custom shader)
    const orbitPts: THREE.Vector3[] = [
      new THREE.Vector3(-1000, 72, -600),
      new THREE.Vector3(-720, 64, -320),
      new THREE.Vector3(-440, 42, -100),
      new THREE.Vector3(-235, 56, 10),
    ];

    const loopEuler = new THREE.Euler(0.95, 0, -0.18);
    const loopPos = new THREE.Vector3(0, 195, -18);
    for (let a = -0.35 * Math.PI; a >= -2.35 * Math.PI; a -= 0.08) {
      const p = new THREE.Vector3(Math.cos(a) * 290, 0, Math.sin(a) * 215);
      p.applyEuler(loopEuler);
      p.add(loopPos);
      orbitPts.push(p);
    }

    orbitPts.push(
      new THREE.Vector3(250, 34, -30),
      new THREE.Vector3(430, -22, -130),
      new THREE.Vector3(660, -120, -390),
      new THREE.Vector3(960, -200, -640),
    );

    const orbitCurve = new THREE.CatmullRomCurve3(orbitPts, false, 'centripetal');
    const sharedOrbitUniforms = {
      lo: { value: 0 },
      hi: { value: prefersReduced ? 1 : 0 },
      time: { value: 0 },
    };

    const tubeSpecs = [
      { r: 2.6, color: '#FFF8EB', op: 1.0 },
      { r: 6.5, color: '#E9BC70', op: 0.45 },
      { r: 14.0, color: '#C99242', op: 0.16 },
    ];
    const orbitMats: THREE.ShaderMaterial[] = [];
    for (const ts of tubeSpecs) {
      const geo = new THREE.TubeGeometry(orbitCurve, 480, ts.r, 8, false);
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          ...sharedOrbitUniforms,
          uColor: { value: new THREE.Color(ts.color) },
          uBaseOp: { value: ts.op },
          uWarmScale: { value: 1 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float lo;
          uniform float hi;
          uniform float time;
          uniform float uBaseOp;
          uniform float uWarmScale;
          uniform vec3 uColor;
          varying vec2 vUv;
          void main() {
            float u = vUv.x;
            float vis = smoothstep(lo, lo + 0.02, u) * (1.0 - smoothstep(hi - 0.004, hi, u));
            float ends = smoothstep(0.0, 0.07, u) * (1.0 - smoothstep(0.9, 1.0, u));
            float flow = 0.62 + 0.38 * pow(0.5 + 0.5 * sin((3.0 * u - 0.32 * time) * 6.2831853), 5.0);
            float head = (hi < 0.999 && hi > 0.01) ? exp(-pow((hi - u) * 70.0, 2.0)) : 0.0;
            vec3 col = uColor + vec3(0.4 * head);
            float alpha = uBaseOp * uWarmScale * (vis * ends * flow + 1.6 * head);
            if (alpha < 0.004) discard;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 3;
      carouselGroup.add(mesh);
      orbitMats.push(mat);
    }

    // ------------------------------------------------------------------
    // 3. State & Responsive Projection
    // ------------------------------------------------------------------
    let w = window.innerWidth;
    let h = window.innerHeight;
    let small = w <= 819 || (h > w && w <= 1024);
    let RU = 1;
    let OX = 0;
    let OY = 0;
    let baseY = -235;
    let rx = 720;
    const rz = 1190;

    let offsetAngle = -ACTIVE_START_INDEX * (Math.PI / 3);
    let logicalIndex = ACTIVE_START_INDEX;
    let landingL = prefersReduced ? 1.53 : 0;
    let landingDir = 0;
    let lastSwitch: null | {
      start: number;
      dur: number;
      fromOffset: number;
      toOffset: number;
      fromIdx: number;
      toIdx: number;
      swapped: boolean;
    } = null;
    let queuedSteps = 0;
    let streamIntroStart = 0;
    let currentVideoTime = 0;
    let lastFrameTs = 0;
    let loopRaf = 0;

    const resizeAll = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      small = w <= 819 || (h > w && w <= 1024);
      setIsSmall(small);

      if (small) {
        RU = Math.min(w / 620, h / 960);
        OX = (w - 620 * RU) / 2;
        OY = Math.max(h / 2 - 440 * RU, 96);
        rx = 520;
        baseY = -210;
      } else {
        RU = Math.min(w / 1440, h / 728);
        OX = (w - 1440 * RU) / 2;
        OY = (h - 728 * RU) / 2;
        rx = 720;
        baseY = -236;
      }
      setFrameVars({ r: RU, ox: OX, oy: OY, vw: w, vh: h });

      // Resize Spoke Tags renderer
      ribRenderer.setSize(w, h, false);
      ribCamera.fov = w < h * 0.9 ? 50 : 34;
      ribCamera.aspect = w / Math.max(1, h);
      ribCamera.updateProjectionMatrix();

      // Resize Ring Carousel renderer
      ringRenderer.setSize(w, h, false);
      ringCamera.aspect = w / Math.max(1, h);
      const dist = h / Math.max(0.01, RU) / 2 / Math.tan(THREE.MathUtils.degToRad(12));
      const fcx = (w / 2 - OX) / Math.max(0.01, RU) - (small ? 310 : 720);
      const fcy = (small ? 480 : 364) - (h / 2 - OY) / Math.max(0.01, RU);
      ringCamera.position.set(fcx, fcy + 40, dist);
      ringCamera.lookAt(fcx, fcy, 0);
      ringCamera.updateProjectionMatrix();

      // Resize Stream-above-Nav 2D canvas
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const streamH = 72;
      streamCanvas.width = Math.max(1, Math.round(w * dpr));
      streamCanvas.height = Math.max(1, Math.round(streamH * dpr));
      streamCanvas.style.height = `${streamH}px`;
    };

    resizeAll();

    const triggerSwitch = (steps: number) => {
      if (steps === 0) return;
      if (lastSwitch) {
        queuedSteps = Math.sign(steps);
        return;
      }
      const nextIdx = (logicalIndex + steps + EDITIONS.length * 10) % EDITIONS.length;
      if (prefersReduced) {
        logicalIndex = nextIdx;
        offsetAngle -= steps * (Math.PI / 3);
        setActiveIndex(nextIdx);
        scheduleRender();
        return;
      }
      lastSwitch = {
        start: performance.now(),
        dur: 600 * Math.pow(Math.abs(steps), 0.5),
        fromOffset: offsetAngle,
        toOffset: offsetAngle - steps * (Math.PI / 3),
        fromIdx: logicalIndex,
        toIdx: nextIdx,
        swapped: false,
      };
      scheduleRender();
    };

    switchFnRef.current = triggerSwitch;
    jumpToIndexRef.current = (targetIdx: number) => {
      const diff = ((targetIdx - logicalIndex + EDITIONS.length + 3) % EDITIONS.length) - 3;
      if (diff !== 0) triggerSwitch(diff);
    };

    const drawStreamOverlay = (reelT: number, introElapsed: number) => {
      const sCtx = streamCanvas.getContext('2d');
      if (!sCtx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const sh = 72;
      sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sCtx.clearRect(0, 0, w, sh);
      if (prefersReduced) return;

      // Glossy falling brass pour stream passing right across the navbar during intro & opening scroll
      const fadeOut = 1 - smooth(seg(reelT, 4.35, 4.8));
      const grow = smooth(seg(introElapsed, 0.08, 0.65));
      if (fadeOut <= 0.01 || grow <= 0.01) return;

      const xCenter = w * 0.23;
      const streamBottom = sh * grow;
      const pts: Array<{ x: number; y: number; nx: number; ny: number; w: number }> = [];
      for (let i = 0; i <= 16; i++) {
        const u = i / 16;
        const y = u * streamBottom;
        const sway = Math.sin(u * 4 + introElapsed * 3.2) * 3.5;
        const width = lerp(22, 13, u) * (0.85 + 0.15 * Math.sin(introElapsed * 5 + u * 6));
        pts.push({ x: xCenter + sway, y, nx: 1, ny: 0, w: width });
      }
      drawGlossyBrassRibbon(sCtx, pts, false, 24, fadeOut * 0.96);
      drawBrassBlob(sCtx, xCenter + Math.sin(introElapsed * 3.2) * 2, streamBottom, 8, 0, fadeOut * 0.8);
    };

    const renderSpokes = (t: number) => {
      if (t <= 6.3 || t >= 7.3 || spokeMeshes.length === 0) {
        ribCanvas.style.opacity = '0';
        return;
      }
      const op = smooth(seg(t, 6.3, 6.42)) * (1 - smooth(seg(t, 6.94, 7.25)));
      ribCanvas.style.opacity = String(op);

      const Z =
        t < 6.62
          ? lerp(2600, 1150, eout(seg(t, 6.32, 6.62)))
          : t < 6.94
            ? lerp(1150, 700, seg(t, 6.62, 6.94))
            : lerp(700, 380, seg(t, 6.94, 7.3));
      const spin = (t - 6.6) * 0.35;
      const sq = w < h * 0.9 ? 0.62 : 1;

      const tmpA = new THREE.Vector3();
      const tmpB = new THREE.Vector3();
      const tmpD = new THREE.Vector3();
      const tmpN = new THREE.Vector3();
      const tmpW = new THREE.Vector3();
      const projA = new THREE.Vector3();
      const projB = new THREE.Vector3();
      const projU = new THREE.Vector3();
      const projD = new THREE.Vector3();

      for (const item of spokeMeshes) {
        const alpha = (item.spec.a * Math.PI) / 180 + spin;
        tmpA.set(Math.cos(alpha) * sq * item.spec.rf, Math.sin(alpha) * item.spec.rf, -Z);
        tmpB.set(
          Math.cos(alpha) * sq * item.spec.rn,
          Math.sin(alpha) * item.spec.rn,
          -(Z + item.spec.dn),
        );
        tmpD.subVectors(tmpB, tmpA).normalize();
        tmpN.copy(tmpA).add(tmpB).multiplyScalar(-0.5).normalize();
        tmpW.crossVectors(tmpD, tmpN).normalize().multiplyScalar(item.spec.w / 2);

        const pos = item.geo.attributes.position as THREE.BufferAttribute;
        pos.setXYZ(0, tmpA.x + tmpW.x, tmpA.y + tmpW.y, tmpA.z + tmpW.z);
        pos.setXYZ(1, tmpA.x - tmpW.x, tmpA.y - tmpW.y, tmpA.z - tmpW.z);
        pos.setXYZ(2, tmpB.x + tmpW.x, tmpB.y + tmpW.y, tmpB.z + tmpW.z);
        pos.setXYZ(3, tmpB.x - tmpW.x, tmpB.y - tmpW.y, tmpB.z - tmpW.z);
        pos.needsUpdate = true;

        // Reading-direction flip so every spoke stays left-to-right & upright
        projA.copy(tmpA).project(ribCamera);
        projB.copy(tmpB).project(ribCamera);
        projU.copy(tmpA).add(tmpW).project(ribCamera);
        projD.copy(tmpA).sub(tmpW).project(ribCamera);
        const flipU = projB.x < projA.x;
        const flipV = projU.y < projD.y;
        item.tex.repeat.set(flipU ? -1 : 1, flipV ? -1 : 1);
        item.tex.offset.set(flipU ? 1 : 0, flipV ? 1 : 0);
      }

      ribRenderer.render(ribScene, ribCamera);
    };

    const tick = (now: number) => {
      loopRaf = 0;
      const dt = lastFrameTs ? Math.min(0.05, (now - lastFrameTs) / 1000) : 0.016;
      lastFrameTs = now;

      if (!streamIntroStart) streamIntroStart = now;
      const introElapsed = (now - streamIntroStart) / 1000;

      const filmEl = filmSectionRef.current;
      const ringEl = ringStageRef.current;
      const filmVisual = filmVisualRef.current;
      if (!filmEl || !ringEl) return;

      const rect = filmEl.getBoundingClientRect();
      const sc = Math.max(0, -rect.top);
      const vh = Math.max(1, window.innerHeight);

      // Section 1 reel time (3.94 -> 6.94) over first 300vh
      const p = clamp(sc / (3 * vh), 0, 1);
      const reelT = 3.94 + 3.0 * p;
      const stageP = knot(reelT, REEL_TO_STAGE_KNOTS);

      // Dive & circle progress (0 -> 1) over the 4th 100vh
      const q = clamp((sc - 3 * vh) / vh, 0, 1);
      const tr = q < 0.3 ? 6.94 + (1.36 * q) / 0.3 : 8.3 + (0.7 * (q - 0.3)) / 0.7;

      // Cross-transition seamlessly through our 5 studio plates (or scrub MP4 when present)
      const plateIndex = Math.min(
        CRAFT_PLATES.length - 1,
        Math.floor(stageP * CRAFT_PLATES.length * 0.999),
      );
      setActivePlateIdx((c) => (c === plateIndex ? c : plateIndex));
      setPlateCrossScale(1 + stageP * 0.06);

      if (videoRef.current && videoReady && Number.isFinite(videoRef.current.duration)) {
        const targetTime = stageP * Math.max(0, videoRef.current.duration - 0.04);
        currentVideoTime += (targetTime - currentVideoTime) * 0.14;
        if (Math.abs(videoRef.current.currentTime - currentVideoTime) > 0.016) {
          videoRef.current.currentTime = currentVideoTime;
        }
      }

      // Headline & Outline Word ("BRASS")
      setHeadlineOpacity(1 - smooth(seg(reelT, 4.55, 4.9)));
      setOutlineOpacity(smooth(seg(reelT, 4.57, 4.9)) * (1 - smooth(seg(reelT, 5.8, 6.0))));
      setOutlineScale(1 + 0.07 * seg(reelT, 4.57, 5.38));

      // Stream above nav
      drawStreamOverlay(reelT, introElapsed);

      // Dive zoom & dim
      const dv = q > 0 ? smooth(seg(tr, 6.94, 8.3)) : 0;
      if (filmVisual) {
        filmVisual.style.transform = `scale(${(1 + 0.22 * dv).toFixed(4)})`;
        filmVisual.style.filter = `brightness(${(1 - 0.38 * dv).toFixed(3)}) saturate(${(1 + 0.25 * dv).toFixed(3)})`;
      }

      // 3D Spoke Tags
      renderSpokes(q > 0 ? tr : reelT);

      // Landing state machine (L: 0 -> 1.53s)
      if (!prefersReduced) {
        if (q >= 0.995) {
          landingDir = 1;
        } else {
          landingDir = -4.12;
        }
        landingL = clamp(landingL + landingDir * dt, 0, 1.53);
      } else {
        landingL = q >= 0.5 ? 1.53 : 0;
      }

      const spin = eio(seg(landingL, 0, 0.6));
      const labelsVal = smooth(seg(landingL, 0.4, 0.7));
      const navLanding = smooth(seg(landingL, 0.6, 0.8));
      const ctaLineVal = smooth(seg(landingL, 0.7, 0.83));
      const warmVal = eio(seg(landingL, 1.17, 1.53));

      setLabelOpacity(labelsVal);
      setCtaLineOpacity(ctaLineVal);
      setWarmFactor(warmVal);
      setCtaFill(warmVal);

      // Nav visibility: hides gently during vortex swirl, returns cleanly on landing
      const navOp =
        q >= 0.995
          ? navLanding
          : q > 0.01
            ? 0
            : 1 - smooth(seg(reelT, 5.85, 6.15));
      onNavOpacityRef.current?.(navOp);

      // Circle reveal clip-path centered on projected center edition
      if (q >= 0.995 || (prefersReduced && q > 0.5)) {
        ringEl.style.clipPath = 'none';
      } else if (tr <= 8.3) {
        ringEl.style.clipPath = 'circle(0px at 50% 50%)';
      } else {
        const diag = Math.hypot(w, h) / 2 + 40;
        const share = tr >= 9.0 ? 1 : knot(tr, CIRCLE_RADIUS_KNOTS);
        const radius = tr >= 8.95 ? lerp(0.45 * w, diag, smooth(seg(tr, 8.86, 9.0))) : Math.max(0, share * w);
        const centerWorld = new THREE.Vector3(0, baseY + 235, 0).project(ringCamera);
        const cxPx = ((centerWorld.x + 1) / 2) * w;
        const cyPx = ((-centerWorld.y + 1) / 2) * h;
        ringEl.style.clipPath = `circle(${radius.toFixed(1)}px at ${cxPx.toFixed(1)}px ${cyPx.toFixed(1)}px)`;
      }

      // Switch animation (600ms cubic ease-in-out + molten orbit line tail release / redraw)
      let switchLo = 0;
      let switchHi =
        q < 0.995
          ? 0.3 * smooth(seg(tr, 8.7, 9.0))
          : lerp(0.3, 1.0, eio(seg(landingL, 0, 0.55)));
      let activeOffset = offsetAngle + (1 - spin) * -(Math.PI / 3);
      let switchK = 0;

      if (lastSwitch) {
        const k = clamp((now - lastSwitch.start) / lastSwitch.dur, 0, 1);
        switchK = k;
        activeOffset = lerp(lastSwitch.fromOffset, lastSwitch.toOffset, eio(k));
        if (k >= 0.45 && !lastSwitch.swapped) {
          lastSwitch.swapped = true;
          logicalIndex = lastSwitch.toIdx;
          setActiveIndex(logicalIndex);
        }
        if (k < 0.45) {
          switchLo = eio(k / 0.45);
          switchHi = 1;
        } else {
          switchLo = 0;
          switchHi = eio((k - 0.45) / 0.55);
        }
        const labelFade =
          k < 0.3 ? 1 - k / 0.3 : k < 0.55 ? 0 : smooth((k - 0.55) / 0.3);
        setLabelOpacity(labelsVal * labelFade);

        if (k >= 1) {
          offsetAngle = lastSwitch.toOffset;
          lastSwitch = null;
          if (queuedSteps !== 0) {
            const next = queuedSteps;
            queuedSteps = 0;
            triggerSwitch(next);
          }
        }
      }

      sharedOrbitUniforms.lo.value = switchLo;
      sharedOrbitUniforms.hi.value = prefersReduced ? 1 : switchHi;
      sharedOrbitUniforms.time.value = now / 1000;
      for (const om of orbitMats) {
        om.uniforms.uWarmScale.value = lerp(0.7, 1, warmVal);
      }

      // Carousel vertical rise during circle reveal
      carouselGroup.position.y = -560 * (1 - eout(seg(tr, 8.3, 8.66)));

      // Position all 6 edition plaques around the ring
      for (let i = 0; i < editionNodes.length; i++) {
        const theta = i * (Math.PI / 3) + activeOffset;
        const wrapped = Math.atan2(Math.sin(theta), Math.cos(theta));
        const node = editionNodes[i];
        node.group.position.set(
          rx * Math.sin(theta),
          baseY,
          rz * (Math.cos(theta) - 1),
        );
        const turnBoost = lastSwitch && Math.abs(wrapped) < 0.9 ? Math.sin(Math.PI * switchK) * 0.65 : 0;
        const landYaw = Math.abs(wrapped) < 0.9 ? Math.sin(Math.PI * spin) * 0.45 : 0;
        node.group.rotation.y = -wrapped * 0.22 + turnBoost + landYaw;
        const vis = smooth(clamp((Math.cos(theta) + 0.35) / 0.55, 0, 1));
        node.faceMat.opacity = vis;
        node.frameMat.opacity = vis;
      }

      ringRenderer.toneMappingExposure = lerp(0.68, 1.0, warmVal);
      ringRenderer.render(ringScene, ringCamera);

      // Keep running smoothly while visible or animating
      const needsAnim =
        Boolean(lastSwitch) ||
        (q >= 0.995 && landingL < 1.53) ||
        (q < 0.995 && landingL > 0) ||
        introElapsed < 1.5 ||
        sc < 4.4 * vh;
      if (needsAnim) {
        loopRaf = window.requestAnimationFrame(tick);
      }
    };

    const scheduleRender = () => {
      if (loopRaf !== 0) return;
      loopRaf = window.requestAnimationFrame(tick);
    };

    const onScroll = () => scheduleRender();
    const onResize = () => {
      resizeAll();
      scheduleRender();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const filmEl = filmSectionRef.current;
      if (!filmEl) return;
      const sc = Math.max(0, -filmEl.getBoundingClientRect().top);
      const q = clamp((sc - 3 * window.innerHeight) / window.innerHeight, 0, 1);
      if (q < 0.995) return;
      if (e.key === 'ArrowRight') triggerSwitch(1);
      if (e.key === 'ArrowLeft') triggerSwitch(-1);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    scheduleRender();

    return () => {
      ribMounted = false;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      if (loopRaf) window.cancelAnimationFrame(loopRaf);
      onNavOpacityRef.current?.(1);
      for (const s of spokeMeshes) {
        s.geo.dispose();
        s.tex.dispose();
      }
      for (const n of editionNodes) {
        n.faceTex.dispose();
        n.faceMat.dispose();
        n.frameMat.dispose();
      }
      envTex.dispose();
      pmrem.dispose();
      ribRenderer.dispose();
      ringRenderer.dispose();
    };
  }, [videoReady]);

  // Drag / click interaction on Section 2 canvas
  const dragStartRef = useRef<number | null>(null);
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragStartRef.current = e.clientX;
  };
  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStartRef.current === null) return;
    const dx = e.clientX - dragStartRef.current;
    dragStartRef.current = null;
    if (Math.abs(dx) > 60) {
      switchFnRef.current(dx < 0 ? 1 : -1);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    if (relX < 0.33) switchFnRef.current(-1);
    else if (relX > 0.67) switchFnRef.current(1);
  };

  // Curved SVG text arcs around the central edition
  const arcCoords = useMemo(() => {
    const { r, ox, oy } = frameVars;
    const p = (x: number, y: number) => `${(x * r + ox).toFixed(1)},${(y * r + oy).toFixed(1)}`;
    if (isSmall) {
      return {
        left: `M ${p(440, 150)} Q ${p(530, 92)} ${p(700, 84)}`,
        right: `M ${p(745, 84)} Q ${p(905, 92)} ${p(1010, 150)}`,
        fontSize: Math.max(12, 22 * r),
      };
    }
    return {
      left: `M ${p(394, 352)} Q ${p(484, 288)} ${p(612, 278)}`,
      right: `M ${p(892, 306)} Q ${p(1012, 310)} ${p(1106, 398)}`,
      fontSize: Math.max(12, 23 * r),
    };
  }, [frameVars, isSmall]);

  const stageBgColor = useMemo(() => {
    // Interpolate linen-dim (#D9CEC1) -> warm parchment (#F2EAE0)
    const r = Math.round(lerp(217, 242, warmFactor));
    const g = Math.round(lerp(206, 234, warmFactor));
    const b = Math.round(lerp(193, 224, warmFactor));
    return `rgb(${r}, ${g}, ${b})`;
  }, [warmFactor]);

  const [prevL1, prevL2] = prevEdition.notes.split(' / ');
  const [nextL1, nextL2] = nextEdition.notes.split(' / ');

  return (
    <div className="relative bg-[var(--parchment)]">
      {/* Molten brass stream layer crossing IN FRONT of the fixed navbar during intro */}
      <canvas
        ref={streamCanvasRef}
        id="streamCanvas"
        aria-hidden="true"
        className="fixed left-0 top-0 right-0 z-[45] w-full pointer-events-none"
      />

      {/* ====================================================================
          ACT 1 — SCROLL-SCRUBBED CASTING STAGE (500vh)
          ==================================================================== */}
      <section
        ref={filmSectionRef}
        aria-label="Chintamani casting spiral film"
        className="oe-film"
      >
        <div ref={filmStageRef} className="oe-film-stage">
          {/* Layer 1: Seamless Studio Brass Sequence (or MP4 when supplied) */}
          <div ref={filmVisualRef} className="oe-film-visual">
            {CRAFT_PLATES.map((src, i) => (
              <img
                key={src}
                src={src}
                alt=""
                aria-hidden={i !== activePlateIdx}
                loading={i < 2 ? 'eager' : 'lazy'}
                referrerPolicy="no-referrer"
                className="oe-film-plate"
                style={{
                  opacity: videoReady ? 0 : i === activePlateIdx ? 1 : 0,
                  transform: `scale(${plateCrossScale.toFixed(4)})`,
                }}
              />
            ))}

            {videoAvailable && (
              <video
                ref={videoRef}
                muted
                playsInline
                preload="auto"
                disablePictureInPicture
                onLoadedData={() => setVideoReady(true)}
                onError={() => {
                  setVideoAvailable(false);
                  setVideoReady(false);
                }}
                className="oe-film-video"
                style={{ opacity: videoReady ? 1 : 0 }}
              >
                <source src="/media/chintamani-craft-scroll.mp4" type="video/mp4" />
              </video>
            )}

            <div className="au-vignette" aria-hidden="true" />
          </div>

          {/* Layer 2: Giant Hollow Outline Word "BRASS" */}
          <div
            aria-hidden="true"
            className="oe-outline-word"
            style={{
              opacity: outlineOpacity,
              transform: `scale(${outlineScale.toFixed(4)})`,
            }}
          >
            BRASS
          </div>

          {/* Layer 3: Hero Display Headline ("CAST IN / BRASS.") */}
          <div
            className="oe-headline-block"
            style={{ opacity: headlineOpacity, pointerEvents: headlineOpacity > 0.2 ? 'auto' : 'none' }}
          >
            <h1 className="oe-h1">
              <span ref={headLine1Ref} className="block">
                CAST IN
              </span>
              <span ref={headLine2Ref} className="block">
                BRASS.
              </span>
            </h1>
            <p ref={headSpecRef} className="oe-spec">
              1,080°C · SAND-CAST · 340–1,180 G
            </p>
          </div>

          {/* Layer 4: Radiating 3D Spoke Tags (#ribCanvas) */}
          <canvas
            ref={ribCanvasRef}
            id="ribCanvas"
            aria-hidden="true"
            className="absolute inset-0 z-[6] w-full h-full pointer-events-none"
          />
        </div>
      </section>

      {/* ====================================================================
          ACT 2 — DIVE & CIRCLE REVEAL INTO 3D RING CAROUSEL
          ==================================================================== */}
      <section
        ref={ringWrapRef}
        aria-label="Signature ritual editions carousel"
        className="oe-ringwrap"
      >
        <div
          ref={ringStageRef}
          className="oe-ring"
          style={{
            backgroundColor: stageBgColor,
            clipPath: 'circle(0px at 50% 50%)',
          }}
        >
          {/* Ambient subtle parchment warmth */}

          {/* Three.js 3D Ring Canvas + Molten Brass Orbit Line */}
          <canvas
            ref={ringCanvasRef}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => {
              dragStartRef.current = null;
            }}
            aria-label={`Interactive 3D showcase of ${currentEdition.name}. Drag or click sides to browse.`}
            className="absolute inset-0 z-[2] w-full h-full cursor-grab active:cursor-grabbing"
          />

          {/* Curved SVG textPath Labels */}
          <svg
            aria-hidden="true"
            className="absolute inset-0 z-[4] w-full h-full pointer-events-none"
            style={{ opacity: labelOpacity }}
          >
            <defs>
              <path id="oe-arc-left" d={arcCoords.left} fill="none" />
              <path id="oe-arc-right" d={arcCoords.right} fill="none" />
            </defs>
            <text
              fill="#241A13"
              fontFamily="DM Sans, sans-serif"
              fontWeight="700"
              fontSize={arcCoords.fontSize}
            >
              <textPath href="#oe-arc-left" startOffset="12%">
                <tspan dy="-10">{prevL1}</tspan>
                <tspan x="0" dy="26">
                  {' '}
                  {prevL2}
                </tspan>
              </textPath>
            </text>
            <text
              fill="#241A13"
              fontFamily="DM Sans, sans-serif"
              fontWeight="700"
              fontSize={arcCoords.fontSize}
            >
              <textPath href="#oe-arc-right" startOffset="8%">
                <tspan dy="-10">{nextL1}</tspan>
                <tspan x="0" dy="26">
                  {' '}
                  {nextL2}
                </tspan>
              </textPath>
            </text>
          </svg>

          {/* 6 Pager Dots (Left Column Desktop / Bottom Row Mobile) */}
          <nav
            aria-label="Select ritual edition"
            className="oe-pager"
            style={{
              opacity: labelOpacity,
              pointerEvents: labelOpacity > 0.3 ? 'auto' : 'none',
            }}
          >
            {EDITIONS.map((ed, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={ed.id}
                  type="button"
                  aria-label={`View ${ed.name}`}
                  aria-current={active ? 'true' : undefined}
                  onClick={() => jumpToIndexRef.current(idx)}
                  className={`oe-pager__btn ${active ? 'oe-pager__btn--active' : ''}`}
                >
                  <span className="oe-pager__dot" />
                </button>
              );
            })}
          </nav>

          {/* Active Edition Readout + CTA Pill */}
          <div
            className="oe-ring-cta-wrap"
            style={{
              opacity: ctaLineOpacity,
              pointerEvents: ctaLineOpacity > 0.3 ? 'auto' : 'none',
            }}
          >
            <div className="hidden sm:block text-right mb-2 pr-2">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--gold-antique)]">
                {currentEdition.weight} · {currentEdition.priceLabel}
              </p>
              <p className="font-display text-[22px] font-semibold text-[#241A13]">
                {currentEdition.name}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate(currentEdition.path)}
              className="oe-cta-pill group"
              style={
                {
                  '--fill': ctaFill.toFixed(3),
                } as React.CSSProperties
              }
            >
              <span className="relative z-10 inline-flex items-center gap-2">
                <span>Explore Edition</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1"
                  strokeWidth={1.6}
                />
              </span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
