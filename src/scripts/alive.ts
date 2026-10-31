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
  // Capped so a stalled tab doesn't fling the springs when it wakes up
  const dt = Math.min((now - last) / 1000, 0.034);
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
    this.velocity += (this.stiffness * (this.target - this.value) - this.damping * this.velocity) * dt;
    this.value += this.velocity * dt;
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

/* Hero letters thicken as the cursor comes near. Each letter's width is locked at its resting
   size first, so a heavier letter can never reflow or re-wrap the headline. */
function initLetters() {
  const REST = 700;
  const PEAK = 760; // much heavier and neighbouring letters touch, since this face is set tight
  const RADIUS = 260;
  const heading = document.querySelector<HTMLElement>('[data-weight-letters]');
  if (!heading || !hasHover) return;

  document.fonts.ready.then(() => {
    const size = parseFloat(getComputedStyle(heading).fontSize);
    const letters = [...heading.querySelectorAll<HTMLElement>('.l')].map((el) => ({ el, weight: REST, target: REST }));
    const widths = letters.map(({ el }) => el.getBoundingClientRect().width);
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
          const near = Math.max(0, 1 - Math.hypot(x - (box.left + box.width / 2), y - (box.top + box.height / 2)) / RADIUS);
          letter.target = REST + (PEAK - REST) * near * near * (3 - 2 * near);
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
      if (!inView) return;
      pointer = { x: event.clientX, y: event.clientY };
      run(tick);
    });

    document.documentElement.addEventListener('pointerleave', () => {
      letters.forEach((letter) => (letter.target = REST));
      run(tick);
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

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  initCats();
  initLetters();
  initTicker();
  initKeys();
}
