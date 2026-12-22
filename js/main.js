// 화면 크기 맞추기, 반복, 시작. 가장 마지막에 불러옵니다

/* ───────── 화면 크기, 반복, 시작 ───────── */
function resize() {
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const scale = Math.min(box.width, box.height) / SHORT_SIDE;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = box.width / scale, h = box.height / scale;
  for (const o of [player, ...targets, ...enemies, ...bullets, ...shards, ...walls, ...pickups, ...doors, ...marks]) {   // 창 크기가 바뀌면 배치 비율을 유지합니다
    o.x *= w / world.w;
    o.y *= h / world.h;
  }
  for (const t of targets) {                               // 벽에 걸치지 않게 안쪽으로 당깁니다
    const edge = WALL + t.r + 8;
    t.x = clamp(t.x, edge, w - edge);
    t.y = clamp(t.y, edge, h - edge);
  }
  Object.assign(world, { w, h, scale, dpr });
  for (const d of doors) {                                 // 문은 벽 위에 그대로 붙어 있게 합니다
    d.x = clamp(d.x, WALL, w - WALL);
    d.y = clamp(d.y, WALL, h - WALL);
  }
  buildNodes();
  if (lab.dodge) placeTurrets();
  pushOutWalls(player, PLAYER.radius);
  player.x = clamp(player.x, WALL + PLAYER.radius, w - WALL - PLAYER.radius);
  player.y = clamp(player.y, WALL + PLAYER.radius, h - WALL - PLAYER.radius);
  aim();
  canvas.width = Math.round(box.width * dpr);
  canvas.height = Math.round(box.height * dpr);
  draw();
}

let last = 0;
function frame(now) {
  const dt = Math.min(Math.max(now - last, 0) / 1000, 0.05);
  last = now;
  if (!batching) {                            // 몰아서 돌리는 동안에는 화면 쪽 반복을 쉽니다
    let left = dt * (lab.panel ? SIM.speed : lab.brain && brain.running ? 2 : 1);   // 진화 중의 시연은 2배속
    while (left > 1e-6) {                     // 빠르게 재생할 때도 한 걸음이 너무 커지지 않게 나눕니다
      const step = Math.min(left, 1 / 30);
      update(step);
      left -= step;
    }
    draw();
    if (brain.demoDone && (over || clock > 12)) {   // 시연 한 판이 끝났으면 다음 세대로
      const done = brain.demoDone;
      brain.demoDone = null;
      done();
    }
  }
  requestAnimationFrame(frame);
}

const sizeWatch = new ResizeObserver(resize);
const themeWatch = new MutationObserver(readColors);

function start(saved) {
  readColors();
  openLab(saved?.lab ?? location.hash.slice(1), false);   // 새 버전이 게시돼도 같은 실험실에서 다시 시작합니다
  resize();
  newGame();
  showEvolution();
  sizeWatch.observe(canvas);
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readColors);
  requestAnimationFrame(frame);
}

const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ v: 2, lab: lab.id }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
