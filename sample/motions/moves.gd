extends RefCounted
## 주인공 기술 표 (기획서 5.2 평타, 5.3 홀드 링크, 5.4 가드 링크). hero_combat.gd 가 읽는다.
##
## ---- 프레임 데이터 (격투 게임 방식, 초 단위). 모션을 바꿔도 이 숫자가 그대로 게임 규칙이다.
## startup   선딜레이: 누른 뒤 판정이 나올 때까지
## active    판정 지속
## recovery  후딜레이: 판정이 끝난 뒤 다시 움직일 수 있을 때까지 (이동·다른 행동 불가)
## chain     캔슬 창 (후딜레이 시작 기준 [열림, 닫힘] 초). 닫힘은 후딜레이 끝을 넘지 않는다 (12-16 사용자 규칙:
##           다음 타 입력 시간이 끝나는 때 = 후딜레이가 끝나는 때. 1타 뒤 걷다가 2타가 나가면 안 됨).
##           더 길게 적어도 hero_combat._scaled 가 후딜레이 끝으로 자른다
##   attack  이 창 안에 공격 = 다음 타로 후딜레이 캔슬. 후딜레이가 끝난 뒤(움직일 수 있게 된 뒤) 공격 = 다시 1타
##   link    이 창 안에 공격을 누른 채 방향 = 홀드 링크 기술로 캔슬 (attack 창보다 짧음)
##   guard   이 창 안에 Space = 가드로 캔슬
##   cancel_into  link 창에서 낼 수 있는 기술 목록 (없으면 모든 홀드 링크 기술)
## confirm   true 면 판정이 맞았을 때만 캔슬 창이 열림 (헛치면 후딜레이를 끝까지)
## link_type 홀드 링크 기술의 입력 방식: "instant" = 앞 공격의 선딜 중에도 끊고 바로 나감,
##           "queued" = 선입력처럼 기억했다가 앞 공격의 link 창이 열리면 나감
## anim_hit  모션에서 발이 닿는 구간 [시작, 끝] (모션 길이 비율). 선딜·판정·후딜에 맞춰 모션 빠르기를 구간마다 바꿔 재생
##
## ---- 그 밖
## clip      모델 동작 이름 (move_data.gd, Meshy 모션캡처)
## dmg 피해, hitstop 히트스톱(초), push 맞은 대상이 밀리는 거리(m), strong 큰 이펙트·카메라 흔들림
## cc        {type: knockback|airborne|stun|pull, dur 초, dist m, height m}
## reach     이펙트 판정: {fwd 앞 거리, up 높이, r 반지름} (발 궤적 판정과 별개로 이 구 안이면 맞음)
## ring      몸 둘레 반지름 (주변 범위기), hits/interval 다단 히트
## dist      [시작, 끝, 거리]: 동작 전체 길이 비율 구간 동안 앞으로 이만큼 나아감 (모션캡처 이동 대신)
## chase     [시작, 끝]: 이 구간 동안 표식 대상에게 날아감
## advance   전진성: 선딜~판정 동안 앞으로 더 나아가는 거리(m). 앞에 적이 붙어 있으면 멈춤
## air       공중 기술 (점프 공격·공중 홀드 링크). clip_from/clip_to 모션의 이 구간만 씀
## grit      근성모드: 보통 공격에 맞아도 안 끊김 (CC·특수 공격엔 끊김). 저지불가보다 아래
## cd 쿨타임(초), single 단일 스킬(표식 대상에게만), unstoppable 쓰는 동안 저지불가(CC 안 걸림, 피해는 받음)
## full_invuln 시작부터 이 시간 동안 완전무적(피해·CC 둘 다 안 받음)

const COMBO := ["kick_1", "kick_2", "kick_3", "kick_4"]

