import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

function isLowEndDevice() {
  try {
    if (typeof window === 'undefined') return true;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return true;
    const cores = navigator.hardwareConcurrency;
    if (typeof cores === 'number' && cores <= 4) return true;
    const mem = navigator.deviceMemory;
    if (typeof mem === 'number' && mem <= 4) return true;
    return false;
  } catch {
    return false;
  }
}

export function StaticFactoryFallback() {
  return (
    <div className="lp-3d-fallback" aria-hidden="true">
      <div className="lp-3d-ring" />
      <div className="lp-3d-ring lp-3d-ring-inner" />
    </div>
  );
}

/**
 * Performance-hardened Three.js 3D hero centerpiece:
 *  - Dynamically imported ONLY after stockpilot:intro-end / idle callback
 *  - Capped DPR <= 1.5, antialias disabled on mobile, zero post-processing
 *  - Pauses animation loop when tab hidden or scrolled off-screen (IntersectionObserver)
 *  - Disposes all geometries, materials, textures, and WebGLRenderer on unmount
 *  - Static fallback on hardwareConcurrency <= 4, deviceMemory <= 4, or WebGL failure
 */
export default function FactoryScene3D() {
  const mountRef = useRef(null);
  const [fallbackMode, setFallbackMode] = useState(() => isLowEndDevice());

  useEffect(() => {
    if (fallbackMode) return undefined;
    const container = mountRef.current;
    if (!container) return undefined;

    const isMobile =
      window.innerWidth < 768 || window.matchMedia?.('(pointer: coarse)')?.matches || false;

    let renderer;
    let frameId = 0;
    let disposed = false;
    let isTabVisible = !document.hidden;
    let isInViewport = true;

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobile,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackMode(true);
      return undefined;
    }

    const width = Math.max(container.clientWidth || 640, 300);
    const height = Math.max(container.clientHeight || 420, 260);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0.4, 2.0, 6.4);

    const ambient = new THREE.AmbientLight(0xdbeafe, 0.85);
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(5, 8, 6);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.6);
    rimLight.position.set(-6, 3, -5);
    const fillLight = new THREE.PointLight(0x60a5fa, 2.2, 24);
    fillLight.position.set(0, -2, 4);
    scene.add(ambient, keyLight, rimLight, fillLight);

    const root = new THREE.Group();
    scene.add(root);

    const alloyMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.24 });
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.55, roughness: 0.35 });
    const cobaltMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.35,
      metalness: 0.5,
      roughness: 0.25,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.28,
      metalness: 0.2,
      roughness: 0.1,
    });
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      wireframe: true,
      transparent: true,
      opacity: 0.32,
    });

    function createGear(radius, teeth, depth, mat) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, 28), mat);
      ring.rotation.x = Math.PI / 2;
      const bore = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.55, depth * 0.32, 10, 28), slateMat);
      g.add(ring, bore);

      const toothGeo = new THREE.BoxGeometry(radius * 0.22, radius * 0.32, depth * 0.92);
      for (let i = 0; i < teeth; i += 1) {
        const angle = (i / teeth) * Math.PI * 2;
        const tooth = new THREE.Mesh(toothGeo, mat);
        tooth.position.set(Math.cos(angle) * (radius + radius * 0.12), Math.sin(angle) * (radius + radius * 0.12), 0);
        tooth.rotation.z = angle;
        g.add(tooth);
      }
      return g;
    }

    const spindleGroup = new THREE.Group();
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 2.2, 20), slateMat);
    const coreShell = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 1.45, 20), glassMat);
    const wireCage = new THREE.Mesh(new THREE.IcosahedronGeometry(2.05, 1), wireMat);
    spindleGroup.add(core, coreShell, wireCage);

    const gearMain = createGear(1.05, 12, 0.26, alloyMat);
    gearMain.position.set(0, 0, 0.95);
    const gearUpper = createGear(0.68, 10, 0.22, cobaltMat);
    gearUpper.position.set(1.42, 0.85, 0.45);
    const gearLower = createGear(0.54, 8, 0.2, alloyMat);
    gearLower.position.set(-1.38, -0.78, 0.55);

    spindleGroup.add(gearMain, gearUpper, gearLower);
    root.add(spindleGroup);

    const moduleBlocks = [];
    const blockOffsets = [
      [-2.35, 0.8, -0.45],
      [2.35, 0.65, -0.45],
      [-2.05, -0.95, 0.65],
      [2.15, -0.9, 0.65],
    ];
    blockOffsets.forEach((pos, idx) => {
      const card = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.64, 0.34), idx % 2 === 0 ? slateMat : cobaltMat);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.08, 0.38), alloyMat);
      trim.position.y = 0.28;
      card.add(box, trim);
      card.userData.target = new THREE.Vector3(...pos);
      card.position.copy(card.userData.target);
      moduleBlocks.push(card);
      root.add(card);
    });

    const orbit1 = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.025, 8, 64), alloyMat);
    orbit1.rotation.x = Math.PI * 0.38;
    const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.02, 8, 64), cobaltMat);
    orbit2.rotation.x = -Math.PI * 0.32;
    orbit2.rotation.y = Math.PI * 0.18;
    root.add(orbit1, orbit2);

    const grid = new THREE.GridHelper(11, 20, 0x38bdf8, 0x1e3a8a);
    grid.position.y = -2.1;
    grid.material.transparent = true;
    grid.material.opacity = 0.28;
    scene.add(grid);

    const pointer = { x: 0, y: 0 };
    const onPointerMove = (ev) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (disposed || !container) return;
      const w = Math.max(container.clientWidth || 640, 300);
      const h = Math.max(container.clientHeight || 420, 260);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);

    const startTime = performance.now();
    const tick = (now) => {
      if (disposed || !isTabVisible || !isInViewport) {
        frameId = 0;
        return;
      }
      frameId = requestAnimationFrame(tick);
      const t = (now - startTime) * 0.001;

      gearMain.rotation.z = t * 0.5;
      gearUpper.rotation.z = -t * 0.8;
      gearLower.rotation.z = t * 0.95;
      wireCage.rotation.y = t * 0.22;
      wireCage.rotation.x = Math.sin(t * 0.4) * 0.18;
      orbit1.rotation.z = t * 0.16;
      orbit2.rotation.z = -t * 0.12;

      camera.position.x += (pointer.x * 0.65 - camera.position.x) * 0.04;
      camera.position.y += (1.55 + pointer.y * 0.38 - camera.position.y) * 0.04;
      camera.lookAt(0, -0.05, 0);
      root.rotation.y = Math.sin(t * 0.35) * 0.22 + pointer.x * 0.15;

      for (let i = 0; i < moduleBlocks.length; i += 1) {
        const b = moduleBlocks[i];
        b.position.y = b.userData.target.y + Math.sin(t * 1.4 + i * 1.3) * 0.12;
        b.rotation.y = Math.sin(t * 0.6 + i) * 0.22;
      }

      renderer.render(scene, camera);
    };

    const ensureLoop = () => {
      if (!disposed && !frameId && isTabVisible && isInViewport) {
        frameId = requestAnimationFrame(tick);
      }
    };

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible) ensureLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const io = new IntersectionObserver(
      (entries) => {
        isInViewport = entries.some((entry) => entry.isIntersecting);
        if (isInViewport) ensureLoop();
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    ensureLoop();

    return () => {
      disposed = true;
      if (frameId) cancelAnimationFrame(frameId);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onPointerMove);

      scene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
        }
      });
      renderer.dispose();
      renderer.domElement?.remove();
    };
  }, [fallbackMode]);

  if (fallbackMode) {
    return <StaticFactoryFallback />;
  }

  return <div ref={mountRef} className="lp-3d-canvas is-hero" aria-hidden="true" />;
}
