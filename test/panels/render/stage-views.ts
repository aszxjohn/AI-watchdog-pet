/**
 * The StageViews the panel render tests show (retro D7), and the keys the
 * tests find sessions, packs and characters by. Each snapshot went through
 * stageViewSnapshotSchema, so it is a shape main really sends. Every name
 * is made up.
 *
 * All but EMPTY_VIEW are one stage (STAGE) at different moments: two
 * displays, the settings at rev 7, three installed packs and the characters
 * of the packs that fit this stage. Each view adds what its page is about;
 * the StageView revs differ so the status bar tells the views apart, and
 * none of them is the settings rev.
 */
import type { SessionKey } from '../../../src/shared/detection-events';
import type { CharacterKey } from '../../../src/shared/packs';
import { SETTINGS_DEFAULTS } from '../../../src/shared/settings';
import {
  stageViewSnapshotSchema,
  type StageCharacter,
  type StageView,
  type StageViewSnapshot,
} from '../../../src/shared/stage-view';

// ---------------------------------------------------------------------------
// Keys.

/** 內建螢幕, the primary display, and 外接螢幕. */
export const BUILT_IN_DISPLAY = 1;
export const EXTERNAL_DISPLAY = 2;

/** The settings rev of every view but EMPTY_VIEW. */
export const SETTINGS_REV = 7;

/** 甲包: fits this stage; 單位Ｍ and 單位Ｎ. */
export const ALPHA_PACK = 'alpha-pack';
/** 乙包: its API version does not fit this stage; 單位Ｚ. */
export const BRAVO_PACK = 'bravo-pack';
/** 丙包: marked failed this run, and not 上場; 單位Ｇ. */
export const GAMMA_PACK = 'gamma-pack';

/** 單位Ｍ of 甲包: the character the editing page opens on. */
export const UNIT_M: CharacterKey = 'alpha-pack/unit-m';
/** 單位Ｎ of 甲包: every value the stage default, no pack parameter. */
export const UNIT_N: CharacterKey = 'alpha-pack/unit-n';
/** 單位Ｚ of 乙包: not editable, its pack does not fit. */
export const UNIT_Z: CharacterKey = 'bravo-pack/unit-z';
/** 單位Ｇ of 丙包: out of the pool (加入池子 off). */
export const UNIT_G: CharacterKey = 'gamma-pack/unit-g';

/** The editing page's URL fragments (characterPageHash, shared/panels). */
export const UNIT_M_HASH = '#/character/alpha-pack/unit-m';
export const UNIT_N_HASH = '#/character/alpha-pack/unit-n';
/** A character key that is well-formed and not installed. */
export const MISSING_UNIT_HASH = '#/character/alpha-pack/unit-x';

/** 專案甲 (Claude Code): shown, 工作中, plays 單位Ｍ. */
export const PLAIN_SESSION: SessionKey =
  'claude-code:00000000-0000-4000-8000-00000000000a';
/** Codex, no name yet (its native id shows): 要你批准, inferred; 單位Ｎ. */
export const INFERRED_SESSION: SessionKey = 'codex:0199a3c2-7f1e';
/** 專案乙 (Claude Code): released. */
export const RELEASED_SESSION: SessionKey =
  'claude-code:00000000-0000-4000-8000-00000000000b';
/** 專案丙 (Claude Code): locked, plays 單位Ｍ. */
export const LOCKED_SESSION: SessionKey =
  'claude-code:00000000-0000-4000-8000-00000000000c';
/** 專案丁 (Codex): shown, but with no character. */
export const BARE_SESSION: SessionKey = 'codex:0199a3c2-80aa';

/**
 * 管理 session with INFERRED_SESSION's row named
 * (`#/sessions/<encodeURIComponent(key)>`, sessionPageHash).
 */
export const INFERRED_SESSION_HASH = '#/sessions/codex%3A0199a3c2-7f1e';

// ---------------------------------------------------------------------------
// The stage.

const BUILT_IN: StageView['displays'][number] = {
  id: BUILT_IN_DISPLAY,
  label: '內建螢幕',
  bounds: { x: 0, y: 0, width: 1512, height: 982 },
  scaleFactor: 2,
  primary: true,
};

const EXTERNAL: StageView['displays'][number] = {
  id: EXTERNAL_DISPLAY,
  label: '外接螢幕',
  bounds: { x: 1512, y: 0, width: 2560, height: 1440 },
  scaleFactor: 1,
  primary: false,
};

