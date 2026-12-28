import { useEffect, useRef, useState, type CSSProperties } from 'react';
import hvAltarPlate from '../../assets/images/hv_altar_plate.jpg';
import hvDiyaCutout from '../../assets/images/hv_elephant_diya.png';
import hvHandCutout from '../../assets/images/hv_hand_cutout.jpg';
import hvHeroPlate from '../../assets/images/hv_hero_plate.jpg';
import hvSheet1 from '../../assets/images/hv_sheet_1.jpg';
import hvSheet2 from '../../assets/images/hv_sheet_2.jpg';
import {
  E_INTRO,
  EF,
  EJ,
  EP,
  EY,
  ScalarChannel,
  prepareCleanCutout,
} from '../../lib/pinned-story-engine.ts';

declare global {
  interface Window {
    chintamani?: {
      go: (scene: number, instant?: boolean) => void;
      state: () => number;
    };
  }
}

interface ChipItem {
  id: string;
  name: string;
  line: string;
  sheet: string;
  pos: string;
  x: number;
  y: number;
  px: number;
  pyMode: 'top' | 'topOffset' | 'row2';
}

const CHIPS: ChipItem[] = [
  {
    id: 'brass',
    name: 'Raw Brass',
    line: 'Heavy sand-cast',
    sheet: hvSheet1,
    pos: '1.15% 1.15%',
    x: 230,
    y: 421,
    px: 0.25,
    pyMode: 'row2',
  },
  {
    id: 'copper',
    name: 'Pure Copper',
    line: 'Hand-hammered',
    sheet: hvSheet1,
    pos: '98.85% 1.15%',
    x: 446,
    y: 256,
    px: 0.2,
    pyMode: 'topOffset',
  },
  {
    id: 'rudraksha',
    name: 'Rudraksha',
    line: 'Five-mukhi seed',
    sheet: hvSheet1,
    pos: '1.15% 98.85%',
    x: 720,
    y: 196,
    px: 0.5,
    pyMode: 'top',
  },
  {
    id: 'wick',
    name: 'Cotton Wick',
    line: 'Unbleached rolled',
    sheet: hvSheet1,
    pos: '98.85% 98.85%',
    x: 994,
    y: 258,
    px: 0.8,
    pyMode: 'topOffset',
  },
  {
    id: 'oil',
    name: 'Sesame Oil',
    line: 'Warm evening light',
    sheet: hvSheet2,
    pos: '1.15% 1.15%',
    x: 1212,
    y: 439,
    px: 0.75,
    pyMode: 'row2',
  },
];

const BENEFITS = [
  {
    id: 'casting',
    title: 'Sand-Cast in Small Lots',
    body: 'Poured in hand-rammed Moradabad molds without synthetic varnish, deepening in patina with daily oil light.',
    sheet: hvSheet2,
    pos: '98.85% 1.15%',
  },
  {
    id: 'weight',
    title: 'Bench Weighed & Honest',
    body: 'Exact net grams, millimeter geometry, and tax-inclusive INR printed openly before checkout.',
    sheet: hvSheet2,
    pos: '1.15% 98.85%',
  },
  {
    id: 'packing',
    title: 'Plastic-Free Packing',
    body: 'Double-walled kraft board tied in unbleached cotton twine with hand-rolled wicks ready for evening lighting.',
    sheet: hvSheet2,
    pos: '98.85% 98.85%',
  },
];

export interface ChintamaniPinnedStoryProps {
  onNavigate: (path: string) => void;
}

/**
 * Computes exact cover-mapped screen point for a normalized point (nx, ny) inside a 16:9 plate.
 */
function platePoint(
  vw: number,
  vh: number,
  plateAspect: number,
  nx: number,
  ny: number,
): { x: number; y: number; plateW: number; plateH: number } {
  const viewAspect = vw / Math.max(1, vh);
  let plateW = vw;
  let plateH = vh;
  if (viewAspect > plateAspect) {
    plateW = vw;
    plateH = vw / plateAspect;
  } else {
    plateH = vh;
    plateW = vh * plateAspect;
  }
  const ox = (vw - plateW) / 2;
  const oy = (vh - plateH) / 2;
  return { x: ox + nx * plateW, y: oy + ny * plateH, plateW, plateH };
}

