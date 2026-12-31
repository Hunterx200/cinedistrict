import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { Movie, Showtime } from '../types/cinema';
import { SEAT_TIERS } from '../data/theatres';
import { enrichOpenMovieTrailer } from '../services/openMovies';
import { Eye, Compass, Video, ArrowUpFromLine, Crown, Sun, Volume2, VolumeX, Play } from 'lucide-react';

export type CameraPreset = 'overview' | 'seat' | 'stage' | 'balcony' | 'birdseye';

interface CinemaHall3DProps {
  movie: Movie;
  showtime: Showtime;
  occupiedSeats: Set<string>;
  selectedSeats: string[];
  onToggleSeat: (seatId: string) => void;
  getTierPrice: (basePrice: number) => number;
  externalCameraRequest?: { preset: CameraPreset; seatId?: string; nonce: number } | null;
}

const COLS = 12;

// Physical row layout from front (nearest screen) to back (balcony)
const ROW_ORDER = ['J', 'H', 'G', 'F', 'E', 'D', 'C', 'B', 'A'] as const;

// Interior hall boundaries (keeps camera & near-plane inside walls, floor, ceiling, and screen)
const HALL_BOUNDS = {
  minX: -11.3,
  maxX: 11.3,
  minY: 1.1,
  maxY: 12.6,
  minZ: -12.8,
  maxZ: 13.0,
};

function getMinHeightAboveSeatsAndBalcony(x: number, z: number): number {
  if (Math.abs(x) > 10.4) return HALL_BOUNDS.minY;
  if (z < -6.5) return HALL_BOUNDS.minY;
  if (z > 6.2) return 5.5; // Above Royal Recliner balcony slab
  // Linearly follows the tiered stadium seating slope
  const t = (z + 6.5) / 12.7;
  return HALL_BOUNDS.minY + t * 3.4;
}

function clampCameraToHall(camera: THREE.PerspectiveCamera, target: THREE.Vector3) {
  target.x = THREE.MathUtils.clamp(target.x, -9.0, 9.0);
  target.y = THREE.MathUtils.clamp(target.y, 0.8, 8.5);
  target.z = THREE.MathUtils.clamp(target.z, -12.2, 10.5);

  camera.position.x = THREE.MathUtils.clamp(camera.position.x, HALL_BOUNDS.minX, HALL_BOUNDS.maxX);
  camera.position.z = THREE.MathUtils.clamp(camera.position.z, HALL_BOUNDS.minZ, HALL_BOUNDS.maxZ);
  const minY = getMinHeightAboveSeatsAndBalcony(camera.position.x, camera.position.z);
  camera.position.y = THREE.MathUtils.clamp(camera.position.y, minY, HALL_BOUNDS.maxY);
}

interface SeatCoords {
  id: string;
  row: string;
  col: number;
  tierLabel: string;
  basePrice: number;
  isRecliner: boolean;
  position: THREE.Vector3;
}

