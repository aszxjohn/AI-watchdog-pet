// The entry of the character pack the app ships with (Story 3.10), written
// to character pack API v1.1 (docs/pack-api-v1.md): three characters put
// together from the parts in img/buddies.png, which
// scripts/gen-default-pack.mjs draws.
//
// How a tick is drawn: pose() says what the character does now (which face,
// how the arm, the legs and the body stand, what it shows), from its state
// first, then from what happens to it (it walks, is held, someone comes
// near, it is hit). sprites() turns that into draw commands, facing left,
// and mirrors them when the character faces right.
//
// Every length is in base pixels, from the bottom centre of the character,
// y down. Time comes only from `frame.t` and random numbers only from
// `stage.random(actorId)`.

// no-unused-expressions is off for the one statement below: the stage uses
// its value (the script's completion value), which the rule cannot see.
// oxlint-disable-next-line no-unused-expressions
(function createDefaultBuddies(stage) {
  'use strict';

  /** How long one is red after something hit it. */
  const HIT_MS = 800;
  /** How long one greets another that came near, and how soon again. */
  const GREET_MS = 1100;
  const GREET_AGAIN_MS = 8000;
  /**
   * The paper plane: on finishing its work a character throws one this
   * often, this long after it started to celebrate, and the whole pack no
   * more than one in this long.
   */
  const THROW_CHANCE = 1 / 3;
  const THROW_AFTER_MS = 900;
  const THROW_AGAIN_MS = 60000;
  /**
   * The most commands and particle emitters of one draw (API 8.1); an
   * emitter is a command too, so the sprites leave room for them all.
   */
  const COMMANDS_MAX = 256;
  const EMITTERS_MAX = 16;
  const SPRITES_MAX = COMMANDS_MAX - EMITTERS_MAX;
  /**
   * How many sprites() gives one character at most, by its `detail`: the
   * body and the face, then the arm and the legs, then what it shows.
   */
  const SPRITES_EACH = [2, 5, 11];

  /** The faces that blink: those with a picture `face-<name>-shut`. */
  const BLINKING = ['smile', 'think', 'focus', 'alert', 'puzzled'];

  /** The pictures are drawn at twice the base size. */
  const PICTURE_SCALE = 0.5;
  /**
   * Each part: its size in the picture, the point of it that is put in
   * place (its pivot, in the picture's pixels), and where that goes.
   */
  const BODY = { w: 104, h: 154, px: 52, py: 152, x: 0, y: -25 };
  const FACE = { w: 80, h: 76, px: 46, py: 38, x: 0, y: -72 };
  const ARM = { w: 62, h: 24, px: 52, py: 12, x: -14, y: -47 };
  const LEG = { w: 32, h: 62, px: 16, py: 8, x: 11, y: -27 };

  /** This pack's actors by actorId. */
  const actors = new Map();
  /** Every actor on stage, any pack's: whom a paper plane may be for. */
  const onStage = new Set();
  let lastThrow = null;

  function remember(actor) {
    onStage.add(actor.actorId);
    actors.set(actor.actorId, {
      characterId: actor.characterId,
      params: actor.params,
      state: actor.state,
      // So two of them never move in step.
      offset: stage.random(actor.actorId) * 20000,
      hitAt: null,
      greetAt: null,
      throwAt: null,
    });
  }

  function hear(event, t) {
    const me = actors.get(event.actorId);
    if (event.type === 'enter') {
      onStage.add(event.actorId);
    } else if (event.type === 'leave') {
      onStage.delete(event.actorId);
    } else if (me === undefined) {
      return;
    } else if (event.type === 'hit') {
      me.hitAt = t;
    } else if (
      event.type === 'proximity' &&
      event.kind === 'near' &&
      event.phase === 'begin' &&
      (me.greetAt === null || t - me.greetAt >= GREET_AGAIN_MS)
    ) {
      me.greetAt = t;
    }
  }

  /** The work is done: now and then a paper plane for someone else. */
  function celebrate(actorId, me, t) {
    if (
      me.params['paper-plane'] === true &&
      onStage.size > 1 &&
      (lastThrow === null || t - lastThrow >= THROW_AGAIN_MS) &&
      stage.random(actorId) < THROW_CHANCE
    ) {
      lastThrow = t;
      me.throwAt = t + THROW_AFTER_MS;
    }
  }

  function throwPlane(actorId, facing) {
    const others = Array.from(onStage).filter((id) => id !== actorId);
    if (others.length === 0) {
      return;
    }
    const at = Math.floor(stage.random(actorId) * others.length);
    stage.fire(actorId, {
      from: { x: facing === 'left' ? -34 : 34, y: -66 },
      target: others[Math.min(at, others.length - 1)],
      object: 'plane',
    });
  }

  /**
   * The plane `me` was about to throw stays with it. It had been allowed, so
   * the one before is long gone: the next may come at once.
   */
  function keepPlane(me) {
    if (me.throwAt !== null) {
      me.throwAt = null;
      lastThrow = null;
    }
  }

  /** 0 → 1 → 0 over `ms` from `since`; 0 outside. */
  function pulse(since, t, ms) {
    return since === null || t < since || t - since >= ms
      ? 0
      : Math.sin(((t - since) / ms) * Math.PI);
  }

  /** What each state looks like, at `s` seconds. */
  const STATES = {
    // Waves at you three times, stops, waves again. The hand stays up, out
    // beside the head, so a still picture of it is a wave too.
    waiting(s) {
      const beat = (s % 3) / 1.8;
      return {
        face: 'smile',
        arm: 0.9 + (beat < 1 ? 0.32 * Math.sin(beat * 6 * Math.PI) : 0),
        armLength: 1.15,
        shoulder: { x: -23, y: -60 },
        stretch: 0.015 * Math.sin(s * 2.4),
        extras: [],
      };
    },
    // Hand at the chin, eyes up, the dots coming one by one.
    thinking(s) {
      const extras = [
        { frame: 'bubble', w: 72, h: 62, x: 39, y: -105, flips: true },
      ];
      const dots = Math.floor((s % 2) / 0.4);
      for (let i = 0; i < Math.min(dots, 3); i += 1) {
        extras.push({ frame: 'dot', w: 14, h: 14, x: 30 + i * 9, y: -109.5 });
      }
      return {
        face: 'think',
        arm: 1.05,
        armLength: 0.75,
        tilt: 0.03 * Math.sin(s * 1.3),
        extras,
      };
    },
    // Types on a laptop.
    working(s) {
      const extras = [
        { frame: 'laptop', w: 96, h: 62, x: -22, y: -23, flips: true },
      ];
      if (s % 0.5 < 0.3) {
        extras.push({ frame: 'tap', w: 40, h: 20, x: -42, y: -61 });
      }
      return {
        face: 'focus',
        arm: 0.12 + 0.16 * Math.sin(s * 20),
        tilt: -0.035,
        stretch: 0.01 * Math.sin(s * 20),
        extras,
      };
    },
    // Holds up a sign, hopping.
    approval(s) {
      const hop = Math.abs(Math.sin(s * 4.5));
      const sway = 0.1 * Math.sin(s * 9);
      return {
        face: 'alert',
        arm: 0.7 + sway * 0.5,
        lift: 6 * hop,
        stretch: 0.03 * (hop - 0.5),
        extras: [
          {
            frame: 'sign',
            w: 56,
            h: 96,
            px: 28,
            py: 82,
            x: -34,
            y: -63,
            turn: -0.12 + sway,
            flips: true,
          },
        ],
      };
    },
    // Sways from side to side under a question mark.
    decision(s) {
      const bounce = 2.5 * Math.abs(Math.sin(s * 3));
      return {
        face: 'puzzled',
        arm: 0.35 + 0.12 * Math.sin(s * 3),
        tilt: 0.075 * Math.sin(s * 1.6),
        extras: [
          {
            frame: 'balloon',
            w: 56,
            h: 62,
            x: 36,
            y: -103 - bounce,
            flips: true,
          },
          { frame: 'question', w: 24, h: 40, x: 36, y: -104.5 - bounce },
        ],
      };
    },
    // Jumps for joy.
    done(s) {
      const hop = Math.abs(Math.sin(s * 4.8));
      return {
        face: 'happy',
        arm: 0.95 + 0.3 * Math.sin(s * 14),
        lift: 15 * hop,
        stretch: 0.08 * (hop - 0.4),
        extras: [],
        particles: { emitterId: 'cheer', preset: 'confetti', x: 0, y: -98 },
      };
    },
    // Sits asleep, a z now and then.
    idle(s, moving) {
      const extras = [];
      for (let i = 0; i < 3; i += 1) {
        const at = (s / 3.6 + i / 3) % 1;
        extras.push({
          frame: 'z',
          w: 32,
          h: 34,
          x: 22 + 26 * at + 3 * Math.sin(at * 9),
          y: (moving ? -88 : -70) - 34 * at,
          size: 0.5 + 0.5 * at,
          alpha: Math.min(1, 5 * at, 4 * (1 - at)),
        });
      }
      return {
        face: 'asleep',
        arm: -0.75,
        sits: !moving,
        tilt: 0.04 * Math.sin(s * 0.9),
        stretch: 0.025 * Math.sin(s * 1.7),
        extras,
      };
    },
    // Shivers, sweats and smokes.
    error(s) {
      const slide = (s % 1.4) / 1.4;
      return {
        face: 'hurt',
        arm: -0.95,
        shift: 0.9 * Math.sin(s * 34),
        tilt: 0.05,
        extras: [
          {
            frame: 'drop',
            w: 22,
            h: 32,
            x: 25,
            y: -92 + 12 * slide,
            alpha: Math.min(1, 4 * (1 - slide)),
          },
        ],
        particles: { emitterId: 'smoke', preset: 'smoke', x: 4, y: -100 },
      };
    },
  };

  /** What `me` does now. */
  function pose(me, motion, t) {
    const clock = t + me.offset;
    const s = clock / 1000;
    const { moving, held } = motion;
    const show = Object.assign(
      {
        arm: 0,
        armLength: 1,
        shoulder: ARM,
        tilt: 0,
        lift: 0,
        stretch: 0,
        shift: 0,
      },
      (STATES[me.state] ?? STATES.waiting)(s, moving || held),
    );
    show.body = me.characterId;
    show.legs = [0, 0];
    if (BLINKING.includes(show.face) && clock % 3700 < 140) {
      show.face += '-shut';
    }
    if (moving) {
      const step = Math.sin(s * 11);
      show.legs = [0.5 * step, -0.5 * step];
      show.lift += 2 * Math.abs(step);
    }

    const greeting = pulse(me.greetAt, t, GREET_MS);
    if (greeting > 0) {
      // Asleep on the ground, it stays there.
      show.lift += show.sits ? 0 : 7 * greeting;
      if (me.state !== 'idle' && me.state !== 'error') {
        show.face = 'smile';
      }
      show.extras.push({
        frame: 'heart',
        w: 36,
        h: 34,
        // Beside the head, on the side without the sign or the waving hand.
        x: me.state === 'approval' || me.state === 'waiting' ? 36 : -34,
        // It rises by itself, below the name tag, however high the jump.
        y: show.lift - 96 - 8 * greeting,
        size: 0.6 + 0.4 * greeting,
      });
    }

    if (held) {
      const kick = Math.sin(s * 13);
      show.face = 'startled';
      // Wide awake now.
      show.extras = show.extras.filter(({ frame }) => frame !== 'z');
      show.legs = [0.25 * kick - 0.12, 0.25 * Math.sin(s * 13 + 1) + 0.12];
      show.tilt = 0.07 * Math.sin(s * 5);
      if (me.state !== 'approval' && me.state !== 'working') {
        show.arm = 0.8 + 0.3 * kick;
      }
    }

    if (me.hitAt !== null && t - me.hitAt < HIT_MS) {
      show.body = 'hit';
      show.face = 'hit';
      show.sits = false;
      show.tilt = 0;
      show.lift = 22 * pulse(me.hitAt, t, HIT_MS);
      show.extras = [];
      show.particles = { emitterId: 'ouch', preset: 'confetti', x: 0, y: -90 };
    }
    return show;
  }

  /** At most two decimals (four for angles): a draw has a size limit. */
  function round(value, digits) {
    return Math.round(value * digits) / digits;
  }

  /** A part of the sheet as a draw command, mirrored when facing right. */
  function sprite(frame, part, at, options) {
    const { turn = 0, scaleX = 1, scaleY = 1, alpha = 1 } = options;
    const sx = PICTURE_SCALE * scaleX;
    const sy = PICTURE_SCALE * scaleY;
    const px = (part.px ?? part.w / 2) * sx;
    const py = (part.py ?? part.h / 2) * sy;
    const right = options.facing === 'right';
    // A picture that is not mirrored still changes sides, about its pivot.
    const flip = right && options.flips ? -1 : 1;
    const angle = right ? -turn : turn;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const command = {
      type: 'sprite',
      asset: 'buddies',
      frame,
      x: round((right ? -at.x : at.x) - (cos * px * flip - sin * py), 100),
      y: round(at.y - (sin * px * flip + cos * py), 100),
      scaleX: round(sx * flip, 10000),
      scaleY: round(sy, 10000),
    };
    if (angle !== 0) {
      command.rotation = round(angle, 10000);
    }
    if (alpha < 1) {
      command.alpha = round(Math.max(alpha, 0), 100);
    }
    return command;
  }

  /**
   * The draw commands of `show`. `detail`: 2 is everything, 1 leaves out
   * what the character shows, 0 its arm and legs too.
   */
  function sprites(show, characterId, facing, detail) {
    // Sitting: the body comes down onto the ground, the legs go forward.
    const lift = show.sits ? -18 : show.lift;
    const tall = 1 + show.stretch;
    const wide = 1 - show.stretch;
    const cos = Math.cos(show.tilt);
    const sin = Math.sin(show.tilt);
    /** Where a point of the standing body is now. */
    function place(x, y) {
      const [bx, by] = [x * wide, y * tall];
      return {
        x: bx * cos - by * sin + show.shift,
        y: bx * sin + by * cos - lift,
      };
    }
    const limb = { facing, flips: true };
    const trunk = {
      facing,
      flips: true,
      turn: show.tilt,
      scaleX: wide,
      scaleY: tall,
    };
    const leg = `leg-${characterId}`;
    const commands = [];

    if (detail > 0 && !show.sits) {
      [LEG.x, -LEG.x].forEach((x, i) => {
        const hip = place(x, LEG.y);
        commands.push(
          sprite(leg, LEG, hip, Object.assign({ turn: show.legs[i] }, limb)),
        );
      });
    }
    if (detail > 0 && show.sits) {
      const far = { x: 4, y: -11 };
      commands.push(
        sprite(leg, LEG, far, Object.assign({ turn: Math.PI / 2 }, limb)),
      );
    }
    commands.push(
      sprite(`body-${show.body}`, BODY, place(BODY.x, BODY.y), trunk),
    );
    if (detail > 0) {
      commands.push(
        sprite(
          `arm-${characterId}`,
          ARM,
          place(show.shoulder.x, show.shoulder.y),
          Object.assign({}, limb, {
            turn: show.arm + show.tilt,
            scaleX: show.armLength,
          }),
        ),
      );
    }
    commands.push(
      sprite(`face-${show.face}`, FACE, place(FACE.x, FACE.y), trunk),
    );
    if (detail > 0 && show.sits) {
      const near = { x: -6, y: -7 };
      commands.push(
        sprite(leg, LEG, near, Object.assign({ turn: Math.PI / 2 }, limb)),
      );
    }
    if (detail > 1) {
      for (const extra of show.extras) {
        const { size = 1 } = extra;
        commands.push(
          sprite(
            extra.frame,
            extra,
            { x: extra.x + show.shift, y: extra.y - show.lift },
            {
              facing,
              flips: extra.flips === true,
              turn: extra.turn,
              scaleX: size,
              scaleY: size,
              alpha: extra.alpha,
            },
          ),
        );
      }
    }
    return commands;
  }

  return {
    init(message) {
      actors.clear();
      onStage.clear();
      lastThrow = null;
      for (const actor of message.actors) {
        if (actor.own) {
          remember(actor);
        } else {
          onStage.add(actor.actorId);
        }
      }
    },

    spawn(message) {
      remember(message);
    },

    despawn(message) {
      const me = actors.get(message.actorId);
      if (me !== undefined) {
        keepPlane(me);
      }
      actors.delete(message.actorId);
      onStage.delete(message.actorId);
    },

    params(message) {
      for (const actor of actors.values()) {
        if (actor.characterId === message.characterId) {
          actor.params = message.params;
          if (message.params['paper-plane'] !== true) {
            keepPlane(actor);
          }
        }
      }
    },

    meta() {},

    frame(message) {
      const { t } = message;
      for (const event of message.events) {
        hear(event, t);
      }
      // The more of them, the less of each, so that all of them show.
      const each = SPRITES_MAX / Math.max(message.actors.length, 1);
      const detail =
        each >= SPRITES_EACH[2] ? 2 : each >= SPRITES_EACH[1] ? 1 : 0;
      let drawn = 0;
      let emitters = 0;
      const draw = {};
      for (const { actorId, state, motion } of message.actors) {
        const me = actors.get(actorId);
        if (me === undefined) {
          continue;
        }
        if (state === 'done' && me.state !== 'done') {
          celebrate(actorId, me, t);
        }
        me.state = state;
        if (state !== 'done') {
          keepPlane(me);
        }
        const facing = motion.facing;
        if (me.throwAt !== null && t >= me.throwAt) {
          me.throwAt = null;
          throwPlane(actorId, facing);
        }
        if (drawn + SPRITES_EACH[detail] > SPRITES_MAX) {
          // Too many even so: only the stage's name tag is left of it.
          draw[actorId] = [];
          continue;
        }
        const show = pose(me, motion, t);
        const commands = sprites(show, me.characterId, facing, detail);
        drawn += commands.length;
        if (show.particles !== undefined && emitters < EMITTERS_MAX) {
          emitters += 1;
          commands.push(
            Object.assign({ type: 'particles' }, show.particles, {
              x: facing === 'right' ? -show.particles.x : show.particles.x,
            }),
          );
        }
        draw[actorId] = commands;
      }
      return draw;
    },
  };
});
