import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useFestive, SEASONAL_THEMES, detectAutoSeason, getSeasonMeta } from '../contexts/useFestive';
import { useTheme } from '../contexts/useTheme';
import { useLanguage } from '../contexts/useLanguage';

const XMAS_BULBS = [
  { x: 4, y: 15, color: '#FDE047', glow: 'rgba(253,224,71,0.95)', delay: '0s' },
  { x: 10.5, y: 20, color: '#FB7185', glow: 'rgba(251,113,133,0.95)', delay: '0.35s' },
  { x: 17, y: 15, color: '#38BDF8', glow: 'rgba(56,189,248,0.95)', delay: '0.7s' },
  { x: 23.5, y: 21, color: '#34D399', glow: 'rgba(52,211,153,0.95)', delay: '1.05s' },
  { x: 30, y: 15, color: '#FDE047', glow: 'rgba(253,224,71,0.95)', delay: '0.2s' },
  { x: 36.5, y: 20, color: '#FB7185', glow: 'rgba(251,113,133,0.95)', delay: '0.55s' },
  { x: 43, y: 15, color: '#38BDF8', glow: 'rgba(56,189,248,0.95)', delay: '0.9s' },
  { x: 49.5, y: 21, color: '#FBBF24', glow: 'rgba(251,191,36,0.95)', delay: '1.25s' },
  { x: 56, y: 15, color: '#34D399', glow: 'rgba(52,211,153,0.95)', delay: '0.3s' },
  { x: 62.5, y: 20, color: '#FB7185', glow: 'rgba(251,113,133,0.95)', delay: '0.65s' },
  { x: 69, y: 15, color: '#FDE047', glow: 'rgba(253,224,71,0.95)', delay: '1.0s' },
  { x: 75.5, y: 21, color: '#38BDF8', glow: 'rgba(56,189,248,0.95)', delay: '1.35s' },
  { x: 82, y: 15, color: '#FB7185', glow: 'rgba(251,113,133,0.95)', delay: '0.45s' },
  { x: 88.5, y: 20, color: '#FDE047', glow: 'rgba(253,224,71,0.95)', delay: '0.8s' },
  { x: 95, y: 15, color: '#34D399', glow: 'rgba(52,211,153,0.95)', delay: '1.15s' },
];

const GARLAND_SPOTS = [7, 19, 31, 43, 57, 69, 81, 93];

const THEME_PALETTES = {
  christmas: {
    bokeh: ['251,191,36', '225,29,72', '56,189,248', '16,185,129'],
    spark: ['#FDE047', '#FFFFFF', '#FB7185', '#7DD3FC'],
  },
  tet: {
    bokeh: ['245,158,11', '220,38,38', '244,114,182', '253,224,71'],
    spark: ['#FDE047', '#FB923C', '#F43F5E', '#F472B6'],
  },
  valentine: {
    bokeh: ['244,114,182', '244,63,94', '251,207,232', '253,186,116'],
    spark: ['#F9A8D4', '#FB7185', '#FDE68A', '#FFFFFF'],
  },
  midautumn: {
    bokeh: ['251,191,36', '249,115,22', '129,140,248', '254,240,138'],
    spark: ['#FEF08A', '#FBBF24', '#FB923C', '#E0E7FF'],
  },
  halloween: {
    bokeh: ['168,85,247', '249,115,22', '250,204,21', '192,132,252'],
    spark: ['#FB923C', '#C084FC', '#FDE047', '#F472B6'],
  },
  graduation: {
    bokeh: ['250,204,21', '56,189,248', '99,102,241', '253,230,138'],
    spark: ['#FACC15', '#38BDF8', '#FFFFFF', '#F43F5E'],
  },
};

function drawBranchedSnowflake(ctx, x, y, r, angle, colorStr) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = colorStr;
  ctx.lineWidth = Math.max(1, r * 0.21);
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i += 1) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.3, -r * 0.78);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 0.3, -r * 0.78);
    ctx.stroke();
    ctx.rotate(Math.PI / 3);
  }
  ctx.restore();
}

function drawBlossom(ctx, x, y, r, angle, petalColor, centerColor) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = petalColor;
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.65, r * 0.38, r * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate((Math.PI * 2) / 5);
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = centerColor;
  ctx.fill();
  ctx.restore();
}

function drawRosePetal(ctx, x, y, size, angle, tilt, colorStr) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, Math.max(0.32, Math.abs(Math.cos(tilt))));
  ctx.fillStyle = colorStr;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.9, -size * 0.5, size * 0.8, size * 0.7, 0, size);
  ctx.bezierCurveTo(-size * 0.8, size * 0.7, -size * 0.9, -size * 0.5, 0, -size);
  ctx.fill();
  ctx.restore();
}

function drawHeart(ctx, x, y, size, angle, colorStr) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = colorStr;
  ctx.beginPath();
  const s = size;
  ctx.moveTo(0, s * 0.35);
  ctx.bezierCurveTo(-s * 0.92, -s * 0.35, -s * 0.65, -s * 1.1, 0, -s * 0.45);
  ctx.bezierCurveTo(s * 0.65, -s * 1.1, s * 0.92, -s * 0.35, 0, s * 0.35);
  ctx.fill();
  ctx.restore();
}