function drawAuditoriumScreen(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  movie: Movie,
  showtime: Showtime,
  elapsedSec: number,
  posterImg?: HTMLImageElement
) {
  // Cinematic gradient backdrop
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, movie.posterTheme.from);
  grad.addColorStop(0.5, movie.posterTheme.via);
  grad.addColorStop(1, '#07090F');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Draw movie poster cleanly (contain-fit so it never crops or stretches)
  if (posterImg && posterImg.complete && posterImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    const zoom = 1.0 + 0.03 * Math.sin(elapsedSec * 0.35);
    const scale = Math.min(canvas.width / posterImg.naturalWidth, canvas.height / posterImg.naturalHeight) * zoom;
    const w = posterImg.naturalWidth * scale;
    const h = posterImg.naturalHeight * scale;
    ctx.drawImage(posterImg, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    ctx.restore();
  }

  // Dark theatrical vignette
  const vig = ctx.createLinearGradient(0, 0, 0, canvas.height);
  vig.addColorStop(0, 'rgba(0,0,0,0.55)');
  vig.addColorStop(0.45, 'rgba(0,0,0,0.2)');
  vig.addColorStop(1, 'rgba(0,0,0,0.88)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Top format badge
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(canvas.width / 2 - 140, 26, 280, 30);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 14px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `NOW PLAYING TRAILER  •  ${showtime.format.toUpperCase()}`,
    canvas.width / 2,
    46
  );

  // Movie Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 40px Inter, sans-serif';
  ctx.fillText(movie.title.toUpperCase(), canvas.width / 2, canvas.height - 120);

  // Cycling Trailer Scene Caption
  const captions = movie.trailerCaptions.length > 0 ? movie.trailerCaptions : [movie.tagline];
  const captionIdx = Math.floor(elapsedSec / 3.5) % captions.length;
  ctx.fillStyle = movie.posterTheme.accent;
  ctx.font = 'italic 20px Inter, sans-serif';
  ctx.fillText(`“${captions[captionIdx]}”`, canvas.width / 2, canvas.height - 76);

  // Bottom progress bar & timecode
  const progressPct = ((elapsedSec % 14) / 14);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(48, canvas.height - 34, canvas.width - 96, 4);
  ctx.fillStyle = movie.posterTheme.accent;
  ctx.fillRect(48, canvas.height - 34, (canvas.width - 96) * progressPct, 4);

  const secs = Math.floor(elapsedSec % 134);
  const mm = String(Math.floor(secs / 60)).padStart(2, '0');
  const ss = String(secs % 60).padStart(2, '0');
  ctx.fillStyle = '#D4D4D8';
  ctx.font = '600 12px Inter, sans-serif';
  ctx.fillText(`${mm}:${ss} / 02:14  •  ${showtime.screen.toUpperCase()}`, canvas.width / 2, canvas.height - 14);
}

function createScreenCanvasTexture(movie: Movie, showtime: Showtime) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 360;
  const ctx = canvas.getContext('2d')!;
  let posterImg: HTMLImageElement | undefined;

  drawAuditoriumScreen(ctx, canvas, movie, showtime, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  if (movie.posterImage) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      posterImg = img;
      drawAuditoriumScreen(ctx, canvas, movie, showtime, 0, posterImg);
      texture.needsUpdate = true;
    };
    img.src = movie.posterImage;
  }

  return {
    texture,
    update: (elapsedSec: number) => {
      drawAuditoriumScreen(ctx, canvas, movie, showtime, elapsedSec, posterImg);
      texture.needsUpdate = true;
    },
  };
}

