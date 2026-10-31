// Everything that makes the page feel alive and needs JS: the cats, the hero letters, the ticker's
// reaction to scrolling, the magnetic keys. All of it is an enhancement, so nothing runs under
// reduced motion and the page reads the same if this never loads.

const hasHover = matchMedia('(hover: hover)').matches;

/* One animation loop, shared. It stops itself when nothing is moving. */
type Tick = (dt: number) => boolean; // returns true to keep running
const ticks = new Set<Tick>();
let looping = false;
let last = 0;

function frame(now: number) {
  // Real elapsed time, so slow frames never mean slow motion. Capped only so that a tab waking from
  // the background doesn't jump. Can dip below zero, since a frame's timestamp may predate run().
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.25));
  last = now;
  ticks.forEach((tick) => {
    if (!tick(dt)) ticks.delete(tick);
  });
  if (ticks.size) requestAnimationFrame(frame);
  else looping = false;
}

function run(tick: Tick) {
  ticks.add(tick);
  if (!looping) {
    looping = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
}

/* A spring that overshoots slightly and settles, independent of frame rate */
class Spring {
  value: number;
  target: number;
  velocity = 0;

  constructor(
    value: number,
    private stiffness: number,
    private damping: number,
  ) {
    this.value = value;
    this.target = value;
  }

  step(dt: number) {
    // Small fixed steps, which keep it stable and the same speed however long the frame took
    const steps = Math.ceil(dt / 0.008);
    for (let i = 0; i < steps; i++) {
      const h = dt / steps;
      this.velocity += (this.stiffness * (this.target - this.value) - this.damping * this.velocity) * h;
      this.value += this.velocity * h;
    }
    return Math.abs(this.target - this.value) > 0.002 || Math.abs(this.velocity) > 0.01;
  }
}

function initCats() {
  const IDLE_AFTER = 4000;
  const STIR_RADIUS = 240;
  const SETTLE_MS = 1400; // the length of the settle animation in Cat.astro
  const clamp = (n: number) => Math.max(-1, Math.min(1, n)); // keeps the 2x2 pupil inside the 4x4 eye

  const cats = [...document.querySelectorAll<SVGSVGElement>('[data-hero-cat], [data-cat]')].map((el) => {
    const homeY = el.classList.contains('cat--peek') ? 0.8 : 0; // the peek cat rests looking down
    const eyes = [...el.querySelectorAll<SVGGElement>('.eye')].map((eye) => ({
      eye,
      pupil: eye.querySelector<SVGRectElement>('.pupil')!,
      x: new Spring(0, 170, 14),
      y: new Spring(homeY, 170, 14),
    }));
    return {
      el,
      eyes,
      homeY,
      sleeper: el.dataset.cat === 'stir',
      awake: el.dataset.cat !== 'stir',
      visible: false,
      settleTimer: 0,
      // Hero only: the face follows softly, each ear a little later than the other
      face: el.querySelector<SVGGElement>('.face'),
      faceX: new Spring(0, 60, 9),
      faceY: new Spring(0, 60, 9),
      ears: [...el.querySelectorAll<SVGGElement>('.ear-lean')].map((ear, i) => ({ ear, lean: new Spring(0, 42 - i * 10, 6) })),
    };
  });

  if (!cats.length) return;
  type Cat = (typeof cats)[number];

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      const cat = cats.find((c) => c.el === entry.target);
      if (cat) cat.visible = entry.isIntersecting;
    });
  });
  cats.forEach((cat) => observer.observe(cat.el));

  // Point a cat in a direction. Lengths are 0 to 1, the share of the pupil's travel.
  const look = (cat: Cat, ux: number, uy: number) => {
    cat.faceX.target = ux * 0.6;
    cat.faceY.target = uy * 0.6;
    cat.ears.forEach(({ lean }) => (lean.target = ux));
  };

  const lookHome = (cat: Cat) => {
    look(cat, 0, 0);
    cat.eyes.forEach(({ x, y }) => {
      x.target = 0;
      y.target = cat.homeY;
    });
  };

  const setSleeperAwake = (cat: Cat, awake: boolean) => {
    if (cat.awake === awake) return;
    cat.awake = awake;
    clearTimeout(cat.settleTimer);
    cat.el.classList.toggle('is-stirring', awake);
    cat.el.classList.toggle('is-settling', !awake);
    if (awake) return;
    lookHome(cat);
    cat.settleTimer = window.setTimeout(() => cat.el.classList.remove('is-settling'), SETTLE_MS);
  };

  const readout = document.querySelector<HTMLElement>('[data-cat-readout]');
  const pad = (n: number) => String(Math.round(n)).padStart(4, '0');
  let pointer: { x: number; y: number } | null = null;
  let lastMove = 0;

  const followPointer = ({ x: px, y: py }: { x: number; y: number }) => {
    if (readout) readout.textContent = `Watching x ${pad(px)} y ${pad(py)}`;

    cats.forEach((cat) => {
      if (!cat.visible) return;

      if (cat.sleeper) {
        const box = cat.el.getBoundingClientRect();
        const near = Math.hypot(px - (box.left + box.width / 2), py - (box.top + box.height / 2)) < STIR_RADIUS;
        setSleeperAwake(cat, near);
        if (!near) return;
      }

      cat.eyes.forEach(({ eye, x, y }) => {
        const box = eye.getBoundingClientRect();
        const dx = px - (box.left + box.width / 2);
        const dy = py - (box.top + box.height / 2);
        const distance = Math.hypot(dx, dy) || 1;
        // Stops short of the eye's edge so the spring has room to overshoot
        const reach = Math.min(0.85, distance / 300);
        x.target = (dx / distance) * reach;
        y.target = (dy / distance) * reach;
      });

      const first = cat.eyes[0];
      look(cat, first.x.target, first.y.target);
    });
  };

  const tick: Tick = (dt) => {
    if (pointer) {
      followPointer(pointer);
      pointer = null;
    }

    let moving = false;
    cats.forEach((cat) => {
      cat.eyes.forEach(({ pupil, x, y }) => {
        const a = x.step(dt);
        const b = y.step(dt);
        if (!a && !b) return;
        moving = true;
        pupil.style.transform = `translate(${clamp(x.value)}px, ${clamp(y.value)}px)`;
      });

      if (cat.face) {
        const a = cat.faceX.step(dt);
        const b = cat.faceY.step(dt);
        if (a || b) {
          moving = true;
          cat.face.style.transform = `translate(${cat.faceX.value}px, ${cat.faceY.value}px)`;
        }
      }

      // Skewed, not moved: the ear's base stays joined to the head while its tip leans over
      cat.ears.forEach(({ ear, lean }) => {
        if (!lean.step(dt)) return;
        moving = true;
        ear.style.transform = `skewX(${-lean.value * 5}deg)`;
      });
    });
    return moving;
  };

  if (hasHover) {
    if (readout) readout.hidden = false;
    document.addEventListener('pointermove', (event) => {
      pointer = { x: event.clientX, y: event.clientY };
      lastMove = performance.now();
      run(tick);
    });
  }

  // Left alone, or on a touch screen, cats glance around on their own at uneven intervals
  const glance = () => {
    if (!document.hidden && performance.now() - lastMove > IDLE_AFTER) {
      cats.forEach((cat) => {
        if (!cat.visible || !cat.awake) return;
        if (cat.sleeper) setSleeperAwake(cat, false);
        else if (Math.random() < 0.3) lookHome(cat);
        else if (Math.random() < 0.7) {
          const angle = Math.random() * Math.PI * 2;
          const reach = 0.45 + Math.random() * 0.4;
          const ux = Math.cos(angle) * reach;
          const uy = Math.sin(angle) * reach;
          cat.eyes.forEach(({ x, y }) => {
            x.target = ux;
            y.target = uy;
          });
          look(cat, ux, uy);
        }
      });
      run(tick);
    }
    setTimeout(glance, 1400 + Math.random() * 2200);
  };
  setTimeout(glance, IDLE_AFTER);
}

