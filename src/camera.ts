import type { CanvasRenderingContext2D } from 'skia-canvas';

export interface CameraState {
  /** world point that sits at the centre of the frame */
  x: number;
  y: number;
  zoom?: number;
  /** radians */
  rotate?: number;
}

/**
 * Point the camera: after this call, drawing at world (x, y) lands at the centre of the frame.
 * Works on top of whatever transform is already set (the render scale), so call it inside save()/restore().
 */
export function camera(ctx: CanvasRenderingContext2D, cam: CameraState, width: number, height: number): void {
  const zoom = cam.zoom ?? 1;
  ctx.translate(width / 2, height / 2);
  if (cam.rotate) ctx.rotate(cam.rotate);
  ctx.scale(zoom, zoom);
  ctx.translate(-cam.x, -cam.y);
}

/** Blend two camera states, for a move from one shot to the next. */
export function mixCamera(a: CameraState, b: CameraState, u: number): CameraState {
  const za = a.zoom ?? 1;
  const zb = b.zoom ?? 1;
  return {
    x: a.x + (b.x - a.x) * u,
    y: a.y + (b.y - a.y) * u,
    // zoom is blended in log space so a 1x to 4x move feels even all the way
    zoom: Math.exp(Math.log(za) + (Math.log(zb) - Math.log(za)) * u),
    rotate: (a.rotate ?? 0) + ((b.rotate ?? 0) - (a.rotate ?? 0)) * u,
  };
}
