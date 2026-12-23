// 설정과 실험실 목록, 여러 파일이 함께 쓰는 작은 도우미

const $ = id => document.getElementById(id);
const canvas = $('arena'), ctx = canvas.getContext('2d');
const TAU = Math.PI * 2;
let rng = Math.random;                        // 게임 속 난수의 출처. 진화 실험실은 씨앗이 있는 난수로 바꿔 같은 판을 되풀이합니다
const random = (min, max) => min + rng() * (max - min);
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const wrap = a => a - Math.round(a / TAU) * TAU;          // 각도 차이를 -π~π로 접습니다
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/* ───────── 설정 ─────────
   길이는 모두 게임 단위입니다. 화면 크기와 상관없이 짧은 변이 항상 600입니다.
   시간은 초, 속도는 초당 이동 거리, 각도는 라디안입니다. */
const SHORT_SIDE = 600;
const WALL = 18;                              // 화면 끝에서 벽까지
const SAFE_DISTANCE = 130;                    // 플레이어와 더미 사이의 최소 거리
const BULLET = { speed: 900, radius: 5 };
const muzzle = r => r + BULLET.radius + 1;    // 총알이 나오는 곳: 반지름 r인 몸의 바로 바깥
const PLAYER = {
  speed: 280, radius: 22, hp: 5,              // radius는 몸의 크기. 그려지는 원과 모든 충돌 판정이 이 값 하나를 씁니다. hp는 버티는 피격 수
  fireEvery: 0.25,                            // 연사 간격: 한 발 쏜 뒤 다음 발까지 기다리는 시간. 사람과 자동 조종 모두에게 적용됩니다
  magazine: 12, reload: 1.1, endless: false,  // 탄창 크기, 재장전 시간, 탄창 무한(켜면 재장전 없이 계속 쏩니다)
};
const ENEMY = {
  radius: 22, spawnDistance: 200,             // 몸의 크기(그림과 충돌이 같습니다), 시작할 때 플레이어와 떨어져 있는 최소 거리
  turn: 3,                                    // 초당 몸을 돌리는 각도. 낮을수록 조준이 굼뜹니다
  bulletSpeed: 520,                           // 총알 속도(플레이어의 총알보다 느려서 보고 피할 수 있습니다)
  hp: 2, speed: 120, fireEvery: 1.6,          // 체력, 이동 속도, 연사 간격. 플레이어와 같은 단위이고, 역할마다 ROLES의 배율을 곱합니다
  homingLead: 120,                            // 유도 총알은 적어도 플레이어보다 이만큼 빨라서, 달아나도 따라잡힙니다
  strikeReach: 60, strikeEvery: 0.9,          // 돌격형이 주먹을 휘두르는 거리와 간격
  tell: 0.4,                                  // 쏘기 이만큼 전부터 총을 뒤로 당겨서 곧 쏜다는 것을 보여 줍니다
  stagger: 0.45,                              // 맞고 버틴 적이 아무것도 못 하고 멈춰 있는 시간. 0이면 경직이 없습니다
  staggerReset: false,                        // 경직이 풀린 뒤 발사 대기를 처음부터 다시 셀지. 끄면 멈췄던 데서 이어 셉니다
};
const ROLES = {                               // pace와 rate는 ENEMY.speed와 ENEMY.fireEvery에 곱하는 역할별 배율, range는 다가와서 멈추는 거리
  gunner: { pace: 1, range: 240, rate: 1, gun: true },                     // 총잡이: 거리를 두고 쏩니다
  rusher: { pace: 1.75, gun: false },                                      // 돌격: 빠르게 달려와서 주먹으로 칩니다
  flanker: { pace: 1.4, range: 200, rate: 1.2, gun: true },                // 우회: 플레이어 둘레를 돌며 쏩니다
  sentry: { pace: 0, rate: 0.8, gun: true, still: true },                  // 고정: 제자리에서 돌아보며 쏘기만 합니다. 밀려나지도 않습니다
  homer: { pace: 0, rate: 1.4, gun: true, still: true, homing: true },     // 유도고정: 고정과 같지만 총알이 플레이어를 따라갑니다
};
const AUTO = { turn: 9 };                     // 신경망이 몸을 돌리는 속도. 규칙 기반 자동 조종은 곧바로 돌아봅니다
const SIM = {                                 // 싸우는 방의 구성. 수동 조작, 두 규칙 기반, 진화 알고리즘이 함께 씁니다
  gunner: 0, rusher: 0, flanker: 0, sentry: 0, homer: 0,   // 처음에는 빈 방입니다. 패널에서 적을 골라 넣습니다
  cover: 0,                                   // 엄폐물의 수. 판마다 무작위 자리에 놓입니다
  friendly: true,                             // 적의 총알이 적도 맞힘. 아군이 사선에 있으면 쏘지 않고 비켜섭니다
  useCover: true,                             // 규칙 기반 자동 조종이 엄폐물 뒤로 가는지
  dodge: true,                                // 규칙 기반 자동 조종이 날아오는 총알을 피하는지
  speed: 1, think: true,                      // 재생 속도, 자동 조종의 판단을 화면에 그릴지
};
const COVER = { radius: PLAYER.radius, hp: 4 };   // 엄폐물: 플레이어나 적과 같은 크기의 원. 총알을 hp발 막으면 부서집니다
const ROYALE = { shrink: 40, rest: 110, hurtEvery: 1 };   // 배틀로얄: 구역이 다 줄어드는 시간(초), 다 줄어든 반지름, 구역 밖에서 체력이 1 깎이는 간격(초)
const MOVED = { fight: 'manual', close: 'manual', horde: 'manual', sim: 'rule' };   // 예전 실험실의 주소가 이어지는 곳
const MOVE_KEYS = {                           // e.code 기준, [가로, 세로]
  KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0],
};
const SHAPES = [{ sides: 0, r: ENEMY.radius }];   // 더미의 모양. 적과 같은 크기의 원입니다 (sides는 변의 수, 0이면 원)

