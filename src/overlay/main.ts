import 'pixi.js/unsafe-eval';
// Overlay renderer entry: the canvas (AD-9, AD-24). The import above must
// stay the first line (a test checks it): the CSP has no 'unsafe-eval', so
// PixiJS needs its polyfill in place before anything else of it loads.
// Sandboxed with context isolation; it reaches main only through
// `window.awp` (src/preload/overlay.ts). No React here.
//
// It hosts the character packs' sandboxes (Story 3.5) and draws their
// characters (Story 3.6):
// - looks.ts gets what each pack is drawn with (its manifest and
//   spritesheets, from main) once it has an actor on stage;
// - pack-host follows StageView's actors, packs and characters, keeps one
//   sandbox iframe per pack with an actor, sends each its stage messages
//   at every world tick (with the tick's events, then `state-broadcast`
//   for each actor whose state changed, Story 4.10) and keeps its latest
//   valid draw;
// - world/world.ts ticks TICK_HZ times a second while there is an actor
//   and the system is neither asleep nor locked, nor the characters paused
//   (暫停, Story 4.3: StageView's `power.paused`, from the character menu
//   or the tray);
// - world/wander.ts moves the actors (Story 4.1), wired by
//   world/wander-stage.ts: at each tick, before the packs hear it (so a
//   `frame`'s `motion` is this tick's), within the canvas display's work
//   area, then (Story 4.5) world/proximity.ts finds which came close or
//   touched, sent as `proximity` events with that tick; each display frame
//   places them where they are at the world's stage time, which stands
//   still while paused, and a 1.0 pack's actor facing right is drawn
//   mirrored. A pack's `stage.hold` and `stage.face` (Story 4.8) go from
//   pack-host through wander-stage.ts to wander.ts, which keeps its actor
//   standing or turns it; its sandbox gone, its actors wander again. Its
//   `stage.move` (Story 4.9) and `stage.interact` (Story 4.11) go the same
//   way, the latter to targets.ts for the `interact` events;
// - world/grab.ts picks an actor up with the left button (Story 4.4):
//   canvas-input.ts hands it the button going down on an actor, the moves
//   while held (`buttons` with them, to find a missed release) and the
//   button going up; the actor follows the cursor within the wander area,
//   stops wandering and is drawn on top until put down, and the world
//   sends the packs `grab` with its next tick. It ends too when the held
//   actor leaves StageView (onView). The canvas keeps the mouse till the
//   button goes up;
// - each display frame, while there is an actor and nothing is paused (at
//   most TICK_HZ a second, renderer/display.ts), renderer/scene.ts works
//   out what to draw from StageView, the looks and the latest draws,
//   renderer/pixi-stage.ts draws it with textures from
//   renderer/textures.ts (images loaded here from `pack://`), and
//   canvas-input.ts lets the characters on screen take the mouse (AD-14).
//   Before it is drawn, renderer/particles.ts follows the drawn actors'
//   emitters and moves the particles on by the render loop's time (the
//   ticker's deltaMS); pixi-stage.ts draws them with textures painted on
//   canvases made here. With no actor, or paused, the render loop stops
//   after one last frame, which moves no particle: they stand still until
//   it runs again. Paused by 暫停, that last frame (and any frame until
//   顯示) is empty: no character, particle or badge, and nothing takes the
//   mouse, so the canvas lets every click through; with 顯示 they are
//   drawn again where the world has them, as StageView has them now. The
//   packs' bitmaps (Story 3.6's last part) are drawn from their
//   ImageBitmaps as they come, and an actor with a bitmap texture up
//   takes the mouse. An actor whose state its character neither
//   draws nor maps through `fallback` is drawn as the stage's placeholder
//   (Story 3.7, renderer/placeholder.ts) instead of its pack's draw, takes
//   the mouse, and its opacity moves on by the render loop's time too; so
//   is every actor of a pack whose sandbox failed, until a rebuilt one has
//   drawn (Story 3.9, pack-host's troubled()).
//   Each actor drawn, its character's `badges` on, has its name tag and
//   state badge (Story 3.8) at its `anchor`, in a layer above the
//   characters', painted on canvases made here at the display's
//   scaleFactor;
// - PixiJS's resolution follows the canvas's display (`canvas.scaleFactor`,
//   renderer/display.ts).
// - What the packs fire (Story 4.6: `stage.fire`, which pack-host passes on
//   to world/wander-stage.ts) flies and hits in world/projectiles.ts: the
//   `hit` events go with each tick, after `proximity`, and each display
//   frame renderer/projectile-layer.ts draws what is in flight, in a layer
//   between the characters' and the name tags', with the packs' textures
//   or the stage's own drawings. `drawnProjectiles` says how many.
// - While the canvas's WebGL context is lost (context-loss.ts, from its
//   events or already lost once PixiJS initialised), nothing is drawn: the
//   render loop stops, PixiJS stops following the window's size, the world
//   pauses (no `frame`), nothing takes the mouse, and main hears it on
//   `canvas:gpu`; once it is back, drawing starts again from StageView now
//   and each pack's last draw.
// The body's data attributes say what was last drawn (bitmaps,
// placeholders and name tags included, with the placeholders' opacity,
// `none` with no placeholder), how many emitters and particles there are,
// how many areas take the mouse and whether the context is lost, for
// DevTools and the e2e tests.
import './index.css';
import { Application, Assets, Container, type Ticker } from 'pixi.js';
import { PRELOAD_API_KEY } from '../shared/constants';
import { withDemoPreview } from '../shared/demo';
import type { OverlayApi, PreloadHost } from '../shared/preload-api';
import type { StageView } from '../shared/stage-view';
import { createCanvasInput } from './canvas-input';
import { createContextStage } from './context-loss';
import { createLooks, type PackLook } from './looks';
import { createDomSandboxFrames } from './pack-host/dom';
import { createPackHost } from './pack-host/host';
import { createPackLog } from './pack-host/log';
import { createMissingLog } from './renderer/missing-log';
import { capFrameRate, followResolution } from './renderer/display';
import { createParticleSystem } from './renderer/particles';
import {
  createProjectileLayer,
  type ProjectileLayer,
} from './renderer/projectile-layer';
import {
  badgeTextures,
  createPixiStage,
  particleTextures,
  pixiTextures,
  type PixiStage,
} from './renderer/pixi-stage';
import { buildScene, particleActorsOf } from './renderer/scene';
import { createTextureStore } from './renderer/textures';
import { startOverlay, type InitialisedCanvas } from './start';
import { createGrab } from './world/grab';
import { createWanderer } from './world/wander';
import { createWanderStage } from './world/wander-stage';
import { createWorld, isPaused } from './world/world';