/* Headline letters thicken as the cursor comes near. Each letter's width is locked at its resting
   size first, so a heavier letter can never reflow or re-wrap the headline. */
function initLetters() {
  const REST = 700;
  const headings = [...document.querySelectorAll<HTMLElement>('[data-weight-letters]')];
  if (!headings.length || !hasHover) return;

  document.fonts.ready.then(() => {
    headings.forEach((heading) => {
      const size = parseFloat(getComputedStyle(heading).fontSize);
      const resizable = heading.closest<HTMLElement>('[data-title-window]');
      // The title window may have this heading scaled down right now, and these measurements need its true size
      const scale = heading.getBoundingClientRect().width / heading.offsetWidth || 1;
      // Much heavier and neighbouring letters touch, since this face is set tight. Set per heading,
      // because a huge fitted title runs out of room sooner than a smaller headline.
      const peak = Number(heading.dataset.weightLetters) || 760;
      // Scales with the type, so a huge title's letters feel the cursor from as far as a smaller headline's
      const radius = Math.max(260, size * 1.2);
      const letters = [...heading.querySelectorAll<HTMLElement>('.l')].map((el) => ({ el, weight: REST, target: REST }));
      const widths = letters.map(({ el }) => el.getBoundingClientRect().width / scale);
      letters.forEach(({ el }, i) => {
        el.style.width = `${widths[i] / size}em`; // em, so it stays right when the window resizes
        el.classList.add('is-locked');
      });

      let inView = true;
      new IntersectionObserver(([entry]) => (inView = entry.isIntersecting)).observe(heading);

      let pointer: { x: number; y: number } | null = null;

      const tick: Tick = (dt) => {
        if (pointer) {
          const { x, y } = pointer;
          letters.forEach((letter) => {
            const box = letter.el.getBoundingClientRect();
            const near = Math.max(0, 1 - Math.hypot(x - (box.left + box.width / 2), y - (box.top + box.height / 2)) / radius);
            letter.target = REST + (peak - REST) * near * near * (3 - 2 * near);
          });
          pointer = null;
        }

        let moving = false;
        const ease = 1 - Math.exp(-dt * 12);
        letters.forEach((letter) => {
          if (Math.abs(letter.target - letter.weight) < 0.5) {
            if (letter.weight !== letter.target) {
              letter.weight = letter.target;
              letter.el.style.fontVariationSettings = `'wght' ${letter.weight}`;
            }
            return;
          }
          moving = true;
          letter.weight += (letter.target - letter.weight) * ease;
          letter.el.style.fontVariationSettings = `'wght' ${letter.weight}`;
        });
        return moving;
      };

      document.addEventListener('pointermove', (event) => {
        // Reweighing letters while the box resizes means laying out huge type every frame for no visible gain
        if (!inView || resizable?.classList.contains('is-resizing')) return;
        pointer = { x: event.clientX, y: event.clientY };
        run(tick);
      });

      document.documentElement.addEventListener('pointerleave', () => {
        letters.forEach((letter) => (letter.target = REST));
        run(tick);
      });
    });
  });
}

