// 효과음

/* ───────── 소리 ─────────
   음원 파일 없이 Web Audio로 그때그때 만들어 냅니다.
   브라우저는 첫 클릭이나 키 입력 뒤에야 소리를 허용하므로, 그때 wakeAudio로 준비합니다. */
const SOUND_KEY = 'n-shooter-lab.muted';
const VOLUME = 0.5;                           // 전체 음량 (0~1)
let audio = null, master = null, hiss = null, muted = false;
try { muted = localStorage.getItem(SOUND_KEY) === '1'; } catch {}

function wakeAudio() {
  if (!audio) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio = new Ctx();
    master = audio.createGain();
    master.gain.value = muted ? 0 : VOLUME;
    master.connect(audio.destination);
    hiss = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);   // 1초짜리 잡음
    const data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (audio.state === 'suspended') audio.resume();
}

// volume에서 시작해 duration초 동안 잦아드는 음량 조절기입니다.
function fade(volume, duration, delay) {
  const gain = audio.createGain(), t = audio.currentTime + delay;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
  gain.connect(master);
  return gain;
}

// 걸러 낸 잡음입니다. 총소리와 부서지는 소리의 거친 부분을 맡습니다.
function noise(duration, pitch, volume, kind = 'lowpass') {
  if (!audio || muted || quiet) return;
  const source = audio.createBufferSource(), filter = audio.createBiquadFilter();
  source.buffer = hiss;
  filter.type = kind;
  filter.frequency.value = pitch;
  source.connect(filter).connect(fade(volume, duration, 0));
  source.start(audio.currentTime, Math.random() * 0.5, duration);
}

// 바람 소리입니다. 잡음의 좁은 대역이 peak까지 올랐다가 내려가고, 음량도 부풀었다가 잦아듭니다.
function gust(duration, peak, volume) {
  if (!audio || muted || quiet) return;
  const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
  const t = audio.currentTime, top = t + duration * 0.3;   // 가장 세게 들리는 순간
  source.buffer = hiss;
  filter.type = 'bandpass';
  filter.Q.value = 1.6;
  filter.frequency.setValueAtTime(peak * 0.35, t);
  filter.frequency.exponentialRampToValueAtTime(peak, top);
  filter.frequency.exponentialRampToValueAtTime(peak * 0.25, t + duration);
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.exponentialRampToValueAtTime(volume, top);
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
  source.connect(filter).connect(gain).connect(master);
  source.start(t, Math.random() * 0.5, duration);
}

// from에서 to로 미끄러지는 음입니다.
function tone(from, to, duration, volume, wave = 'triangle', delay = 0) {
  if (!audio || muted || quiet) return;
  const osc = audio.createOscillator(), t = audio.currentTime + delay;
  osc.type = wave;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + duration);
  osc.connect(fade(volume, duration, delay));
  osc.start(t);
  osc.stop(t + duration);
}

const sound = {
  shot() { noise(0.14, 2200, 0.7); tone(180, 50, 0.12, 0.5); },                          // 발사
  hit() { noise(0.22, 1200, 0.5, 'bandpass'); tone(640, 160, 0.16, 0.3, 'square'); },    // 타겟이 부서지거나 적이 쓰러짐
  head() { noise(0.2, 1800, 0.5, 'bandpass'); tone(1300, 420, 0.14, 0.35, 'square'); },  // 머리에 맞아 한 발에 쓰러짐
  wall() { noise(0.05, 3500, 0.2, 'highpass'); },                                        // 총알이 벽에 맞음
  enemyShot() { noise(0.12, 1500, 0.45); tone(140, 45, 0.1, 0.3); },                     // 적의 발사
  wound() { noise(0.08, 900, 0.3, 'bandpass'); },                                        // 적이 맞았지만 버팀
  hurt() { noise(0.15, 600, 0.5); tone(220, 90, 0.18, 0.35, 'sawtooth'); },              // 사수가 맞음
  fall() { tone(260, 45, 0.6, 0.4, 'sawtooth'); },                                       // 사수가 쓰러짐
  step() { noise(0.07, 420, 0.22); tone(95, 60, 0.06, 0.12); },                          // 발걸음
  empty() { tone(900, 700, 0.03, 0.2, 'square'); },                                      // 빈 총
  reload() { noise(0.05, 2600, 0.25, 'highpass'); tone(300, 220, 0.06, 0.2, 'square'); },   // 탄창을 뺌
  ready() { noise(0.04, 3000, 0.3, 'highpass'); tone(420, 520, 0.05, 0.25, 'square', 0.05); },   // 장전 끝
  punch() { noise(0.12, 500, 0.5); },                                                    // 돌격형의 주먹
  alert() { tone(520, 820, 0.12, 0.2, 'square'); },                                      // 적이 알아챔
  door() { noise(0.25, 300, 0.5); tone(130, 80, 0.3, 0.35); },                           // 증원이 들어옴
  pick() { tone(700, 1050, 0.09, 0.25); },                                               // 탄을 얻음
  graze(close) { gust(0.34 - 0.1 * close, 900 + 1500 * close, 0.25 + 0.55 * close); },   // 투사체가 스쳐 지나감. 가까울수록 짧고 크고 날카롭습니다
  clear() { [523, 659, 784].forEach((f, i) => tone(f, f, 0.22, 0.3, 'triangle', i * 0.11)); },   // 이김
};

function setMuted(on) {
  muted = on;
  if (master) master.gain.value = on ? 0 : VOLUME;
  try { localStorage.setItem(SOUND_KEY, on ? '1' : '0'); } catch {}
  $('soundText').textContent = on ? '소리 꺼짐' : '소리 켜짐';
}
setMuted(muted);
$('sound').addEventListener('click', () => setMuted(!muted));
addEventListener('pointerdown', wakeAudio, true);
addEventListener('keydown', wakeAudio, true);
