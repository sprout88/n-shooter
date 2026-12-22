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
const SAFE_DISTANCE = 130;                    // 플레이어와 타겟 사이의 최소 거리
const BULLET = { speed: 900, radius: 5 };
const muzzle = r => r + BULLET.radius + 1;    // 총알이 나오는 곳: 반지름 r인 몸의 바로 바깥
const PLAYER = {
  speed: 280, radius: 22, hp: 5,              // radius는 몸의 크기. 그려지는 원과 모든 충돌 판정이 이 값 하나를 씁니다. hp는 버티는 피격 수
  magazine: 12, reload: 1.1,                  // 탄창 크기, 재장전 시간
};
const ENEMY = {
  radius: 22, spawnDistance: 200,             // 몸의 크기(그림과 충돌이 같습니다), 시작할 때 사수와 떨어져 있는 최소 거리
  turn: 3,                                    // 초당 몸을 돌리는 각도. 낮을수록 조준이 굼뜹니다
  spread: 0.12, bulletSpeed: 520,             // 조준이 흔들리는 폭, 총알 속도(사수의 총알보다 느려서 보고 피할 수 있습니다)
  pace: 1, fireScale: 1, toughness: 0,        // 이동 속도 배율, 발사 간격 배율, 모든 적에게 더하는 체력
  strikeReach: 60, strikeEvery: 0.9,          // 돌격형이 주먹을 휘두르는 거리와 간격
  tell: 0.4,                                  // 쏘기 이만큼 전부터 총을 뒤로 당겨서 곧 쏜다는 것을 보여 줍니다
  stagger: 0.45,                              // 맞고 버틴 적이 아무것도 못 하고 멈춰 있는 시간. 0이면 경직이 없습니다
  staggerReset: false,                        // 경직이 풀린 뒤 발사 대기를 처음부터 다시 셀지. 끄면 멈췄던 데서 이어 셉니다
};
const ROLES = {                               // range는 다가와서 멈추는 거리, fireEvery는 발사 간격
  gunner: { speed: 120, hp: 2, range: 240, fireEvery: 1.6, gun: true },    // 총잡이: 거리를 두고 쏩니다
  rusher: { speed: 210, hp: 2, gun: false },                                // 돌격: 달려와서 주먹으로 칩니다
  flanker: { speed: 170, hp: 1, range: 200, fireEvery: 1.9, gun: true },   // 우회: 사수 둘레를 돌며 쏩니다
  sentry: { speed: 0, hp: 2, fireEvery: 1.3, gun: true, still: true },     // 고정: 제자리에서 돌아보며 쏘기만 합니다. 밀려나지도 않습니다
};
const AUTO = { on: false, error: 0.05, fireEvery: 0.25, turn: 9 };   // 자동 조종: 조준 오차, 발사 간격, 회전 속도
const SIM = {                                 // 교전 실험실의 구성
  gunner: 3, rusher: 2, flanker: 1, sentry: 0, waves: 1, cover: true,
  friendly: true,                             // 적의 총알이 적도 맞힘. 아군이 사선에 있으면 쏘지 않고 비켜섭니다
  speed: 1, think: true,                      // 재생 속도, 자동 조종의 판단을 화면에 그릴지
};
const MOVED = { close: 'fight', horde: 'fight', sim: 'fight' };   // 합쳐진 예전 실험실의 주소
const MOVE_KEYS = {                           // e.code 기준, [가로, 세로]
  KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0],
};
const SHAPES = [                              // sides는 변의 수, 0이면 원
  { sides: 0, r: 32 },
  { sides: 3, r: 42 },
  { sides: 4, r: 38 },
  { sides: 6, r: 34 },
];
const DOORS = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];   // 증원이 들어오는 문. 벽 안쪽 영역에서의 비율 위치
const PILLARS = [                             // 엄폐물: [가로 비율, 세로 비율, 너비, 높이]
  [0.27, 0.28, 90, 90], [0.73, 0.28, 40, 150], [0.27, 0.72, 150, 40], [0.73, 0.72, 90, 90],
];

/* ───────── 실험실 ─────────
   실험실마다 다른 상황을 차려 둡니다. 여기에 항목을 더하면 화면 위쪽에 탭이 생깁니다.
     id          주소 끝(#id)에 쓰입니다
     targets     고정 타겟 수
     panel       적의 수와 능력을 고르는 값 조절 패널과 자동 조종. 적 구성은 SIM을 따릅니다
     enemies     패널이 없는 실험실에서 처음부터 있는 적. 역할별 수
     waves       패널이 없는 실험실의 증원. at초가 지나거나 적이 다 쓰러지면 문으로 들어옵니다
     ammo        탄창과 재장전
     brain       신경망이 사수를 조종하고, 세대를 거치며 진화
     dodge       포탑이 쏘는 투사체를 피하기만 함 */
const LABS = [
  { id: 'range', name: '기본 사격장', targets: 8 },
  { id: 'fight', name: '교전', ammo: true, panel: true,
    note: '오른쪽 패널에서 적의 수와 능력을 바꾸면 새 판이 시작됩니다.' },
  { id: 'evolve', name: '진화', brain: true,
    enemies: { gunner: 3, rusher: 3, flanker: 1 }, waves: [{ at: 10, spawn: { gunner: 1, rusher: 2 } }],
    note: '진화 시작을 누르면 세대마다 더 잘 싸우는 신경망이 살아남습니다.' },
  { id: 'dodge', name: '투사체', dodge: true,
    note: '포탑이 쏘는 투사체를 보고 피할 수 있는지 봅니다. 점선 원 안에서는 반응해서는 못 피합니다.' },
];