/** The canvas on 內建螢幕. */
const CANVAS: StageView['canvas'] = {
  displayId: BUILT_IN_DISPLAY,
  bounds: BUILT_IN.bounds,
  scaleFactor: 2,
  fallback: false,
};

const DEMO_OFF: StageView['demo'] = {
  on: false,
  state: null,
  character: null,
  preview: null,
};

/**
 * The three timings as the 計時 section shows them: 5 秒, 10 分鐘, 15 秒.
 * The keyed settings are what the packs and characters below say the user
 * changed.
 */
const SETTINGS: StageView['settings'] = {
  rev: SETTINGS_REV,
  values: {
    ...SETTINGS_DEFAULTS,
    canvasDisplayId: null,
    doneMs: 5000,
    idleMs: 600_000,
    approvalInferMs: 15_000,
    packEnabled: { [GAMMA_PACK]: false },
    fixedOverrides: {
      [UNIT_M]: { badges: false },
      [UNIT_G]: { inPool: false },
    },
    paramOverrides: { [UNIT_M]: { drift: 0.25 } },
  },
};

const PACKS: StageView['packs'] = {
  installed: [
    {
      id: ALPHA_PACK,
      name: '甲包',
      version: '1.2.0',
      apiVersion: '1.1',
      compatibility: { compatible: true },
      characters: [
        { id: 'unit-m', name: '單位Ｍ', height: 110 },
        { id: 'unit-n', name: '單位Ｎ', height: 96 },
      ],
    },
    {
      id: BRAVO_PACK,
      name: '乙包',
      version: '0.9.1',
      apiVersion: '2.0',
      compatibility: {
        compatible: false,
        reason: 'major-mismatch',
        required: '2.0',
      },
      // Taller than recommended: the list hints at it.
      characters: [{ id: 'unit-z', name: '單位Ｚ', height: 150 }],
    },
    {
      id: GAMMA_PACK,
      name: '丙包',
      version: '3.0.0',
      apiVersion: '1.0',
      compatibility: { compatible: true },
      runtimeFailed: 'heartbeat-timeout',
      characters: [{ id: 'unit-g', name: '單位Ｇ', height: 110 }],
    },
  ],
};

/** A character with every fixed parameter the stage default, no parameter. */
const STAGE_DEFAULT_CHARACTER: StageCharacter = {
  params: {},
  fixed: {
    scale: 1,
    inPool: true,
    badges: true,
    wander: {
      enabled: true,
      areas: [6, 7, 8],
      activity: 'medium',
      speed: 'medium',
    },
  },
  fixedSources: {
    scale: 'stage',
    inPool: 'stage',
    badges: 'stage',
    wander: {
      enabled: 'stage',
      areas: 'stage',
      activity: 'stage',
      speed: 'stage',
    },
  },
  scaleDefault: { value: 1, source: 'stage' },
  wanderDefault: {
    enabled: { value: true, source: 'stage' },
    areas: { value: [6, 7, 8], source: 'stage' },
    activity: { value: 'medium', source: 'stage' },
    speed: { value: 'medium', source: 'stage' },
  },
  paramDecls: [],
  paramSources: {},
  assetThumbnails: {},
};

/**
 * 單位Ｍ. Fixed parameters from all three sources: 大小 120% and 活動量 低
 * are the pack's suggestion, 名牌與標記 off is the user's (so it can be
 * reset), the rest the stage's. Pack parameters, one of each kind of field:
 * a checkbox (`glow`), a slider of whole numbers (`blink`), a slider with
 * no step (`drift`, the user's value), a drop-down (`mood`) and asset radio
 * buttons (`skin`: a whole image, a cropped frame, no thumbnail).
 */