const MOVES := {
	# ---------------------------------------------------------------- 평타 4타
	# travel_clip은 기존 전진량만 유지한다. 선딜+판정 합계는 그대로 두어 캔슬 시점을 보존한다.
	"kick_1": {"name": "오른발 하이킥", "clip": "kick_2", "travel_clip": "kick_1", "foot": "right",
		"clip_from": 0.16, "anim_hit": [0.35, 0.50], "grit": true,
		"startup": 0.08, "active": 0.06, "recovery": 0.36, "chain": {"attack": [0.0, 0.36], "link": [0.0, 0.2]},
		"dmg": 10, "hitstop": 0.06, "push": 0.2, "advance": 0.45},
	"kick_2": {"name": "왼발 뒤돌려차기", "clip": "kick_3", "travel_clip": "kick_2", "foot": "left",
		"clip_from": 0.20, "anim_hit": [0.47, 0.61], "grit": true,
		"startup": 0.10, "active": 0.07, "recovery": 0.38, "chain": {"attack": [0.0, 0.38], "link": [0.0, 0.2]},
		"dmg": 12, "hitstop": 0.06, "push": 0.25, "advance": 0.4},
	"kick_3": {"name": "오른발 상단 돌려차기", "clip": "kick_1", "travel_clip": "kick_3", "foot": "right",
		"clip_from": 0.21, "anim_hit": [0.33, 0.45], "grit": true,
		"startup": 0.11, "active": 0.08, "recovery": 0.42, "chain": {"attack": [0.0, 0.42], "link": [0.0, 0.2]},
		"dmg": 16, "hitstop": 0.11, "push": 0.3, "strong": true, "cc": {"type": "knockback", "dist": 1.6, "dur": 0.35},
		"advance": 0.5},
	# 4타: 강한 공격이라 선딜이 조금 있고 후딜이 김. 맞혔을 때만 후딜 중간에 가드·정해진 기술로 캔슬
	"kick_4": {"name": "왼발 점프 돌려차기", "clip": "kick_1", "travel_clip": "kick_4", "foot": "left",
		"clip_from": 0.21, "anim_hit": [0.32, 0.46], "grit": true,
		"startup": 0.25, "active": 0.11, "recovery": 0.75, "confirm": true,
		"chain": {"link": [0.22, 0.42], "guard": [0.22, 0.42], "cancel_into": ["skill_w", "skill_d"]},
		"dmg": 20, "hitstop": 0.13, "push": 0.2, "strong": true, "cc": {"type": "airborne", "height": 1.6, "dur": 0.8},
		"advance": 0.6},
	# ---------------------------------------------------------------- 점프 공격 (공중에서 공격, 점프 한 번에 한 번)
	# 판정 동안 떨어지는 빠르기가 줄어 잠깐 떠 있음. 착지하면 끝나고 land 초 착지 경직.
	# chain.link 는 나중에 만들 공중 홀드 링크 기술(air: true)용 창 (지금은 그런 기술이 없어 아무것도 안 나감)
	"air_kick": {"name": "공중 옆차기", "clip": "skill_w", "clip_from": 0.2, "clip_to": 0.62, "anim_hit": [0.3, 0.5], "air": true,
		"startup": 0.08, "active": 0.14, "recovery": 0.3, "land": 0.1, "chain": {"link": [0.0, 0.2]},
		"dmg": 14, "hitstop": 0.08, "push": 0.3, "strong": true, "cc": {"type": "knockback", "dist": 1.2, "dur": 0.3},
		"reach": {"fwd": 0.8, "up": 0.4, "r": 0.85}, "advance": 0.8},
	# ---------------------------------------------------------------- 홀드 링크 (공격을 누른 채 커맨드, 아래 SKILLS)
	# 선딜/후딜/피해: 1 돌진 빠름·중간 / 2 찍기 느림·김·강함 / 3 후리기 빠름·짧음·약함 / 4 추적 가장 느림·강함 / 5 회오리 다단·후딜 김
	"skill_w": {"name": "이단 옆차기 돌진", "clip": "skill_w", "anim_hit": [0.24, 0.55], "link_type": "instant", "cd": 6.0,
		"startup": 0.1, "active": 0.2, "recovery": 0.3, "chain": {"attack": [0.15, 0.3]},
		"dmg": 22, "hitstop": 0.1, "push": 0.3, "strong": true, "cc": {"type": "knockback", "dist": 2.5, "dur": 0.4},
		"reach": {"fwd": 0.6, "up": 1.0, "r": 0.9}, "dist": [0.05, 0.6, 5.0]},
	"skill_s": {"name": "내려찍기", "clip": "skill_s", "anim_hit": [0.58, 0.72], "link_type": "queued", "cd": 5.0,
		"startup": 0.3, "active": 0.08, "recovery": 0.5, "chain": {"attack": [0.3, 0.5]},
		"dmg": 28, "hitstop": 0.12, "push": 0.1, "strong": true, "cc": {"type": "stun", "dur": 0.8},
		"reach": {"fwd": 1.0, "up": 0.3, "r": 1.0}, "ring_fx": 2.5, "shock": 2.5},
	"skill_a": {"name": "다리 후리기", "clip": "skill_a", "anim_hit": [0.43, 0.68], "link_type": "instant", "cd": 7.0,
		"startup": 0.18, "active": 0.14, "recovery": 0.24, "chain": {"attack": [0.1, 0.24]},
		"dmg": 16, "hitstop": 0.1, "push": 0.2, "strong": true, "cc": {"type": "airborne", "height": 1.2, "dur": 0.6},
		"ring": 2.2},
	"skill_d": {"name": "추적 날아차기", "clip": "skill_d", "anim_hit": [0.57, 0.85], "link_type": "queued", "cd": 8.0,
		"startup": 0.4, "active": 0.16, "recovery": 0.42, "chain": {"attack": [0.25, 0.42]},
		"dmg": 32, "hitstop": 0.12, "push": 0.3, "strong": true, "single": true, "chase": [0.0, 0.45],
		"cc": {"type": "knockback", "dist": 2.0, "dur": 0.4}, "reach": {"fwd": 0.8, "up": 1.1, "r": 0.9}},
	"skill_c": {"name": "검은 비단 회오리", "clip": "skill_c", "anim_hit": [0.15, 0.8], "link_type": "queued", "cd": 12.0,
		"startup": 0.25, "active": 0.62, "recovery": 0.6, "unstoppable": true,
		"dmg": 9, "hits": 5, "interval": 0.11, "hitstop": 0.05, "push": 0.0,
		"strong": true, "cc": {"type": "pull", "dist": 1.0}, "ring": 2.6},
	# ---------------------------------------------------------------- 가드 링크 돌진 (Space 누른 채 방향키)
	"dash": {"name": "철벽 비단 돌진", "clip": "", "startup": 0.0, "active": 0.32, "recovery": 0.1, "cd": 4.0,
		"dmg": 8, "hitstop": 0.06, "push": 0.3, "cc": {"type": "knockback", "dist": 2.0, "dur": 0.35},
		"reach": {"fwd": 0.5, "up": 0.9, "r": 0.8}, "dist": [0.0, 0.76, 4.0], "full_invuln": 0.3},
	# ---------------------------------------------------------------- 퍼펙트 가드 뒤 좌클릭
	"counter": {"name": "반려 차기", "clip": "kick_2", "anim_hit": [0.3, 0.61],
		"startup": 0.06, "active": 0.1, "recovery": 0.4, "chain": {"attack": [0.0, 0.4]},
		"dmg": 30, "hitstop": 0.14, "push": 0.3, "strong": true, "cc": {"type": "knockback", "dist": 2.0, "dur": 0.4},
		"reach": {"fwd": 1.0, "up": 1.2, "r": 0.9}},
}