/* The ticker speeds up with scrolling and eases back to its normal pace */
function initTicker() {
  const MAX_RATE = 6;
  const track = document.querySelector<HTMLElement>('.ticker-track');
  const animation = track?.getAnimations()[0];
  if (!track || !animation) return;

  let rate = 1;
  let boost = 1;
  let lastY = scrollY;
  // A reload restores the old scroll position, which arrives as one big scroll. Not a real one.
  const startedAt = performance.now();

  const tick: Tick = (dt) => {
    boost += (1 - boost) * (1 - Math.exp(-dt * 2.5)); // what's left of the last scroll fades out
    rate += (boost - rate) * (1 - Math.exp(-dt * 10));
    animation.playbackRate = rate;
    if (Math.abs(rate - 1) > 0.01) return true;
    animation.playbackRate = 1;
    return false;
  };

  addEventListener(
    'scroll',
    () => {
      const delta = Math.abs(scrollY - lastY);
      lastY = scrollY;
      if (performance.now() - startedAt < 1000) return;
      boost = Math.min(MAX_RATE, Math.max(boost, 1 + delta * 0.12));
      run(tick);
    },
    { passive: true },
  );
}

/* Keycaps lean toward the cursor. The spring back is a CSS transition, in global.css. */
function initKeys() {
  if (!hasHover) return;

  document.querySelectorAll<HTMLElement>('.key:not(.key--off)').forEach((key) => {
    key.addEventListener('pointermove', (event) => {
      const box = key.getBoundingClientRect();
      const x = (event.clientX - (box.left + box.width / 2)) * 0.18;
      const y = (event.clientY - (box.top + box.height / 2)) * 0.25;
      key.classList.add('is-pulled');
      key.style.translate = `${Math.max(-6, Math.min(6, x))}px ${Math.max(-4, Math.min(4, y))}px`;
    });

    key.addEventListener('pointerleave', () => {
      key.classList.remove('is-pulled');
      key.style.translate = '';
    });
  });
}

/* The box around the openspace title. Everything is one number, the scale, around one anchor: the
   corner opposite whichever is being dragged. The title scales with a transform so the page below
   never moves, and the box is laid out separately so its lines stay one pixel thin at any size. */
