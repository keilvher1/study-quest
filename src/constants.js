/* ─── Game Constants with FontAwesome icons ─── */
export const CLASSES = [
  { id: "warrior", name: "다크 나이트", icon: "fa-solid fa-shield-halved", desc: "높은 체력과 방어력", hp: 150, atk: 12, def: 10, spd: 5 },
  { id: "mage", name: "네크로맨서", icon: "fa-solid fa-skull", desc: "강력한 마법 공격", hp: 80, atk: 20, def: 4, spd: 8 },
  { id: "rogue", name: "섀도우 어쌔신", icon: "fa-solid fa-user-ninja", desc: "빠른 속도와 치명타", hp: 100, atk: 15, def: 6, spd: 15 },
  { id: "priest", name: "다크 프리스트", icon: "fa-solid fa-hat-wizard", desc: "회복과 버프 능력", hp: 110, atk: 10, def: 7, spd: 7 },
];

export const MONSTERS = [
  { name: "고블린", icon: "fa-solid fa-ghost", hp: 30, atk: 5, exp: 15, gold: 10, tier: 1 },
  { name: "스켈레톤", icon: "fa-solid fa-skull-crossbones", hp: 50, atk: 8, exp: 25, gold: 18, tier: 1 },
  { name: "오크 전사", icon: "fa-solid fa-hand-fist", hp: 80, atk: 12, exp: 40, gold: 30, tier: 2 },
  { name: "다크 엘프", icon: "fa-solid fa-user-secret", hp: 100, atk: 15, exp: 55, gold: 45, tier: 2 },
  { name: "리치", icon: "fa-solid fa-book-skull", hp: 150, atk: 20, exp: 80, gold: 65, tier: 3 },
  { name: "드래곤", icon: "fa-solid fa-dragon", hp: 250, atk: 30, exp: 150, gold: 120, tier: 3 },
  { name: "데몬 로드", icon: "fa-solid fa-fire", hp: 400, atk: 40, exp: 250, gold: 200, tier: 4 },
  { name: "고대의 어둠", icon: "fa-solid fa-moon", hp: 600, atk: 55, exp: 400, gold: 350, tier: 5 },
];

export const QUESTS = [
  { id: "q1", name: "어둠의 시작", desc: "30분 공부하기", type: "study", target: 30, rewardExp: 100, rewardGold: 50 },
  { id: "q2", name: "몬스터 사냥꾼", desc: "몬스터 5마리 처치", type: "kills", target: 5, rewardExp: 150, rewardGold: 80 },
  { id: "q3", name: "집중의 시간", desc: "1시간 연속 공부", type: "study", target: 60, rewardExp: 300, rewardGold: 150 },
  { id: "q4", name: "학살자", desc: "몬스터 20마리 처치", type: "kills", target: 20, rewardExp: 500, rewardGold: 300 },
  { id: "q5", name: "마라톤 학습", desc: "2시간 공부하기", type: "study", target: 120, rewardExp: 800, rewardGold: 500 },
  { id: "q6", name: "전설의 사냥꾼", desc: "몬스터 50마리 처치", type: "kills", target: 50, rewardExp: 1200, rewardGold: 800 },
];

export const RAIDS = [
  { id: "r1", name: "심연의 동굴", icon: "fa-solid fa-dungeon", bossName: "동굴의 주인", bossHp: 1000, bossAtk: 35, minLv: 5, rewardExp: 500, rewardGold: 400 },
  { id: "r2", name: "불타는 성채", icon: "fa-solid fa-chess-rook", bossName: "화염의 군주", bossHp: 2500, bossAtk: 55, minLv: 10, rewardExp: 1200, rewardGold: 1000 },
  { id: "r3", name: "어둠의 왕좌", icon: "fa-solid fa-crown", bossName: "암흑제왕", bossHp: 5000, bossAtk: 80, minLv: 20, rewardExp: 3000, rewardGold: 2500 },
];

export const SHOP_ITEMS = [
  { id: "s1", name: "체력 물약", icon: "fa-solid fa-flask", desc: "HP +50", cost: 30, effect: { hp: 50 } },
  { id: "s2", name: "공격력 부적", icon: "fa-solid fa-gem", desc: "ATK +3 (영구)", cost: 100, effect: { atkPerm: 3 } },
  { id: "s3", name: "방어 갑옷 조각", icon: "fa-solid fa-shield-halved", desc: "DEF +3 (영구)", cost: 100, effect: { defPerm: 3 } },
  { id: "s4", name: "속도의 장화", icon: "fa-solid fa-shoe-prints", desc: "SPD +3 (영구)", cost: 120, effect: { spdPerm: 3 } },
  { id: "s5", name: "경험치 부스터", icon: "fa-solid fa-wand-magic-sparkles", desc: "다음 전투 EXP x2", cost: 200, effect: { expBoost: true } },
];

export const ADMIN_EMAIL = "keilvher@gmail.com";

export const expForLevel = (lv) => Math.floor(50 * Math.pow(lv, 1.5));