## 가드 (기획서 5.4, 12-16 사용자): 누르는 순간 가드 이펙트가 잠깐 나오고 그동안만 가드 (패링 느낌), 시간이 지나면 강제로 풀림.
## 가드 중에도 홀드 링크·따닥 점프 가능
const GUARD := {"active": 0.4, "perfect": 0.15, "recovery": 0.12, "reduce": 0.8}

## 공격 속도: 프레임 데이터의 모든 시간(선딜·판정·후딜·캔슬 창)을 1/SPEED 배로 늘려 씀. 12-16 사용자: 30% 느리게 → 0.7
const SPEED := 0.7

## 홀드 링크 커맨드 (12-16 사용자, 철권식 넘패드 표기): 공격을 누른 채 방향 입력.
## 7 8 9 = ↖ ↑ ↗ / 4 5 6 = ← 중립 → / 1 2 3 = ↙ ↓ ↘. 5(중립)는 방향키를 모두 뗀 상태. 게임 안에선 화살표로 보임
## 순서 = 스킬 번호 (스킬1~5). 나중에 스킬 트리에서 skill 을 바꿔 끼움
const SKILLS := [
	{"skill": "skill_w", "cmd": "858"},
	{"skill": "skill_s", "cmd": "252"},
	{"skill": "skill_a", "cmd": "454"},
	{"skill": "skill_d", "cmd": "656"},
	{"skill": "skill_c", "cmd": "236"},
]
const CMD_TIME := 0.5     ## 커맨드 첫 입력부터 마지막 입력까지 이 시간 안이어야 함
