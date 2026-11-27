import { spawn, spawnSync, type ChildProcess } from 'node:child_process';

export interface EncodeOptions {
  width: number;
  height: number;
  fps: number;
  crf: number;
  preset: string;
  /** downscale the output to this size (lanczos) */
  resize?: [number, number];
}

export function checkFfmpeg(): void {
  const r = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (r.error || r.status !== 0) throw new Error('shutterjs needs ffmpeg on PATH (brew install ffmpeg / apt install ffmpeg)');
}

/** An ffmpeg process that takes raw RGB24 frames on stdin and writes an H.264 segment. */
export class SegmentWriter {
  private proc: ChildProcess;
  private done: Promise<void>;

  constructor(file: string, o: EncodeOptions) {
    const vf = o.resize ? ['-vf', `scale=${o.resize[0]}:${o.resize[1]}:flags=lanczos`] : [];
    this.proc = spawn(
      'ffmpeg',
      ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${o.width}x${o.height}`, '-r', String(o.fps), '-i', '-',
        ...vf, '-c:v', 'libx264', '-preset', o.preset, '-crf', String(o.crf), '-pix_fmt', 'yuv420p', '-threads', '2', file],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    );
    this.done = new Promise((res, rej) => {
      this.proc.on('error', rej);
      this.proc.on('close', code => (code === 0 ? res() : rej(new Error(`ffmpeg exited ${code} writing ${file}`))));
    });
  }

  write(rgb: Buffer): Promise<void> {
    const stdin = this.proc.stdin!;
    return new Promise(res => (stdin.write(rgb) ? res() : stdin.once('drain', () => res())));
  }

  async close(): Promise<void> {
    this.proc.stdin!.end();
    await this.done;
  }
}

/** Join segments without re-encoding, add the soundtrack, cut to the exact duration. */
export function stitch(listFile: string, out: string, duration: number, audio?: string): void {
  const args = ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listFile];
  if (audio) args.push('-i', audio, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k');
  // an explicit -t rather than -shortest: -shortest can drop the last video frame at the audio frame boundary
  args.push('-c:v', 'copy', '-t', duration.toFixed(6), '-movflags', '+faststart', out);
  const r = spawnSync('ffmpeg', args, { stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.status !== 0) throw new Error('ffmpeg stitch failed');
}