function drawSkyLantern(ctx, x, y, size, flicker, alpha) {
  ctx.save();
  ctx.translate(x, y);
  const halo = ctx.createRadialGradient(0, 0, size * 0.15, 0, 0, size * 2.4);
  halo.addColorStop(0, `rgba(253, 224, 71, ${alpha * (0.48 + flicker * 0.14)})`);
  halo.addColorStop(0.5, `rgba(249, 115, 22, ${alpha * 0.2})`);
  halo.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, size * 2.4, 0, Math.PI * 2);
  ctx.fill();

  const wTop = size * 0.78;
  const wBot = size * 0.48;
  const h = size * 1.08;
  const bodyGrad = ctx.createLinearGradient(0, -h * 0.55, 0, h * 0.5);
  bodyGrad.addColorStop(0, `rgba(220, 38, 38, ${alpha * 0.88})`);
  bodyGrad.addColorStop(0.5, `rgba(251, 146, 60, ${alpha * 0.94})`);
  bodyGrad.addColorStop(1, `rgba(254, 240, 138, ${alpha})`);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-wTop, -h * 0.45);
  ctx.quadraticCurveTo(0, -h * 0.74, wTop, -h * 0.45);
  ctx.lineTo(wBot, h * 0.45);
  ctx.lineTo(-wBot, h * 0.45);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = `rgba(255, 255, 245, ${alpha})`;
  ctx.beginPath();
  ctx.arc(0, h * 0.34, size * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMiniBat(ctx, x, y, size, flap, colorStr) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = colorStr;
  const wy = Math.sin(flap) * size * 0.44;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-size * 0.62, -size * 0.55 + wy, -size * 1.18, wy);
  ctx.quadraticCurveTo(-size * 0.55, size * 0.2, 0, size * 0.22);
  ctx.quadraticCurveTo(size * 0.55, size * 0.2, size * 1.18, wy);
  ctx.quadraticCurveTo(size * 0.62, -size * 0.55 + wy, 0, 0);
  ctx.fill();
  ctx.restore();
}