/* ───────── 실험실 ─────────
   여기에 항목을 더하면 화면 위쪽에 탭이 생깁니다. panel이 붙은 것들은 같은 방에서 싸우고, 누가 플레이어를 조종하는지만 다릅니다.
     id          주소 끝(#id)에 쓰입니다
     targets     고정 더미 수
     panel       오른쪽 패널에서 적의 수와 능력을 고릅니다. 적 구성은 SIM을 따릅니다
     pilot       정해 둔 규칙이 플레이어를 조종합니다 (js/autopilot.js). 값은 표적 고르는 법입니다
     brain       신경망이 플레이어를 조종하고, 세대를 거치며 진화합니다. 값은 진화 방식입니다 (fixed: 모양은 그대로 가중치만, neat: 모양까지)
     royale      적끼리도 싸우고, 안전 구역이 줄어듭니다. 마지막까지 남으면 이깁니다
     dodge       포탑이 쏘는 투사체를 피하기만 합니다 */
const LABS = [
  { id: 'range', name: '기본 사격장', targets: 8 },
  { id: 'manual', name: '수동 조작', panel: true,
    note: '직접 조종합니다. 오른쪽 패널에서 적의 수를 올리면 판이 시작됩니다.' },
  { id: 'rule', name: '최근접 규칙 기반', panel: true, pilot: 'rule',
    note: '정해 둔 규칙이 조종합니다. 가장 가까운 적부터 쏘고, 적과 총알에서 멀어집니다.' },
  { id: 'utility', name: '유틸리티 규칙 기반', panel: true, pilot: 'utility',
    note: '정해 둔 규칙이 조종합니다. 적마다 한 발의 이득을 점수로 매겨 가장 높은 적을 쏩니다. 경직된 적은 미뤄 두고 다른 적을 쏩니다.' },
  { id: 'round', name: '순회 규칙 기반', panel: true, pilot: 'round',
    note: '정해 둔 규칙이 조종합니다. 모든 적을 한 번씩 돌아가며 쏩니다.' },
  { id: 'evolve', name: '진화 알고리즘', panel: true, brain: 'fixed',
    note: '진화 시작을 누르면 세대마다 더 잘 싸우는 신경망이 살아남습니다.' },
  { id: 'neat', name: 'NEAT', panel: true, brain: 'neat',
    note: '진화 시작을 누르면 가중치뿐 아니라 신경망의 모양도 진화합니다. 연결 몇 개에서 시작해 연결과 뉴런이 하나씩 늘어납니다.' },
  { id: 'royale', name: '배틀로얄', panel: true, royale: true,
    note: '직접 조종합니다. 적끼리도 서로 싸웁니다. 줄어드는 원 밖에 있으면 체력이 깎입니다. 마지막까지 남으면 이깁니다.' },
  { id: 'dodge', name: '투사체 회피', dodge: true,
    note: '포탑이 쏘는 투사체를 보고 피할 수 있는지 봅니다. 점선 원 안에서는 반응해서는 못 피합니다.' },
];