// Before any texture loads: the default loader decodes in a blob Worker,
// which the CSP blocks, and then never settles and never reports an error
// (Story 1.2 prototype). The textures here come from Image elements
// (renderer/pixi-stage.ts), which work under the CSP.
Assets.setPreferences({ preferCreateImageBitmap: false });

const app = new Application();

// Undefined when the preload failed to load; startOverlay logs that.
const api = (window as Window & PreloadHost<OverlayApi>)[PRELOAD_API_KEY];

const clock = {
  now: () => performance.now(),
  setTimer: (run: () => void, delayMs: number) =>
    window.setTimeout(run, delayMs),
  clearTimer: (handle: unknown) => {
    window.clearTimeout(handle as number);
  },
};

const log = api === undefined ? () => {} : createPackLog(api.packs);

// What each pack is drawn with; none without the preload API.
const looks =
  api === undefined ? undefined : createLooks({ api: api.packs, log });

// Where each actor is (Story 4.1): moved on at each world tick.
const wanderer = createWanderer();

// The packs' sandboxes; none without the preload API (startOverlay logs that).
const packHost =
  api === undefined
    ? undefined
    : createPackHost({
        api: api.packs,
        frames: createDomSandboxFrames({
          createIframe: () => document.createElement('iframe'),
          attach: (iframe) => {
            document.body.append(iframe);
          },
          window,
          createChannel: () => new MessageChannel(),
        }),
        clock,
        looks,
        motion: (actorId) => wanderer.motion(actorId),
        // What the packs fire (Story 4.6), their stage.hold and stage.face
        // (Story 4.8), stage.move (Story 4.9) and stage.interact (Story
        // 4.11).
        onCall: (packId, call) => {
          wandering.onCall(packId, call);
        },
        onSandboxGone: (packId) => {
          wandering.onSandboxGone(packId);
        },
      });

// Wandering's wiring: each tick, then the packs; each frame's placing.
const wandering = createWanderStage({
  wanderer,
  packHost,
  view: () => view,
  look: (packId) => looks?.get(packId),
  time: () => world.time(),
  // The one held is drawn on top (Story 4.4).
  held: () => grab.held(),
  // What is fired is drawn with the pack's image only once that is there.
  imageReady: (packId, version, asset, frame) =>
    textures.get(packId, version, asset, frame) !== undefined,
});

