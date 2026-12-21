import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

/**
 * Hardware-accelerated Three.js 3D industrial twin & gear assembly.
 * Supports two modes:
 *  - 'intro': 5.5-second animated CAD assembly + camera sweep
 *  - 'hero' : Interactive pointer-reactive 3D architectural plant centerpiece
 */
export default function FactoryScene3D({ variant = 'hero', onIntroComplete }) {
  const mountRef = useRef(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    let renderer;
    let frameId = 0;
    let disposed = false;

    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setWebglFailed(true);
      return undefined;
    }

    const width = Math.max(container.clientWidth || 640, 300);
    const height = Math.max(container.clientHeight || 420, 260);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(variant === 'intro' ? 6.5 : 0.4, variant === 'intro' ? 4.2 : 2.1, variant === 'intro' ? 9.5 : 6.4);

    // Studio three-point lighting
    const ambient = new THREE.AmbientLight(0xdbeafe, 0.85);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.8);
    rimLight.position.set(-6, 3, -5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0x60a5fa, 2.4, 24);
    fillLight.position.set(0, -2, 4);
    scene.add(fillLight);

    const root = new THREE.Group();
    scene.add(root);

    // Materials
    const alloyMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.72,
      roughness: 0.24,
    });
    const slateMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.55,
      roughness: 0.35,
    });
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

    // Helper: create extruded-style industrial gear ring
    function createGear(radius, teeth, depth, mat) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, 32), mat);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);

      const bore = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.55, depth * 0.32, 12, 32), slateMat);
      g.add(bore);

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

    // Center Precision Hub (CNC Spindle + Gears)
    const spindleGroup = new THREE.Group();
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 2.2, 24), slateMat);
    const coreShell = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 1.45, 24), glassMat);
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

    // 4 Modular ERP Block Pillars orbiting the industrial core (Production, Store, HR, Tally Finance)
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
      card.userData.start = new THREE.Vector3(pos[0] * 2.1, pos[1] * 2.1 + 1.5, pos[2] - 2.5);
      card.position.copy(variant === 'intro' ? card.userData.start : card.userData.target);
      moduleBlocks.push(card);
      root.add(card);
    });

    // Precision Orbital Rings
    const orbit1 = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.025, 10, 80), alloyMat);
    orbit1.rotation.x = Math.PI * 0.38;
    const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.02, 10, 80), cobaltMat);
    orbit2.rotation.x = -Math.PI * 0.32;
    orbit2.rotation.y = Math.PI * 0.18;
    root.add(orbit1, orbit2);

    // Subtle Isometric Base Grid Plate
    const grid = new THREE.GridHelper(11, 22, 0x38bdf8, 0x1e3a8a);
    grid.position.y = -2.1;
    grid.material.transparent = true;
    grid.material.opacity = 0.28;
    scene.add(grid);

    // Pointer interactivity for hero stage
    const pointer = { x: 0, y: 0 };
    const onPointerMove = (ev) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
    };
    if (variant === 'hero') {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
    }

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
    const introDuration = 5400; // 5.4s crisp 3D CAD intro sequence
    let introDoneSent = false;

    const animate = (now) => {
      if (disposed) return;
      frameId = requestAnimationFrame(animate);
      const elapsed = now - startTime;
      const t = elapsed * 0.001;

      gearMain.rotation.z = t * 0.55;
      gearUpper.rotation.z = -t * 0.85;
      gearLower.rotation.z = t * 1.05;
      wireCage.rotation.y = t * 0.25;
      wireCage.rotation.x = Math.sin(t * 0.4) * 0.2;
      orbit1.rotation.z = t * 0.18;
      orbit2.rotation.z = -t * 0.14;

      if (variant === 'intro') {
        const p = Math.min(1, elapsed / introDuration);
        const ease = 1 - Math.pow(1 - p, 3);
        camera.position.lerpVectors(new THREE.Vector3(5.8, 3.8, 9.8), new THREE.Vector3(0.25, 1.35, 6.2), ease);
        camera.lookAt(0, 0, 0);
        root.rotation.y = (1 - ease) * Math.PI * 0.9 + Math.sin(t * 0.6) * 0.08;
        moduleBlocks.forEach((b, i) => {
          const stagger = Math.max(0, Math.min(1, (p - i * 0.09) / 0.55));
          const sEase = 1 - Math.pow(1 - stagger, 3);
          b.position.lerpVectors(b.userData.start, b.userData.target, sEase);
          b.rotation.y = t * 0.5 + i;
        });

        if (p >= 1 && !introDoneSent) {
          introDoneSent = true;
          onIntroComplete?.();
        }
      } else {
        camera.position.x += (pointer.x * 0.65 - camera.position.x) * 0.04;
        camera.position.y += (1.55 + pointer.y * 0.38 - camera.position.y) * 0.04;
        camera.lookAt(0, -0.05, 0);
        root.rotation.y = Math.sin(t * 0.35) * 0.22 + pointer.x * 0.15;
        moduleBlocks.forEach((b, i) => {
          b.position.y = b.userData.target.y + Math.sin(t * 1.4 + i * 1.3) * 0.12;
          b.rotation.y = Math.sin(t * 0.6 + i) * 0.25;
        });
      }

      renderer.render(scene, camera);
    };

    frameId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      ro.disconnect();
      if (variant === 'hero') window.removeEventListener('pointermove', onPointerMove);
      renderer?.dispose();
    };
  }, [variant, onIntroComplete]);

  if (webglFailed) {
    return (
      <div className="lp-3d-fallback">
        <div className="lp-3d-ring" />
        <div className="lp-3d-ring lp-3d-ring-inner" />
      </div>
    );
  }

  return <div ref={mountRef} className={`lp-3d-canvas ${variant === 'intro' ? 'is-intro' : 'is-hero'}`} />;
}