export function ChintamaniPinnedStory({ onNavigate }: ChintamaniPinnedStoryProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const wordmarkRef = useRef<HTMLHeadingElement | null>(null);
  const heroLayerRef = useRef<HTMLDivElement | null>(null);
  const heroFrameRef = useRef<HTMLDivElement | null>(null);
  const ingrLayerRef = useRef<HTMLDivElement | null>(null);
  const beneLayerRef = useRef<HTMLDivElement | null>(null);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const sceneLayerRef = useRef<HTMLDivElement | null>(null);
  const diyaImgRef = useRef<HTMLImageElement | null>(null);
  const handImgRef = useRef<HTMLImageElement | null>(null);

  const [diyaSrc, setDiyaSrc] = useState(hvDiyaCutout);
  const [handSrc, setHandSrc] = useState(hvHandCutout);
  const [assetsReady, setAssetsReady] = useState(false);
  const [introActive, setIntroActive] = useState(false);
  const [currentScene, setCurrentScene] = useState(0);
  const [navLight, setNavLight] = useState(false);
  const [ingrOn, setIngrOn] = useState(false);
  const [beneOn, setBeneOn] = useState(false);
  const [sceneOn, setSceneOn] = useState(false);
  const [chipPositions, setChipPositions] = useState<Array<{ x: number; y: number }>>(
    CHIPS.map((c) => ({ x: c.x, y: c.y })),
  );
  const [uiMetrics, setUiMetrics] = useState({
    c: 1,
    chip: 116,
    cn: 20,
    cs: 16,
    rt: 92,
    rh: 24,
    rp: 15.5,
    rg: 36,
    rw: 320,
    rowsLeft: 915,
    rowsTop: '50%',
    rowsRight: 'auto',
    rowsTransform: 'translateY(-44%)',
    th: 34,
    tf: 15,
    tb: 28,
    ctaTop: 140,
    portrait: false,
    navFont: 16,
    navPadX: 42,
    navPadTop: 28,
  });

  const diyaAspectRef = useRef(1.18);
  const handAspectRef = useRef(0.32);
  const goRef = useRef<(target: number, instant?: boolean) => void>(() => {});
  const stateRef = useRef(0);

  // Clean white studio cutouts via corner flood-fill + 2px erode + 1px feather
  useEffect(() => {
    let active = true;
    const urlsToRevoke: string[] = [];

    const failsafe = window.setTimeout(() => {
      if (active) setAssetsReady(true);
    }, 3500);

    Promise.all([
      prepareCleanCutout(hvDiyaCutout, { erodePasses: 0 }).catch(() => null),
      prepareCleanCutout(hvHandCutout, { keepLeftEdge: true, whiteThreshold: 234 }).catch(
        () => null,
      ),
      typeof document !== 'undefined' && document.fonts
        ? Promise.all([
            document.fonts.load('400 60px "Playfair Display"').catch(() => {}),
            document.fonts.load('400 18px Outfit').catch(() => {}),
          ])
        : Promise.resolve(),
    ]).then(([diyaRes, handRes]) => {
      if (!active) return;
      window.clearTimeout(failsafe);
      if (diyaRes) {
        if (diyaRes.isObjectUrl) urlsToRevoke.push(diyaRes.url);
        diyaAspectRef.current = diyaRes.aspect;
        setDiyaSrc(diyaRes.url);
      }
      if (handRes) {
        if (handRes.isObjectUrl) urlsToRevoke.push(handRes.url);
        handAspectRef.current = handRes.aspect;
        setHandSrc(handRes.url);
      }
      setAssetsReady(true);
    });

    return () => {
      active = false;
      window.clearTimeout(failsafe);
      for (const u of urlsToRevoke) URL.revokeObjectURL(u);
    };
  }, []);

  // Lock body scroll strictly while the 4-scene pinned story is mounted
  useEffect(() => {
    const prevHtmlOv = document.documentElement.style.overflow;
    const prevBodyOv = document.body.style.overflow;
    const prevOverscroll = document.documentElement.style.overscrollBehavior;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    window.scrollTo(0, 0);
    return () => {
      document.documentElement.style.overflow = prevHtmlOv;
      document.body.style.overflow = prevBodyOv;
      document.documentElement.style.overscrollBehavior = prevOverscroll;
    };
  }, []);

  // Main stepped channel animation engine + input lock + layout solver
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Animated channels
    const jarX = new ScalarChannel(0);
    const jarY = new ScalarChannel(0);
    const jarW = new ScalarChannel(260);
    const heroCh = new ScalarChannel(1);
    const beneCh = new ScalarChannel(0);
    const handOutCh = new ScalarChannel(0);
    const rowsCh = new ScalarChannel(0);
    const sceneCh = new ScalarChannel(0);
    const introCh = new ScalarChannel(prefersReduced ? 0 : 1);

    let vw = window.innerWidth;
    let vh = stageEl.clientHeight || window.innerHeight;
    let diyaFixedW = 460;
    let handW = 700;
    let hx0 = 0;
    let handTop = 0;
    let maxK = [
      { x: 0, y: 0, w: 250 },
      { x: 0, y: 0, w: 420 },
      { x: 0, y: 0, w: 260 },
      { x: 0, y: 0, w: 210 },
    ];

    let classTimerIds: number[] = [];
    const clearClassTimers = () => {
      for (const id of classTimerIds) window.clearTimeout(id);
      classTimerIds = [];
    };

    const fitWordmark = (k0: { x: number; y: number; w: number }, isPortrait: boolean, c: number) => {
      const wm = wordmarkRef.current;
      if (!wm || !wm.firstChild) return;
      const targetW = isPortrait ? 0.9 * vw : Math.min(980 * Math.max(vw / 1440, vh / 900), 0.88 * vw);
      wm.style.fontSize = '120px';
      const range = document.createRange();
      range.selectNodeContents(wm.firstChild);
      const measuredW = range.getBoundingClientRect().width || 600;
      const fs = Math.max(48, Math.min(280, (120 * targetW) / measuredW));
      wm.style.fontSize = `${fs.toFixed(1)}px`;

      const diyaH = k0.w * diyaAspectRef.current;
      const diyaTop = k0.y - diyaH;
      const capHeight = 0.708 * fs;
      const capTopOffset = 0.2 * fs;
      // Place giant pale serif wordmark right behind the upper bowl / horizon line for a squat diya
      let topPx = diyaTop + 0.05 * diyaH - capTopOffset - capHeight * 0.62;
      const navBottom = (navRef.current?.getBoundingClientRect().bottom || 58) + 18;
      if (topPx + capTopOffset < navBottom) {
        topPx = navBottom - capTopOffset;
      }
      wm.style.top = `${Math.round(topPx)}px`;
      void c;
    };

    const computeLayout = () => {
      vw = window.innerWidth;
      vh = stageEl.clientHeight || window.innerHeight;
      const portrait = vw / Math.max(1, vh) < 0.9;
      const c = Math.min(vw / 1440, vh / 900);
      const ul = (vw - 1440 * c) / 2;
      const ut = (vh - 900 * c) / 2;
      const navBottom = (navRef.current?.getBoundingClientRect().bottom || 60);

      // Carved brass elephant diya with lit flame (cropped aspect ~0.88–0.92; flame juts left, feet sit slightly right of center)
      const asp = Math.max(0.65, diyaAspectRef.current);
      const footShift = (w: number) => -0.095 * w;

      // K0: All four feet seated firmly on the basalt stone slab top center
      const rockPt = platePoint(vw, vh, 16 / 9, 0.5, 0.665);
      const k0W = portrait
        ? Math.min(0.62 * vw, 280)
        : Math.max(255, Math.min(345, 0.23 * rockPt.plateW));
      const k0 = { x: rockPt.x + footShift(k0W), y: rockPt.y + 10, w: k0W };

      // Chips layout
      const chipSize = portrait
        ? Math.min(Math.max(58, 0.17 * vw), 92)
        : Math.max(48, 114 * c);
      const cn = portrait ? Math.min(Math.max(12, 0.034 * vw), 17) : Math.max(12, 20 * c);
      const cs = portrait ? Math.min(Math.max(11, 0.028 * vw), 15) : Math.max(11, 16.5 * c);

      let nextChips: Array<{ x: number; y: number }> = [];
      let dy = 0;

      if (portrait) {
        const top = Math.max(66, 0.07 * vh) + chipSize / 2 + 12;
        const row2 = top + chipSize + Math.max(82, 0.1 * vh);
        nextChips = CHIPS.map((ch) => {
          const y =
            ch.pyMode === 'top'
              ? top
              : ch.pyMode === 'topOffset'
                ? top + 0.34 * chipSize
                : row2;
          return { x: ch.px * vw, y: y + 0.3 * chipSize };
        });
      } else {
        const kx = Math.max(c, (0.95 * vw) / 1440);
        const topChipTop = ut + 178 * c - chipSize / 2;
        dy = Math.max(0, navBottom + 14 - topChipTop);
        nextChips = CHIPS.map((ch) => ({
          x: vw / 2 + (ch.x - 720) * kx,
          y: ut + (ch.y - 18) * c + dy,
        }));
      }

      // K1: Enlarged elephant diya framed cleanly BELOW the center Rudraksha chip & label
      let k1 = { x: vw / 2, y: vh * 0.96, w: 420 };
      if (portrait) {
        const lowestChipY = Math.max(...nextChips.map((p) => p.y)) + chipSize * 0.5 + 58;
        const availH = Math.max(200, vh - lowestChipY);
        const w1 = Math.min(0.84 * vw, availH / asp);
        k1 = {
          x: vw / 2 + footShift(w1),
          y: vh * 0.96,
          w: w1,
        };
      } else {
        const centerChipBottom =
          (nextChips[2]?.y ?? ut + 180 * c) + chipSize * 0.5 + cn + cs + 34;
        const targetTop = Math.max(centerChipBottom + 46, vh * 0.46);
        const maxH = vh * 0.96 - targetTop;
        const w1 = Math.max(270, Math.min(390, maxH / asp));
        k1 = {
          x: vw / 2 + footShift(w1) + 18,
          y: Math.min(vh * 0.955, targetTop + w1 * asp),
          w: w1,
        };
      }

      // K2: All four feet resting cleanly ON the open South Asian palm (flame rising freely above wrist!)
      if (portrait) {
        const w2 = Math.min(0.56 * vw, 260);
        handW = w2 * 2.55;
        hx0 = vw / 2 - 0.68 * handW;
        const y2 = 0.78 * vh;
        handTop = y2 + 0.04 * (w2 * asp) - 0.24 * (handW * handAspectRef.current);
        maxK[2] = { x: vw / 2 + footShift(w2) + 14, y: y2, w: w2 };
      } else {
        const w2 = Math.max(260, Math.min(340, 315 * c));
        const anchorX = ul + 510 * c;
        const y2 = ut + 605 * c;
        handW = w2 * 2.55;
        hx0 = anchorX - 0.66 * handW;
        // Seat palm flat directly beneath the elephant's 4 carved feet (visible legs & hooves atop palm)
        handTop = y2 - 0.22 * (handW * handAspectRef.current);
        maxK[2] = { x: hx0 + 0.7 * handW + footShift(w2), y: y2, w: w2 };
      }

      // K3 (Final Dark Altar): Four feet seated dead-center inside the carved dark teakwood pedestal rim
      const altarPt = platePoint(vw, vh, 16 / 9, 0.498, 0.752);
      const k3W = portrait
        ? Math.max(195, Math.min(255, 0.48 * vw))
        : Math.max(225, Math.min(295, 0.195 * altarPt.plateW));
      const k3 = { x: altarPt.x + footShift(k3W), y: altarPt.y + 8, w: k3W };

      maxK = [k0, k1, maxK[2], k3];
      diyaFixedW = Math.max(k0.w, k1.w, maxK[2].w, k3.w);

      setChipPositions(nextChips);
      setUiMetrics({
        c,
        chip: chipSize,
        cn,
        cs,
        rt: portrait ? Math.min(Math.max(48, 0.13 * vw), 74) : Math.max(52, 92 * c),
        rh: portrait ? Math.min(Math.max(15, 0.042 * vw), 22) : Math.max(15, 24 * c),
        rp: portrait ? Math.min(Math.max(12, 0.032 * vw), 16) : Math.max(12, 16 * c),
        rg: portrait ? Math.min(Math.max(14, 0.022 * vh), 26) : Math.max(18, 38 * c),
        rw: portrait ? 999 : Math.max(220, 340 * c),
        rowsLeft: portrait ? Math.max(18, 0.06 * vw) : ul + 875 * c,
        rowsTop: portrait ? `${Math.round(Math.max(66, 0.07 * vh) + 10)}px` : '50%',
        rowsRight: portrait ? `${Math.round(Math.max(18, 0.06 * vw))}px` : 'auto',
        rowsTransform: portrait ? 'none' : 'translateY(-44%)',
        th: portrait ? Math.min(Math.max(18, 0.052 * vw), 34) : Math.max(20, 34 * c),
        tf: portrait ? 14 : Math.max(12, 15.5 * c),
        tb: portrait ? 20 : Math.max(18, 28 * c),
        ctaTop: portrait ? Math.max(76, 0.11 * vh) : ut + 108 * c,
        portrait,
        navFont: Math.max(12, 16 * c),
        navPadX: portrait ? 20 : Math.max(24, 42 * c),
        navPadTop: portrait ? 20 : Math.max(20, 28 * c),
      });

      fitWordmark(k0, portrait, c);

      if (diyaImgRef.current) {
        diyaImgRef.current.style.width = `${diyaFixedW}px`;
      }
      if (handImgRef.current) {
        handImgRef.current.style.width = `${handW}px`;
      }
    };

    const paintDom = () => {
      const introOffset = introCh.value * 0.276 * vh;

      // Hero layer & 6% zoom-out fade
      if (heroLayerRef.current) {
        heroLayerRef.current.style.opacity = String(heroCh.value.toFixed(4));
      }
      if (heroFrameRef.current) {
        const z = 1 + (1 - heroCh.value) * 0.06;
        heroFrameRef.current.style.transform = `translate3d(0, ${introOffset.toFixed(1)}px, 0) scale(${z.toFixed(4)})`;
      }

      // Diya cutout pinned across ALL four scenes
      if (diyaImgRef.current) {
        const x = jarX.value;
        const y = jarY.value;
        const w = jarW.value;
        const s = w / Math.max(1, diyaFixedW);
        const h = diyaFixedW * diyaAspectRef.current;
        const addIntro = stateRef.current === 0 ? introOffset : 0;
        diyaImgRef.current.style.transform = `translate3d(${(x - diyaFixedW / 2).toFixed(1)}px, ${(y - h + addIntro).toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
      }

      // Benefits panel & hand riding up with it and sliding out left
      if (beneLayerRef.current) {
        beneLayerRef.current.style.transform = `translate3d(0, ${((1 - beneCh.value) * 100).toFixed(2)}%, 0)`;
      }
      if (rowsRef.current) {
        rowsRef.current.style.opacity = String(rowsCh.value.toFixed(3));
      }
      if (handImgRef.current) {
        const hx = hx0 - handOutCh.value * (hx0 + 1.08 * handW);
        const hy = handTop + (1 - beneCh.value) * vh;
        handImgRef.current.style.transform = `translate3d(${hx.toFixed(1)}px, ${hy.toFixed(1)}px, 0)`;
        handImgRef.current.style.opacity = beneCh.value > 0.02 || handOutCh.value < 0.99 ? '1' : '0';
      }

      // Dark evening altar scene
      if (sceneLayerRef.current) {
        sceneLayerRef.current.style.transform = `translate3d(0, ${((1 - sceneCh.value) * 100).toFixed(2)}%, 0)`;
      }

      // Switch nav light immediately once target is the dark altar scene (sceneCh > 0.25)
      const isDark = stateRef.current === 3 || sceneCh.value > 0.25;
      setNavLight((curr) => (curr === isDark ? curr : isDark));
    };

    let rafId = 0;
    const tick = (now: number) => {
      rafId = 0;
      const a = jarX.step(now);
      const b = jarY.step(now);
      const c = jarW.step(now);
      const d = heroCh.step(now);
      const e = beneCh.step(now);
      const f = handOutCh.step(now);
      const g = rowsCh.step(now);
      const h = sceneCh.step(now);
      const i = introCh.step(now);
      paintDom();
      if (a || b || c || d || e || f || g || h || i) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const scheduleTick = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const snapToState = (idx: number) => {
      const k = maxK[idx];
      jarX.snap(k.x);
      jarY.snap(k.y);
      jarW.snap(k.w);
      heroCh.snap(idx === 0 ? 1 : 0);
      beneCh.snap(idx >= 2 ? 1 : 0);
      handOutCh.snap(idx >= 3 ? 1 : 0);
      rowsCh.snap(idx === 2 ? 1 : 0);
      sceneCh.snap(idx === 3 ? 1 : 0);
      setIngrOn(idx === 1);
      setBeneOn(idx === 2);
      setSceneOn(idx === 3);
      paintDom();
    };

    const go = (targetRaw: number, instant = false) => {
      const target = Math.max(0, Math.min(3, Math.round(targetRaw)));
      const prev = stateRef.current;
      stateRef.current = target;
      setCurrentScene(target);
      clearClassTimers();

      if (instant || prefersReduced) {
        introCh.snap(0);
        snapToState(target);
        return;
      }

      const now = performance.now();
      const k = maxK[target];
      const forward = target > prev;

      if (target === 0) {
        jarX.to(k.x, 1150, EJ, now);
        jarY.to(k.y, 1150, EJ, now);
        jarW.to(k.w, 1150, EJ, now);
        heroCh.to(1, 700, EP, now);
        beneCh.to(0, 650, EP, now);
        handOutCh.to(0, 450, EP, now);
        rowsCh.to(0, 350, EF, now);
        sceneCh.to(0, 600, EP, now);
        setIngrOn(false);
        setBeneOn(false);
        setSceneOn(false);
      } else if (target === 1) {
        jarX.to(k.x, 1150, EJ, now);
        jarY.to(k.y, 1150, EJ, now);
        jarW.to(k.w, 1150, EJ, now);
        heroCh.to(0, 700, EP, now);
        beneCh.to(0, 650, EP, now);
        sceneCh.to(0, 600, EP, now);
        rowsCh.to(0, 350, EF, now);
        handOutCh.to(0, 450, EP, now);
        setBeneOn(false);
        setSceneOn(false);
        setIngrOn(false);
        classTimerIds.push(window.setTimeout(() => setIngrOn(true), forward ? 900 : 550));
      } else if (target === 2) {
        jarX.to(k.x, 1150, EJ, now);
        jarY.to(k.y, 1150, EJ, now);
        jarW.to(k.w, 1150, EJ, now);
        heroCh.to(0, 500, EP, now);
        beneCh.to(1, 650, EP, now);
        sceneCh.to(0, 600, EP, now);
        if (prev === 3) {
          handOutCh.to(0, 650, EP, now, 150);
          rowsCh.to(1, 500, EF, now, 300);
        } else {
          handOutCh.to(0, 500, EP, now);
          rowsCh.to(1, 500, EF, now);
        }
        setIngrOn(false);
        setSceneOn(false);
        setBeneOn(false);
        classTimerIds.push(window.setTimeout(() => setBeneOn(true), forward ? 520 : 350));
      } else if (target === 3) {
        if (prev === 2) {
          // Exact continuous curved glide off the palm down onto the teakwood pedestal
          jarX.to(k.x, 700, EJ, now);
          jarY.to(k.y, 1600, EY, now);
          jarW.to(k.w, 1600, EJ, now);
        } else {
          jarX.to(k.x, 1150, EJ, now);
          jarY.to(k.y, 1150, EJ, now);
          jarW.to(k.w, 1150, EJ, now);
        }
        heroCh.to(0, 400, EP, now);
        handOutCh.to(1, 600, EP, now);
        rowsCh.to(0, 400, EF, now);
        sceneCh.to(1, 650, EP, now, 350);
        setIngrOn(false);
        setBeneOn(false);
        setSceneOn(false);
        classTimerIds.push(window.setTimeout(() => setSceneOn(true), 1250));
      }

      scheduleTick();
    };

    goRef.current = go;
    window.chintamani = {
      go: (n: number, instant = false) => go(n, instant),
      state: () => stateRef.current,
    };

    // Initial layout & snap to scene 0
    computeLayout();
    snapToState(0);

    // Input lock: 1 gesture = 1 complete stepped transition (1000ms lock)
    let lockUntil = 0;
    let lastWheelTs = 0;
    let lastWheelMag = 0;
    let wheelAccum = 0;
    let touchStartY: number | null = null;

    const tryStep = (dir: number) => {
      const now = performance.now();
      if (now < lockUntil) return;
      const next = Math.max(0, Math.min(3, stateRef.current + dir));
      if (next === stateRef.current) return;
      lockUntil = now + 1000;
      wheelAccum = 0;
      go(next);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = performance.now();
      const mag = Math.abs(e.deltaY);
      const isFresh = now - lastWheelTs > 160 || mag > lastWheelMag * 1.6 + 4;
      lastWheelTs = now;
      lastWheelMag = mag;
      if (isFresh) wheelAccum = 0;
      if (now < lockUntil) return;
      wheelAccum += e.deltaY;
      if (Math.abs(wheelAccum) > 24) {
        tryStep(Math.sign(wheelAccum));
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      touchStartY = e.touches[0]?.clientY ?? null;
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (touchStartY === null) return;
      const endY = e.changedTouches[0]?.clientY ?? touchStartY;
      const dy = touchStartY - endY;
      touchStartY = null;
      if (Math.abs(dy) > 40) {
        tryStep(Math.sign(dy));
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        tryStep(1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        tryStep(-1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        go(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        go(3);
      }
    };

    const onResize = () => {
      computeLayout();
      snapToState(stateRef.current);
    };

    stageEl.addEventListener('wheel', onWheel, { passive: false });
    stageEl.addEventListener('touchstart', onTouchStart, { passive: true });
    stageEl.addEventListener('touchmove', onTouchMove, { passive: false });
    stageEl.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);

    // Start the 1600 ms load intro once cutouts + fonts are ready
    if (assetsReady && !prefersReduced) {
      setIntroActive(true);
      introCh.snap(1);
      introCh.to(0, 1600, E_INTRO, performance.now());
      scheduleTick();
    } else if (assetsReady) {
      setIntroActive(true);
      introCh.snap(0);
      paintDom();
    }

    return () => {
      clearClassTimers();
      if (rafId) window.cancelAnimationFrame(rafId);
      stageEl.removeEventListener('wheel', onWheel);
      stageEl.removeEventListener('touchstart', onTouchStart);
      stageEl.removeEventListener('touchmove', onTouchMove);
      stageEl.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      delete window.chintamani;
    };
  }, [assetsReady]);

  const navLinks = [
    { label: 'Home', action: () => goRef.current(0), active: currentScene === 0 },
    { label: 'Materials', action: () => goRef.current(1), active: currentScene === 1 },
    { label: 'Craft', action: () => goRef.current(2), active: currentScene === 2 },
    { label: 'Altar', action: () => goRef.current(3), active: currentScene === 3 },
    { label: 'Shop', action: () => {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      onNavigate('/shop');
      window.requestAnimationFrame(() => window.scrollTo(0, 0));
    }, active: false },
  ];

  return (
    <div
      ref={stageRef}
      className={`hv-stage ${introActive ? 'hv-intro-done' : ''}`}
      data-scene={currentScene}
      data-testid="pinned-story-stage"
    >
      {/* 1. Calm 5-Link Editorial Nav (turns light #F6EEE2 on Scene 3) */}
      <nav
        ref={navRef}
        aria-label="Primary"
        className={`hv-nav ${navLight ? 'hv-nav--light' : ''}`}
        style={{
          fontSize: `${uiMetrics.navFont}px`,
          padding: `${uiMetrics.navPadTop}px ${uiMetrics.navPadX}px 0`,
        }}
      >
        {navLinks.map((link) => (
          <button
            key={link.label}
            type="button"
            onClick={link.action}
            className="hv-nav__link"
            aria-current={link.active ? 'step' : undefined}
          >
            {link.label}
          </button>
        ))}
      </nav>

      {/* 2. Hero Layer — Sunlit Morning Haze + Still Water + Basalt Rock + Pale Wordmark */}
      <div ref={heroLayerRef} className="hv-hero">
        <div ref={heroFrameRef} className="hv-hero-frame">
          <img
            src={hvHeroPlate}
            alt="Calm pale shallow water with centered matte basalt rock slab in warm morning haze"
            draggable={false}
            className="hv-plate-img"
          />
          {/* Subtle grounded contact shadow beneath elephant's four feet on basalt slab */}
          <div className="hv-rock-shadow" aria-hidden="true" />
        </div>
        <h1 ref={wordmarkRef} className="hv-wordmark">
          CHINTAMANI
        </h1>
      </div>

      {/* 3. Materials Layer — 5 Round Macro Chips Forming an Arch Around the Enlarged Diya */}
      <div
        ref={ingrLayerRef}
        className={`hv-ingr ${ingrOn ? 'hv-ingr--on' : ''}`}
        aria-hidden={!ingrOn}
      >
        {CHIPS.map((chip, idx) => {
          const pos = chipPositions[idx] ?? { x: chip.x, y: chip.y };
          return (
            <div
              key={chip.id}
              className="hv-chip"
              style={
                {
                  left: `${pos.x}px`,
                  top: `${pos.y}px`,
                  '--chip': `${uiMetrics.chip}px`,
                  '--cn': `${uiMetrics.cn}px`,
                  '--cs': `${uiMetrics.cs}px`,
                } as CSSProperties
              }
            >
              <div className="hv-chip__inner">
                <div className="hv-chip__disc">
                  <i
                    className="hv-sheet-crop"
                    style={{
                      backgroundImage: `url(${chip.sheet})`,
                      backgroundPosition: chip.pos,
                    }}
                  />
                </div>
                <span className="hv-chip__name">{chip.name}</span>
                <span className="hv-chip__line">{chip.line}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4. Craft & Benefits Layer — Warm Panel (#F2E6D3) + Staggered Macro Rows */}
      <div
        ref={beneLayerRef}
        className={`hv-bene ${beneOn ? 'hv-bene--on' : ''}`}
        aria-hidden={!beneOn}
      >
        <div
          ref={rowsRef}
          className="hv-rows"
          style={
            {
              left: `${uiMetrics.rowsLeft}px`,
              top: uiMetrics.rowsTop,
              right: uiMetrics.rowsRight,
              transform: uiMetrics.rowsTransform,
              '--rt': `${uiMetrics.rt}px`,
              '--rh': `${uiMetrics.rh}px`,
              '--rp': `${uiMetrics.rp}px`,
              '--rg': `${uiMetrics.rg}px`,
              '--rw': uiMetrics.portrait ? 'none' : `${uiMetrics.rw}px`,
            } as CSSProperties
          }
        >
          {BENEFITS.map((row, idx) => (
            <div
              key={row.id}
              className="hv-row"
              style={{ transitionDelay: beneOn ? `${idx * 0.12}s` : '0s' }}
            >
              <div className="hv-row__disc">
                <i
                  className="hv-sheet-crop"
                  style={{
                    backgroundImage: `url(${row.sheet})`,
                    backgroundPosition: row.pos,
                  }}
                />
              </div>
              <div className="hv-row__text">
                <h3>{row.title}</h3>
                <p>{row.body}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. Dark Evening Altar Layer (#211811) + Carved Teak Pedestal + Tagline & CTA */}
      <div
        ref={sceneLayerRef}
        className={`hv-scene ${sceneOn ? 'hv-scene--on' : ''}`}
        aria-hidden={!sceneOn}
      >
        <img
          src={hvAltarPlate}
          alt="Dark terracotta and espresso Indian home altar table at dusk with carved round teakwood pedestal and golden sunbeam"
          draggable={false}
          className="hv-plate-img"
        />
        {/* Warm ambient candle glow matching the lit elephant diya flame on dark plaster */}
        <div className="hv-flame-glow" aria-hidden="true" />
        {/* Grounded contact shadow on carved dark teak pedestal */}
        <div className="hv-pedestal-shadow" aria-hidden="true" />

        <div
          className="hv-cta"
          style={
            {
              top: `${uiMetrics.ctaTop}px`,
              '--th': `${uiMetrics.th}px`,
              '--tf': `${uiMetrics.tf}px`,
              '--tb': `${uiMetrics.tb}px`,
            } as CSSProperties
          }
        >
          <h2>
            FROM THE FOUNDRY,
            <br />
            TO YOUR ALTAR.
          </h2>
          <div className="hv-cta__actions">
            <button
              type="button"
              onClick={() => {
                document.documentElement.style.overflow = '';
                document.body.style.overflow = '';
                onNavigate('/shop');
                window.requestAnimationFrame(() => window.scrollTo(0, 0));
              }}
              className="hv-discover-btn"
            >
              Discover Collection
            </button>
          </div>
        </div>
      </div>

      {/* 6. Pinned Brass Pedestal Diya Cutout (z-5, ALWAYS on screen across all 4 scenes) */}
      <img
        ref={diyaImgRef}
        src={diyaSrc}
        alt="Unlacquered sand-cast solid antique-brass pedestal diya oil lamp"
        draggable={false}
        className="hv-diya"
      />

      {/* 7. Open-Palm South Asian Hand Cutout (z-6, drawn IN FRONT of diya base!) */}
      <img
        ref={handImgRef}
        src={handSrc}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="hv-hand"
      />

      {/* Subtle Bottom Scene Indicator (minimalist clickable 4-dot rail) */}
      <div
        className={`hv-dots ${navLight ? 'hv-dots--light' : ''}`}
        aria-label="Story scenes"
      >
        {[0, 1, 2, 3].map((idx) => (
          <button
            key={idx}
            type="button"
            aria-label={`Jump to scene ${idx + 1}`}
            aria-current={currentScene === idx ? 'step' : undefined}
            onClick={() => goRef.current(idx)}
            className={`hv-dots__btn ${currentScene === idx ? 'hv-dots__btn--active' : ''}`}
          />
        ))}
      </div>
    </div>
  );
}