const world = createWorld({
  clock,
  onTick: (tick) => {
    wandering.onTick(tick);
  },
});

// Picking an actor up with the left button (Story 4.4).
const grab = createGrab({ wanderer, world, view: () => view });

const input = createCanvasInput({ api, grab });

/** PixiJS's `resizeTo`, which takes null to stop following a size. */
const resizable = app as unknown as { resizeTo: Window | null };

/** The canvas's WebGL context: while it is lost, nothing is drawn. */
const context = createContextStage<StageView>({
  api,
  world,
  input,
  ticker: {
    started: () => app.ticker.started,
    stop: () => {
      app.stop();
    },
  },
  resize: {
    pause: () => {
      resizable.resizeTo = null;
    },
    resume: () => {
      resizable.resizeTo = window;
    },
  },
  show,
  view: () => view,
  follow: followView,
});

/** Loads a pack's image from `pack://`, readable by WebGL (crossorigin). */
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.addEventListener('load', () => resolve(image), { once: true });
    image.addEventListener(
      'error',
      () => reject(new Error('the image could not be loaded')),
      { once: true },
    );
    image.src = url;
  });
}

const textures = createTextureStore({
  backend: pixiTextures(loadImage),
  onFailed: (packId, asset) => {
    log({ kind: 'not-drawn', packId, reason: 'asset-failed', asset });
  },
});

const reportMissing = createMissingLog(log);

/** The drawn actors' emitters and their particles. */
const particles = createParticleSystem();

/** The latest StageView. */
let view: StageView | undefined;

/** The drawing, once the canvas has initialised. */
let stage: PixiStage | undefined;

/** The drawing of what is in flight (Story 4.6), once it has too. */
let projectileLayer: ProjectileLayer | undefined;

/** Sets a data attribute of the body, for DevTools, when it changes. */
function show(key: string, value: string): void {
  if (document.body.dataset[key] !== value) {
    document.body.dataset[key] = value;
  }
}

/** The looks of the packs installed now, each at its installed version. */
function installedLooks(current: StageView): PackLook[] {
  if (looks === undefined) {
    return [];
  }
  return current.packs.installed.flatMap((pack) => {
    const look = looks.get(pack.id);
    return look?.version === pack.version ? [look] : [];
  });
}

/**
 * One display frame: what to draw, its particles and placeholders moved on
 * by `dtMs` (0 when not called by the render loop), drawn; what takes the
 * mouse.
 */
function drawFrame(dtMs = 0): void {
  if (
    stage === undefined ||
    projectileLayer === undefined ||
    view === undefined ||
    packHost === undefined ||
    context.isLost()
  ) {
    return;
  }
  textures.sync(installedLooks(view));
  const drawing = stage;
  const scene = buildScene({
    view,
    look: (packId) => looks?.get(packId),
    // Where the wanderer has the actors now, and which way they face.
    ...wandering.placing(),
    draw: (packId) => packHost.drawOf(packId),
    troubled: (packId) => packHost.troubled(packId),
    ready: (packId, version, asset, frame) =>
      textures.get(packId, version, asset, frame) !== undefined,
    bitmapReady: (actorId) => drawing.bitmapShown(actorId),
  });
  reportMissing(scene.missing);
  // Not the placeholders: their particles go at once.
  particles.sync(particleActorsOf(scene));
  particles.step(dtMs);
  const counts = drawing.draw(scene, dtMs);
  input.setAreas(scene.areas);
  show('drawnActors', String(counts.actors));
  show('drawnSprites', String(counts.sprites));
  show('drawnBitmaps', String(counts.bitmaps));
  show('drawnPlaceholders', String(counts.placeholders));
  show('drawnBadges', String(counts.badges));
  show('drawnProjectiles', String(projectileLayer.draw(scene.projectiles)));
  // The placeholders' opacity this frame (the e2e tests see it move).
  show(
    'placeholderAlpha',
    counts.placeholders > 0 ? counts.placeholderAlpha.toFixed(3) : 'none',
  );
  // What runs (particles.ts), and what of it is on screen (pixi-stage.ts).
  const live = particles.counts();
  show('particleEmitters', String(live.emitters));
  show('liveParticles', String(live.particles));
  const onScreen = drawing.particleCounts();
  show('drawnEmitters', String(onScreen.emitters));
  show('drawnParticles', String(onScreen.particles));
  show('hitAreas', String(scene.areas.length));
}