function initTitleWindow(motion: boolean) {
  const INTRO_SCALE = 0.62;
  const MIN_SCALE = 0.3;
  const stage = document.querySelector<HTMLElement>('[data-title-window]');
  const title = stage?.querySelector<HTMLElement>('h1');
  const mask = title?.querySelector<HTMLElement>('.mask');
  const frame = stage?.querySelector<HTMLElement>('[data-frame]');
  const cursor = stage?.querySelector<HTMLElement>('[data-cursor]');
  if (!stage || !title || !mask || !frame || !cursor) return;

  type Corner = 'tl' | 'tr' | 'bl' | 'br';
  const point = (corner: Corner) => ({
    x: corner[1] === 'l' ? rest.x : rest.x + rest.w,
    y: corner[0] === 't' ? rest.y : rest.y + rest.h,
  });
  const opposite = (corner: Corner) => `${corner[0] === 't' ? 'b' : 't'}${corner[1] === 'l' ? 'r' : 'l'}` as Corner;

  let rest = { x: 0, y: 0, w: 0, h: 0 };
  let anchor: Corner = 'tl';
  const scale = new Spring(motion ? INTRO_SCALE : 1, 130, 11);

  // The box at full size, hugging the letters' ink rather than the spacing built into the font
  const measure = () => {
    const style = getComputedStyle(title);
    const size = parseFloat(style.fontSize);
    const text = title.textContent!.trim().toUpperCase();
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
    const first = ctx.measureText(text[0]);
    const last = ctx.measureText(text[text.length - 1]);
    const left = Math.max(0, -first.actualBoundingBoxLeft);
    const right = Math.max(0, last.width - last.actualBoundingBoxRight);
    const pad = size * 0.045;
    rest = {
      x: left - pad,
      y: -pad,
      w: mask.offsetWidth - left - right + pad * 2,
      h: title.offsetHeight + pad * 2,
    };
  };

  // Where a corner is right now, at the current scale
  const current = (corner: Corner) => {
    const a = point(anchor);
    const c = point(corner);
    return { x: a.x + (c.x - a.x) * scale.value, y: a.y + (c.y - a.y) * scale.value };
  };

  const render = () => {
    const a = point(anchor);
    title.style.transformOrigin = `${a.x}px ${a.y}px`;
    title.style.transform = `scale(${scale.value})`;
    const topLeft = current('tl');
    const bottomRight = current('br');
    frame.style.left = `${topLeft.x}px`;
    frame.style.top = `${topLeft.y}px`;
    frame.style.width = `${bottomRight.x - topLeft.x}px`;
    frame.style.height = `${bottomRight.y - topLeft.y}px`;
  };

  // One tick, reused, so repeated releases can't stack up and run the spring at double speed
  const springBack: Tick = (dt) => {
    if (held) return false; // grabbed again mid-spring: the drag owns the scale now
    const moving = scale.step(dt);
    if (!moving) {
      scale.value = 1;
      stage.classList.remove('is-resizing');
    }
    render();
    return moving;
  };

  // Springs back to full size from wherever it was let go
  const release = () => {
    scale.target = 1;
    if (motion) {
      run(springBack);
      return;
    }
    scale.value = 1;
    stage.classList.remove('is-resizing');
    render();
  };

  /* Real dragging, from any corner, once the opening is done or as soon as someone interrupts it */
  let held = false;
  let introRunning = false;
  let cancelIntro = () => {};

  frame.querySelectorAll<HTMLElement>('[data-corner]').forEach((node) => {
    const corner = node.dataset.corner as Corner;
    let grabOffset = 0;

    const pointerScale = (event: PointerEvent) => {
      const box = stage.getBoundingClientRect();
      const a = point(anchor);
      const c = point(corner);
      const dx = c.x - a.x;
      const dy = c.y - a.y;
      // Follows the pointer along the box's diagonal, so the title keeps its proportions
      return ((event.clientX - box.left - a.x) * dx + (event.clientY - box.top - a.y) * dy) / (dx * dx + dy * dy);
    };

    node.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (introRunning) cancelIntro();
      held = true;
      stage.classList.add('is-resizing');
      // A new anchor only lines up at full size. Grabbing a different corner mid-spring is a rare
      // enough moment that finishing the spring instantly is fine.
      if (anchor !== opposite(corner)) {
        anchor = opposite(corner);
        scale.value = 1;
      }
      scale.velocity = 0;
      render();
      grabOffset = scale.value - pointerScale(event);
      node.setPointerCapture(event.pointerId);
      node.classList.add('is-held');
    });

    node.addEventListener('pointermove', (event) => {
      if (!held || !node.hasPointerCapture(event.pointerId)) return;
      // The button is up but the release never reached the page, so stop following the cursor
      if (event.buttons === 0) {
        letGo();
        return;
      }
      const wanted = pointerScale(event) + grabOffset;
      // It's already as wide as the page, so pulling further only stretches a little, like a rubber band
      scale.value = wanted > 1 ? 1 + (wanted - 1) * 0.12 : Math.max(MIN_SCALE, wanted);
      render();
    });

    // Every way a drag can end comes through here, and only the first one counts
    function letGo() {
      if (!held || !node.classList.contains('is-held')) return;
      held = false;
      node.classList.remove('is-held');
      release();
    }
    node.addEventListener('pointerup', letGo);
    node.addEventListener('pointercancel', letGo);
    node.addEventListener('lostpointercapture', letGo);
    addEventListener('blur', letGo); // switching app mid-drag: the release goes to the other app
  });

  /* The opening: the box draws itself around the small title, then a cursor drags its corner out */
  const playIntro = async () => {
    introRunning = true;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const moves: Animation[] = [];
    let cancelled = false;
    cancelIntro = () => {
      cancelled = true;
      introRunning = false;
      moves.forEach((move) => move.cancel());
      cursor.hidden = true;
      frame.querySelectorAll('.is-held').forEach((el) => el.classList.remove('is-held'));
    };

    const place = ({ x, y }: { x: number; y: number }) => (cursor.style.translate = `${x}px ${y}px`);
    const corner = frame.querySelector<HTMLElement>('.node--br')!;

    try {
      await wait(800);
      if (cancelled) return;
      frame.classList.add('is-drawing');
      await wait(750);
      frame.classList.remove('is-drawing'); // or its finished animation keeps overriding the nodes' hover
      if (cancelled) return;

      const start = current('br');
      place(start);
      cursor.hidden = false;
      const enter = cursor.animate(
        [
          { translate: `${start.x + 170}px ${start.y + 150}px`, opacity: 0 },
          { translate: `${start.x}px ${start.y}px`, opacity: 1 },
        ],
        { duration: 750, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
      moves.push(enter);
      await enter.finished;
      if (cancelled) return;

      cursor.classList.add('is-pressed');
      corner.classList.add('is-held');
      stage.classList.add('is-resizing');
      await wait(160);
      if (cancelled) return;

      // Eases like a hand: slow to start, a little past full size, then let go for the spring to settle
      await new Promise<void>((resolve) => {
        const from = scale.value;
        const to = 1.012;
        let elapsed = 0;
        run((dt) => {
          if (cancelled) {
            resolve();
            return false;
          }
          elapsed = Math.min(1, elapsed + dt / 1.05);
          const eased = elapsed < 0.5 ? 4 * elapsed ** 3 : 1 - (-2 * elapsed + 2) ** 3 / 2;
          scale.value = from + (to - from) * eased;
          render();
          place(current('br'));
          if (elapsed < 1) return true;
          resolve();
          return false;
        });
      });
      if (cancelled) return;

      corner.classList.remove('is-held');
      cursor.classList.remove('is-pressed');
      release();
      introRunning = false;

      const end = current('br');
      const leave = cursor.animate(
        [
          { translate: `${end.x}px ${end.y}px`, opacity: 1 },
          { translate: `${end.x + 110}px ${end.y + 90}px`, opacity: 0 },
        ],
        { duration: 550, delay: 120, easing: 'ease-in', fill: 'forwards' },
      );
      moves.push(leave);
      await leave.finished;
      cursor.hidden = true;
    } catch {
      // Interrupted: cancelling an animation rejects its promise, and the drag has already taken over
    }
  };

  // Text must be its real size before the box can hug it
  document.fonts.ready.then(() => {
    measure();
    frame.hidden = false;
    render();
    new ResizeObserver(() => {
      measure();
      render();
    }).observe(title);

    // Reloaded further down the page, nobody would see the opening, so skip to the finished state
    if (motion && stage.getBoundingClientRect().bottom > 0) playIntro();
    else {
      scale.value = 1;
      scale.target = 1;
      render();
    }
  });
}

const motionAllowed = !matchMedia('(prefers-reduced-motion: reduce)').matches;
initTitleWindow(motionAllowed);

if (motionAllowed) {
  initCats();
  initLetters();
  initTicker();
  initKeys();
}