function drawSparkleStar(ctx, x, y, r, alpha, colorRgb) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = `rgba(${colorRgb}, ${alpha})`;
  ctx.beginPath();
  for (let i = 0; i < 4; i += 1) {
    ctx.lineTo(0, -r);
    ctx.lineTo(r * 0.24, -r * 0.24);
    ctx.rotate(Math.PI / 2);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Cinema-grade 60fps Seasonal VFX Engine + Root <html data-season="..."> Skin Synchronizer.
 * Features:
 *  - Depth-of-field bokeh light orbs
 *  - Multi-layer theme particles (snowflakes, hoa đào/mai, hearts/petals, sky lanterns, bats, 3D confetti)
 *  - Graceful periodic mini fireworks bursts in Tet & Graduation modes
 *  - Celebratory burst when switching themes + subtle lightweight pointer stardust trail
 *  - 100% auto-disabled inside active exam rooms (/student/exam/.../take) and prefers-reduced-motion.
 */
export function FestiveSnowCanvas() {
  const { activeTheme } = useFestive();
  const { theme } = useTheme();
  const location = useLocation();
  const canvasRef = useRef(null);
  const prevThemeRef = useRef(activeTheme);

  const isExamTakingRoom = /^\/student\/exam\/[^/]+\/take/.test(location.pathname);
  const enabled = activeTheme !== 'off' && !isExamTakingRoom;

  // Synchronize <html data-season="..."> for full-page e-commerce seasonal skinning
  useEffect(() => {
    const root = document.documentElement;
    if (enabled) {
      root.dataset.season = activeTheme;
    } else {
      delete root.dataset.season;
    }
    return () => {
      delete root.dataset.season;
    };
  }, [enabled, activeTheme]);

  useEffect(() => {
    if (!enabled) {
      prevThemeRef.current = activeTheme;
      return undefined;
    }
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reducedMotion) {
      prevThemeRef.current = activeTheme;
      return undefined;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const isMobile = width < 640;
    const isDark = theme === 'dark';
    const palette = THEME_PALETTES[activeTheme] || THEME_PALETTES.christmas;

    // 1. Depth-of-Field Bokeh Layer
    const bokehCount = isMobile ? 6 : 12;
    const bokehOrbs = Array.from({ length: bokehCount }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 28 + Math.random() * 58,
      vx: (Math.random() - 0.5) * 0.22,
      vy: (Math.random() - 0.5) * 0.18,
      phase: Math.random() * Math.PI * 2,
      speed: 0.008 + Math.random() * 0.012,
      rgb: palette.bokeh[idx % palette.bokeh.length],
    }));

    // 2. Main Foreground Particles
    const countMap = {
      christmas: isMobile ? 48 : 88,
      tet: isMobile ? 36 : 66,
      valentine: isMobile ? 30 : 54,
      midautumn: isMobile ? 34 : 58,
      halloween: isMobile ? 32 : 56,
      graduation: isMobile ? 42 : 76,
    };
    const count = countMap[activeTheme] || 60;
    const gradPalette = ['#009FE3', '#FACC15', '#38BDF8', '#F43F5E', '#34D399', '#A855F7'];

    const particles = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r:
        activeTheme === 'christmas'
          ? idx % 4 === 0
            ? 4.4 + Math.random() * 3.6
            : 1.8 + Math.random() * 2.8
          : activeTheme === 'midautumn'
            ? idx % 3 === 0
              ? 8.5 + Math.random() * 6
              : 2.5 + Math.random() * 2.5
            : 4.2 + Math.random() * 4.5,
      speedY:
        activeTheme === 'valentine' || activeTheme === 'midautumn'
          ? -(0.35 + Math.random() * 0.65)
          : 0.55 + Math.random() * 1.1,
      drift: (Math.random() - 0.45) * 0.5,
      swayAmp: 0.42 + Math.random() * 0.85,
      swaySpeed: 0.01 + Math.random() * 0.02,
      phase: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.028,
      angle: Math.random() * Math.PI * 2,
      alpha: 0.5 + Math.random() * 0.44,
      variant: idx % 6,
      color: gradPalette[idx % gradPalette.length],
    }));

    // 3. Fireworks & Celebration / Cursor Sparks
    const sparks = [];
    const spawnBurst = (cx, cy, qty, speedScale = 1) => {
      for (let i = 0; i < qty; i += 1) {
        const ang = (Math.PI * 2 * i) / qty + (Math.random() - 0.5) * 0.25;
        const spd = (1.3 + Math.random() * 3.2) * speedScale;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 0.5 * speedScale,
          life: 1,
          decay: 0.014 + Math.random() * 0.012,
          size: 2.2 + Math.random() * 2.4,
          color: palette.spark[i % palette.spark.length],
          gravity: 0.035,
        });
      }
    };

    // Instant celebration burst whenever the user switches to a new theme!
    if (prevThemeRef.current !== activeTheme) {
      spawnBurst(width * 0.5, 76, isMobile ? 24 : 42, 1.35);
      spawnBurst(width * 0.78, 120, isMobile ? 16 : 26, 1.05);
    }
    prevThemeRef.current = activeTheme;

    // Subtle pointer stardust trail (throttled & strictly capped)
    let lastPointerAt = 0;
    const handlePointerMove = (e) => {
      const now = performance.now();
      if (now - lastPointerAt < 58 || sparks.length > 90) return;
      lastPointerAt = now;
      sparks.push({
        x: e.clientX + (Math.random() - 0.5) * 8,
        y: e.clientY + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 0.7,
        vy: -0.35 - Math.random() * 0.55,
        life: 0.9,
        decay: 0.026,
        size: 2 + Math.random() * 1.8,
        color: palette.spark[Math.floor(Math.random() * palette.spark.length)],
        gravity: 0.012,
      });
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    let frame = 0;
    const hasFireworks = activeTheme === 'tet' || activeTheme === 'graduation';

    const tick = () => {
      frame += 1;
      ctx.clearRect(0, 0, width, height);

      // Periodic graceful fireworks in Tet & Graduation
      if (hasFireworks && !isMobile && frame % 190 === 45 && sparks.length < 70) {
        const fx = width * (0.28 + Math.random() * 0.62);
        const fy = height * (0.1 + Math.random() * 0.22);
        spawnBurst(fx, fy, 24, 0.95);
      }

      // Layer A: Soft Depth-of-Field Bokeh Orbs
      for (let i = 0; i < bokehOrbs.length; i += 1) {
        const b = bokehOrbs[i];
        b.phase += b.speed;
        b.x += b.vx;
        b.y += b.vy;
        if (b.x < -b.r) b.x = width + b.r;
        if (b.x > width + b.r) b.x = -b.r;
        if (b.y < -b.r) b.y = height + b.r;
        if (b.y > height + b.r) b.y = -b.r;

        const baseAlpha = isDark ? 0.075 : 0.05;
        const a = baseAlpha * (0.65 + 0.35 * Math.sin(b.phase));
        const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
        g.addColorStop(0, `rgba(${b.rgb}, ${a})`);
        g.addColorStop(0.55, `rgba(${b.rgb}, ${a * 0.45})`);
        g.addColorStop(1, `rgba(${b.rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Layer B: Foreground Seasonal Particles
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.phase += p.swaySpeed;
        p.angle += p.spin;
        p.y += p.speedY;
        p.x += p.drift + Math.sin(p.phase) * p.swayAmp;

        if (p.speedY > 0 && p.y > height + 20) {
          p.y = -20;
          p.x = Math.random() * width;
        } else if (p.speedY < 0 && p.y < -28) {
          p.y = height + 24;
          p.x = Math.random() * width;
        }
        if (p.x > width + 24) p.x = -20;
        if (p.x < -24) p.x = width + 20;

        if (activeTheme === 'christmas') {
          if (p.variant === 0) {
            const c = isDark
              ? `rgba(224, 242, 254, ${p.alpha})`
              : `rgba(2, 132, 199, ${p.alpha * 0.72})`;
            drawBranchedSnowflake(ctx, p.x, p.y, p.r * 1.25, p.angle, c);
          } else if (p.variant === 5) {
            const pulse = 0.45 + 0.55 * Math.sin(p.phase * 2.2);
            drawSparkleStar(ctx, p.x, p.y, p.r * 1.35, p.alpha * pulse, isDark ? '253, 224, 71' : '245, 158, 11');
          } else {
            const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 1.9);
            if (isDark) {
              grad.addColorStop(0, `rgba(255, 255, 255, ${p.alpha})`);
              grad.addColorStop(0.55, `rgba(186, 230, 253, ${p.alpha * 0.55})`);
              grad.addColorStop(1, 'rgba(186, 230, 253, 0)');
            } else {
              grad.addColorStop(0, `rgba(14, 165, 233, ${p.alpha * 0.65})`);
              grad.addColorStop(0.6, `rgba(125, 211, 252, ${p.alpha * 0.35})`);
              grad.addColorStop(1, 'rgba(125, 211, 252, 0)');
            }
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * 1.9, 0, Math.PI * 2);
            ctx.fillStyle = grad;
            ctx.fill();
          }
        } else if (activeTheme === 'tet') {
          if (p.variant === 5) {
            const pulse = 0.5 + 0.5 * Math.sin(p.phase * 2.1);
            drawSparkleStar(ctx, p.x, p.y, p.r * 0.9, p.alpha * pulse, '250, 204, 21');
          } else if (p.variant % 2 === 0) {
            drawBlossom(
              ctx,
              p.x,
              p.y,
              p.r * 0.95,
              p.angle,
              `rgba(244, 114, 182, ${p.alpha * 0.88})`,
              `rgba(254, 240, 138, ${p.alpha})`
            );
          } else {
            drawBlossom(
              ctx,
              p.x,
              p.y,
              p.r * 0.92,
              p.angle,
              `rgba(250, 204, 21, ${p.alpha * 0.92})`,
              `rgba(234, 88, 12, ${p.alpha})`
            );
          }
        } else if (activeTheme === 'valentine') {
          if (p.variant === 5) {
            const pulse = 0.4 + 0.6 * Math.sin(p.phase * 2.5);
            drawSparkleStar(ctx, p.x, p.y, p.r * 0.9, p.alpha * pulse, '253, 224, 71');
          } else if (p.variant % 3 === 0) {
            drawRosePetal(
              ctx,
              p.x,
              p.y,
              p.r * 1.05,
              p.angle,
              p.phase * 1.7,
              `rgba(244, 114, 182, ${p.alpha * 0.78})`
            );
          } else {
            const colorStr =
              p.variant % 2 === 0
                ? `rgba(244, 63, 94, ${p.alpha * 0.76})`
                : `rgba(244, 114, 182, ${p.alpha * 0.82})`;
            drawHeart(ctx, p.x, p.y, p.r * 1.1, Math.sin(p.phase) * 0.25, colorStr);
          }
        } else if (activeTheme === 'midautumn') {
          if (p.variant % 3 === 0) {
            const flicker = 0.5 + 0.5 * Math.sin(p.phase * 3.1);
            drawSkyLantern(ctx, p.x, p.y, p.r, flicker, p.alpha * (isDark ? 0.92 : 0.8));
          } else {
            const twinkle = 0.35 + 0.65 * Math.sin(p.phase * 2.4);
            drawSparkleStar(ctx, p.x, p.y, p.r * 1.4, p.alpha * twinkle, isDark ? '253, 224, 71' : '217, 119, 6');
          }
        } else if (activeTheme === 'halloween') {
          if (p.variant === 0) {
            const batColor = isDark ? `rgba(192, 132, 252, ${p.alpha * 0.88})` : `rgba(88, 28, 135, ${p.alpha * 0.78})`;
            drawMiniBat(ctx, p.x, p.y * 0.75, p.r * 1.48, p.phase * 4.5, batColor);
          } else if (p.variant % 2 === 0) {
            const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 1.65);
            glow.addColorStop(0, `rgba(251, 146, 60, ${p.alpha})`);
            glow.addColorStop(1, 'rgba(251, 146, 60, 0)');
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * 1.65, 0, Math.PI * 2);
            ctx.fillStyle = glow;
            ctx.fill();
          } else {
            const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 1.45);
            glow.addColorStop(0, `rgba(192, 132, 252, ${p.alpha * 0.88})`);
            glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * 1.45, 0, Math.PI * 2);
            ctx.fillStyle = glow;
            ctx.fill();
          }
        } else if (activeTheme === 'graduation') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.scale(1, Math.cos(p.phase * 2.2));
          ctx.globalAlpha = p.alpha * 0.9;
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.r * 0.75, -p.r * 0.35, p.r * 1.5, p.r * 0.7);
          ctx.restore();
        }
      }

      // Layer C & D: Fireworks + Theme-Switch Celebration Bursts + Cursor Stardust
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const s = sparks[i];
        s.x += s.vx;
        s.y += s.vy;
        s.vy += s.gravity;
        s.vx *= 0.985;
        s.life -= s.decay;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, s.life);
        ctx.fillStyle = s.color;
        ctx.shadowColor = s.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * s.life, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      animId = window.requestAnimationFrame(tick);
    };

    animId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, [enabled, activeTheme, theme]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none select-none fixed inset-0 z-[45]"
    />
  );
}

/**
 * Luxury 3D-shaded Seasonal Top Garland draped cleanly beneath the sticky top navbar.
 */
export function FestiveLightGarland({ className = '' }) {
  const { activeTheme } = useFestive();
  if (activeTheme === 'off') return null;

  if (activeTheme === 'christmas') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none select-none relative w-full h-9 overflow-hidden -mb-9 z-20 ${className}`}
      >
        <svg viewBox="0 0 1200 38" preserveAspectRatio="none" className="w-full h-full drop-shadow-sm">
          <defs>
            <linearGradient id="cuni-pine-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#064E3B" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>
          {/* Lush evergreen pine bough swags */}
          <path
            d="M0,0 L1200,0 L1200,10 Q1125,26 1050,9 T900,9 T750,9 T600,9 T450,9 T300,9 T150,9 T0,10 Z"
            fill="url(#cuni-pine-grad)"
            opacity="0.82"
          />
          {/* Shimmering gold tinsel ribbon */}
          <path
            d="M0,3 Q75,20 150,5 T300,5 T450,5 T600,5 T750,5 T900,5 T1050,5 T1200,3"
            fill="none"
            stroke="#FDE047"
            strokeWidth="2"
            strokeDasharray="8 5"
            opacity="0.8"
          />
          {/* Crimson holly berries along peaks */}
          {[150, 300, 450, 600, 750, 900, 1050].map((cx) => (
            <g key={cx}>
              <circle cx={cx - 4} cy="10" r="2.6" fill="#E11D48" />
              <circle cx={cx + 3} cy="11" r="2.6" fill="#F43F5E" />
              <circle cx={cx} cy="7" r="2.3" fill="#BE123C" />
            </g>
          ))}
        </svg>
        {/* Specular 3D glowing multi-color bulbs */}
        {XMAS_BULBS.map((bulb, idx) => (
          <span
            key={idx}
            className="absolute top-0 -translate-x-1/2 flex flex-col items-center animate-festive-twinkle"
            style={{
              left: `${bulb.x}%`,
              marginTop: `${Math.round(bulb.y * 0.6)}px`,
              animationDelay: bulb.delay,
            }}
          >
            <span className="w-1.5 h-1.5 rounded-t-sm bg-amber-300/90" />
            <span
              className="relative w-3 h-3.5 rounded-full"
              style={{
                backgroundColor: bulb.color,
                boxShadow: `0 0 12px 3px ${bulb.glow}`,
              }}
            >
              <span className="absolute top-0.5 left-0.5 w-1 h-1 rounded-full bg-white/85" />
            </span>
          </span>
        ))}
      </div>
    );
  }

  if (activeTheme === 'tet') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none select-none relative w-full h-11 overflow-hidden -mb-11 z-20 ${className}`}
      >
        <svg viewBox="0 0 1200 26" preserveAspectRatio="none" className="w-full h-6">
          <path
            d="M0,0 L1200,0 L1200,6 Q1050,18 900,6 T600,6 T300,6 T0,6 Z"
            fill="#991B1B"
            opacity="0.72"
          />
          <path
            d="M0,3 Q150,17 300,4 T600,4 T900,4 T1200,3"
            fill="none"
            stroke="#FBBF24"
            strokeWidth="2.2"
            opacity="0.9"
          />
        </svg>
        {GARLAND_SPOTS.map((leftPct, idx) => (
          <div
            key={idx}
            className="absolute top-1 -translate-x-1/2 flex flex-col items-center animate-festive-sway"
            style={{ left: `${leftPct}%`, animationDelay: `${idx * 0.32}s` }}
          >
            <span className="w-[1.5px] h-1.5 bg-amber-300" />
            <span className="w-3 h-1 rounded-sm bg-gradient-to-r from-amber-500 via-yellow-200 to-amber-500" />
            <span className="relative w-5 h-5 rounded-full bg-gradient-to-br from-red-400 via-red-600 to-red-800 border border-amber-300/90 shadow-[0_0_14px_rgba(239,68,68,0.85)] flex items-center justify-center">
              <span className="w-2 h-4 rounded-full border-x border-amber-300/80" />
              <span className="absolute w-1.5 h-1.5 rounded-full bg-yellow-200/90 blur-[1px]" />
            </span>
            <span className="w-2.5 h-0.5 rounded-sm bg-amber-400" />
            <span className="w-0.5 h-2.5 bg-gradient-to-b from-amber-300 to-red-500 rounded-b-full" />
          </div>
        ))}
      </div>
    );
  }

  if (activeTheme === 'midautumn') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none select-none relative w-full h-9 overflow-hidden -mb-9 z-20 ${className}`}
      >
        <svg viewBox="0 0 1200 24" preserveAspectRatio="none" className="w-full h-6">
          <path
            d="M0,2 Q150,17 300,3 T600,3 T900,3 T1200,2"
            fill="none"
            stroke="#FBBF24"
            strokeWidth="1.8"
            opacity="0.82"
          />
        </svg>
        {GARLAND_SPOTS.map((leftPct, idx) => (
          <span
            key={idx}
            className="absolute top-1.5 -translate-x-1/2 text-sm text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.95)] animate-festive-twinkle"
            style={{ left: `${leftPct}%`, animationDelay: `${idx * 0.28}s` }}
          >
            {idx % 2 === 0 ? '★' : '☾'}
          </span>
        ))}
      </div>
    );
  }

  if (activeTheme === 'valentine') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none select-none relative w-full h-8 overflow-hidden -mb-8 z-20 ${className}`}
      >
        <svg viewBox="0 0 1200 24" preserveAspectRatio="none" className="w-full h-6">
          <path
            d="M0,2 Q150,16 300,3 T600,3 T900,3 T1200,2"
            fill="none"
            stroke="#F472B6"
            strokeWidth="1.8"
            strokeDasharray="4 4"
            opacity="0.8"
          />
        </svg>
        {GARLAND_SPOTS.map((leftPct, idx) => (
          <span
            key={idx}
            className="absolute top-1 -translate-x-1/2 text-xs text-pink-400 drop-shadow-[0_0_10px_rgba(244,114,182,0.95)] animate-festive-twinkle"
            style={{ left: `${leftPct}%`, animationDelay: `${idx * 0.26}s` }}
          >
            ♥
          </span>
        ))}
      </div>
    );
  }

  if (activeTheme === 'halloween') {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none select-none relative w-full h-9 overflow-hidden -mb-9 z-20 ${className}`}
      >
        <svg viewBox="0 0 1200 26" preserveAspectRatio="none" className="w-full h-6">
          <path
            d="M0,0 L1200,0 L1200,7 Q1125,22 1050,7 T900,7 T750,7 T600,7 T450,7 T300,7 T150,7 T0,7 Z"
            fill="#3B0764"
            opacity="0.65"
          />
          <path
            d="M0,2 Q150,18 300,3 T600,3 T900,3 T1200,2"
            fill="none"
            stroke="#C084FC"
            strokeWidth="1.8"
            opacity="0.8"
          />
        </svg>
        {GARLAND_SPOTS.map((leftPct, idx) => (
          <span
            key={idx}
            className="absolute top-1.5 -translate-x-1/2 animate-festive-twinkle"
            style={{ left: `${leftPct}%`, animationDelay: `${idx * 0.34}s` }}
          >
            <span
              className="relative block w-3 h-3.5 rounded-full"
              style={{
                backgroundColor: idx % 2 === 0 ? '#FB923C' : '#C084FC',
                boxShadow:
                  idx % 2 === 0
                    ? '0 0 12px 3px rgba(251,146,60,0.95)'
                    : '0 0 12px 3px rgba(192,132,252,0.95)',
              }}
            >
              <span className="absolute top-0.5 left-0.5 w-1 h-1 rounded-full bg-white/80" />
            </span>
          </span>
        ))}
      </div>
    );
  }

  // Graduation: luxury metallic royal-blue & champagne-gold gala pennants
  const flagColors = ['#1D4ED8', '#FACC15', '#0284C7', '#FDE047', '#3B82F6', '#EAB308'];
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none relative w-full h-8 overflow-hidden -mb-8 z-20 ${className}`}
    >
      <svg viewBox="0 0 1200 30" preserveAspectRatio="none" className="w-full h-full">
        {Array.from({ length: 24 }, (_, idx) => {
          const x = idx * 50;
          return (
            <polygon
              key={idx}
              points={`${x + 4},0 ${x + 46},0 ${x + 25},22`}
              fill={flagColors[idx % flagColors.length]}
              opacity="0.88"
            />
          );
        })}
        <line x1="0" y1="1.5" x2="1200" y2="1.5" stroke="#FEF08A" strokeWidth="2" opacity="0.8" />
      </svg>
    </div>
  );
}

/**
 * Playful seasonal emblem / hat perched on the CMC sidebar logo & Login icon circle.
 */
export function FestiveSantaHat({ className = '-top-2.5 -left-2 w-6 h-6 -rotate-12' }) {
  const { activeTheme } = useFestive();
  if (activeTheme === 'off') return null;

  if (activeTheme === 'christmas') {
    return (
      <svg viewBox="0 0 40 36" aria-hidden="true" className={`pointer-events-none select-none absolute z-20 drop-shadow-md ${className}`}>
        <path d="M5 25 C8 10, 21 3, 33 11 C28 13, 27 18, 30 25 Z" fill="#E11D48" />
        <path d="M9 22 C12 12, 20 7, 29 11" fill="none" stroke="#FDA4AF" strokeWidth="1.5" strokeLinecap="round" opacity="0.65" />
        <rect x="3" y="23" width="29" height="6.5" rx="3.25" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="0.7" />
        <circle cx="34.5" cy="11.5" r="4.2" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.7" />
      </svg>
    );
  }

  if (activeTheme === 'halloween') {
    return (
      <svg viewBox="0 0 42 36" aria-hidden="true" className={`pointer-events-none select-none absolute z-20 drop-shadow-md ${className}`}>
        <ellipse cx="21" cy="28" rx="19" ry="4.5" fill="#3B0764" stroke="#A855F7" strokeWidth="0.9" />
        <path d="M11 27 L19 5 L32 27 Z" fill="#581C87" />
        <path d="M12.5 23 L29.5 23 L31 27 L11 27 Z" fill="#F97316" />
        <rect x="18.5" y="22.5" width="5" height="4.5" rx="0.8" fill="none" stroke="#FDE047" strokeWidth="1.4" />
      </svg>
    );
  }

  if (activeTheme === 'graduation') {
    return (
      <svg viewBox="0 0 42 32" aria-hidden="true" className={`pointer-events-none select-none absolute z-20 drop-shadow-md ${className}`}>
        <polygon points="21,4 39,13 21,21 3,13" fill="#0F172A" stroke="#FACC15" strokeWidth="1.1" />
        <path d="M11 16 L11 24 Q21 29 31 24 L31 16" fill="#1E293B" />
        <path d="M35 14 L35 25" stroke="#FACC15" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="35" cy="26" r="2.3" fill="#FACC15" />
      </svg>
    );
  }

  const badgeIcon = activeTheme === 'tet' ? '🧧' : activeTheme === 'valentine' ? '💖' : '🌕';

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none select-none absolute z-20 flex items-center justify-center text-base leading-none drop-shadow-md ${className}`}
    >
      {badgeIcon}
    </span>
  );
}

