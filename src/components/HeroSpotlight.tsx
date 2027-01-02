import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Movie } from '../types/cinema';
import { ChevronLeft, ChevronRight, Play, Star } from 'lucide-react';
import { resolveMoviePoster } from '../services/posterResolver';

interface HeroSpotlightProps {
  featuredMovies: Movie[];
  onBookMovie: (movie: Movie) => void;
  onOpenMovie: (movie: Movie) => void;
}

function drawHeroScreenCanvas(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  movie: Movie,
  img?: HTMLImageElement
) {
  const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  grad.addColorStop(0, movie.posterTheme.from);
  grad.addColorStop(0.55, movie.posterTheme.via);
  grad.addColorStop(1, '#07090F');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (img && img.complete && img.naturalWidth > 0) {
    // Full-bleed cover crop so hero posters fill the cinema lightbox without dark bars
    const scale = Math.max(canvas.width / img.naturalWidth, canvas.height / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);

    // Subtle cinema vignette & bottom depth gradient
    const vignette = ctx.createLinearGradient(0, 0, 0, canvas.height);
    vignette.addColorStop(0, 'rgba(7, 9, 15, 0.14)');
    vignette.addColorStop(0.55, 'rgba(7, 9, 15, 0)');
    vignette.addColorStop(1, 'rgba(7, 9, 15, 0.45)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    const [mainPart, subPart] = movie.title.includes(':')
      ? movie.title.split(':').map((s) => s.trim())
      : [movie.title, ''];

    ctx.textAlign = 'center';
    if (movie.nativeTitle) {
      ctx.fillStyle = movie.posterTheme.accent;
      ctx.font = 'bold 22px Inter, sans-serif';
      ctx.fillText(movie.nativeTitle, canvas.width / 2, canvas.height / 2 - 42, canvas.width - 48);
    }

    const logoGrad = ctx.createLinearGradient(0, canvas.height / 2 - 22, 0, canvas.height / 2 + 40);
    logoGrad.addColorStop(0, '#FFFFFF');
    logoGrad.addColorStop(1, movie.posterTheme.accent);
    ctx.fillStyle = logoGrad;
    ctx.font = '900 32px Inter, sans-serif';

    const words = mainPart.toUpperCase().split(' ');
    const lines: string[] = [];
    let currentLine = '';
    for (const word of words) {
      const test = currentLine ? `${currentLine} ${word}` : word;
      if (ctx.measureText(test).width > canvas.width - 48 && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = test;
      }
    }
    if (currentLine) lines.push(currentLine);

    const startY = canvas.height / 2 - ((lines.length - 1) * 38) / 2 + 8;
    lines.forEach((line, idx) => {
      ctx.fillText(line, canvas.width / 2, startY + idx * 38, canvas.width - 44);
    });

    if (subPart) {
      ctx.fillStyle = '#E4E4E7';
      ctx.font = 'bold 13px Inter, sans-serif';
      ctx.fillText(`— ${subPart.toUpperCase()} —`, canvas.width / 2, startY + lines.length * 38 + 6, canvas.width - 48);
    }
  }

  // Crisp inner cinema lightbox rim
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, canvas.width - 3, canvas.height - 3);
}

function createHeroScreenTexture(movie: Movie): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 560;
  const ctx = canvas.getContext('2d')!;
  drawHeroScreenCanvas(ctx, canvas, movie);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const tryLoadUrl = (url: string, allowFallback: boolean) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      drawHeroScreenCanvas(ctx, canvas, movie, img);
      texture.needsUpdate = true;
    };
    img.onerror = () => {
      if (allowFallback) {
        resolveMoviePoster(movie.title, true).then((resolved) => {
          if (resolved && resolved !== url) {
            tryLoadUrl(resolved, false);
          }
        });
      }
    };
    img.src = url;
  };

  if (movie.posterImage) {
    tryLoadUrl(movie.posterImage, true);
  } else {
    resolveMoviePoster(movie.title, true).then((resolved) => {
      if (resolved) tryLoadUrl(resolved, false);
    });
  }

  return texture;
}