const UNIT_M_CHARACTER: StageCharacter = {
  ...STAGE_DEFAULT_CHARACTER,
  params: {
    glow: true,
    blink: 3,
    drift: 0.25,
    mood: 'calm',
    skin: 'skin-plain',
  },
  fixed: {
    scale: 1.2,
    inPool: true,
    badges: false,
    wander: {
      enabled: true,
      areas: [6, 7, 8],
      activity: 'low',
      speed: 'medium',
    },
  },
  fixedSources: {
    scale: 'pack',
    inPool: 'stage',
    badges: 'user',
    wander: {
      enabled: 'stage',
      areas: 'stage',
      activity: 'pack',
      speed: 'stage',
    },
  },
  scaleDefault: { value: 1.2, source: 'pack' },
  wanderDefault: {
    enabled: { value: true, source: 'stage' },
    areas: { value: [6, 7, 8], source: 'stage' },
    activity: { value: 'low', source: 'pack' },
    speed: { value: 'medium', source: 'stage' },
  },
  paramDecls: [
    { type: 'bool', key: 'glow', label: '發光', default: true },
    {
      type: 'int',
      key: 'blink',
      label: '眨眼間隔',
      min: 1,
      max: 9,
      step: 2,
      default: 3,
    },
    {
      type: 'number',
      key: 'drift',
      label: '飄移',
      min: 0,
      max: 1,
      default: 0.5,
    },
    {
      type: 'choice',
      key: 'mood',
      label: '心情',
      options: [
        { value: 'calm', label: '平靜' },
        { value: 'busy', label: '忙碌' },
      ],
      default: 'calm',
    },
    {
      type: 'asset',
      key: 'skin',
      label: '外觀',
      options: ['skin-plain', 'skin-sheet', 'skin-dots'],
      default: 'skin-plain',
    },
  ],
  paramSources: {
    glow: 'pack',
    blink: 'pack',
    drift: 'user',
    mood: 'pack',
    skin: 'pack',
  },
  assetThumbnails: {
    'skin-plain': { url: 'data:image/png;base64,UExBSU4=', frame: null },
    'skin-sheet': {
      url: 'data:image/png;base64,U0hFRVQ=',
      frame: { x: 16, y: 0, w: 32, h: 16 },
    },
  },
};

/** The characters of the packs that fit this stage (乙包 does not). */
const CHARACTERS: StageView['characters'] = {
  [UNIT_M]: UNIT_M_CHARACTER,
  [UNIT_N]: STAGE_DEFAULT_CHARACTER,
  [UNIT_G]: {
    ...STAGE_DEFAULT_CHARACTER,
    fixed: { ...STAGE_DEFAULT_CHARACTER.fixed, inPool: false },
    fixedSources: {
      scale: 'stage',
      inPool: 'user',
      badges: 'stage',
      wander: {
        enabled: 'stage',
        areas: 'stage',
        activity: 'stage',
        speed: 'stage',
      },
    },
  },
};

/** The stage at rest: no session, nothing importing or exporting. */
const STAGE: StageView = {
  settings: SETTINGS,
  displays: [BUILT_IN, EXTERNAL],
  canvas: CANVAS,
  power: { suspended: false, locked: false },
  sessions: [],
  adapters: [],
  pool: { released: [], locked: [], lockOn: false },
  actors: [],
  demo: DEMO_OFF,
  packs: PACKS,
  packImport: { phase: 'idle' },
  packExport: { phase: 'idle' },
  characters: CHARACTERS,
};

/** `view` at StageView rev `rev`, checked as main's reply is. */
function snapshot(rev: number, view: StageView): StageViewSnapshot {
  return stageViewSnapshotSchema.parse({ rev, view });
}

// ---------------------------------------------------------------------------
// The views.

/**
 * 舞台設定: two displays (內建螢幕 is the primary one now, and the setting
 * follows the primary display), the three timings, settings rev 7.
 */
export const SETTINGS_VIEW = snapshot(3, STAGE);

/**
 * In the order main/detection first saw them, the two sources mixed, so
 * the page has to put them by source.
 */
const SESSIONS: StageView['sessions'] = [
  {
    sessionKey: INFERRED_SESSION,
    source: 'codex',
    displayName: null,
    state: 'approval',
    confidence: 'inferred',
  },
  {
    sessionKey: PLAIN_SESSION,
    source: 'claude-code',
    displayName: '專案甲',
    state: 'working',
    confidence: 'exact',
  },
  {
    sessionKey: RELEASED_SESSION,
    source: 'claude-code',
    displayName: '專案乙',
    state: 'idle',
    confidence: 'exact',
  },
  {
    sessionKey: BARE_SESSION,
    source: 'codex',
    displayName: '專案丁',
    state: 'waiting',
    confidence: 'exact',
  },
  {
    sessionKey: LOCKED_SESSION,
    source: 'claude-code',
    displayName: '專案丙',
    state: 'thinking',
    confidence: 'exact',
  },
];

const INFERRED_ACTOR: StageView['actors'][number] = {
  actorId: '6f1d2c0e-0000-4000-8000-000000000001',
  sessionKey: INFERRED_SESSION,
  characterKey: UNIT_N,
  state: 'approval',
  confidence: 'inferred',
  displayName: null,
};

