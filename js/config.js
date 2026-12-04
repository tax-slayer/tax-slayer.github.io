// =============================================================
//  택스 슬레이어 - 게임 설정 파일
//  영상(GIF)이나 이미지를 바꿀 때는 이 파일의 경로만 고치면 됩니다.
//  같은 파일 이름으로 덮어쓰면 이 파일도 고칠 필요가 없습니다.
// =============================================================

window.GAME_CONFIG = {
  // 배포 후 영상/이미지를 교체했다면 이 숫자를 1 올리세요 (브라우저 캐시 갱신용)
  version: 3,

  // 논리 해상도 (모든 좌표의 기준)
  width: 1280,
  height: 720,
  groundY: 640,

  // 기술 컷인 기본 재생 시간 (밀리초). GIF 길이에 맞추세요.
  cutinMs: 3000,

  // true: 튜토리얼부터 기술 5개 모두 사용 가능 (궁극기는 세법 게이지 100% 필요)
  // false: 스테이지마다 하나씩 해금
  unlockAllSkills: true,

  // ---------------- 소리 ----------------
  // 아래 경로에 mp3 파일을 넣으면 그 파일이 재생됩니다.
  // 파일이 없으면 배경음악은 게임이 직접 작곡한 곡, 기술 음성은 브라우저의 한국어 음성으로 나옵니다.
  audio: {
    bgmVolume: 0.5,
    voiceVolume: 1,
    bgm: {
      title: 'assets/audio/bgm_title.mp3',
      stage: 'assets/audio/bgm_stage.mp3',
      boss:  'assets/audio/bgm_boss.mp3',
    },
  },

  hero: {
    sprite: 'assets/sprites/hero.png',
    drawHeight: 190,
    maxHp: 100,
    speed: 330,
    jump: 900,
    gravity: 2400,
  },

  // ---------------- 기술 ----------------
  // key: PC 키, gif: 컷인 파일, cd: 쿨다운(초), dmg: 피해
  skills: [
    { id: 'wave',   key: 'U', name: '증빙파동',     hanja: '證憑波動',
      gif: 'assets/skills/skill1_evidence_wave.gif',    voice: 'assets/audio/voice_skill1.wav', shout: '증빙, 파동!',
      cd: 3,  dmg: 40,  color: '#5ee7ff' },
    { id: 'rising', key: 'I', name: '승룡추징',     hanja: '昇龍追徵',
      gif: 'assets/skills/skill2_rising_dragon.gif',    voice: 'assets/audio/voice_skill2.wav', shout: '승룡, 추징!',
      cd: 6,  dmg: 70,  color: '#ffd34d' },
    { id: 'whirl',  key: 'O', name: '선풍장부각',   hanja: '旋風帳簿脚',
      gif: 'assets/skills/skill3_ledger_whirlwind.gif', voice: 'assets/audio/voice_skill3.wav', shout: '선풍, 장부각!',
      cd: 8,  dmg: 15,  hits: 6, color: '#6dff9c' },
    { id: 'iaido',  key: 'L', name: '발도술·일섬조사', hanja: '一閃調査',
      gif: 'assets/skills/skill4_iaido.gif',            voice: 'assets/audio/voice_skill4.wav', shout: '발도술. 일섬, 조사!',
      cd: 12, dmg: 200, dmg2: 120, color: '#ff4d5e' },
    { id: 'ultimate', key: 'K', name: '구두룡결산', hanja: '九頭龍決算',
      gif: 'assets/skills/skill5_nine_dragons.gif',     voice: 'assets/audio/voice_skill5.wav', shout: '구두룡... 결산!',
      cd: 0,  dmg: 60,  hits: 9, finisher: 300, color: '#ffcf3f', ultimate: true },
  ],

  // ---------------- 몬스터 ----------------
  // facesLeft: 원본 그림이 왼쪽을 보고 있으면 true
  monsters: {
    ghost:  { name: '영수증 귀신',  sprite: 'assets/sprites/receipt_ghost.png',      h: 150, hp: 30,  speed: 95,  dmg: 7,  reward: 120,  facesLeft: true,  ai: 'walker', float: true },
    bat:    { name: '현금박쥐',     sprite: 'assets/sprites/cash_bat.png',           h: 95,  hp: 20,  speed: 150, dmg: 6,  reward: 80,   facesLeft: true,  ai: 'bat' },
    slime:  { name: '쪼개기 슬라임', sprite: 'assets/sprites/split_slime.png',        h: 115, hp: 40,  speed: 120, dmg: 6,  reward: 150,  facesLeft: true,  ai: 'slime' },
    doppel: { name: '차명 도플갱어', sprite: 'assets/sprites/proxy_doppelganger.png', h: 195, hp: 80,  speed: 110, dmg: 10, reward: 300,  facesLeft: true,  ai: 'doppel' },
    zombie: { name: '체납 좀비',    sprite: 'assets/sprites/arrears_zombie.png',     h: 190, hp: 100, speed: 48,  dmg: 12, reward: 250,  facesLeft: false, ai: 'zombie' },
    golem:  { name: '페이퍼컴퍼니 골렘', sprite: 'assets/sprites/paper_golem.png',    h: 370, hp: 1500, speed: 60, dmg: 12, reward: 5000, facesLeft: true, ai: 'golem', boss: true },
    king:   { name: '이중장부 마왕', sprite: 'assets/sprites/double_ledger_king.png', h: 450, hp: 4000, speed: 0,  dmg: 12, reward: 20000, facesLeft: true, ai: 'king', boss: true },
  },

  // ---------------- 스테이지 ----------------
  // waves: 한 줄이 한 웨이브. 적을 다 잡으면 다음 웨이브.
  // unlock: 스테이지 시작 때 해금되는 기술 id
  stages: [
    { id: 'intro',  title: '튜토리얼', sub: '세무사 사무실', bg: 'office', unlock: 'wave', tutorial: true,
      waves: [['ghost', 'ghost'], ['ghost', 'ghost', 'ghost']] },
    { id: 's1', title: 'STAGE 1', sub: '영수증 골목', bg: 'alley', unlock: 'rising',
      waves: [['ghost', 'ghost', 'ghost'], ['bat', 'bat', 'ghost', 'ghost'], ['ghost', 'ghost', 'ghost', 'ghost'],
              ['bat', 'bat', 'bat', 'ghost', 'ghost'], ['ghost', 'ghost', 'ghost', 'bat', 'bat', 'bat']] },
    { id: 's2', title: 'STAGE 2', sub: '쪼개기 상가', bg: 'mall', unlock: 'whirl',
      waves: [['slime', 'slime'], ['slime', 'slime', 'ghost', 'ghost'], ['doppel', 'slime'],
              ['doppel', 'doppel', 'bat', 'bat'], ['slime', 'slime', 'slime', 'doppel']] },
    { id: 'mid', title: 'BOSS', sub: '페이퍼컴퍼니 골렘', bg: 'warehouse', unlock: 'iaido', boss: 'golem',
      waves: [['golem']] },
    { id: 's3', title: 'STAGE 3', sub: '역외 항구', bg: 'harbor', unlock: 'ultimate', kraken: true,
      waves: [['zombie', 'zombie'], ['zombie', 'zombie', 'bat', 'bat'], ['zombie', 'zombie', 'zombie', 'ghost', 'ghost'],
              ['zombie', 'zombie', 'doppel', 'slime', 'slime'], ['zombie', 'zombie', 'zombie', 'bat', 'bat', 'bat']] },
    { id: 'final', title: 'FINAL BOSS', sub: '이중장부 마왕', bg: 'throne', boss: 'king',
      waves: [['king']] },
  ],

  // 스테이지 사이 업그레이드 (3개 중 1개 선택)
  upgrades: [
    { id: 'hp',     name: '공제 확대',   desc: '최대 HP +20% (즉시 회복)' },
    { id: 'atk',    name: '가산세 부과', desc: '모든 공격력 +15%' },
    { id: 'cd',     name: '신속 처리',   desc: '기술 쿨다운 -15%' },
    { id: 'gauge',  name: '성실신고',    desc: '세법 게이지 충전량 +25%' },
    { id: 'revive', name: '경정청구',    desc: '쓰러지면 1회 HP 50%로 부활' },
  ],
};