/** The render loop's frame: the time since its last one, then drawFrame. */
function onRenderFrame(ticker: Ticker): void {
  drawFrame(ticker.deltaMS);
}

/**
 * Follows StageView with the canvas: its resolution and render loop.
 * Nothing while the context is lost; resume follows the view then.
 */
function followView(current: StageView): void {
  if (stage === undefined || context.isLost()) {
    return;
  }
  show(
    'resolution',
    String(followResolution(app.renderer, current.canvas, app.screen)),
  );
  if (current.actors.length > 0 && !isPaused(current.power)) {
    if (!app.ticker.started) {
      app.start();
    }
    return;
  }
  if (app.ticker.started) {
    app.stop();
  }
  // One last frame: the actors that left are gone from the screen.
  drawFrame();
  app.render();
}

// While click-through, macOS and Windows still forward mouse moves here
// (AD-14); Linux forwards nothing, so none of these fire there.
window.addEventListener('mousemove', (event) => {
  input.onMouseMove({ x: event.clientX, y: event.clientY }, event.buttons);
});
// Picking an actor up (Story 4.4): only a press that picked one up is
// preventDefault-ed. The release comes here even off the window (the page
// that got the press keeps the mouse till then).
window.addEventListener('mousedown', (event) => {
  if (
    input.onMouseDown(
      { x: event.clientX, y: event.clientY },
      event.button,
      event.ctrlKey,
    )
  ) {
    event.preventDefault();
  }
});
window.addEventListener('mouseup', (event) => {
  input.onMouseUp({ x: event.clientX, y: event.clientY }, event.button);
});
document.documentElement.addEventListener('mouseleave', () => {
  input.onMouseLeave();
});
window.addEventListener('contextmenu', (event) => {
  if (input.onContextMenu({ x: event.clientX, y: event.clientY })) {
    event.preventDefault();
  }
});

async function initCanvas(): Promise<InitialisedCanvas> {
  await app.init({
    preference: 'webgl',
    backgroundAlpha: 0,
    resizeTo: window,
    autoDensity: true,
    // Until StageView places the canvas; then its display's scaleFactor.
    resolution: window.devicePixelRatio,
    // The render loop runs only while there is an actor (followView).
    autoStart: false,
  });
  document.body.append(app.canvas);
  // Its events, then whether it got lost while PixiJS initialised.
  context.attach({
    on: (event, listener) => {
      app.canvas.addEventListener(event, listener);
    },
    isContextLost: () =>
      'gl' in app.renderer ? app.renderer.gl.isContextLost() : false,
  });
  const layer = new Container();
  // What is in flight (Story 4.6): above every character.
  const flightLayer = new Container();
  // The name tags (Story 3.8): above every character.
  const badgeLayer = new Container();
  app.stage.addChild(layer, flightLayer, badgeLayer);
  stage = createPixiStage(
    layer,
    (packId, version, asset, frame) =>
      textures.get(packId, version, asset, frame),
    {
      emittersOf: (actorId) => particles.emittersOf(actorId),
      textures: particleTextures(() => document.createElement('canvas')),
    },
    {
      layer: badgeLayer,
      textures: badgeTextures(() => document.createElement('canvas')),
    },
  );
  projectileLayer = createProjectileLayer(
    flightLayer,
    (packId, version, asset, frame) =>
      textures.get(packId, version, asset, frame),
  );
  // Before the render the Application adds itself (a lower priority).
  app.ticker.add(onRenderFrame);
  capFrameRate(app.ticker);
  if (view !== undefined) {
    followView(view);
  }
  return {
    renderer: app.renderer.name,
    width: app.screen.width,
    height: app.screen.height,
  };
}

void startOverlay({
  api,
  initCanvas,
  onView: (snapshot) => {
    // For DevTools: the StageView rev and world size this page last saw.
    const { canvas } = snapshot.view;
    document.body.dataset.stageViewRev = String(snapshot.rev);
    document.body.dataset.world =
      canvas === null
        ? 'none'
        : `${canvas.bounds.width}x${canvas.bounds.height}`;
    view = withDemoPreview(snapshot.view);
    looks?.onView(view);
    packHost?.onView(view);
    // The held actor gone ends the drag (Story 4.4).
    grab.onView(view);
    context.onView(view);
    followView(view);
  },
});