/**
 * Luxury Campaign Framing overlaid cleanly on CmcHeroBanner.
 * Lets the 3D Studio Campaign Artwork shine unobstructed on the right 55%,
 * while adding a gleaming shimmer Edition Pill and delicate top frost/gold rim.
 */
export function FestiveHeroDecor() {
  const { activeTheme } = useFestive();
  const { tr } = useLanguage();
  const meta = getSeasonMeta(activeTheme);
  if (!meta) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none select-none absolute inset-0 overflow-hidden z-[6]">
      {/* Subtle frost snowdrift cap on top rim for Christmas; metallic shimmer trim for other seasons */}
      {activeTheme === 'christmas' ? (
        <svg viewBox="0 0 1200 28" preserveAspectRatio="none" className="absolute top-0 inset-x-0 w-full h-4 opacity-70">
          <path
            d="M0,0 L1200,0 L1200,10 Q1145,25 1090,11 Q1030,22 970,10 Q905,24 845,11 Q780,20 715,10 Q645,25 585,11 Q510,22 450,10 Q380,24 315,11 Q245,20 180,10 Q110,24 55,11 Q25,19 0,10 Z"
            fill="#FFFFFF"
          />
        </svg>
      ) : (
        <div
          className="absolute top-0 inset-x-0 h-[3px] opacity-90"
          style={{
            background: `linear-gradient(90deg, transparent, ${meta.accent2}, ${meta.accent}, ${meta.accent2}, transparent)`,
          }}
        />
      )}

      {/* Luxury Campaign Edition Pill with animated metallic sheen (top-right, clear of left text & bottom badge) */}
      <div
        className={`hidden md:inline-flex items-center gap-1.5 absolute top-4 right-5 overflow-hidden px-3.5 py-1.5 rounded-full backdrop-blur-md border text-[11px] font-extrabold tracking-wide shadow-xl ${meta.pillClass}`}
      >
        <span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent animate-festive-sheen" />
        <span className="relative text-sm leading-none">{meta.icon}</span>
        <span className="relative">{tr(meta.campaignVi, meta.campaignEn)}</span>
      </div>
    </div>
  );
}