const PLAIN_ACTOR: StageView['actors'][number] = {
  actorId: '6f1d2c0e-0000-4000-8000-000000000002',
  sessionKey: PLAIN_SESSION,
  characterKey: UNIT_M,
  state: 'working',
  confidence: 'exact',
  displayName: '專案甲',
};

const LOCKED_ACTOR: StageView['actors'][number] = {
  actorId: '6f1d2c0e-0000-4000-8000-000000000003',
  sessionKey: LOCKED_SESSION,
  characterKey: UNIT_M,
  state: 'thinking',
  confidence: 'exact',
  displayName: '專案丙',
};

const SESSIONS_STAGE: StageView = {
  ...STAGE,
  sessions: SESSIONS,
  adapters: [
    { source: 'claude-code', health: 'ok' },
    { source: 'codex', health: 'degraded' },
  ],
  pool: {
    released: [RELEASED_SESSION],
    locked: [LOCKED_SESSION],
    lockOn: false,
  },
  actors: [INFERRED_ACTOR, PLAIN_ACTOR, LOCKED_ACTOR],
};

/**
 * 管理 session: five sessions (PLAIN_SESSION, INFERRED_SESSION,
 * RELEASED_SESSION, LOCKED_SESSION, BARE_SESSION) and two adapters, one
 * 正常 and one 部分可用. 鎖定展示 is off.
 */
export const SESSIONS_VIEW = snapshot(12, SESSIONS_STAGE);

/**
 * SESSIONS_VIEW with 鎖定展示 on: only LOCKED_SESSION keeps its character.
 */
export const SESSIONS_LOCK_ON_VIEW = snapshot(13, {
  ...SESSIONS_STAGE,
  pool: { ...SESSIONS_STAGE.pool, lockOn: true },
  actors: [LOCKED_ACTOR],
});

/**
 * A stage with nothing on it: no session, no adapter, no pack and no
 * character; one display and the default settings.
 */
export const EMPTY_VIEW = snapshot(1, {
  settings: { rev: 0, values: SETTINGS_DEFAULTS },
  displays: [BUILT_IN],
  canvas: CANVAS,
  power: { suspended: false, locked: false },
  sessions: [],
  adapters: [],
  pool: { released: [], locked: [], lockOn: false },
  actors: [],
  demo: DEMO_OFF,
  packs: { installed: [] },
  packImport: { phase: 'idle' },
  packExport: { phase: 'idle' },
  characters: {},
});

/**
 * 角色包: the three packs; an older 甲包 waits for 取代 or 取消 (with the
 * downgrade warning), and the export of 甲包 has just finished.
 */
export const PACKS_VIEW = snapshot(21, {
  ...STAGE,
  packImport: {
    phase: 'confirm',
    packId: ALPHA_PACK,
    name: '甲包',
    version: '1.1.0',
    previous: { name: '甲包', version: '1.2.0' },
    downgrade: true,
  },
  packExport: {
    phase: 'result',
    outcome: 'exported',
    packId: ALPHA_PACK,
    name: '甲包',
    version: '1.2.0',
  },
});

/**
 * 角色包: the import was refused for its manifest, with two problems
 * listed, and the export of 甲包 failed.
 */
export const PACKS_REFUSED_VIEW = snapshot(22, {
  ...STAGE,
  packImport: {
    phase: 'result',
    outcome: 'rejected',
    rejection: {
      code: 'invalid-manifest',
      issues: [
        {
          code: 'custom',
          rule: 'duplicate-character-id',
          path: ['characters', 1, 'id'],
        },
        { code: 'invalid_type', path: ['entry'] },
      ],
    },
    moreIssues: 0,
  },
  packExport: {
    phase: 'result',
    outcome: 'failed',
    packId: ALPHA_PACK,
    code: 'write-failed',
  },
});

/**
 * 角色編輯: 單位Ｍ (UNIT_M_CHARACTER) with its fixed parameters and the
 * five kinds of pack parameter fields; 單位Ｎ and 單位Ｇ to pick too. Demo
 * mode is off.
 */
export const CHARACTER_VIEW = snapshot(31, STAGE);

/** CHARACTER_VIEW while demo mode plays 單位Ｍ, 休息中, with no draft. */
export const CHARACTER_PREVIEWING_VIEW = snapshot(32, {
  ...STAGE,
  demo: { on: true, state: 'idle', character: UNIT_M, preview: null },
});
