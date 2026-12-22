// 싸우는 방의 값 조절 패널과 몰아서 돌리기

/* ───────── 값 조절 패널 ─────────
   수동 조작, 두 규칙 기반, 진화 알고리즘에서 보이고, 모두 같은 값을 씁니다.
   live가 붙은 값은 판을 새로 시작하지 않고 바로 반영됩니다. */
// 플레이어와 적이 함께 쓰는 능력치의 조절 칸. 이름, 범위, 눈금이 양쪽에서 같습니다.
const SPEC = {
  hp: { label: '체력', min: 1, max: 20, step: 1 },
  speed: { label: '이동 속도', min: 0, max: 600, step: 10 },
  bullet: { label: '탄속', min: 200, max: 2000, step: 20 },
  fireEvery: { label: '연사 간격 (초)', min: 0, max: 3, step: 0.05 },
};
const TUNABLES = [
  '적 구성',
  { label: '총잡이', obj: SIM, key: 'gunner', min: 0, max: 8, step: 1 },
  { label: '돌격', obj: SIM, key: 'rusher', min: 0, max: 8, step: 1 },
  { label: '우회', obj: SIM, key: 'flanker', min: 0, max: 8, step: 1 },
  { label: '고정', obj: SIM, key: 'sentry', min: 0, max: 8, step: 1 },
  { label: '유도고정', obj: SIM, key: 'homer', min: 0, max: 8, step: 1 },
  '적',
  { ...SPEC.hp, obj: ENEMY, key: 'hp' },
  { ...SPEC.speed, obj: ENEMY, key: 'speed' },             // 돌격은 1.75배, 우회는 1.4배, 고정형은 0 (ROLES의 pace)
  { ...SPEC.bullet, obj: ENEMY, key: 'bulletSpeed' },
  { ...SPEC.fireEvery, obj: ENEMY, key: 'fireEvery' },     // 우회 1.2배, 고정 0.8배, 유도고정 1.4배 (ROLES의 rate)
  { label: '회전 속도', obj: ENEMY, key: 'turn', min: 1, max: 10, step: 0.5 },
  { label: '경직 시간 (초)', obj: ENEMY, key: 'stagger', min: 0, max: 1.5, step: 0.05 },
  { label: '경직 뒤 발사 대기 초기화', obj: ENEMY, key: 'staggerReset' },
  '엄폐물',
  { label: '개수', obj: SIM, key: 'cover', min: 0, max: 20, step: 1 },
  { label: '엄폐물 체력', obj: COVER, key: 'hp', min: 1, max: 20, step: 1 },
  '규칙',
  { label: '서로의 총알에 맞음', obj: SIM, key: 'friendly' },
  '규칙 기반 자동 조종',
  { label: '총알 피하기', obj: SIM, key: 'dodge', live: true },
  { label: '엄폐물 뒤로 가기', obj: SIM, key: 'useCover', live: true },
  '보기',
  { label: '생각 보기', obj: SIM, key: 'think', live: true },
  { label: '재생 속도', obj: SIM, key: 'speed', min: 0.25, max: 4, step: 0.25, live: true },
];

// 목록대로 조절 칸을 만들어 host에 넣습니다. 글자만 있는 항목은 소제목입니다. 투사체 실험실의 패널도 이것을 씁니다.
// 고른 값은 브라우저에 저장해 두어, 새로고침하거나 코드가 바뀌어 다시 불러와도 그대로입니다. panel은 패널마다 다른 저장 이름입니다.
const KNOB_KEY = 'n-shooter-lab.knobs';
let savedKnobs = {};
try { savedKnobs = JSON.parse(localStorage.getItem(KNOB_KEY)) ?? {}; } catch {}

function buildKnobs(host, list, panel) {
  for (const t of list) {
    if (typeof t === 'string') {
      const h = document.createElement('h3');
      h.textContent = t;
      host.append(h);
      continue;
    }
    t.initial = t.value = t.obj[t.key];
    const toggle = typeof t.initial === 'boolean', slot = `${panel}.${t.label}`, kept = savedKnobs[slot];
    if (toggle ? typeof kept === 'boolean' : Number.isFinite(kept)) t.value = toggle ? kept : clamp(kept, t.min, t.max);
    const row = document.createElement('label'), name = document.createElement('span');
    t.input = document.createElement('input');
    t.output = document.createElement('output');
    name.textContent = t.label;
    t.input.type = toggle ? 'checkbox' : 'range';
    if (!toggle) Object.assign(t.input, { min: t.min, max: t.max, step: t.step });
    row.append(name, ...(toggle ? [] : [t.output]), t.input);
    host.append(row);
    t.input.addEventListener('input', () => {
      t.value = t.obj[t.key] = toggle ? t.input.checked : Number(t.input.value);
      t.output.textContent = t.value;
    });
    t.input.addEventListener('change', () => {
      savedKnobs[slot] = t.value;
      try { localStorage.setItem(KNOB_KEY, JSON.stringify(savedKnobs)); } catch {}
      if (!t.live) newGame();
    });
  }
  showKnobs(list, true);
}

