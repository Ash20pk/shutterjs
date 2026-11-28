// Installs the agent skill that ships with the package, so coding agents know how to write and check a scene.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = fileURLToPath(new URL('../skill', import.meta.url));

/** Where each agent looks for skills, relative to a project root or the home directory. */
export const SKILL_DIRS = {
  claude: path.join('.claude', 'skills'),
  agents: path.join('.agents', 'skills'), // Codex and other agents that follow the shared .agents convention
} as const;

export type SkillTarget = keyof typeof SKILL_DIRS;

export interface InstallSkillOptions {
  /** install for every project of this user (home directory) instead of the current project */
  global?: boolean;
  /** project root; default the working directory */
  cwd?: string;
  /** which agents; default all */
  targets?: SkillTarget[];
}

/** Copy the skill into place. Returns the folders written. */
export function installSkill(o: InstallSkillOptions = {}): string[] {
  const root = o.global ? os.homedir() : path.resolve(o.cwd ?? '.');
  const targets = o.targets?.length ? o.targets : (Object.keys(SKILL_DIRS) as SkillTarget[]);
  return targets.map(t => {
    const dest = path.join(root, SKILL_DIRS[t], 'shutterjs');
    fs.rmSync(dest, { recursive: true, force: true });
    fs.cpSync(SOURCE, dest, { recursive: true });
    return dest;
  });
}

/** The folder inside the package that holds SKILL.md. */
export const skillPath = (): string => SOURCE;