/**
 * Rich Studio-Art Header Accent for ALL secondary pages (Classes, Question Bank, Schedule, Directory, Students).
 * Softly blends a masked scenic slice of the active season's 3D artwork into the right backdrop edge
 * with a glowing seasonal top accent rim — zero collision with text or action buttons.
 */
export function FestivePageHeaderDecor() {
  const { activeTheme } = useFestive();
  const meta = getSeasonMeta(activeTheme);
  if (!meta) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none select-none absolute inset-0 overflow-hidden rounded-xl">
      {/* Studio 3D Campaign Artwork softly masked into right half of sub-page header */}
      <img
        key={meta.banner}
        src={meta.banner}
        alt=""
        className="hidden sm:block absolute inset-y-0 right-0 w-[56%] h-full object-cover object-right opacity-30 dark:opacity-55 transition-opacity duration-500"
        style={{
          WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.42) 52%, transparent 100%)',
          maskImage: 'linear-gradient(to left, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.42) 52%, transparent 100%)',
        }}
      />

      {/* Top seasonal accent strip / snow cap */}
      {activeTheme === 'christmas' ? (
        <svg viewBox="0 0 1000 22" preserveAspectRatio="none" className="absolute top-0 inset-x-0 w-full h-3.5 opacity-80 dark:opacity-55">
          <path
            d="M0,0 L1000,0 L1000,8 Q940,20 880,9 T760,9 T640,9 T520,10 T400,9 T280,10 T160,9 T0,9 Z"
            fill="#FFFFFF"
          />
        </svg>
      ) : (
        <div
          className="absolute top-0 inset-x-0 h-[3.5px] opacity-95"
          style={{
            background: `linear-gradient(90deg, ${meta.accent}, ${meta.accent2}, ${meta.accent})`,
          }}
        />
      )}
    </div>
  );
}

