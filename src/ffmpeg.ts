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

/**
 * Forward ffmpeg's stderr, minus one line: on macOS a pipe reports its buffered bytes as a file size, so ffmpeg
 * sometimes logs "Truncating packet of size ..." while reading raw frames. It reads the rest on the next pass;
 * nothing is lost.
 */
function quiet(proc: ChildProcess): void {
  let rest = '';
  proc.stderr!.setEncoding('utf8');
  proc.stderr!.on('data', (d: string) => {
    const lines = (rest + d).split('\n');
    rest = lines.pop()!;
    for (const l of lines) if (!l.startsWith('Truncating packet of size')) process.stderr.write(l + '\n');
  });
  proc.stderr!.on('end', () => {
    if (rest && !rest.startsWith('Truncating packet of size')) process.stderr.write(rest + '\n');
  });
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
      { stdio: ['pipe', 'ignore', 'pipe'] },
    );
    quiet(this.proc);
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
export function stitch(listFile: string, out: string, duration: number, audio?: string, audioFrom = 0): void {
  const args = ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listFile];
  // audioFrom: a partial render starts part-way into the soundtrack
  if (audio) args.push(...(audioFrom > 0 ? ['-ss', audioFrom.toFixed(6)] : []), '-i', audio, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k');
  // an explicit -t rather than -shortest: -shortest can drop the last video frame at the audio frame boundary
  args.push('-c:v', 'copy', '-t', duration.toFixed(6), '-movflags', '+faststart', out);
  const r = spawnSync('ffmpeg', args, { stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.status !== 0) throw new Error('ffmpeg stitch failed');
}

/** Turn the finished mp4 into a GIF (for a README or a gallery) or a WebM (for a web page). */
export function convert(mp4: string, out: string, o: { gifWidth?: number; gifFps?: number } = {}): void {
  const ext = out.toLowerCase().split('.').pop();
  let args: string[];
  if (ext === 'gif') {
    // a palette made from this clip, so gradients band as little as a GIF allows
    const vf = `fps=${o.gifFps ?? 20},scale=${o.gifWidth ?? 540}:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`;
    args = ['-v', 'error', '-y', '-i', mp4, '-filter_complex', vf, '-loop', '0', out];
  } else if (ext === 'webm') {
    args = ['-v', 'error', '-y', '-i', mp4, '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-row-mt', '1', '-c:a', 'libopus', out];
  } else {
    throw new Error(`cannot write .${ext}: use .mp4, .gif or .webm`);
  }
  const r = spawnSync('ffmpeg', args, { stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.status !== 0) throw new Error(`ffmpeg could not write ${out}`);
}
