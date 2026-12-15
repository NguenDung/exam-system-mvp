import { useEffect, useRef } from 'react';

/**
 * Lightweight 60fps interactive particle-network constellation canvas
 * Matches the animated connected-nodes wireframe backdrop on cmcu.edu.vn's dark footer.
 */
export default function CmcConstellationCanvas({
  nodeColor = 'rgba(226, 241, 255, 0.55)',
  lineColor = '200, 228, 255',
  density = 18000,
  maxDistance = 135,
  className = '',
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let animationId = null;
    let particles = [];
    const pointer = { x: -9999, y: -9999, active: false };

    const initParticles = () => {
      const targetCount = Math.max(24, Math.min(78, Math.floor((width * height) / density)));
      particles = Array.from({ length: targetCount }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.42,
        vy: (Math.random() - 0.5) * 0.42,
        r: Math.random() * 1.6 + 1.0,
      }));
    };

    const resize = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      if (!rect) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initParticles();
    };

    const drawFrame = (animate) => {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (animate) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0 || p.x > width) p.vx *= -1;
          if (p.y < 0 || p.y > height) p.vy *= -1;
          p.x = Math.max(0, Math.min(width, p.x));
          p.y = Math.max(0, Math.min(height, p.y));
        }

        for (let j = i + 1; j < particles.length; j += 1) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxDistance) {
            const alpha = (1 - dist / maxDistance) * 0.28;
            ctx.strokeStyle = `rgba(${lineColor}, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }

        if (pointer.active) {
          const mdx = p.x - pointer.x;
          const mdy = p.y - pointer.y;
          const mDist = Math.hypot(mdx, mdy);
          const mouseRadius = maxDistance * 1.25;
          if (mDist < mouseRadius) {
            const alpha = (1 - mDist / mouseRadius) * 0.42;
            ctx.strokeStyle = `rgba(56, 189, 248, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }

        ctx.fillStyle = nodeColor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = () => {
      drawFrame(true);
      animationId = window.requestAnimationFrame(tick);
    };

    resize();

    const parent = canvas.parentElement;
    const handlePointerMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    };
    const handlePointerLeave = () => {
      pointer.active = false;
    };

    parent?.addEventListener('pointermove', handlePointerMove);
    parent?.addEventListener('pointerleave', handlePointerLeave);

    let observer;
    if (typeof ResizeObserver !== 'undefined' && parent) {
      observer = new ResizeObserver(() => {
        resize();
        if (prefersReducedMotion) drawFrame(false);
      });
      observer.observe(parent);
    }

    if (prefersReducedMotion) {
      drawFrame(false);
    } else {
      animationId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (animationId) window.cancelAnimationFrame(animationId);
      if (observer) observer.disconnect();
      parent?.removeEventListener('pointermove', handlePointerMove);
      parent?.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [nodeColor, lineColor, density, maxDistance]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 w-full h-full ${className}`}
    />
  );
}