export const CinemaHall3D: React.FC<CinemaHall3DProps> = ({
  movie,
  showtime,
  occupiedSeats,
  selectedSeats,
  onToggleSeat,
  getTierPrice,
  externalCameraRequest,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [povSeatId, setPovSeatId] = useState<string>('E6');
  const [hoveredSeat, setHoveredSeat] = useState<SeatCoords | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isTrailerMuted, setIsTrailerMuted] = useState(true);
  const [houseLightsOn, setHouseLightsOn] = useState(false);
  const [isTouring, setIsTouring] = useState(false);
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
  const overheadLightRef = useRef<THREE.DirectionalLight | null>(null);

  // Refs for latest callbacks & state inside Three.js loop
  const onToggleSeatRef = useRef(onToggleSeat);
  onToggleSeatRef.current = onToggleSeat;
  const occupiedRef = useRef(occupiedSeats);
  occupiedRef.current = occupiedSeats;
  const selectedRef = useRef(selectedSeats);
  selectedRef.current = selectedSeats;

  // Compute 3D seat coordinates
  const seatLayout = useMemo(() => {
    const map = new Map<string, SeatCoords>();
    ROW_ORDER.forEach((row, rIdx) => {
      const tier = SEAT_TIERS.find((t) => t.rows.includes(row))!;
      const isRecliner = tier.id === 'RECLINER';

      // Tiered Z and Y elevation
      const baseZ = -5.6 + rIdx * 1.78 + (isRecliner ? 0.9 : 0);
      const baseY = 0.35 + rIdx * 0.54 + (isRecliner ? 0.45 : 0);

      for (let c = 1; c <= COLS; c++) {
        // Center aisle gap between col 6 and 7
        const sideOffset = c <= 6 ? c - 6.5 - 0.55 : c - 6.5 + 0.55;
        const x = sideOffset * (isRecliner ? 1.24 : 1.12);
        // Subtle stadium arc
        const arcZ = Math.abs(sideOffset) * 0.08;
        const id = `${row}${c}`;
        map.set(id, {
          id,
          row,
          col: c,
          tierLabel: tier.label,
          basePrice: tier.basePrice,
          isRecliner,
          position: new THREE.Vector3(x, baseY, baseZ - arcZ),
        });
      }
    });
    return map;
  }, []);

  // Keep POV seat synced to latest selected seat when user picks one
  useEffect(() => {
    if (selectedSeats.length > 0) {
      setPovSeatId(selectedSeats[selectedSeats.length - 1]);
    }
  }, [selectedSeats]);

  // Camera target animation refs
  const targetCamPosRef = useRef(new THREE.Vector3(8.8, 7.8, 11.6));
  const targetLookAtRef = useRef(new THREE.Vector3(0, 5.2, -6.0));
  const isAnimatingCamRef = useRef(false);

  const applyCameraPreset = (preset: CameraPreset, customSeatId?: string) => {
    setCameraPreset(preset);
    const activeSeat = customSeatId || povSeatId;

    if (preset === 'overview') {
      targetCamPosRef.current.set(8.8, 7.8, 11.6);
      targetLookAtRef.current.set(0, 5.2, -6.0);
    } else if (preset === 'seat') {
      const seat = seatLayout.get(activeSeat) || seatLayout.get('E6')!;
      targetCamPosRef.current.set(
        seat.position.x,
        seat.position.y + 1.18,
        seat.position.z - 0.1
      );
      targetLookAtRef.current.set(0, 6.85, -14.2);
    } else if (preset === 'stage') {
      targetCamPosRef.current.set(0, 3.4, -12.0);
      targetLookAtRef.current.set(0, 3.1, 4.2);
    } else if (preset === 'balcony') {
      targetCamPosRef.current.set(-6.8, 8.2, 12.0);
      targetLookAtRef.current.set(0, 6.2, -12.0);
    } else if (preset === 'birdseye') {
      targetCamPosRef.current.set(0, 12.5, 1.5);
      targetLookAtRef.current.set(0, 1.2, -2.5);
    }
    isAnimatingCamRef.current = true;
  };

  // Re-aim if user switches POV seat while already in 'seat' view
  useEffect(() => {
    if (cameraPreset === 'seat') {
      applyCameraPreset('seat', povSeatId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [povSeatId]);

  // Handle external camera requests (e.g. clicking a selected seat chip)
  useEffect(() => {
    if (externalCameraRequest) {
      if (externalCameraRequest.seatId) {
        setPovSeatId(externalCameraRequest.seatId);
      }
      setIsTouring(false);
      applyCameraPreset(externalCameraRequest.preset, externalCameraRequest.seatId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCameraRequest?.nonce]);

  // Sync house lights intensity
  useEffect(() => {
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity = houseLightsOn ? 1.25 : 0.55;
    }
    if (overheadLightRef.current) {
      overheadLightRef.current.intensity = houseLightsOn ? 1.55 : 0.85;
    }
  }, [houseLightsOn]);

  // Tour mode auto-cycle
  useEffect(() => {
    if (!isTouring) return;
    const sequence: CameraPreset[] = ['overview', 'balcony', 'seat', 'stage'];
    let idx = 0;
    const timer = setInterval(() => {
      idx = (idx + 1) % sequence.length;
      applyCameraPreset(sequence[idx]);
    }, 3200);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTouring]);

  // Three.js scene setup
  const seatMeshesRef = useRef<Map<string, { cushion: THREE.Mesh; back: THREE.Mesh }>>(new Map());

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const hasYtTrailer = Boolean(movie.youtubeTrailerId);
    const hasItunesVideo = !hasYtTrailer && movie.id.startsWith('itunes-') && Boolean(movie.trailerVideoUrl);
    const hasCssScreen = hasYtTrailer || hasItunesVideo;
    // Transparent WebGL background when CSS3D trailer screen sits behind it
    scene.background = hasCssScreen ? null : new THREE.Color('#07090E');
    scene.fog = new THREE.FogExp2('#07090E', 0.016);

    const camera = new THREE.PerspectiveCamera(
      52,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    camera.position.copy(targetCamPosRef.current);

    // Layer 1 (behind WebGL): CSS3DRenderer for the live trailer on the 3D screen
    const cssScene = new THREE.Scene();
    const cssRenderer = new CSS3DRenderer();
    cssRenderer.setSize(container.clientWidth, container.clientHeight);
    cssRenderer.domElement.style.position = 'absolute';
    cssRenderer.domElement.style.top = '0';
    cssRenderer.domElement.style.left = '0';
    cssRenderer.domElement.style.zIndex = '1';
    cssRenderer.domElement.style.pointerEvents = 'none';

    const screenDiv = document.createElement('div');
    screenDiv.style.width = '1280px';
    screenDiv.style.height = '720px';
    screenDiv.style.background = '#050608';
    screenDiv.style.overflow = 'hidden';
    screenDiv.style.borderRadius = '16px';
    screenDiv.style.border = `3px solid ${movie.posterTheme.accent}`;
    screenDiv.style.transition = 'opacity 150ms linear';

    let ytMessageHandler: ((ev: MessageEvent) => void) | null = null;
    let isDisposed = false;

    if (hasYtTrailer && movie.youtubeTrailerId) {
      let currentYtId = movie.youtubeTrailerId;
      const failedYtIds = new Set<string>();
      const buildYtUrl = (id: string) =>
        `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&playsinline=1&loop=1&playlist=${id}&rel=0&modestbranding=1&controls=0&iv_load_policy=3&cc_load_policy=0&fs=0&disablekb=1&enablejsapi=1`;

      const iframe = document.createElement('iframe');
      iframe.style.width = '100%';
      iframe.style.height = '100%';
      iframe.style.border = 'none';
      iframe.style.pointerEvents = 'none';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
      iframe.onload = () => {
        iframe.contentWindow?.postMessage(JSON.stringify({ event: 'listening' }), '*');
      };
      iframe.src = buildYtUrl(currentYtId);
      screenDiv.appendChild(iframe);
      ytIframeRef.current = iframe;

      ytMessageHandler = (ev: MessageEvent) => {
        if (isDisposed || typeof ev.origin !== 'string' || !ev.origin.includes('youtube.com')) return;
        try {
          const data = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
          if (data?.event === 'onError' && currentYtId) {
            failedYtIds.add(currentYtId);
            enrichOpenMovieTrailer(movie, failedYtIds)
              .then((enriched) => {
                if (isDisposed) return;
                if (enriched.youtubeTrailerId && enriched.youtubeTrailerId !== currentYtId) {
                  currentYtId = enriched.youtubeTrailerId;
                  iframe.src = buildYtUrl(currentYtId);
                } else {
                  ytIframeRef.current = null;
                  screenDiv.innerHTML = '';
                  if (movie.posterImage) {
                    const img = document.createElement('img');
                    img.src = movie.posterImage;
                    img.alt = movie.title;
                    img.style.width = '100%';
                    img.style.height = '100%';
                    img.style.objectFit = 'cover';
                    screenDiv.appendChild(img);
                  }
                }
              })
              .catch(() => {
                if (isDisposed) return;
                ytIframeRef.current = null;
                screenDiv.innerHTML = '';
                if (movie.posterImage) {
                  const img = document.createElement('img');
                  img.src = movie.posterImage;
                  img.alt = movie.title;
                  img.style.width = '100%';
                  img.style.height = '100%';
                  img.style.objectFit = 'cover';
                  screenDiv.appendChild(img);
                }
              });
          }
        } catch {
          // ignore non-JSON messages
        }
      };
      window.addEventListener('message', ytMessageHandler);
    } else if (hasItunesVideo && movie.trailerVideoUrl) {
      const videoEl = document.createElement('video');
      videoEl.style.width = '100%';
      videoEl.style.height = '100%';
      videoEl.style.objectFit = 'cover';
      videoEl.src = movie.trailerVideoUrl;
      videoEl.autoplay = true;
      videoEl.muted = true;
      videoEl.loop = true;
      videoEl.playsInline = true;
      screenDiv.appendChild(videoEl);
      htmlVideoRef.current = videoEl;
      videoEl.play().catch(() => {});
    }

    if (hasCssScreen) {
      const cssObject = new CSS3DObject(screenDiv);
      // Center at y=6.85, scale 0.0155 -> 19.84m x 11.16m (sits cleanly above 0.7m stage & below 13.5m ceiling)
      cssObject.position.set(0, 6.85, -14.2);
      cssObject.scale.set(0.0155, 0.0155, 0.0155);
      cssScene.add(cssObject);
      container.appendChild(cssRenderer.domElement);
    }

    // Layer 2 (on top): WebGLRenderer for 3D auditorium, seats, risers, and walls
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: hasCssScreen,
      powerPreference: 'default',
    });
    if (hasCssScreen) {
      renderer.setClearColor(0x000000, 0);
    }
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.top = '0';
    renderer.domElement.style.left = '0';
    renderer.domElement.style.zIndex = '2';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.copy(targetLookAtRef.current);
    controls.minDistance = 1.5;
    controls.maxDistance = 24;
    controls.maxPolarAngle = Math.PI * 0.49;

    // Stop auto-lerp if user manually grabs the camera
    const stopLerp = () => {
      isAnimatingCamRef.current = false;
    };
    controls.addEventListener('start', stopLerp);

    // Lighting
    const ambient = new THREE.AmbientLight('#B8C4E0', houseLightsOn ? 1.25 : 0.55);
    scene.add(ambient);
    ambientLightRef.current = ambient;

    const overheadLight = new THREE.DirectionalLight('#FFFFFF', houseLightsOn ? 1.55 : 0.85);
    overheadLight.position.set(6, 18, 10);
    scene.add(overheadLight);
    overheadLightRef.current = overheadLight;

    const screenGlowLight = new THREE.PointLight(movie.posterTheme.accent, 3.2, 34, 1.4);
    screenGlowLight.position.set(0, 5.4, -12.5);
    scene.add(screenGlowLight);

    const warmBalconyLight = new THREE.PointLight('#F59E0B', 1.4, 22);
    warmBalconyLight.position.set(0, 9.5, 9.0);
    scene.add(warmBalconyLight);

    // Auditorium Floor & Side Walls
    const floorGeo = new THREE.PlaneGeometry(34, 34);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#0C0F18',
      roughness: 0.9,
      metalness: 0.1,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -1);
    scene.add(floor);

    // Acoustic side walls with subtle vertical ribs
    const wallMat = new THREE.MeshStandardMaterial({
      color: '#101420',
      roughness: 0.85,
      metalness: 0.15,
    });
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 13.5, 30), wallMat);
    leftWall.position.set(-12.5, 6.75, -1);
    scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 13.5, 30), wallMat);
    rightWall.position.set(12.5, 6.75, -1);
    scene.add(rightWall);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(25.5, 13.5, 0.5), wallMat);
    backWall.position.set(0, 6.75, 14.0);
    scene.add(backWall);

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(25.5, 30),
      new THREE.MeshStandardMaterial({ color: '#090B12', roughness: 0.95 })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 13.5, -1);
    scene.add(ceiling);

    // Wall sconce LED strips
    const sconceMat = new THREE.MeshBasicMaterial({ color: '#F84464' });
    [-8, -2, 4, 9].forEach((zPos) => {
      const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.8, 0.15), sconceMat);
      stripL.position.set(-12.2, 4.5, zPos);
      scene.add(stripL);

      const stripR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.8, 0.15), sconceMat);
      stripR.position.set(12.2, 4.5, zPos);
      scene.add(stripR);
    });

    // Curved Cinema Screen (used when no YouTube embed, or as fallback frame)
    const screenController = createScreenCanvasTexture(movie, showtime);
    const screenTex = screenController.texture;

    const screenGeo = new THREE.CylinderGeometry(
      24,
      24,
      11.0,
      28,
      1,
      true,
      Math.PI - 0.43,
      0.86
    );
    const screenMat = new THREE.MeshBasicMaterial({
      map: screenTex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: hasCssScreen ? 0.0 : 1.0,
      depthWrite: !hasCssScreen,
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    // Position cylinder center at z = 9.8 so arc sits around z = -14.2
    screenMesh.position.set(0, 6.85, 9.8);
    if (!hasCssScreen) {
      scene.add(screenMesh);
    }

    // Stage apron under screen + glowing cyan LED edge strip
    const stageMesh = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.7, 3.2),
      new THREE.MeshStandardMaterial({ color: '#141824', roughness: 0.7 })
    );
    stageMesh.position.set(0, 0.35, -13.0);
    scene.add(stageMesh);

    const stageLed = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.08, 0.1),
      new THREE.MeshBasicMaterial({ color: '#2DD4BF' })
    );
    stageLed.position.set(0, 0.72, -11.4);
    scene.add(stageLed);

    // Velvet stage curtains flanking the screen + green EXIT sign
    const curtainMat = new THREE.MeshStandardMaterial({ color: '#6E141C', roughness: 0.85 });
    const curtainL = new THREE.Mesh(new THREE.BoxGeometry(1.4, 12.2, 0.8), curtainMat);
    curtainL.position.set(-10.8, 6.4, -13.9);
    scene.add(curtainL);

    const curtainR = new THREE.Mesh(new THREE.BoxGeometry(1.4, 12.2, 0.8), curtainMat);
    curtainR.position.set(10.8, 6.4, -13.9);
    scene.add(curtainR);

    const exitSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.45, 0.9),
      new THREE.MeshBasicMaterial({ color: '#22C55E' })
    );
    exitSign.position.set(-12.15, 4.2, -10.5);
    scene.add(exitSign);

    // Stepped Risers & LED Aisle Strips for each Row
    const riserMat = new THREE.MeshStandardMaterial({ color: '#131724', roughness: 0.85 });
    const ledMat = new THREE.MeshBasicMaterial({ color: '#38BDF8' });

    ROW_ORDER.forEach((row, rIdx) => {
      const isRecliner = row === 'A' || row === 'B';
      const baseZ = -5.6 + rIdx * 1.78 + (isRecliner ? 0.9 : 0);
      const baseY = 0.35 + rIdx * 0.54 + (isRecliner ? 0.45 : 0);

      const riser = new THREE.Mesh(
        new THREE.BoxGeometry(19.5, baseY, isRecliner ? 2.1 : 1.7),
        riserMat
      );
      riser.position.set(0, baseY / 2, baseZ);
      scene.add(riser);

      // Subtle aisle step LEDs
      const ledL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.9), ledMat);
      ledL.position.set(-0.55, baseY + 0.03, baseZ);
      scene.add(ledL);

      const ledR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.9), ledMat);
      ledR.position.set(0.55, baseY + 0.03, baseZ);
      scene.add(ledR);
    });

    // Build Interactive 3D Seats
    const cushionGeo = new THREE.BoxGeometry(0.76, 0.2, 0.72);
    const backGeo = new THREE.BoxGeometry(0.76, 0.78, 0.18);
    const reclinerCushionGeo = new THREE.BoxGeometry(0.92, 0.24, 0.88);
    const reclinerBackGeo = new THREE.BoxGeometry(0.92, 0.92, 0.22);
    const armGeo = new THREE.BoxGeometry(0.1, 0.26, 0.65);
    const armMat = new THREE.MeshStandardMaterial({ color: '#1A1F2E', roughness: 0.6 });

    const interactableMeshes: THREE.Mesh[] = [];
    const seatMeshes = new Map<string, { cushion: THREE.Mesh; back: THREE.Mesh }>();

    seatLayout.forEach((seat) => {
      const group = new THREE.Group();
      group.position.copy(seat.position);

      const mat = new THREE.MeshStandardMaterial({
        color: '#10B981',
        roughness: 0.45,
        metalness: 0.15,
      });

      const cushion = new THREE.Mesh(
        seat.isRecliner ? reclinerCushionGeo : cushionGeo,
        mat
      );
      cushion.position.set(0, 0.24, 0);
      cushion.userData = { seatId: seat.id };

      const back = new THREE.Mesh(
        seat.isRecliner ? reclinerBackGeo : backGeo,
        mat
      );
      back.position.set(0, seat.isRecliner ? 0.66 : 0.6, 0.3);
      back.rotation.x = 0.14;
      back.userData = { seatId: seat.id };

      const armOffset = seat.isRecliner ? 0.48 : 0.4;
      const armL = new THREE.Mesh(armGeo, armMat);
      armL.position.set(-armOffset, 0.36, 0.02);
      const armR = new THREE.Mesh(armGeo, armMat);
      armR.position.set(armOffset, 0.36, 0.02);

      group.add(cushion, back, armL, armR);
      scene.add(group);

      interactableMeshes.push(cushion, back);
      seatMeshes.set(seat.id, { cushion, back });
    });
    seatMeshesRef.current = seatMeshes;

    // Raycasting for Hover & Click
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const getHitSeatId = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactableMeshes, false);
      if (hits.length > 0) {
        return (hits[0].object.userData?.seatId as string) || null;
      }
      return null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const seatId = getHitSeatId(e.clientX, e.clientY);
      if (seatId) {
        const seat = seatLayout.get(seatId) || null;
        setHoveredSeat(seat);
        const rect = renderer.domElement.getBoundingClientRect();
        setTooltipPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
        renderer.domElement.style.cursor = occupiedRef.current.has(seatId)
          ? 'not-allowed'
          : 'pointer';
      } else {
        setHoveredSeat(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return; // Was a drag/orbit, not a click
      const seatId = getHitSeatId(e.clientX, e.clientY);
      if (seatId && !occupiedRef.current.has(seatId)) {
        onToggleSeatRef.current(seatId);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    // Resize observer
    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
      if (hasCssScreen) {
        cssRenderer.setSize(container.clientWidth, container.clientHeight);
      }
    };
    window.addEventListener('resize', handleResize);

    // Animation loop
    let animId = 0;
    let lastScreenDraw = 0;
    const startTime = performance.now();
    const screenCenter = new THREE.Vector3(0, 6.85, -14.2);
    const camDir = new THREE.Vector3();
    const toScreen = new THREE.Vector3();

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);

      if (isAnimatingCamRef.current) {
        // Move camera along a straight line to target (avoids curved OrbitControls arcs cutting walls)
        camera.position.lerp(targetCamPosRef.current, 0.12);
        controls.target.lerp(targetLookAtRef.current, 0.12);
        clampCameraToHall(camera, controls.target);
        camera.lookAt(controls.target);

        if (
          camera.position.distanceTo(targetCamPosRef.current) < 0.05 &&
          controls.target.distanceTo(targetLookAtRef.current) < 0.05
        ) {
          camera.position.copy(targetCamPosRef.current);
          controls.target.copy(targetLookAtRef.current);
          isAnimatingCamRef.current = false;
        }
      } else {
        controls.update();
        clampCameraToHall(camera, controls.target);
      }

      // Fade out screen/trailer when far off-axis or blocked
      camera.getWorldDirection(camDir);
      toScreen.subVectors(screenCenter, camera.position).normalize();
      const alignment = camDir.dot(toScreen);
      const targetOpacity =
        alignment < 0.25 ? 0.08 : THREE.MathUtils.clamp((alignment - 0.25) * 1.6, 0.08, 1.0);

      if (hasCssScreen) {
        screenDiv.style.opacity = String(targetOpacity);
        screenGlowLight.intensity = 3.2 * targetOpacity;
        cssRenderer.render(cssScene, camera);
      } else {
        screenMat.opacity = THREE.MathUtils.lerp(screenMat.opacity, targetOpacity, 0.1);
        screenGlowLight.intensity = 3.2 * screenMat.opacity;
        if (screenMat.opacity > 0.18 && now - lastScreenDraw > 66) {
          lastScreenDraw = now;
          screenController.update((now - startTime) / 1000);
        }
      }

      renderer.render(scene, camera);
    };
    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', stopLerp);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      ytIframeRef.current = null;
      if (htmlVideoRef.current) {
        htmlVideoRef.current.pause();
        htmlVideoRef.current.removeAttribute('src');
        htmlVideoRef.current = null;
      }
      if (ytMessageHandler) {
        window.removeEventListener('message', ytMessageHandler);
      }
      isDisposed = true;
      screenTex.dispose();
      renderer.dispose();
      if (cssRenderer.domElement.parentNode === container) {
        container.removeChild(cssRenderer.domElement);
      }
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [movie.id, movie.youtubeTrailerId, movie.trailerVideoUrl, showtime.id]);

  // Sync seat colors whenever selection / occupied changes
  useEffect(() => {
    seatMeshesRef.current.forEach(({ cushion }, seatId) => {
      const mat = cushion.material as THREE.MeshStandardMaterial;
      if (occupiedSeats.has(seatId)) {
        mat.color.set('#27272A');
        mat.emissive.set('#000000');
      } else if (selectedSeats.includes(seatId)) {
        mat.color.set('#2DD4BF');
        mat.emissive.set('#0F766E');
      } else {
        const row = seatId[0];
        if (row === 'A' || row === 'B') {
          mat.color.set('#EAB308'); // Royal Recliner (Amber/Gold)
        } else if (row === 'C' || row === 'D' || row === 'E' || row === 'F') {
          mat.color.set('#10B981'); // Prime (Emerald)
        } else {
          mat.color.set('#3B82F6'); // Classic (Blue)
        }
        mat.emissive.set('#000000');
      }
    });
  }, [occupiedSeats, selectedSeats]);

  const cameraButtons: { id: CameraPreset; label: string; icon: React.ElementType }[] = [
    { id: 'overview', label: 'Overview', icon: Compass },
    { id: 'stage', label: 'From stage', icon: Video },
    { id: 'balcony', label: 'Balcony', icon: Crown },
    { id: 'birdseye', label: "Bird's eye", icon: ArrowUpFromLine },
    { id: 'seat', label: 'My seat', icon: Eye },
  ];

  return (
    <div className="relative w-full h-full bg-[#07090E] overflow-hidden">
      {/* 3D WebGL + CSS3D Viewport */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Floating Top-Center Camera Pills (matching reference UI) */}
      <div className="pointer-events-none absolute top-3.5 left-1/2 -translate-x-1/2 z-20 max-w-[94%] overflow-x-auto no-scrollbar">
        <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-full bg-black/75 border border-white/15 shadow-xl">
          {cameraButtons.map(({ id, label }) => {
            const active = !isTouring && cameraPreset === id;
            return (
              <button
                key={id}
                onClick={() => {
                  setIsTouring(false);
                  applyCameraPreset(id);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-black shadow'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            );
          })}
          <button
            onClick={() => setIsTouring((t) => !t)}
            className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
              isTouring ? 'bg-[#F84464] text-white' : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Tour</span>
          </button>
        </div>
      </div>

      {/* Hover Seat Tooltip */}
      {hoveredSeat && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-2 rounded-xl bg-black/85 border border-white/15 text-xs shadow-xl -translate-x-1/2 -translate-y-full"
          style={{ left: tooltipPos.x, top: Math.max(56, tooltipPos.y - 12) }}
        >
          <div className="flex items-center gap-2 font-bold text-white">
            <span>Seat {hoveredSeat.id}</span>
            <span className="text-[#2DD4BF]">₹{getTierPrice(hoveredSeat.basePrice)}</span>
          </div>
          <div className="text-[10px] text-zinc-400">
            {occupiedSeats.has(hoveredSeat.id) ? 'Booked' : hoveredSeat.tierLabel}
          </div>
        </div>
      )}

      {/* Bottom-Left Subtle Orbit Hint */}
      <div className="pointer-events-none hidden sm:block absolute bottom-3 left-4 z-20 text-[11px] text-zinc-400/80">
        Drag to orbit • Scroll to zoom • Click any seat to select
      </div>

      {/* Floating Bottom-Right House Lights & Sound Pills (matching reference UI) */}
      <div className="absolute bottom-3 right-3 z-20 flex items-center gap-2">
        <button
          onClick={() => setHouseLightsOn((h) => !h)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
            houseLightsOn
              ? 'bg-amber-300 text-black border-amber-200'
              : 'bg-white text-black border-white'
          }`}
        >
          <Sun className="w-3.5 h-3.5" />
          <span>House lights</span>
        </button>

        {(movie.youtubeTrailerId || (movie.id.startsWith('itunes-') && movie.trailerVideoUrl)) && (
          <button
            onClick={() => {
              const nextMuted = !isTrailerMuted;
              setIsTrailerMuted(nextMuted);
              const iframe = ytIframeRef.current;
              if (iframe?.contentWindow) {
                iframe.contentWindow.postMessage(
                  JSON.stringify({
                    event: 'command',
                    func: nextMuted ? 'mute' : 'unMute',
                    args: [],
                  }),
                  '*'
                );
              }
              if (htmlVideoRef.current) {
                htmlVideoRef.current.muted = nextMuted;
                htmlVideoRef.current.play().catch(() => {});
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-black/80 text-white border border-white/20 hover:bg-black cursor-pointer"
          >
            {isTrailerMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-400" />}
            <span>{isTrailerMuted ? 'HD • Mute' : 'HD • Sound'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