// 조절 칸에 값을 다시 적습니다. tuned면 패널에서 고른 값을, 아니면 원래 값을 게임에 씁니다.
function showKnobs(list, tuned) {
  for (const t of list) {
    if (typeof t === 'string') continue;
    t.obj[t.key] = tuned ? t.value : t.initial;
    if (typeof t.initial === 'boolean') t.input.checked = t.value; else t.input.value = t.value;
    t.output.textContent = t.value;
  }
}

buildKnobs($('knobs'), TUNABLES, 'fight');

/* ───────── 플레이어의 능력 ─────────
   왼쪽 패널입니다. 어느 실험실에서나 보이고, 여기서 바꾼 값은 모든 실험실에 적용됩니다. */
const PLAYER_KNOBS = [
  '플레이어',
  { ...SPEC.hp, obj: PLAYER, key: 'hp' },
  { ...SPEC.speed, obj: PLAYER, key: 'speed' },
  { ...SPEC.bullet, obj: BULLET, key: 'speed' },
  { ...SPEC.fireEvery, obj: PLAYER, key: 'fireEvery' },
  { label: '탄창', obj: PLAYER, key: 'magazine', min: 1, max: 30, step: 1 },
  { label: '재장전 시간', obj: PLAYER, key: 'reload', min: 0.2, max: 3, step: 0.1 },
  { label: '탄창 무한', obj: PLAYER, key: 'endless' },
];
buildKnobs($('playerKnobs'), PLAYER_KNOBS, 'player');

// 패널이 있는 실험실에서는 패널 값을, 다른 실험실에서는 원래 값을 씁니다.
const applyTuning = tuned => showKnobs(TUNABLES, tuned);


// 여러 판을 화면 없이 빠르게 돌려 결과를 모읍니다. 조종은 지금 실험실의 것(규칙, 또는 진화 중인 신경망의 1등)이 맡습니다.
async function runBatch(rounds) {
  if (brain.running) { $('tally').textContent = '진화를 멈춘 뒤 돌려 보세요.'; return; }
  if (batching) return;
  if (!count(composition())) { $('tally').textContent = '적이 없습니다. 적의 수를 올린 뒤 돌려 보세요.'; return; }
  batching = quiet = true;
  clearTimeout(resultTimer);
  $('result').hidden = true;
  const limit = lab.brain ? BRAIN.seconds : 120;   // 신경망은 배울 때와 같은 제한 시간으로 잽니다
  const sum = { won: 0, lost: 0, draw: 0, time: 0, hp: 0, shots: 0, hits: 0 };
  for (let i = 0; i < rounds; i++) {
    newGame();
    while (!over && clock < limit) update(1 / 60);   // 제한 시간 안에 끝나지 않으면 무승부로 칩니다
    sum[over || 'draw']++;
    sum.time += clock;
    sum.hp += Math.max(0, player.hp);
    sum.shots += shots;
    sum.hits += hits;
    if (i % 20 === 19) {                       // 화면이 멈추지 않게 가끔 숨을 돌립니다
      $('tally').textContent = `돌리는 중… ${i + 1}/${rounds}`;
      await new Promise(done => setTimeout(done));
    }
  }
  batching = quiet = false;
  newGame();
  $('tally').textContent = `${rounds}판: 승 ${sum.won} · 패 ${sum.lost}${sum.draw ? ` · 무 ${sum.draw}` : ''} (승률 ${(sum.won / rounds * 100).toFixed(1)}%)\n`
    + `평균 ${(sum.time / rounds).toFixed(1)}초 · 남은 체력 ${(sum.hp / rounds).toFixed(1)} · 명중률 ${sum.shots ? Math.round(sum.hits / sum.shots * 100) : 0}%`;
}
$('batch').addEventListener('click', () => runBatch(1000));