/**
 * Single sleek button opening the Visual Gallery 6-Season Theme Switcher (+ Quick Cycle, Auto & Off).
 */
export function FestiveToggle({ variant = 'default' }) {
  const { mode, activeTheme, setThemeMode, cycleTheme } = useFestive();
  const { tr } = useLanguage();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const activeMeta = getSeasonMeta(activeTheme);
  const autoSeasonMeta = getSeasonMeta(detectAutoSeason());
  const isOn = activeTheme !== 'off';

  const btnStyle =
    variant === 'surface'
      ? isOn
        ? 'bg-white/20 hover:bg-white/30 text-white border-amber-200/60 shadow-[0_0_14px_rgba(251,191,36,0.28)]'
        : 'bg-white/10 hover:bg-white/20 text-sky-100/80 border-white/20'
      : isOn
        ? 'bg-gradient-to-r from-amber-50 via-white to-rose-50 hover:from-amber-100 hover:to-rose-100 text-slate-800 border-amber-300/90 dark:from-[#161F38] dark:via-[#1C1838] dark:to-[#241630] dark:text-amber-100 dark:border-amber-400/50 shadow-sm'
        : 'bg-slate-100/80 hover:bg-slate-200/80 text-slate-500 border-slate-200 dark:bg-slate-800/70 dark:hover:bg-slate-800 dark:text-slate-400 dark:border-slate-700';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        title={tr('Đổi giao diện lễ hội theo mùa', 'Switch seasonal holiday theme')}
        className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-bold transition-all ${btnStyle}`}
      >
        <span className="text-sm leading-none">{activeMeta ? activeMeta.icon : '✨'}</span>
        <span className="hidden xl:inline whitespace-nowrap">
          {activeMeta ? tr(activeMeta.shortVi, activeMeta.shortEn) : tr('Lễ hội', 'Themes')}
        </span>
        <svg className={`w-3 h-3 opacity-70 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-[min(calc(100vw-1.5rem),340px)] sm:w-[404px] rounded-2xl bg-white/98 dark:bg-[#0A1324]/98 backdrop-blur-xl border border-slate-200 dark:border-[#243B63] shadow-2xl z-[70] p-3.5 text-left text-slate-900 dark:text-slate-100 animate-scale-in"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-100 dark:border-[#182A46]">
            <div>
              <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>✨</span>
                <span>{tr('Bộ sưu tập Giao diện Lễ hội', 'Seasonal Campaign Themes')}</span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {tr('Đổi toàn bộ không gian & tự tắt 100% khi vào phòng thi', 'Full-skin theme · Auto-off inside exam rooms')}
              </p>
            </div>
            <button
              type="button"
              onClick={cycleTheme}
              title={tr('Chuyển nhanh sang chủ đề tiếp theo', 'Quick-cycle next theme')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#EBF5FF] hover:bg-[#D9ECFF] text-[#0055B8] dark:bg-[#112A52] dark:hover:bg-[#193B70] dark:text-[#7CD4FF] transition-colors flex-shrink-0"
            >
              {tr('Đổi nhanh ↻', 'Next ↻')}
            </button>
          </div>

          {/* 6 Visual Thumbnail Campaign Cards */}
          <div className="grid grid-cols-2 gap-2">
            {SEASONAL_THEMES.map((item) => {
              const selected = mode === item.id || (mode === 'auto' && activeTheme === item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    setThemeMode(item.id);
                    setOpen(false);
                  }}
                  className={`group/card relative overflow-hidden rounded-xl border text-left h-[78px] p-2.5 flex flex-col justify-between transition-all duration-200 ${
                    selected
                      ? 'border-amber-400 ring-2 ring-amber-400/50 shadow-lg scale-[1.01]'
                      : 'border-slate-200/90 dark:border-[#1F365C] hover:border-amber-300/80 hover:scale-[1.01]'
                  }`}
                >
                  {/* Live Studio 3D Artwork Preview */}
                  <img
                    src={item.banner}
                    alt=""
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-right transition-transform duration-500 group-hover/card:scale-110"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/20" />

                  <div className="relative z-10 flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-white drop-shadow-sm truncate">
                      <span>{item.icon}</span>
                      <span className="truncate">{tr(item.nameVi, item.nameEn)}</span>
                    </span>
                    {selected && (
                      <span className="flex-shrink-0 w-4 h-4 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center shadow">
                        ✓
                      </span>
                    )}
                  </div>

                  <div className="relative z-10 text-[9.5px] text-slate-200/90 line-clamp-2 leading-snug max-w-[78%]">
                    {tr(item.descVi, item.descEn)}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Footer controls: Auto + Off */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-[#182A46] flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setThemeMode('auto');
                setOpen(false);
              }}
              className={`flex-1 py-1.5 px-2.5 rounded-xl text-[11px] font-bold border transition-colors ${
                mode === 'auto'
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-800 dark:bg-emerald-950/60 dark:border-emerald-600 dark:text-emerald-200'
                  : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-600 dark:bg-[#0E1D35] dark:hover:bg-[#142848] dark:border-[#1B3154] dark:text-slate-300'
              }`}
            >
              {tr(
                `Tự động (${autoSeasonMeta?.shortVi || 'Noel'})`,
                `Auto (${autoSeasonMeta?.shortEn || 'Xmas'})`
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setThemeMode('off');
                setOpen(false);
              }}
              className={`flex-1 py-1.5 px-2.5 rounded-xl text-[11px] font-bold border transition-colors ${
                mode === 'off'
                  ? 'bg-slate-800 border-slate-700 text-white dark:bg-slate-200 dark:text-slate-900'
                  : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-600 dark:bg-[#0E1D35] dark:hover:bg-[#142848] dark:border-[#1B3154] dark:text-slate-300'
              }`}
            >
              {tr('Tắt · Giao diện gốc', 'Off · Classic Blue')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
