/**
 * overlay/renderer (Story 4.6): draws what is in flight (a Scene's
 * `projectiles`, world/projectiles.ts) with PixiJS, in a layer of its own
 * that main.ts puts above the actors' and below the badges'. PixiJS runs
 * under Node too, so this is unit-tested there.
 *
 * - Each one is one display object, kept from frame to frame and reused,
 *   in the order fired, centred at its place: the pack's image as a Sprite
 *   (one image pixel is one base pixel), or the stage's generic object as a
 *   Graphics of about GENERIC_SIZE base pixels, both × the 大小 of the actor
 *   that fired it. One whose image is not there (any more) is drawn as its
 *   generic object, its Sprite destroyed; one no longer in flight has its
 *   display object destroyed (its texture stays with the texture store).
 * - It is turned the way it flies, so images are drawn pointing right.
 *   Flying to the left half, it is flipped top to bottom as well: turned
 *   alone, it would be upside down. Straight up or down it is not flipped.
 * - The layer takes no mouse.
 */
import { type Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { FlyingProjectile, GenericObject } from '../world/projectiles';
import { reorder } from './pixi-stage';

/** About how long a generic object is across, in base pixels. */
export const GENERIC_SIZE = 24;

/** Their edge, so they show on a light desktop and on a dark one. */
const OUTLINE = { width: 1.5, color: 0x3a3a46, join: 'round' } as const;

/** Draws each generic object round its centre, pointing right. */
const GENERIC_DRAWINGS: Readonly<
  Record<GenericObject, (graphics: Graphics) => void>
> = {
  // Red, with a yellow band and a highlight.
  ball: (graphics) => {
    graphics
      .circle(0, 0, 11)
      .fill(0xff6b6b)
      .ellipse(0, 0, 4, 11)
      .fill(0xffd93d)
      .circle(0, 0, 11)
      .stroke(OUTLINE)
      .circle(-5, -5, 2)
      .fill(0xffffff);
  },
  star: (graphics) => {
    graphics.star(0, 0, 5, 12, 6).fill(0xffd93d).stroke(OUTLINE);
  },
  // Grey, with a lighter face.
  stone: (graphics) => {
    graphics
      .poly([-11, 3, -8, -6, 0, -9, 8, -6, 11, 2, 6, 8, -6, 9])
      .fill(0x8d99ae)
      .stroke(OUTLINE)
      .poly([-6, -3, 0, -6, 4, -3, -2, 0])
      .fill(0xbcc4d1);
  },
  // Its tip to the right, with its middle vein.
  leaf: (graphics) => {
    graphics
      .moveTo(-12, 0)
      .quadraticCurveTo(-2, -14, 12, 0)
      .quadraticCurveTo(-2, 14, -12, 0)
      .fill(0x6bbf59)
      .stroke(OUTLINE)
      .moveTo(-12, 0)
      .lineTo(6, 0)
      .stroke({ width: 1.5, color: 0x3d7a33 });
  },
  // Crumpled: an uneven edge and two creases.
  paper: (graphics) => {
    graphics
      .poly([-10, -4, -4, -10, 3, -8, 10, -5, 9, 3, 5, 10, -3, 8, -11, 5])
      .fill(0xf4f1e8)
      .stroke(OUTLINE)
      .moveTo(-6, -3)
      .lineTo(0, 0)
      .lineTo(-1, 5)
      .moveTo(0, 0)
      .lineTo(6, -2)
      .stroke({ width: 1, color: 0xa8a294 });
  },
};

/**
 * How far to the left (the cosine of its direction) counts as flying to
 * the left half: straight up and down are not, whatever the rounding.
 */
const LEFTWARD = -1e-9;

export interface ProjectileLayer {
  /**
   * Puts `projectiles` on screen (they show at the next render); returns
   * how many.
   */
  draw(projectiles: readonly FlyingProjectile[]): number;
}

export function createProjectileLayer(
  layer: Container,
  texture: (
    packId: string,
    version: string,
    asset: string,
    frame: string | undefined,
  ) => Texture | undefined,
): ProjectileLayer {
  /** Each one's display object, by its id. */
  const nodes = new Map<number, Sprite | Graphics>();
  layer.eventMode = 'none';
  layer.interactiveChildren = false;

  /** The display object of `projectile`, showing what it is drawn with now. */
  function nodeOf({ id, image, generic }: FlyingProjectile): Sprite | Graphics {
    const shown =
      image === null
        ? undefined
        : texture(image.packId, image.version, image.asset, image.frame);
    const before = nodes.get(id);
    if (shown !== undefined) {
      if (before instanceof Sprite) {
        before.texture = shown;
        return before;
      }
      before?.destroy();
      const sprite = new Sprite({ texture: shown, anchor: 0.5 });
      nodes.set(id, sprite);
      return sprite;
    }
    if (before instanceof Graphics) {
      return before;
    }
    before?.destroy();
    const graphics = new Graphics();
    GENERIC_DRAWINGS[generic](graphics);
    nodes.set(id, graphics);
    return graphics;
  }

  return {
    draw(projectiles) {
      const order = projectiles.map((projectile) => {
        const node = nodeOf(projectile);
        const { x, y, rotation, scale } = projectile;
        node.position.set(x, y);
        node.rotation = rotation;
        node.scale.set(scale, Math.cos(rotation) < LEFTWARD ? -scale : scale);
        return node;
      });
      const flying = new Set(projectiles.map(({ id }) => id));
      for (const [id, node] of nodes) {
        if (!flying.has(id)) {
          node.destroy();
          nodes.delete(id);
        }
      }
      reorder(layer, order);
      return order.length;
    },
  };
}
