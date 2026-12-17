/**
 * overlay/renderer (Story 4.6): the display objects what is in flight
 * becomes (projectile-layer.ts), with PixiJS itself under Node (no
 * renderer, no DOM): the pack's image or a generic object, its place,
 * size and turn, and what is made, reused and destroyed.
 */
import { Container, Graphics, Sprite, Texture, TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import {
  createProjectileLayer,
  GENERIC_SIZE,
} from '../../src/overlay/renderer/projectile-layer';
import {
  type FlyingProjectile,
  GENERIC_OBJECTS,
  type ProjectileImage,
} from '../../src/overlay/world/projectiles';

const IMAGE: ProjectileImage = {
  packId: 'alpha-pack',
  version: '1.0.0',
  asset: 'spark',
  frame: undefined,
};

function flying(
  id: number,
  overrides: Partial<FlyingProjectile> = {},
): FlyingProjectile {
  return {
    id,
    x: 300,
    y: 200,
    rotation: 0,
    scale: 1,
    image: null,
    generic: 'ball',
    ...overrides,
  };
}

function setup() {
  const layer = new Container();
  const textures = new Map<string, Texture>();
  for (const key of [
    'alpha-pack@1.0.0/spark',
    'alpha-pack@1.0.0/sheet#first',
  ]) {
    textures.set(
      key,
      new Texture({ source: new TextureSource({ width: 8, height: 4 }) }),
    );
  }
  const drawing = createProjectileLayer(
    layer,
    (packId, version, asset, frame) =>
      textures.get(
        `${packId}@${version}/${asset}${frame === undefined ? '' : `#${frame}`}`,
      ),
  );
  return { layer, textures, drawing };
}

describe('I/O matrix', () => {
  it('朝目標: the pack’s image (a spritesheet’s frame too) is a Sprite centred at its place, × 大小, turned the way it flies; counted; the layer takes no mouse', () => {
    const { layer, textures, drawing } = setup();

    const count = drawing.draw([
      flying(1, { image: IMAGE, scale: 1.5, rotation: 0.5 }),
      flying(2, { image: { ...IMAGE, asset: 'sheet', frame: 'first' } }),
    ]);

    expect(count).toBe(2);
    const [image, framed] = layer.children as Sprite[];
    expect(image).toBeInstanceOf(Sprite);
    expect(image?.texture).toBe(textures.get('alpha-pack@1.0.0/spark'));
    expect([image?.anchor.x, image?.anchor.y]).toStrictEqual([0.5, 0.5]);
    expect([image?.x, image?.y, image?.rotation]).toStrictEqual([
      300, 200, 0.5,
    ]);
    expect([image?.scale.x, image?.scale.y]).toStrictEqual([1.5, 1.5]);
    expect(framed?.texture).toBe(textures.get('alpha-pack@1.0.0/sheet#first'));
    expect(layer.eventMode).toBe('none');
    expect(layer.interactiveChildren).toBe(false);
  });

  it('往左飛: flying to the left half it is flipped top to bottom too, so it is not upside down; to the right, straight up or down it is not', () => {
    const { layer, drawing } = setup();
    const degrees = [0, 89, 90, -90, 270, 91, 180, 269];

    drawing.draw(
      degrees.map((angle, index) =>
        flying(index, {
          image: IMAGE,
          scale: 2,
          rotation: (angle * Math.PI) / 180,
        }),
      ),
    );

    expect(
      layer.children.map((each) => [each.scale.x, each.scale.y]),
    ).toStrictEqual([
      [2, 2],
      [2, 2],
      [2, 2],
      [2, 2],
      [2, 2],
      [2, -2],
      [2, -2],
      [2, -2],
    ]);
  });

  it.each(GENERIC_OBJECTS)(
    '通用物件: %s is a drawing of the stage’s own round its place, about GENERIC_SIZE long, × 大小',
    (generic) => {
      const { layer, drawing } = setup();

      expect(drawing.draw([flying(1, { generic, scale: 2 })])).toBe(1);

      const [shown] = layer.children as Graphics[];
      expect(shown).toBeInstanceOf(Graphics);
      expect([shown?.x, shown?.y]).toStrictEqual([300, 200]);
      expect([shown?.scale.x, shown?.scale.y]).toStrictEqual([2, 2]);
      const { minX, minY, maxX, maxY } = (shown as Graphics).bounds;
      const long = Math.max(maxX - minX, maxY - minY);
      expect(Math.abs(long - GENERIC_SIZE)).toBeLessThanOrEqual(3);
      expect(Math.abs(minX + maxX) / 2).toBeLessThanOrEqual(2);
      expect(Math.abs(minY + maxY) / 2).toBeLessThanOrEqual(2);
    },
  );

  it('射方包卸除: one whose image is gone, or whose texture is gone before the world says so, is drawn as its generic object in its place among the others, its Sprite destroyed', () => {
    const { layer, textures, drawing } = setup();
    const image = { image: IMAGE };
    drawing.draw([flying(1, image), flying(2), flying(3, image)]);
    const [first, second, third] = [...layer.children];

    drawing.draw([flying(1), flying(2), flying(3, image)]);

    expect(layer.children[0]).toBeInstanceOf(Graphics);
    expect(layer.children[1]).toBe(second);
    expect(layer.children[2]).toBe(third);
    expect(first?.destroyed).toBe(true);
    // The texture is the store's: still there.
    const spark = textures.get('alpha-pack@1.0.0/spark');
    expect(spark?.destroyed).toBe(false);

    textures.clear();
    expect(drawing.draw([flying(1), flying(2), flying(3, image)])).toBe(3);
    expect(layer.children[2]).toBeInstanceOf(Graphics);
    expect(third?.destroyed).toBe(true);
  });

  it('沒打中: kept from frame to frame while it flies (the same object, moved on); gone, it is destroyed', () => {
    const { layer, drawing } = setup();
    drawing.draw([flying(1), flying(2, { image: IMAGE })]);
    const [one, two] = [...layer.children];

    drawing.draw([flying(2, { image: IMAGE, x: 330 }), flying(3)]);

    expect(layer.children).toHaveLength(2);
    expect(layer.children[0]).toBe(two);
    expect(two?.x).toBe(330);
    expect(one?.destroyed).toBe(true);
    expect(drawing.draw([])).toBe(0);
    expect(layer.children).toStrictEqual([]);
    expect(two?.destroyed).toBe(true);
  });
});
