// A 4 second vertical clip: a dot whips across the frame (motion blur), a title springs in, then a hard cut
// to a second shot with a camera push. Render it:  npx shutter render examples/hello.js --out hello.mp4
import { scene, spring, springAt, keys, ease, progress, camera, mixCamera, lerp } from 'shutterjs';

const W = 1080;
const H = 1920;
const CUT = 2.2;

// where the dot is at time t (shot 1)
const dotX = t => keys([[0.2, -120], [1.0, W / 2, ease.inOutExpo]], t);

function shotOne(ctx, t) {
  // the dot: fast enough that a single sharp instant would look like a stutter
  const x = dotX(t);
  const y = H / 2 - 120;
  const glow = ctx.createRadialGradient(x, y, 0, x, y, 90);
  glow.addColorStop(0, 'rgba(120,200,255,0.9)');
  glow.addColorStop(1, 'rgba(120,200,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#eaf6ff';
  ctx.beginPath();
  ctx.arc(x, y, 22, 0, Math.PI * 2);
  ctx.fill();

  // the title drops in on a spring once the dot lands
  const s = springAt(t, 1.0, { stiffness: 220, damping: 14 });
  ctx.save();
  ctx.globalAlpha = Math.min(1, s * 1.5);
  ctx.translate(W / 2, H / 2 + 120 + (1 - s) * 260);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 120px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('shutterjs', 0, 0);
  ctx.font = '48px sans-serif';
  ctx.fillStyle = 'rgba(234,246,255,0.7)';
  ctx.fillText('no browser, real motion blur', 0, 90);
  ctx.restore();
}

function shotTwo(ctx, t) {
  const u = ease.outCubic(progress(t, CUT, 4));
  const cam = mixCamera({ x: W / 2, y: H / 2, zoom: 1 }, { x: W / 2, y: H / 2 - 80, zoom: 1.6, rotate: -0.05 }, u);
  ctx.save();
  camera(ctx, cam, W, H);
  // a grid of tiles that spin up one after another
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 9; j++) {
      const k = spring(t - CUT - 0.04 * (i + j), { stiffness: 180, damping: 12 });
      const cx = 140 + i * 160;
      const cy = 300 + j * 160;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((1 - k) * Math.PI);
      ctx.scale(k, k);
      ctx.fillStyle = `hsl(${200 + (i + j) * 9}, 70%, ${lerp(30, 60, k)}%)`;
      ctx.fillRect(-60, -60, 120, 120);
      ctx.restore();
    }
  }
  ctx.restore();
}

export default scene({
  width: W,
  height: H,
  duration: 4,
  fps: 30,
  background: '#0b0f17',
  cuts: [CUT],
  draw(ctx, t) {
    if (t < CUT) shotOne(ctx, t);
    else shotTwo(ctx, t);
  },
  // how far the fastest thing moves in [t0, t1]: lets quiet frames take 2 samples and the whip take 16
  motion(t0, t1) {
    if (t0 < CUT) return Math.abs(dotX(Math.min(t1, CUT)) - dotX(t0)) + 260 * Math.abs(springAt(t1, 1, { stiffness: 220, damping: 14 }) - springAt(t0, 1, { stiffness: 220, damping: 14 }));
    return 200 * (t1 - t0) * 30; // the tiles: generous, they spin
  },
});
