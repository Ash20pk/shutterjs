// A 7 second vertical clip: a bar chart that grows bar by bar, a counting number, then a camera whip to a
// closing line. Text, gradients and one fast move: close to what a real explainer shot costs.
// Render it:  npx shutter render examples/chart.js --out chart.mp4
import { scene, springAt, keys, ease, progress, camera, clamp } from 'shutterjs';

const W = 1080;
const H = 1920;
const BARS = [
  { label: 'Mon', value: 32 },
  { label: 'Tue', value: 54 },
  { label: 'Wed', value: 41 },
  { label: 'Thu', value: 78 },
  { label: 'Fri', value: 96 },
];
const BASE = 1320; // y of the chart floor
const TOP = 620; // y a bar of value 100 reaches
const WHIP = [4.3, 4.8]; // the camera leaves the chart for the closing line

const grow = (i, t) => springAt(t, 0.6 + i * 0.5, { stiffness: 140, damping: 16 });
const camX = t => keys([[WHIP[0], W / 2], [WHIP[1], W / 2 + 1400, ease.inOutExpo]], t);

function chart(ctx, t) {
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 76px sans-serif';
  ctx.textAlign = 'left';
  ctx.globalAlpha = progress(t, 0.1, 0.5);
  ctx.fillText('Requests per second', 120, 420);
  ctx.globalAlpha = 1;

  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  for (let g = 0; g <= 4; g++) {
    const y = BASE - ((BASE - TOP) * g) / 4;
    ctx.beginPath();
    ctx.moveTo(120, y);
    ctx.lineTo(W - 120, y);
    ctx.stroke();
  }

  BARS.forEach((b, i) => {
    const k = grow(i, t);
    const x = 150 + i * 165;
    const h = ((BASE - TOP) * b.value * k) / 100;
    const fill = ctx.createLinearGradient(0, BASE - h, 0, BASE);
    fill.addColorStop(0, i === BARS.length - 1 ? '#ffb347' : '#5ab0ff');
    fill.addColorStop(1, i === BARS.length - 1 ? '#ff7a59' : '#2b5fd9');
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, BASE - h, 120, h, 14);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.label, x + 60, BASE + 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px sans-serif';
    ctx.globalAlpha = clamp(k * 2 - 0.6, 0, 1);
    ctx.fillText(String(Math.round(b.value * k)) + 'k', x + 60, BASE - h - 24);
    ctx.globalAlpha = 1;
  });
}

function closing(ctx, t) {
  const s = springAt(t, WHIP[1] - 0.1, { stiffness: 200, damping: 18 });
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 110px sans-serif';
  ctx.fillText('3x by Friday', W / 2 + 1400, 900 + (1 - s) * 80);
  ctx.font = '50px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('and one server did not notice', W / 2 + 1400, 1000 + (1 - s) * 80);
}

export default scene({
  width: W,
  height: H,
  duration: 7,
  fps: 30,
  background: '#0b0f17',
  draw(ctx, t) {
    ctx.save();
    camera(ctx, { x: camX(t), y: H / 2, zoom: 1 + 0.008 * t }, W, H); // a slow push keeps the holds alive
    chart(ctx, t);
    closing(ctx, t);
    ctx.restore();
  },
  motion(t0, t1) {
    const pan = Math.abs(camX(t1) - camX(t0));
    const bars = Math.max(...BARS.map((b, i) => ((BASE - TOP) * b.value * Math.abs(grow(i, t1) - grow(i, t0))) / 100));
    return Math.max(pan, bars);
  },
});