function createLabelTexture(title: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 72;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 26px Inter, sans-serif';
  ctx.fillStyle = '#E4E4E7';
  const shortTitle = title.split(':')[0].trim().toUpperCase();
  ctx.fillText(shortTitle, canvas.width / 2, canvas.height / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const HeroSpotlight: React.FC<HeroSpotlightProps> = ({
  featuredMovies,
  onBookMovie,
  onOpenMovie,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const rotateControlsRef = useRef<{ step: (dir: 1 | -1) => void } | null>(null);

  const screens = useMemo(() => featuredMovies.slice(0, 7), [featuredMovies]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [hoveredInfo, setHoveredInfo] = useState<{ title: string; isFront: boolean } | null>(null);

  const onOpenMovieRef = useRef(onOpenMovie);
  onOpenMovieRef.current = onOpenMovie;

  useEffect(() => {
    const container = mountRef.current;
    if (!container || screens.length === 0) return;

    const skyColor = new THREE.Color(screens[0].posterTheme.via).lerp(new THREE.Color('#06080E'), 0.65);
    const scene = new THREE.Scene();
    scene.background = skyColor.clone();
    scene.fog = new THREE.FogExp2(skyColor.getHex(), 0.032);

    const isMobile = container.clientWidth < 640;
    const camera = new THREE.PerspectiveCamera(
      isMobile ? 54 : 48,
      container.clientWidth / container.clientHeight,
      0.1,
      120
    );
    // Inside concave panoramic arc looking out toward the screens (balanced for mobile & desktop)
    camera.position.set(0, isMobile ? 0.72 : 0.85, isMobile ? 2.55 : 2.2);
    camera.lookAt(0, 0.32, -6.5);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.domElement.style.touchAction = 'pan-y';
    container.appendChild(renderer.domElement);

    // Subtle Starfield in the upper sky
    const starCount = 320;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 44;
      starPositions[i * 3 + 1] = Math.random() * 14 + 0.5;
      starPositions[i * 3 + 2] = -Math.random() * 24 - 4;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#CBD5E1',
      size: 0.075,
      transparent: true,
      opacity: 0.75,
    });
    scene.add(new THREE.Points(starGeo, starMat));

    // Dynamic Ambient Light + Stage Floor Ambient Glow synced to active movie
    const ambientLight = new THREE.AmbientLight(screens[0].posterTheme.accent, 0.55);
    scene.add(ambientLight);

    const floorGlowMat = new THREE.MeshBasicMaterial({
      color: screens[0].posterTheme.accent,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    });
    const floorGlowMesh = new THREE.Mesh(new THREE.CircleGeometry(3.8, 32), floorGlowMat);
    floorGlowMesh.rotation.x = -Math.PI / 2;
    floorGlowMesh.position.set(0, -1.83, -6.2);
    scene.add(floorGlowMesh);

    // Warm golden cinema bokeh particles drifting in the foreground
    const bokehCount = 55;
    const bokehPositions = new Float32Array(bokehCount * 3);
    for (let i = 0; i < bokehCount; i++) {
      bokehPositions[i * 3] = (Math.random() - 0.5) * 18;
      bokehPositions[i * 3 + 1] = Math.random() * 5 - 1.5;
      bokehPositions[i * 3 + 2] = -Math.random() * 10 - 1.5;
    }
    const bokehGeo = new THREE.BufferGeometry();
    bokehGeo.setAttribute('position', new THREE.BufferAttribute(bokehPositions, 3));
    const bokehMat = new THREE.PointsMaterial({
      color: '#FBBF24',
      size: 0.11,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bokehPoints = new THREE.Points(bokehGeo, bokehMat);
    scene.add(bokehPoints);

    // Glowing Top Moon/Orb + Subtle Volumetric Spotlight Cone
    const moonMesh = new THREE.Mesh(
      new THREE.CircleGeometry(2.5, 32),
      new THREE.MeshBasicMaterial({ color: '#93C5FD', transparent: true, opacity: 0.25 })
    );
    moonMesh.position.set(0, 4.7, -11.5);
    scene.add(moonMesh);

    const beamGeo = new THREE.ConeGeometry(4.2, 8.8, 24, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#94A3B8',
      transparent: true,
      opacity: 0.07,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.set(0, 0.6, -7.2);
    scene.add(beamMesh);

    // Glossy Dark Stage Floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(38, 28),
      new THREE.MeshBasicMaterial({ color: '#06080D' })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -1.85, -5.5);
    scene.add(floor);

    // Concave Ring of Cinema Screens
    const ringGroup = new THREE.Group();
    ringGroup.position.set(0, 0, 1.2);
    scene.add(ringGroup);

    const radius = 8.4;
    const screenW = 2.6;
    const screenH = 3.35;
    const count = screens.length;

    const screenMeshes: THREE.Mesh[] = [];
    const reflectionMeshes: THREE.Mesh[] = [];
    const frameMeshes: THREE.Mesh[] = [];
    const labelMeshes: THREE.Mesh[] = [];
    const textures: THREE.CanvasTexture[] = [];

    screens.forEach((movie, idx) => {
      const angle = (idx / count) * Math.PI * 2;
      const tex = createHeroScreenTexture(movie);
      const labelTex = createLabelTexture(movie.title);
      textures.push(tex, labelTex);

      const x = Math.sin(angle) * radius;
      const z = -Math.cos(angle) * radius;

      // Poster Screen Plane facing inward toward camera
      const geo = new THREE.PlaneGeometry(screenW, screenH);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        side: THREE.DoubleSide,
      });
      const screenMesh = new THREE.Mesh(geo, mat);
      screenMesh.position.set(x, 0.42, z);
      screenMesh.lookAt(0, 0.42, 0);
      screenMesh.userData = { movieIndex: idx, movie };

      // Glowing border frame behind screen
      const frameGeo = new THREE.PlaneGeometry(screenW + 0.1, screenH + 0.1);
      const frameMat = new THREE.MeshBasicMaterial({
        color: '#FBBF24',
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
      });
      const frameMesh = new THREE.Mesh(frameGeo, frameMat);
      frameMesh.position.set(x * 1.004, 0.42, z * 1.004);
      frameMesh.lookAt(0, 0.42, 0);

      // Glossy floor reflection below screen
      const reflMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
      });
      const reflMesh = new THREE.Mesh(geo, reflMat);
      reflMesh.position.set(x, -3.35, z);
      reflMesh.lookAt(0, -3.35, 0);
      reflMesh.scale.y = -1;

      // Floating Title Label above each screen
      const labelGeo = new THREE.PlaneGeometry(2.5, 0.36);
      const labelMat = new THREE.MeshBasicMaterial({
        map: labelTex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const labelMesh = new THREE.Mesh(labelGeo, labelMat);
      labelMesh.position.set(x, 2.34, z);
      labelMesh.lookAt(0, 2.34, 0);

      ringGroup.add(frameMesh, screenMesh, reflMesh, labelMesh);
      screenMeshes.push(screenMesh);
      frameMeshes.push(frameMesh);
      reflectionMeshes.push(reflMesh);
      labelMeshes.push(labelMesh);
    });

    // Drag, Snap, Auto-Rotate (5.2s) & Tap State
    const stepAngle = (Math.PI * 2) / count;
    let isDragging = false;
    let lastX = 0;
    let downX = 0;
    let downY = 0;
    let velocity = 0;
    let currentRotY = 0;
    let snapTargetAngle = 0;
    let isSnapping = false;
    let hoveredIdx: number | null = null;
    let frontIdx = 0;
    let autoElapsedMs = 0;
    const AUTO_ADVANCE_MS = 5200;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const getNearestSnap = (angle: number) => Math.round(angle / stepAngle) * stepAngle;

    const rotateScreenToFront = (idx: number) => {
      const desiredMod = idx * stepAngle;
      const diff = Math.atan2(Math.sin(desiredMod - currentRotY), Math.cos(desiredMod - currentRotY));
      snapTargetAngle = currentRotY + diff;
      velocity = 0;
      isSnapping = true;
      autoElapsedMs = 0;
    };

    rotateControlsRef.current = {
      step: (dir: 1 | -1) => {
        snapTargetAngle = getNearestSnap(currentRotY) + dir * stepAngle;
        velocity = 0;
        isSnapping = true;
        autoElapsedMs = 0;
      },
    };

    const hitTestScreen = (clientX: number, clientY: number): number | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(screenMeshes, false);
      if (hits.length > 0) {
        return hits[0].object.userData.movieIndex as number;
      }
      return null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      isDragging = true;
      isSnapping = false;
      lastX = e.clientX;
      downX = e.clientX;
      downY = e.clientY;
      velocity = 0;
      autoElapsedMs = 0;
      renderer.domElement.style.cursor = 'grabbing';
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (isDragging) {
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        const deltaAngle = -dx * 0.0048;
        currentRotY += deltaAngle;
        velocity = deltaAngle;
        autoElapsedMs = 0;
        return;
      }

      const hit = hitTestScreen(e.clientX, e.clientY);
      hoveredIdx = hit;
      if (hit !== null) {
        setHoveredInfo({ title: screens[hit].title, isFront: hit === frontIdx });
        renderer.domElement.style.cursor = 'pointer';
      } else {
        setHoveredInfo(null);
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      renderer.domElement.style.cursor = hoveredIdx !== null ? 'pointer' : 'grab';

      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist < 6) {
        const hit = hitTestScreen(e.clientX, e.clientY);
        if (hit !== null) {
          if (hit === frontIdx) {
            onOpenMovieRef.current(screens[hit]);
          } else {
            rotateScreenToFront(hit);
          }
          return;
        }
      }
      snapTargetAngle = getNearestSnap(currentRotY + velocity * 6);
      isSnapping = true;
    };

    const handlePointerLeave = () => {
      if (isDragging) {
        isDragging = false;
        snapTargetAngle = getNearestSnap(currentRotY);
        isSnapping = true;
      }
      hoveredIdx = null;
      setHoveredInfo(null);
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    dom.addEventListener('pointerleave', handlePointerLeave);

    const handleResize = () => {
      if (!container) return;
      const mobileNow = container.clientWidth < 640;
      camera.fov = mobileNow ? 54 : 48;
      camera.position.set(0, mobileNow ? 0.72 : 0.85, mobileNow ? 2.55 : 2.2);
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    // Animation loop
    let lastReportedActive = 0;
    let lastFrameTime = performance.now();
    let animId = 0;
    const targetSky = new THREE.Color();
    let parallaxX = 0;
    let parallaxY = 0;

    const handleParallax = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      parallaxX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.36;
      parallaxY = ((e.clientY - rect.top) / rect.height - 0.5) * -0.14;
    };
    container.addEventListener('pointermove', handleParallax);

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(now - lastFrameTime, 100);
      lastFrameTime = now;

      // Subtle camera parallax & bokeh drift
      const baseCamY = container.clientWidth < 640 ? 0.72 : 0.85;
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, parallaxX, 0.05);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, baseCamY + parallaxY, 0.05);
      camera.lookAt(0, 0.32, -6.5);
      bokehPoints.rotation.y = now * 0.00004;
      bokehPoints.position.y = Math.sin(now * 0.0005) * 0.12;

      if (!isDragging) {
        if (Math.abs(velocity) > 0.0025) {
          currentRotY += velocity;
          velocity *= 0.92;
          snapTargetAngle = getNearestSnap(currentRotY);
        } else if (isSnapping) {
          velocity = 0;
          currentRotY = THREE.MathUtils.lerp(currentRotY, snapTargetAngle, 0.12);
          if (Math.abs(currentRotY - snapTargetAngle) < 0.001) {
            currentRotY = snapTargetAngle;
            isSnapping = false;
          }
        }

        autoElapsedMs += dt;
        if (autoElapsedMs >= AUTO_ADVANCE_MS) {
          autoElapsedMs = 0;
          snapTargetAngle = getNearestSnap(currentRotY) + stepAngle;
          isSnapping = true;
        }
      }

      if (progressBarRef.current) {
        const pct = Math.min(100, (autoElapsedMs / AUTO_ADVANCE_MS) * 100);
        progressBarRef.current.style.width = `${pct}%`;
      }

      ringGroup.rotation.y = currentRotY;

      // Determine frontmost screen (-Z in concave view: cos(angle - rotY) closest to 1)
      let bestIdx = 0;
      let bestCos = -Infinity;
      screenMeshes.forEach((_, idx) => {
        const angle = (idx / count) * Math.PI * 2 - currentRotY;
        const c = Math.cos(angle);
        if (c > bestCos) {
          bestCos = c;
          bestIdx = idx;
        }
      });
      frontIdx = bestIdx;

      screenMeshes.forEach((mesh, idx) => {
        const angle = (idx / count) * Math.PI * 2 - currentRotY;
        const c = Math.cos(angle);
        const isFront = idx === frontIdx;
        const isHovered = idx === hoveredIdx;

        const targetScale = isFront ? 1.08 : 0.92 + 0.06 * Math.max(0, c);
        const nextScale = THREE.MathUtils.lerp(mesh.scale.x, targetScale, 0.12);
        mesh.scale.set(nextScale, nextScale, 1);
        frameMeshes[idx].scale.set(nextScale, nextScale, 1);

        const screenMat = mesh.material as THREE.MeshBasicMaterial;
        const brightness = isFront
          ? 1.0
          : THREE.MathUtils.clamp(0.4 + 0.45 * ((c + 1) / 2), 0.35, 0.85);
        screenMat.color.setRGB(brightness, brightness, brightness);

        const frameMat = frameMeshes[idx].material as THREE.MeshBasicMaterial;
        frameMat.opacity = isFront ? 0.95 : isHovered ? 0.6 : 0.08;

        const labelMat = labelMeshes[idx].material as THREE.MeshBasicMaterial;
        labelMat.opacity = isFront ? 1.0 : 0.65;
      });

      // Sky colour & ambient light = blurred colour of the front poster
      const frontMovie = screens[frontIdx];
      targetSky.set(frontMovie.posterTheme.via).lerp(new THREE.Color('#06080E'), 0.65);
      (scene.background as THREE.Color).lerp(targetSky, 0.06);
      ambientLight.color.lerp(new THREE.Color(frontMovie.posterTheme.accent), 0.06);
      floorGlowMat.color.lerp(new THREE.Color(frontMovie.posterTheme.accent), 0.06);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(scene.background as THREE.Color);
      }

      if (bestIdx !== lastReportedActive) {
        lastReportedActive = bestIdx;
        setActiveIndex(bestIdx);
      }

      renderer.render(scene, camera);
    };
    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      container.removeEventListener('pointermove', handleParallax);
      dom.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      dom.removeEventListener('pointerleave', handlePointerLeave);
      textures.forEach((t) => t.dispose());
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, [screens]);

  const activeMovie = screens[activeIndex] ?? screens[0];
  if (!activeMovie) return null;

  const h = Math.floor(activeMovie.durationMins / 60);
  const m = activeMovie.durationMins % 60;

  return (
    <div className="relative">
      {/* Dynamic Cinema Ambient Light Halo behind Hero */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-3 -z-10 rounded-[36px] blur-3xl opacity-45 transition-all duration-700"
        style={{
          background: `radial-gradient(ellipse 75% 65% at 50% 45%, ${activeMovie.posterTheme.accent}55, ${activeMovie.posterTheme.from}33 55%, transparent 80%)`,
        }}
      />
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#06080E] shadow-2xl">
      {/* Top Center Cosmic Brand Header (matching reference UI) */}
      <div className="pointer-events-none absolute top-5 left-4 right-4 z-20 flex flex-col items-center text-center">
        <h2 className="font-display text-2xl sm:text-3xl font-black tracking-[0.14em] uppercase text-white">
          CINE<span className="text-amber-400">DISTRICT</span>
        </h2>
        <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.28em] text-zinc-300/85 mt-1">
          {hoveredInfo
            ? hoveredInfo.isFront
              ? `Tap to open ${hoveredInfo.title}`
              : `Tap to center ${hoveredInfo.title}`
            : 'Drag to explore • Tap a screen to book'}
        </p>
      </div>

      {/* 3D Panoramic Ring Canvas */}
      <div ref={mountRef} className="w-full h-[430px] sm:h-[560px]" />

      {/* Bottom Floating Centered Pill Card (matching mobile & desktop reference UI) */}
      <div className="pointer-events-none absolute bottom-4 sm:bottom-5 inset-x-3 sm:inset-x-4 z-20 flex items-center justify-center gap-2 sm:gap-3">
        <button
          onClick={() => rotateControlsRef.current?.step(-1)}
          aria-label="Previous featured movie"
          className="pointer-events-auto p-2.5 rounded-full bg-black/60 backdrop-blur-md hover:bg-black/85 border border-white/20 text-zinc-200 hover:text-white transition-all cursor-pointer shrink-0 shadow-lg"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="pointer-events-auto relative w-full max-w-xl">
          <div className="flex justify-end mb-1.5 pr-1">
            <span className="text-[11px] text-zinc-300/80 font-mono">
              {String(activeIndex + 1).padStart(2, '0')} / {String(screens.length).padStart(2, '0')}
            </span>
          </div>
          <div className="relative overflow-hidden rounded-2xl bg-[#0B0D14]/75 backdrop-blur-xl border border-white/20 px-4 sm:px-5 py-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.65)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Top 5.2s progress line */}
            <div className="absolute top-0 inset-x-0 h-[2px] bg-white/10">
              <div
                ref={progressBarRef}
                className="h-full transition-none"
                style={{ width: '0%', backgroundColor: '#FBBF24' }}
              />
            </div>

            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-400">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                <span>{activeMovie.badge || 'Pre-Booking Open'}</span>
              </div>
              <h1 className="font-display text-lg sm:text-xl font-black uppercase tracking-tight text-white truncate">
                {activeMovie.title}
              </h1>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-300">
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-bold text-white">
                  {activeMovie.certification}
                </span>
                <span>{activeMovie.language}</span>
                <span className="text-zinc-500">•</span>
                <span className="truncate max-w-[140px]">{activeMovie.genres.slice(0, 2).join(', ')}</span>
                <span className="text-zinc-500 hidden sm:inline">•</span>
                <span className="hidden sm:inline">{h}h {m}m</span>
                <span className="text-zinc-500">•</span>
                <span className="inline-flex items-center gap-0.5 text-amber-400 font-bold">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  {activeMovie.rating}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
              <button
                onClick={() => onOpenMovie(activeMovie)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Trailer</span>
              </button>
              <button
                onClick={() => onBookMovie(activeMovie)}
                className="px-4 py-2 rounded-full bg-amber-400 hover:bg-amber-300 text-black font-bold text-xs shadow-lg shadow-amber-400/20 cursor-pointer text-center"
              >
                Book Now
              </button>
            </div>
          </div>
        </div>

        <button
          onClick={() => rotateControlsRef.current?.step(1)}
          aria-label="Next featured movie"
          className="pointer-events-auto p-2.5 rounded-full bg-black/60 backdrop-blur-md hover:bg-black/85 border border-white/20 text-zinc-200 hover:text-white transition-all cursor-pointer shrink-0 shadow-lg"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </section>
    </div>
  );
};
