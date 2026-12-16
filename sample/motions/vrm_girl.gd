extends Node3D
## VRoid(VRM) 모델 겉모습. 모델에는 애니메이션이 없으므로 휴머노이드 뼈를 코드로 움직여 걷기·달리기·점프를 연출한다.
## - 뼈 찾기: 가져오기 플러그인(addons/vrm_import)이 남긴 휴머노이드 표(meta "vrm_humanoid")를 먼저 쓰고,
##   없으면(.glb 로 이름만 바꾼 경우) VRoid 뼈 이름(J_Bip_L_UpperLeg 등)으로 찾는다.
## - 재질: spw 툰 조명(shaders/toon_tex.gdshader)으로 바꾸고, 불투명 재질에만 외곽선을 붙인다.
## - 흔들림: J_Sec_* 뼈 사슬(VRoid 머리카락·치마, 기본 캐릭터의 옆머리·치마)을 SpringBoneSimulator3D 로 흔들고,
##   허벅지·머리에 충돌 구를 달아 치마·머리카락이 몸을 뚫지 않게 한다.
## - 눈 깜빡임: 이름에 EYE_Close / Blink 가 들어간 블렌드셰이프를 몇 초마다 잠깐 켠다.
## 모델 앞 = -Z (VRM 1.0 은 +Z 를 보고 있어 180° 돌린다).

const Toon := preload("res://scripts/world/toon.gd")
const TOON_TEX := preload("res://shaders/toon_tex.gdshader")
const STOCKING := preload("res://shaders/stocking.gdshader")
const TOON_CHAR := preload("res://shaders/toon_char.gdshader")   # 텍스처 캐릭터용 3단 셀 명암
const OUTLINE_COLOR := Color(0.36, 0.22, 0.22)
## 외곽선을 붙이지 않는 재질 이름(소문자 일부): 안경테·눈·눈썹처럼 가는 부위는 멀리서 선이 뭉쳐 까맣게 보임 (Atelier 모델)
const NO_OUTLINE := ["frame", "hinge", "lash", "brow", "sclera", "iris", "complexion"]
const MotionClips := preload("res://scripts/character/motion_clips.gd")
const GaitData := preload("res://scripts/character/gait_data.gd")
const MoveData := preload("res://scripts/character/move_data.gd")

## 이 뼈들만 움직인다 (VRM 휴머노이드 이름 → VRoid 기본 뼈 이름)
const BONES := {
	"hips": "J_Bip_C_Hips", "spine": "J_Bip_C_Spine", "chest": "J_Bip_C_Chest", "head": "J_Bip_C_Head",
	"leftUpperLeg": "J_Bip_L_UpperLeg", "rightUpperLeg": "J_Bip_R_UpperLeg",
	"leftLowerLeg": "J_Bip_L_LowerLeg", "rightLowerLeg": "J_Bip_R_LowerLeg",
	"leftUpperArm": "J_Bip_L_UpperArm", "rightUpperArm": "J_Bip_R_UpperArm",
	"leftLowerArm": "J_Bip_L_LowerArm", "rightLowerArm": "J_Bip_R_LowerArm",
	"leftShoulder": "J_Bip_L_Shoulder", "rightShoulder": "J_Bip_R_Shoulder",
	"leftFoot": "J_Bip_L_Foot", "rightFoot": "J_Bip_R_Foot",
	"neck": "J_Bip_C_Neck", "upperChest": "J_Bip_C_UpperChest",
	"leftHand": "J_Bip_L_Hand", "rightHand": "J_Bip_R_Hand",
	"leftToes": "J_Bip_L_ToeBase", "rightToes": "J_Bip_R_ToeBase",
}
## 손가락 (VRoid 이름 J_Bip_L_Index1 …). 없는 모델이면 그냥 건너뜀
const FINGERS := ["Thumb", "Index", "Middle", "Ring", "Little"]
## 주먹 쥘 때 마디별 굽힘 각도(라디안): 뿌리·가운데·끝
const CURL := {"Thumb": [0.6, 0.7, 0.7], "Index": [1.35, 1.6, 1.0], "Middle": [1.45, 1.65, 1.0],
	"Ring": [1.5, 1.65, 1.0], "Little": [1.55, 1.6, 1.0]}

## 주먹 쥐기 정도 0(편 손)~1(주먹). 0 이상으로 정하면 그 값으로 고정, -1 이면 걸음에 맞춰 자동
var grip_override := -1.0
## 고정 자세: "" 평소 움직임 · "T" T포즈 · "A" A포즈 (복장 패널 버튼)
var static_pose := ""
## 다리를 바깥으로 벌리는 각도(라디안). 발 간격이 좁은 모델(Atelier)은 서 있을 때 신발이 겹쳐서 조금 벌림
var leg_spread := 0.0

var root_scene: Node3D
var skel: Skeleton3D
var _idx := {}          # 휴머노이드 이름 → 뼈 번호
var _rest_global := {}  # 뼈 번호 → 휴식 자세 전역 Basis
var _hips_rest_pos := Vector3.ZERO
var _hips_parent_inv := Basis.IDENTITY   # 스켈레톤 공간 이동 → 골반 부모 뼈 공간 (부모 뼈 축이 돌아가 있는 모델이 있음)
var _fwd := -1.0        # 스켈레톤 공간에서 모델 앞이 -Z 면 -1, +Z 면 +1
var _phase := 0.0
var _t := 0.0
var _pose := {}
var _blink_shapes: Array = []   # [MeshInstance3D, 블렌드셰이프 번호]
var _blink_in := 2.0
var _blink_t := -1.0
var springs: SpringBoneSimulator3D
## 동작 클립 재생 상태: [{name, t, strength}] (위에 있을수록 나중에 덮음)
var _clips: Array = []
var talking := false            ## 켜 두면 대화 손동작 반복
var extra_clips := {}           ## 개발용: 코드 밖에서 넣는 임시 클립 (motion_clips.gd 와 같은 형식)
var _idle_time := 0.0
var _fidget_in := 9.0
var _prev_speed := 0.0
var _prev_yaw := 0.0
var _accel_lean := 0.0
var _turn_lean := 0.0
var _weight := 0.0              ## 대기 중 체중 싣는 쪽 (-1 오른발 ~ 1 왼발)
var _weight_target := 1.0
var _weight_in := 5.0
var _air_t := 0.0

## ---- 걷기·달리기 = 모션캡처 (Meshy 동작을 우리 뼈로 옮긴 표, gait_data.gd)
## 걷기 = Quick Walk(빠른 걷기) 그대로, 달리기 = 조깅(Run_03 폭 75%).
## 60fps 로 구운 한 주기를 걸음 위상에 맞춰 재생하고
## 걷기↔달리기는 같은 위상(왼발이 가장 앞에 나온 순간 = 0)끼리 섞는다. 기울기(가속·회전)는 코드로 위에 얹음
var gait_walk := "quick_walk"
var gait_run := "jog"
## 실제 이동 속도(m/s). 플레이어가 매 물리 틱 넣어 준다. 음수면 move01/run01 과 아래 기준 속도로 짐작
var move_speed := -1.0
var walk_speed_ref := 1.4
var run_speed_ref := 3.0
static var _gait_cache := {}    # 이름 → {n, period, speed, q: {키: Array[Quaternion]}, hips: Array[Vector3]}
var _gait_phase := 0.0          # 0~1 한 주기
var _gait_w := 0.0              # 모션캡처 섞는 비율 (0 = 코드 자세)
var _gait_q := {}               # 이번 프레임 뼈별 모션캡처 회전
var _gait_hips := Vector3.ZERO

## ---- 킥·가드 = 모션캡처 한 번짜리 동작 (move_data.gd, tools/blender/retarget_move.py)
## 걷기·코드 자세 위에 뼈별로 덮는다. 킥은 play_move, 가드는 guarding 을 켜 두는 동안 반복
var guarding := false
const UPPER := ["spine", "chest", "upperChest", "neck", "head", "leftShoulder", "leftUpperArm", "leftLowerArm", "leftHand",
	"rightShoulder", "rightUpperArm", "rightLowerArm", "rightHand"]
const MOVE_FADE_IN := 0.07
const GUARD_LOOP := 0.5       ## 가드 모션에서 쓰는 앞부분 길이(초)
const MOVE_FADE_OUT := 0.16
static var _move_cache := {}
var _moves: Array = []          # [{name, t, out}] 재생 중인 동작 (out = 다음 동작에 밀려 사라지는 중)
var _guard_w := 0.0
var _guard_t := 0.0
var _ov_q := {}                 # 이번 프레임 뼈별 덮을 회전
var _ov_w := {}                 # 뼈별 덮는 비율
var _ov_hips := Vector3.ZERO    # 덮을 골반 위치 (비율 곱한 값)
var _ov_hips_w := 0.0
var _ov_all := 0.0              # 몸 전체를 덮는 비율 (주먹 쥐기·코드 다리 높이 조절에 씀)


func setup(scene_root: Node) -> void:
	root_scene = scene_root as Node3D
	add_child(scene_root)
	var spec := int(scene_root.get_meta("vrm_spec", 0))
	var meta_bones: Dictionary = scene_root.get_meta("vrm_humanoid", {})
	skel = _find_skeleton(scene_root)
	if skel == null:
		push_warning("VRM: Skeleton3D 를 찾지 못했습니다 (움직임 없음)")
		return
	for key in BONES:
		var name_: String = meta_bones.get(key, BONES[key])
		var i := skel.find_bone(name_)
		if i < 0:
			i = skel.find_bone(BONES[key])
		if i >= 0:
			_idx[key] = i
			_rest_global[i] = skel.get_bone_global_rest(i).basis.orthonormalized()
	for side in ["L", "R"]:
		for f in FINGERS:
			for n in [1, 2, 3]:
				var fi := skel.find_bone("J_Bip_%s_%s%d" % [side, f, n])
				if fi >= 0:
					_idx["%s_%s%d" % [side, f, n]] = fi
					_rest_global[fi] = skel.get_bone_global_rest(fi).basis.orthonormalized()
	if _idx.has("hips"):
		_hips_rest_pos = skel.get_bone_rest(_idx.hips).origin
		var hp := skel.get_bone_parent(_idx.hips)
		if hp >= 0:
			_hips_parent_inv = skel.get_bone_global_rest(hp).basis.inverse()

	# 앞 방향: 메타가 있으면 VRM 버전으로, 없으면 발가락/코 쪽 대신 VRoid 관례(0.x = -Z)로 본다
	_fwd = 1.0 if spec == 1 else -1.0
	if _fwd > 0.0:
		root_scene.rotation.y = PI
	_apply_toon(scene_root)
	_find_blink(scene_root)
	_find_correctives(scene_root)
	_setup_springs()


func _find_skeleton(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var s := _find_skeleton(c)
		if s:
			return s
	return null


func _apply_toon(n: Node) -> void:
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		for s in mi.mesh.get_surface_count():
			var src := mi.get_active_material(s)
			if src is BaseMaterial3D:
				mi.set_surface_override_material(s, _toon_from(src))
	for c in n.get_children():
		_apply_toon(c)


func _toon_from(src: BaseMaterial3D) -> Material:
	var mname := src.resource_name.to_lower()
	if "stocking" in mname or "tights" in mname:
		var sm := ShaderMaterial.new()
		sm.shader = STOCKING
		sm.set_shader_parameter("albedo", src.albedo_color)
		sm.set_shader_parameter("shade_softness", 0.08)
		sm.set_shader_parameter("rim_strength", 0.3)
		if Toon.outline_enabled:
			sm.next_pass = Toon.outline(src.albedo_color, 1.6)
		return sm
	var m := ShaderMaterial.new()
	var textured := src.albedo_texture != null
	m.shader = TOON_CHAR if textured else TOON_TEX
	m.set_shader_parameter("albedo", src.albedo_color)
	var tex := src.albedo_texture
	if tex == null:
		var img := Image.create(1, 1, false, Image.FORMAT_RGBA8)
		img.fill(Color.WHITE)
		tex = ImageTexture.create_from_image(img)
	m.set_shader_parameter("albedo_tex", tex)
	if not textured:
		m.set_shader_parameter("shade_softness", 0.08)
		m.set_shader_parameter("rim_strength", 0.25)
	var opaque := src.transparency == BaseMaterial3D.TRANSPARENCY_DISABLED
	m.set_shader_parameter("alpha_cut", 0.0 if opaque else 0.5)
	if src.cull_mode == BaseMaterial3D.CULL_DISABLED:
		m.render_priority = 0
	var thin := false
	for k: String in NO_OUTLINE:
		if k in mname:
			thin = true
	if opaque and Toon.outline_enabled and not thin:
		# 텍스처 없는 단색 재질(기본 캐릭터)은 바탕색에 맞춘 진한 선, 텍스처 재질(VRoid)은 공통 선
		if textured:
			m.next_pass = Toon.outline(OUTLINE_COLOR, 1.1)   # 텍스처 캐릭터: 가는 갈색 선
			m.next_pass.set_shader_parameter("depth_push", 0.02)   # 겹친 옷·이음매 안쪽 선이 겉으로 튀지 않게
		else:
			m.next_pass = Toon.outline(src.albedo_color, 1.6)
	return m


# ---------------------------------------------------------------- 눈 깜빡임
func _find_blink(n: Node) -> void:
	if n is MeshInstance3D and n.mesh is ArrayMesh:
		var am := n.mesh as ArrayMesh
		for i in am.get_blend_shape_count():
			var bn := String(am.get_blend_shape_name(i)).to_lower()
			if bn.ends_with("eye_close") or bn == "blink" or bn.ends_with("_blink"):
				_blink_shapes.append([n, i])
	for c in n.get_children():
		_find_blink(c)


func _update_blink(delta: float) -> void:
	if _blink_shapes.is_empty():
		return
	var w := 0.0
	if _blink_t >= 0.0:
		_blink_t += delta
		const DUR := 0.16
		w = sin(clampf(_blink_t / DUR, 0.0, 1.0) * PI)
		if _blink_t >= DUR:
			_blink_t = -1.0
			_blink_in = randf_range(1.8, 5.0)
	else:
		_blink_in -= delta
		if _blink_in <= 0.0:
			_blink_t = 0.0
	for e in _blink_shapes:
		(e[0] as MeshInstance3D).set_blend_shape_value(e[1], w)


# ---------------------------------------------------------------- 흔들림 (스프링 본)
## J_Sec_* 사슬마다 하나씩: 부모가 J_Sec 가 아닌 뼈가 뿌리, 첫 자식을 따라 내려간 끝이 끝 뼈
func _setup_springs() -> void:
	var roots: Array[int] = []
	for i in skel.get_bone_count():
		var n := skel.get_bone_name(i)
		var p := skel.get_bone_parent(i)
		if n.begins_with("J_Sec_") and (p < 0 or not skel.get_bone_name(p).begins_with("J_Sec_")):
			roots.append(i)
	if roots.is_empty():
		return
	springs = SpringBoneSimulator3D.new()
	springs.name = "Springs"
	skel.add_child(springs)
	# 충돌 구: 허벅지(치마), 머리·가슴(머리카락)
	var cols := []
	for side in ["left", "right"]:
		if _idx.has(side + "UpperLeg") and _idx.has(side + "LowerLeg"):
			for t in [0.12, 0.42, 0.72]:
				cols.append(_add_sphere(_idx[side + "UpperLeg"], _idx[side + "LowerLeg"], t, 0.078 - t * 0.03))
	if _idx.has("head"):
		cols.append(_add_sphere(_idx.head, -1, 0.0, 0.10, Vector3(0, 0.09, 0)))
	if _idx.has("upperChest"):
		cols.append(_add_sphere(_idx.upperChest, -1, 0.0, 0.11, Vector3.ZERO))

	springs.setting_count = roots.size()
	for k in roots.size():
		var r: int = roots[k]
		var e := r
		while true:
			var ch := skel.get_bone_children(e)
			if ch.is_empty():
				break
			e = ch[0]
		var skirt := "skirt" in skel.get_bone_name(r).to_lower()
		springs.set_root_bone(k, r)
		springs.set_end_bone(k, e)
		springs.set_extend_end_bone(k, true)
		springs.set_end_bone_length(k, 0.03)
		springs.set_stiffness(k, 1.6 if skirt else 0.9)
		springs.set_drag(k, 0.45 if skirt else 0.35)
		springs.set_gravity(k, 0.4 if skirt else 0.25)
		springs.set_radius(k, 0.02 if skirt else 0.012)
		springs.set_enable_all_child_collisions(k, true)


## 뼈 a 에서 b 쪽으로 t 만큼 간 곳(또는 a 의 offset 위치)에 충돌 구
func _add_sphere(a: int, b: int, t: float, radius: float, offset := Vector3.ZERO) -> Node:
	var c := SpringBoneCollisionSphere3D.new()
	springs.add_child(c)
	c.bone = a
	c.radius = radius
	var ga := skel.get_bone_global_rest(a)
	var at := ga.origin + offset
	if b >= 0:
		at = ga.origin.lerp(skel.get_bone_global_rest(b).origin, t)
	c.position_offset = ga.affine_inverse() * at
	return c


# ---------------------------------------------------------------- 뼈 움직임
## 스켈레톤 공간에서의 회전 rm 을 뼈 휴식 자세에 얹는다 (부모가 휴식 자세일 때 정확, 사슬에선 근사)
func _rot(key: String, rm: Basis) -> void:
	if not _idx.has(key):
		return
	if _gait_w > 0.001 and static_pose == "" and _gait_q.has(key):
		rm = Basis(rm.get_rotation_quaternion().slerp(_gait_q[key], _gait_w))
		if key == "spine":   # 가속하면 앞으로, 돌면 안쪽으로 기울기 (모션캡처 위에 얹음)
			var f := -_fwd
			rm = Basis(Vector3.RIGHT, -_accel_lean * f * _gait_w) * Basis(Vector3.BACK, _turn_lean * f * _gait_w) * rm
	if static_pose == "" and _ov_q.has(key):
		rm = Basis(rm.get_rotation_quaternion().slerp(_ov_q[key], _ov_w[key]))
	var i: int = _idx[key]
	var g: Basis = _rest_global[i]
	var rest := skel.get_bone_rest(i).basis
	skel.set_bone_pose_rotation(i, (rest * (g.inverse() * rm * g)).get_rotation_quaternion())


func _ease(key: String, target: float, rate: float, delta: float) -> float:
	var v: float = _pose.get(key, target)
	v = lerpf(v, target, 1.0 - exp(-rate * delta))
	_pose[key] = v
	return v


## 팔을 T자세에서 몸 옆으로 내리는 회전 (위팔 → 아래팔 방향을 아래쪽으로)
func _arm_down(upper: String, lower: String, side: float, inward := 0.0) -> Basis:
	if not (_idx.has(upper) and _idx.has(lower)):
		return Basis.IDENTITY
	var a := skel.get_bone_global_rest(_idx[upper]).origin
	var b := skel.get_bone_global_rest(_idx[lower]).origin
	var dir := (b - a).normalized()
	var out := signf(dir.x) if absf(dir.x) > 0.01 else side
	var want := Vector3((0.16 - inward) * out, -1.0, 0.0).normalized()
	return Basis(Quaternion(dir, want))


## 모션캡처 표 읽기 (한 번만, 모든 캐릭터가 같이 씀)
static func _gait_clip(name_: String) -> Dictionary:
	if _gait_cache.has(name_):
		return _gait_cache[name_]
	var d: Dictionary = GaitData.CLIPS.get(name_, {})
	if d.is_empty():
		return {}
	var n: int = d.frames
	var q := {}
	for k: String in d.bones:
		var a: Array = d.bones[k]
		var arr: Array[Quaternion] = []
		for i in n:
			arr.append(Quaternion(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]).normalized())
		q[k] = arr
	var h: Array = d.hips
	var hips: Array[Vector3] = []
	for i in n:
		hips.append(Vector3(h[i * 3], h[i * 3 + 1], h[i * 3 + 2]))
	var c := {"n": n, "period": float(d.period), "speed": float(d.speed), "q": q, "hips": hips}
	_gait_cache[name_] = c
	return c


## 한 주기 표에서 위상 ph(0~1) 의 자세. 프레임 사이는 구면 보간
func _gait_sample(c: Dictionary, ph: float) -> Array:
	var n: int = c.n
	var x := ph * n
	var i0: int = int(floor(x)) % n
	var i1 := (i0 + 1) % n
	var u: float = x - floor(x)
	var out := {}
	for k: String in c.q:
		var a: Array = c.q[k]
		out[k] = (a[i0] as Quaternion).slerp(a[i1], u)
	var hp: Vector3 = (c.hips[i0] as Vector3).lerp(c.hips[i1], u)
	return [out, hp]


## 걸음 위상을 실제 속도·보폭에 맞춰 진행하고 이번 프레임 모션캡처 자세(_gait_q, _gait_hips)를 정함. 섞는 비율을 돌려줌
func _update_gait(move01: float, run01: float, on_floor: bool, delta: float) -> float:
	var cw := _gait_clip(gait_walk)
	var cr := _gait_clip(gait_run)
	if cw.is_empty() or cr.is_empty():
		_gait_w = 0.0
		return 0.0
	# 회피·점프 준비·착지 같은 몸 전체 클립이 돌면 모션캡처는 비켜 줌
	var block := false
	for c in _clips:
		if c.name.begins_with("dodge_") or c.name in ["jump_squat", "land"]:
			block = true
	if not _moves.is_empty():
		block = true
	var target := smoothstep(0.04, 0.45, move01) if on_floor and not block else 0.0
	_gait_w = lerpf(_gait_w, target, 1.0 - exp(-(10.0 if target > _gait_w else 7.0) * delta))
	if _gait_w < 0.001:
		_gait_phase = 0.0
		return 0.0
	# 한 주기에 나아가는 거리(보폭 2걸음) = 원본 속도 × 주기. 실제 속도로 나눠 위상 진행 → 발이 미끄러지지 않음
	var v := move_speed if move_speed >= 0.0 else move01 * walk_speed_ref + run01 * (run_speed_ref - walk_speed_ref)
	var stride := lerpf(float(cw.speed) * float(cw.period), float(cr.speed) * float(cr.period), run01)
	var rate := maxf(v / maxf(stride, 0.1), 0.45 / float(cw.period) * move01)
	_gait_phase = fmod(_gait_phase + rate * delta, 1.0)
	var a := _gait_sample(cw, _gait_phase)
	var b := _gait_sample(cr, _gait_phase)
	_gait_q.clear()
	for k: String in a[0]:
		_gait_q[k] = (a[0][k] as Quaternion).slerp(b[0].get(k, a[0][k]), run01)
	# 골반 위치: 원본(키 1.62m 같은 메시)과 같은 비율. 앞뒤 흔들림은 빼고 위아래·좌우만
	var hp: Vector3 = (a[1] as Vector3).lerp(b[1], run01)
	_gait_hips = Vector3(hp.x, hp.y, 0.0)
	return _gait_w


## 한 번짜리 모션캡처 표 읽기
static func _move_clip(name_: String) -> Dictionary:
	if _move_cache.has(name_):
		return _move_cache[name_]
	var d: Dictionary = MoveData.CLIPS.get(name_, {})
	if d.is_empty():
		return {}
	var n: int = d.frames
	var q := {}
	for k: String in d.bones:
		var a: Array = d.bones[k]
		var arr: Array[Quaternion] = []
		for i in n:
			arr.append(Quaternion(a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3]).normalized())
		q[k] = arr
	var h: Array = d.hips
	var hips: Array[Vector3] = []
	for i in n:
		hips.append(Vector3(h[i * 3], h[i * 3 + 1], h[i * 3 + 2]))
	var tr: Array = d.travel
	var c := {"n": n, "len": float(d.len), "q": q, "hips": hips, "travel": Vector2(tr[0], tr[1]), "turn": float(d.turn),
		"turn_from": float(d.get("turn_from", 0.0))}
	_move_cache[name_] = c
	return c


## 동작 정보: {len 길이(초), travel 끝까지 나아가는 거리(스켈레톤 x 오른쪽, z 뒤), turn 끝까지 도는 각도}
func move_info(name_: String) -> Dictionary:
	return _move_clip(name_)


## 모션캡처 동작 재생 (킥 등). speed 배속. 하던 동작은 빠르게 사라짐. 실제 길이(초)를 돌려줌
## time_map = [[게임 시각, 모션 비율], ...]: 구간마다 모션 빠르기를 바꿔 선딜·판정·후딜 시간에 맞춤 (전투 프레임 데이터)
## hips=false 면 골반 위치는 안 덮음 (공중 동작: 클립 안의 점프 높이를 쓰지 않음)
func play_move(name_: String, speed := 1.0, time_map: Array = [], hips := true, kick := "") -> float:
	var c := _move_clip(name_)
	if c.is_empty():
		return 0.0
	for m in _moves:
		if not m.has("out"):
			m.out = 0.0
			m.cut = true
	var move := {"name": name_, "t": 0.0, "speed": speed, "map": time_map, "hips": hips, "kick": kick}
	# 연타할 때 직전 자세에서 직접 보간한다. 이전 클립이 사라지는 프레임에 대기 자세로 튀지 않게 한다.
	if kick != "" and not _moves.is_empty() and _moves.back().kick != "" and _ov_all > 0.99:
		move.from_pose = _ov_q.duplicate()
		move.from_height = _ov_hips.y
		_moves.clear()
	_moves.append(move)
	_clips = _clips.filter(func(x): return x.name not in ["glasses", "hair"])
	if not time_map.is_empty():
		return float(time_map[-1][0])
	return float(c.len) / speed


## 재생 중인 동작을 빠르게 지움 (캔슬·피격).
## 끊긴 동작의 골반 앞뒤·좌우 위치(모션 안에서 몸이 옮겨 간 만큼)는 바로 버리고, 그 양을 월드 이동량으로 돌려줌
## → 부르는 쪽이 몸(CharacterBody)을 그만큼 옮기면 화면에선 이어져 보임 (예전엔 0.07초 만에 제자리로 튀어 순간이동처럼 보였음)
func stop_moves() -> Vector3:
	var off := Vector3.ZERO
	if skel != null and _ov_hips_w > 0.0 and not _moves.is_empty():
		off = skel.global_basis * Vector3(_ov_hips.x, 0.0, _ov_hips.z)
		off.y = 0.0
	for m in _moves:
		if not m.has("out"):
			m.out = 0.0
			m.cut = true
	return off


func guard_jump() -> void:
	guarding = false
	_guard_w = minf(_guard_w, 0.6)   # 숙인 가드 자세에서 공중 자세로 빠르게 넘어감


## 시각 t 의 자세: [뼈별 회전, 골반 위치(앞뒤 이동·회전은 끝까지 시간 비례로 뺌)]
func _move_sample(c: Dictionary, t: float, looped := false) -> Array:
	var n: int = c.n
	var L: float = c.len
	var u := t / maxf(L, 0.001)
	if looped:
		u = pingpong(u, 1.0)
	u = clampf(u, 0.0, 1.0)
	var x := u * (n - 1)
	var i0 := mini(int(floor(x)), n - 1)
	var i1 := mini(i0 + 1, n - 1)
	var f: float = x - floor(x)
	var out := {}
	for k: String in c.q:
		var a: Array = c.q[k]
		out[k] = (a[i0] as Quaternion).slerp(a[i1], f)
	var hp: Vector3 = (c.hips[i0] as Vector3).lerp(c.hips[i1], f)
	if not looped:
		var tr: Vector2 = c.travel
		hp -= Vector3(tr.x, 0.0, tr.y) * u
		var turn: float = c.turn
		if absf(turn) > 0.001 and out.has("hips"):
			var tf: float = c.turn_from
			var k := u if tf <= 0.0 else smoothstep(tf, 1.0, u)
			out["hips"] = Quaternion(Vector3.UP, -turn * k) * out["hips"]
			hp = Quaternion(Vector3.UP, -turn * k) * hp
	return [out, hp]


static func _map_time(map: Array, t: float) -> float:
	if t <= float(map[0][0]):
		return float(map[0][1])
	for i in range(1, map.size()):
		var t1 := float(map[i][0])
		if t <= t1:
			var t0 := float(map[i - 1][0])
			var k := (t - t0) / maxf(t1 - t0, 0.0001)
			return lerpf(float(map[i - 1][1]), float(map[i][1]), k)
	return float(map[-1][1])


func _ov_put(q: Dictionary, hp: Vector3, w: float, keys) -> void:
	if w <= 0.001:
		return
	for k: String in q:
		if keys != null and k not in keys:
			continue
		var prev: Quaternion = _ov_q.get(k, q[k])
		var pw: float = _ov_w.get(k, 0.0)
		_ov_q[k] = prev.slerp(q[k], w) if pw > 0.0 else q[k]
		_ov_w[k] = pw + (1.0 - pw) * w
	if keys == null:
		# 덮는 골반 위치는 비율을 곱해 쌓음 (= 앞의 값과 w 로 섞기). 예전엔 처음 덮을 때 비율 없이 통째로 넣어서
		# 가드·킥이 사라지는 동안 비율이 0 에 가까워도 골반만 0.1m 내려가 발이 땅에 파묻혔음
		_ov_hips = _ov_hips.lerp(hp, w)
		_ov_hips_w = _ov_hips_w + (1.0 - _ov_hips_w) * w
		_ov_all = _ov_all + (1.0 - _ov_all) * w


# 평타 전용 보정. 공유하는 원본 클립과 반격기에는 적용하지 않는다.
var _plant_weight := 0.0
var _hop := 0.0


func _kick_pose(kick: String, q: Dictionary, u: float, weight: float) -> Dictionary:
	_plant_weight = maxf(_plant_weight, weight)
	if kick == "kick_1" or kick == "kick_2":
		return q
	# 돌려차기의 정점이 캐릭터 정면을 지나도록 골반을 틀고 3타는 허벅지를 더 든다.
	var arc := smoothstep(0.21, 0.35, u) * (1.0 - smoothstep(0.46, 0.72, u))
	var hips: Quaternion = Quaternion(Vector3.UP, 0.18 * arc) * q.hips
	q.hips = hips
	# 점프 때는 상승분을 감안해 발등이 좀 더 수평으로 뻗는다.
	var lift := Quaternion(Vector3.RIGHT, (0.24 if kick == "kick_3" else -0.21) * arc)
	q.rightUpperLeg = hips.inverse() * lift * hips * q.rightUpperLeg
	if kick == "kick_3":
		return q
	# 4타는 좌우 본과 회전을 함께 반사하고 발을 뗀 구간만 낮은 포물선으로 띄운다.
	var t := clampf((u - 0.26) / 0.26, 0.0, 1.0)
	_hop = 0.14 * 4.0 * t * (1.0 - t) * weight
	var mirrored := {}
	for key: String in q:
		var dest := key
		if key.begins_with("left"):
			dest = "right" + key.substr(4)
		elif key.begins_with("right"):
			dest = "left" + key.substr(5)
		var rot: Quaternion = q[key]
		mirrored[dest] = Quaternion(rot.x, -rot.y, -rot.z, rot.w)
	return mirrored


## 이번 프레임 덮을 자세(_ov_*)를 정함: 가드(반복) → 그 위에 킥
func _update_moves(moving: bool, delta: float) -> void:
	_plant_weight = 0.0
	_hop = 0.0
	_ov_q.clear()
	_ov_w.clear()
	_ov_hips = Vector3.ZERO
	_ov_hips_w = 0.0
	_ov_all = 0.0
	# 가드: 움직이면 윗몸만 (다리는 걸음)
	_guard_w = lerpf(_guard_w, 1.0 if guarding else 0.0, 1.0 - exp(-(8.0 if guarding else 9.0) * delta))   # 천천히 숙임 → 따닥 점프는 자세가 다 잡히기 전에
	var cg := _move_clip("guard")
	if _guard_w > 0.001 and not cg.is_empty():
		_guard_t += delta
		# 가드 모션 앞부분(막는 자세)만 짧게 왕복. 뒷부분엔 고개를 뒤로 젖히는 동작이 있어 안 씀(12-16 사용자)
		var g := _move_sample(cg, pingpong(_guard_t, GUARD_LOOP))
		g[1] = Vector3(0.0, g[1].y, 0.0)     # 가드는 제자리: 골반 앞뒤·좌우 흔들림은 버림
		g[0].erase("head")
		g[0].erase("neck")
		_ov_put(g[0], g[1], _guard_w * smoothstep(0.0, 1.0, 1.0 - _gait_w), null)
		_ov_put(g[0], g[1], _guard_w, UPPER)
	else:
		_guard_t = 0.0
	var keep: Array = []
	for m in _moves:
		var c := _move_clip(m.name)
		m.t += delta * float(m.get("speed", 1.0))
		var L: float = c.len
		var map: Array = m.get("map", [])
		var at: float = m.t          # 모션 안의 시각
		if not map.is_empty():
			L = float(map[-1][0])
			at = _map_time(map, m.t) * float(c.len)
		var fade_in := MOVE_FADE_IN
		if m.kick != "":
			fade_in = 0.16 if m.kick == "kick_4" else 0.10
		var w := clampf(m.t / fade_in, 0.0, 1.0) * clampf((L - m.t) / MOVE_FADE_OUT, 0.0, 1.0)
		if m.has("out"):
			m.out += delta
			w *= clampf(1.0 - m.out / MOVE_FADE_IN, 0.0, 1.0)
		if m.t >= L or (m.has("out") and m.out >= MOVE_FADE_IN):
			continue
		keep.append(m)
		var r := _move_sample(c, at)
		if m.kick != "":
			r[0] = _kick_pose(m.kick, r[0], at / float(c.len), smoothstep(0.0, 1.0, w))
			# 루트 이동은 전투 코드에서 처리한다.
			r[1] = Vector3(0.0, r[1].y, 0.0)
			if m.has("from_pose") and m.t < fade_in and not m.has("out"):
				# 지지발이 바뀔 때 두 무릎이 동시에 접히지 않도록 짧은 디딤 자세를 거친다.
				var stance := _move_clip("kick_2")
				var step := _move_sample(stance, stance.len * 0.10)
				if w < 0.5:
					_ov_put(m.from_pose, Vector3.UP * float(m.from_height), 1.0, null)
					r = [step[0], Vector3.UP * step[1].y]
					w *= 2.0
				else:
					_ov_put(step[0], Vector3.UP * step[1].y, 1.0, null)
					w = w * 2.0 - 1.0
				_plant_weight = 1.0
		if not m.get("hips", true):
			r[1] = Vector3.ZERO
		elif m.get("cut", false):
			r[1] = Vector3(0.0, r[1].y, 0.0)
		_ov_put(r[0], r[1], w * w * (3.0 - 2.0 * w), null)
	_moves = keep


## 뼈의 지금 월드 위치 (공격 판정·발 궤적용). 뼈가 없으면 null
func bone_world(key: String):
	if skel == null or not _idx.has(key):
		return null
	return skel.global_transform * skel.get_bone_global_pose(_idx[key]).origin


func is_moving_clip() -> bool:
	return not _moves.is_empty()


## 동작 클립 재생 (motion_clips.gd 의 이름). strength 는 섞는 세기(착지 충격 등)
func play_action(name_: String, strength := 1.0) -> void:
	if not _clip_def(name_):
		return
	for c in _clips:
		if c.name == name_:
			c.t = 0.0
			c.strength = strength
			return
	_clips.append({"name": name_, "t": 0.0, "strength": strength})


func stop_action(name_: String) -> void:
	for c in _clips:
		if c.name == name_ and not c.has("stopping"):
			c.stopping = true
			var clip: Dictionary = _clip_def(name_)
			c.t = maxf(c.t, float(clip.len) - float(clip.get("fade", 0.2)))


func is_playing(name_: String) -> bool:
	for c in _clips:
		if c.name == name_:
			return true
	return false


func _clip_def(name_: String) -> Dictionary:
	if extra_clips.has(name_):
		return extra_clips[name_]
	return MotionClips.CLIPS.get(name_, {})


## 회피: dir = 모델 기준 방향 (x 오른쪽, y 앞)
func dodge(dir: Vector2) -> void:
	for n in ["dodge_front", "dodge_back", "dodge_left", "dodge_right"]:
		_clips = _clips.filter(func(c): return c.name != n)
	var name_ := "dodge_front"
	if absf(dir.x) > absf(dir.y):
		name_ = "dodge_right" if dir.x > 0.0 else "dodge_left"
	elif dir.y < 0.0:
		name_ = "dodge_back"
	play_action(name_)


func jump_start() -> void:
	play_action("jump_squat")


func land(impact: float) -> void:
	play_action("land", clampf(impact, 0.25, 1.0))


## 키프레임 한 채널 값 (smoothstep 보간). 채널이 적힌 키가 없으면 null
func _sample_channel(keys: Array, ch: String, t: float):
	var prev = null
	for k in keys:
		var d: Dictionary = k[1]
		if not d.has(ch):
			continue
		if float(k[0]) >= t:
			if prev == null:
				return d[ch]
			var t0: float = prev[0]
			var u := clampf((t - t0) / maxf(float(k[0]) - t0, 0.0001), 0.0, 1.0)
			u = u * u * (3.0 - 2.0 * u)
			return lerpf(prev[1], d[ch], u)
		prev = [float(k[0]), d[ch]]
	return null if prev == null else prev[1]


## 클립들을 기본 자세 P 위에 덮는다
func _apply_clips(P: Dictionary, delta: float, moving: bool) -> void:
	var keep: Array = []
	for c in _clips:
		var clip: Dictionary = _clip_def(c.name)
		var L: float = clip.len
		var loop: bool = clip.get("loop", false)
		if moving and clip.get("cancel_on_move", true) and not c.has("stopping"):
			c.stopping = true
			c.t = maxf(c.t, L - float(clip.get("fade", 0.2)))
		c.t += delta
		if c.t >= L:
			if loop and not c.has("stopping"):
				c.t = fmod(c.t, L)
			else:
				continue
		keep.append(c)
		var fade: float = clip.get("fade", 0.2)
		var w := 1.0
		if not loop or c.has("stopping"):
			w = minf(clampf(c.t / fade, 0.0, 1.0), clampf((L - c.t) / fade, 0.0, 1.0))
		else:
			w = clampf(c.t / fade, 0.0, 1.0) if not c.has("looped") else 1.0
			if c.t + delta >= L:
				c.looped = true
		w = w * w * (3.0 - 2.0 * w) * float(c.strength)
		var chans := {}
		for k in clip["keys"]:
			for ch in k[1]:
				chans[ch] = true
		for ch in chans:
			var v = _sample_channel(clip["keys"], ch, c.t)
			if v != null:
				P[ch] = lerpf(float(P.get(ch, 0.0)), float(v), w)
	_clips = keep


## 몸 전체 동작 계산 → 뼈에 적용.
## move01 걷기 속도 비율, run01 달리기 비율, vy 세로 속도
func animate(move01: float, run01: float, on_floor: bool, vy: float, delta: float) -> void:
	if skel == null or delta <= 0.0:
		return
	_t += delta
	_update_blink(delta)
	var moving := move01 > 0.08
	var idle := 1.0 - clampf(move01 * 1.5, 0.0, 1.0)

	# --- 가속·회전에 따른 몸 기울기 (관성)
	var speed := move01 + run01 * 1.3
	var acc := (speed - _prev_speed) / delta
	_prev_speed = speed
	_accel_lean = lerpf(_accel_lean, clampf(acc * 0.05, -0.25, 0.3), 1.0 - exp(-6.0 * delta))
	var yaw := global_rotation.y
	var yaw_rate := wrapf(yaw - _prev_yaw, -PI, PI) / delta
	_prev_yaw = yaw
	_turn_lean = lerpf(_turn_lean, clampf(yaw_rate * 0.05 * speed, -0.22, 0.22), 1.0 - exp(-8.0 * delta))

	# --- 모션캡처 걷기·달리기. 섞는 만큼 아래 코드 걸음은 줄여서(대기 자세 쪽으로) 둘이 겹치지 않게 함
	var gw := _update_gait(move01, run01, on_floor, delta)
	_update_moves(moving, delta)
	var grip_run := run01
	move01 *= 1.0 - gw
	run01 *= 1.0 - gw

	# --- 걸음 주기: 실제 속도에 맞춰 진행 (발 미끄러짐 줄이기)
	var freq := lerpf(1.7, 2.4, run01) * clampf(0.55 + move01 * 0.45, 0.0, 1.0)
	if moving:
		_phase = fmod(_phase + delta * TAU * freq, TAU)
	var amp := move01 * (0.46 + run01 * 0.42)
	var s := sin(_phase)
	var c := cos(_phase)
	var s2 := sin(_phase * 2.0)
	var breath := sin(_t * 2.1)

	var P := {}
	# ---------------- 걷기·달리기
	# 다리: 앞뒤 흔들기 + 무릎은 뒤로 찰 때 굽힘 + 디딜 때 살짝 굽혀 충격 흡수
	var swing_l := maxf(0.0, sin(_phase + 1.75))
	var swing_r := maxf(0.0, sin(_phase + PI + 1.75))
	# 달리기: 앞으로 나가는 다리 무릎을 높이 들어 올림 (러닝 폼)
	P["lul_x"] = s * amp + run01 * 0.38 * swing_l
	P["rul_x"] = -s * amp + run01 * 0.38 * swing_r
	P["lll_x"] = amp * (1.25 - run01 * 0.05) * swing_l + 0.08 * move01 + 0.12 * run01
	P["rll_x"] = amp * (1.25 - run01 * 0.05) * swing_r + 0.08 * move01 + 0.12 * run01
	# 걸을 땐 모델처럼 다리를 몸 중심선 쪽으로 (힐 걸음), 달릴 땐 덜
	P["lul_z"] = -0.07 * move01 * (1.0 - run01) - 0.02 * run01
	P["rul_z"] = -0.07 * move01 * (1.0 - run01) - 0.02 * run01
	# 발목: 앞으로 내딛을 땐 발끝 들고(뒤꿈치 착지), 차고 나갈 땐 발끝 내림
	P["lft_x"] = amp * (0.35 * maxf(0.0, s) - 0.55 * maxf(0.0, -sin(_phase + 0.5))) * (1.0 - run01 * 0.3)
	P["rft_x"] = amp * (0.35 * maxf(0.0, -s) - 0.55 * maxf(0.0, sin(_phase + 0.5))) * (1.0 - run01 * 0.3)
	# 팔: 반대 다리와 함께, 달리면 팔꿈치 굽혀 힘차게
	# 걷기: 팔을 몸 옆에 붙여 앞뒤로 부드럽게(앞으로 갈 때 팔꿈치 살짝 굽힘), 달리기: 팔꿈치 90° 로 힘차게 앞뒤 펌프
	var arm_amp := amp * (1.0 + run01 * 0.35)
	P["lua_x"] = -s * arm_amp + 0.05 * idle + run01 * 0.15
	P["rua_x"] = s * arm_amp + 0.05 * idle + run01 * 0.15
	P["lua_z"] = 0.05 * run01 - 0.04 * idle - 0.03 * move01 * (1.0 - run01)
	P["rua_z"] = 0.05 * run01 - 0.04 * idle - 0.03 * move01 * (1.0 - run01)
	P["lla_x"] = 0.15 + 0.1 * move01 + run01 * (1.25 + 0.25 * maxf(0.0, -s)) + 0.35 * maxf(0.0, -s) * move01 * (1.0 - run01)
	P["rla_x"] = 0.15 + 0.1 * move01 + run01 * (1.25 + 0.25 * maxf(0.0, s)) + 0.35 * maxf(0.0, s) * move01 * (1.0 - run01)
	P["lua_y"] = 0.25 * run01 + 0.1 * move01
	P["rua_y"] = 0.25 * run01 + 0.1 * move01
	P["lla_y"] = 0.25 * idle
	P["rla_y"] = 0.25 * idle
	P["lgrip"] = lerpf(0.2, 0.75, grip_run)
	P["rgrip"] = lerpf(0.2, 0.75, grip_run)
	# 몸통: 앞으로 기울기 + 가속 관성 + 좌우 골반 흔들림·비틀림
	var sway := s * 0.09 * move01 * (1.0 - run01 * 0.7)   # 걸을 땐 골반을 좌우로 우아하게
	var twist := s * (0.1 + run01 * 0.04) * amp
	P["hips_z"] = -sway + _turn_lean * 0.4
	P["hips_y"] = -twist * 0.6
	P["hips_x"] = 0.04 * run01
	P["spine_x"] = 0.04 * move01 + 0.14 * run01 + _accel_lean
	P["spine_y"] = twist
	P["spine_z"] = sway * 0.6 + _turn_lean
	P["chest_x"] = 0.02 * run01 + breath * 0.012 * idle
	P["chest_y"] = twist * 0.4
	P["head_x"] = -(0.04 * move01 + 0.13 * run01 + _accel_lean) * 0.75 + 0.03 * idle
	P["head_y"] = -twist * 0.85
	P["head_z"] = -_turn_lean * 0.6
	# 위아래 출렁임: 한 걸음에 두 번, 달리면 크게(공중에 뜨는 순간)
	P["hips_h"] = (0.5 - 0.5 * cos(_phase * 2.0)) * (0.035 * run01 + 0.008 * move01 * (1.0 - run01)) + breath * 0.002 * idle
	P["lsh"] = 0.0
	P["rsh"] = 0.0

	# ---------------- 대기: 숨쉬기, 체중 옮기기(짝다리), 가끔 버릇 동작
	if idle > 0.0:
		_idle_time += delta
		_weight_in -= delta
		if _weight_in <= 0.0:
			_weight_target = -_weight_target if randf() < 0.75 else 0.0
			_weight_in = randf_range(4.0, 8.0)
		_weight = lerpf(_weight, _weight_target, 1.0 - exp(-1.6 * delta))
		var wl := maxf(0.0, _weight)     # 왼발에 체중 → 오른 무릎 풀림
		var wr := maxf(0.0, -_weight)
		P["hips_z"] += (-0.05 * wl + 0.05 * wr) * idle
		P["hips_y"] += (0.03 * wl - 0.03 * wr) * idle
		P["spine_z"] += (0.06 * wl - 0.06 * wr) * idle
		P["head_z"] += (-0.03 * wl + 0.03 * wr + sin(_t * 0.6) * 0.025) * idle
		P["head_y"] += sin(_t * 0.37) * 0.06 * idle
		P["rll_x"] += 0.2 * wl * idle
		P["rul_x"] += 0.08 * wl * idle
		P["rft_x"] += -0.1 * wl * idle
		P["lll_x"] += 0.2 * wr * idle
		P["lul_x"] += 0.08 * wr * idle
		P["lft_x"] += -0.1 * wr * idle
		P["hips_h"] += -0.008 * absf(_weight) * idle
		P["lsh"] += breath * 0.015 * idle
		P["rsh"] += breath * 0.015 * idle
		_fidget_in -= delta
		if _fidget_in <= 0.0 and idle > 0.95 and on_floor and _clips.is_empty() and not talking:
			play_action("glasses" if randf() < 0.5 else "hair")
			_fidget_in = randf_range(9.0, 16.0)
	else:
		_idle_time = 0.0
		_fidget_in = maxf(_fidget_in, 4.0)

	# ---------------- 공중: 오를 땐 한쪽 무릎 당기고 팔 벌림, 떨어질 땐 다리 뻗어 착지 준비
	if not on_floor:
		_air_t += delta
		var up := clampf(vy / 5.0, -1.0, 1.0)
		var rise := maxf(0.0, up)
		var fall := maxf(0.0, -up)
		P["lul_x"] = 0.75 * rise + 0.35 * fall + 0.15
		P["lll_x"] = 1.3 * rise + 0.35 * fall + 0.2
		P["rul_x"] = -0.25 * rise + 0.1 * fall
		P["rll_x"] = 0.55 * rise + 0.25 * fall + 0.1
		P["lft_x"] = -0.3 * rise
		P["rft_x"] = -0.5 * rise - 0.2 * fall
		P["lua_z"] = 0.22 + 0.25 * fall
		P["rua_z"] = 0.22 + 0.25 * fall
		P["lua_x"] = -0.35 * rise + 0.25 * fall
		P["rua_x"] = 0.5 * rise + 0.2 * fall
		P["lla_x"] = 0.6
		P["rla_x"] = 0.9 * rise + 0.4
		P["spine_x"] = -0.12 * rise + 0.12 * fall
		P["head_x"] = -0.1 * rise + 0.05 * fall
		P["hips_h"] = 0.0
		P["hips_z"] = 0.0
		P["spine_z"] = 0.0
	else:
		_air_t = 0.0

	# ---------------- 클립(대기 버릇·대화·감정·회피·점프 준비·착지)
	if talking and not is_playing("talk"):
		play_action("talk")
	elif not talking and is_playing("talk"):
		stop_action("talk")
	_apply_clips(P, delta, moving or not on_floor)
	if grip_override >= 0.0:
		P["lgrip"] = grip_override
		P["rgrip"] = grip_override
	var fist := maxf(_ov_all, _guard_w)   # 킥·가드 중엔 주먹
	if fist > 0.0:
		P["lgrip"] = lerpf(float(P.get("lgrip", 0.0)), 0.9, fist)
		P["rgrip"] = lerpf(float(P.get("rgrip", 0.0)), 0.9, fist)

	# ---------------- 부드럽게 따라가기 (채널마다 감쇠)
	var rate := 22.0 if on_floor else 12.0
	for k in P:
		P[k] = _ease(k, P[k], rate, delta)
	# 바닥에 있으면 무릎·허벅지 굽힌 만큼 골반을 내려 발이 땅에 붙게 (더 펴진 다리 = 디딘 다리 기준)
	var drop := 0.0
	if on_floor or _air_t < 0.05:
		var dl := _leg_drop(float(P.get("lul_x", 0.0)), float(P.get("lll_x", 0.0)))
		var dr := _leg_drop(float(P.get("rul_x", 0.0)), float(P.get("rll_x", 0.0)))
		drop = minf(dl, dr)
	P["hips_h"] = float(P.get("hips_h", 0.0)) - drop
	_apply_pose(P)
	for k in ["chest", "leftToes", "rightToes"]:     # 코드 자세엔 없는 뼈: 모션캡처만 (안 섞으면 휴식 자세)
		_rot(k, Basis.IDENTITY)
	if static_pose != "":
		_apply_static_pose()
	else:
		_keep_feet_on_ground(on_floor)
	_update_correctives()


## 바닥에 서 있을 때 발끝·발목이 땅보다 내려가면 그만큼 골반을 올림 (올리기만 함).
## 가드·킥 모션을 섞는 중간에는 골반은 비율대로 내려가는데 무릎 굽힘은 덜 따라와 발이 몇 cm 땅에 묻힘 → 매 프레임 바로잡음
var _feet_rest := {}    # 뼈 이름 → 쉬는 자세 높이 (모델 기준)


func _keep_feet_on_ground(on_floor: bool) -> void:
	if not on_floor or skel == null or not _idx.has("hips"):
		return
	if _feet_rest.is_empty():
		for k in ["leftToes", "rightToes", "leftFoot", "rightFoot"]:
			if _idx.has(k):
				_feet_rest[k] = (skel.transform * skel.get_bone_global_rest(_idx[k]).origin).y
	var low := INF
	for k in _feet_rest:
		var y: float = (skel.transform * skel.get_bone_global_pose(_idx[k]).origin).y - float(_feet_rest[k])
		low = minf(low, y)
	if not is_finite(low):
		return
	var correction := _hop - minf(low, low * _plant_weight)
	if absf(correction) > 0.002:
		var up := skel.transform.basis.inverse() * (Vector3.UP * correction)
		skel.set_bone_pose_position(_idx.hips, skel.get_bone_pose_position(_idx.hips) + _hips_parent_inv * up)


## 보정 셰이프키 (사용자 모델의 L_KneeFlex·L_HipFlex·L_ChestLift·L_ChestOverhead 등).
## glTF 에는 Blender 드라이버가 안 들어오므로 뼈 각도로 직접 값을 정한다: 무릎·고관절을 굽히거나 팔을 들 때 살이 접히는 모양을 바로잡음
var _corr: Array = []   # [MeshInstance3D, {셰이프 이름: 번호}]


func _find_correctives(n: Node) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).mesh:
		var mi := n as MeshInstance3D
		var d := {}
		for nm in ["L_KneeFlex", "R_KneeFlex", "L_HipFlex", "R_HipFlex", "L_ChestLift", "R_ChestLift", "L_ChestOverhead", "R_ChestOverhead"]:
			var i := mi.find_blend_shape_by_name(nm)
			if i >= 0:
				d[nm] = i
		if not d.is_empty():
			_corr.append([mi, d])
	for c in n.get_children():
		_find_correctives(c)


func _gdir(a: String, b: String, rest: bool) -> Vector3:
	if not (_idx.has(a) and _idx.has(b)):
		return Vector3.DOWN
	if rest:
		return (skel.get_bone_global_rest(_idx[b]).origin - skel.get_bone_global_rest(_idx[a]).origin).normalized()
	return (skel.get_bone_global_pose(_idx[b]).origin - skel.get_bone_global_pose(_idx[a]).origin).normalized()


func _update_correctives() -> void:
	if _corr.is_empty():
		return
	var fwd := Vector3(0.0, 0.0, _fwd)
	var v := {}
	for s in ["L", "R"]:
		var full := "left" if s == "L" else "right"
		var th := _gdir(full + "UpperLeg", full + "LowerLeg", false)
		var cf := _gdir(full + "LowerLeg", full + "Foot", false)
		var th0 := _gdir(full + "UpperLeg", full + "LowerLeg", true)
		var cf0 := _gdir(full + "LowerLeg", full + "Foot", true)
		var knee := maxf(0.0, th.angle_to(cf) - th0.angle_to(cf0))
		v[s + "_KneeFlex"] = clampf(knee / 2.0, 0.0, 1.0)              # 약 115° 에서 최대
		var hip := th0.angle_to(th) * signf(th.dot(fwd) - th0.dot(fwd) + 1e-4)
		v[s + "_HipFlex"] = clampf(hip / 1.57, 0.0, 1.0)               # 앞으로 90° 에서 최대
		var ua := _gdir(full + "UpperArm", full + "LowerArm", false)
		var ua0 := _gdir(full + "UpperArm", full + "LowerArm", true)
		var a0 := ua0.angle_to(Vector3.DOWN)
		var a := ua.angle_to(Vector3.DOWN)
		v[s + "_ChestLift"] = clampf((a - a0) / maxf(PI * 0.5 - a0, 0.2), 0.0, 1.0)   # 수평까지
		v[s + "_ChestOverhead"] = clampf((a - PI * 0.5) / (PI * 0.5), 0.0, 1.0)       # 수평 위로
	for e in _corr:
		var mi: MeshInstance3D = e[0]
		if not mi.visible:
			continue
		for nm: String in e[1]:
			mi.set_blend_shape_value(e[1][nm], v.get(nm, 0.0))


## 고정 자세 (확인용 T포즈·A포즈): 모든 뼈를 휴식 자세로 되돌린 뒤 위팔만 수평(T) 또는 45° 아래(A)로
func _apply_static_pose() -> void:
	for key in _idx:
		skel.set_bone_pose_rotation(_idx[key], skel.get_bone_rest(_idx[key]).basis.get_rotation_quaternion())
	if _idx.has("hips"):
		skel.set_bone_pose_position(_idx.hips, _hips_rest_pos)
	for full in ["left", "right"]:
		var ua: String = full + "UpperArm"
		var la: String = full + "LowerArm"
		if not (_idx.has(ua) and _idx.has(la)):
			continue
		var d := (skel.get_bone_global_rest(_idx[la]).origin - skel.get_bone_global_rest(_idx[ua]).origin).normalized()
		var lat := Vector3(d.x, 0.0, d.z).normalized()
		var want := lat if static_pose == "T" else (lat + Vector3.DOWN).normalized()
		_rot(ua, Basis(Quaternion(d, want)))


## 다리를 굽혔을 때 엉덩이~발 높이가 줄어드는 양 (허벅지 0.33m, 종아리 0.41m 근사)
func _leg_drop(ul: float, ll: float) -> float:
	return 0.33 * (1.0 - cos(ul)) + 0.41 * (1.0 - cos(ul - ll))


func _apply_pose(P: Dictionary) -> void:
	var f := -_fwd
	var g := func(k: String) -> float: return float(P.get(k, 0.0))
	if _idx.has("hips"):
		_rot("hips", Basis(Vector3.UP, g.call("hips_y")) * Basis(Vector3.BACK, g.call("hips_z") * f) * Basis(Vector3.RIGHT, -g.call("hips_x") * f))
		var hp: Vector3 = (Vector3.UP * g.call("hips_h") + _gait_hips * _gait_w) * (1.0 - _ov_hips_w) + _ov_hips
		skel.set_bone_pose_position(_idx.hips, _hips_rest_pos + _hips_parent_inv * hp)
	_rot("spine", Basis(Vector3.RIGHT, -g.call("spine_x") * f) * Basis(Vector3.UP, g.call("spine_y")) * Basis(Vector3.BACK, g.call("spine_z") * f))
	_rot("upperChest", Basis(Vector3.RIGHT, -g.call("chest_x") * f) * Basis(Vector3.UP, g.call("chest_y")) * Basis(Vector3.BACK, g.call("chest_z") * f))
	_rot("neck", Basis(Vector3.RIGHT, -g.call("neck_x") * f))
	_rot("head", Basis(Vector3.UP, g.call("head_y")) * Basis(Vector3.RIGHT, -g.call("head_x") * f) * Basis(Vector3.BACK, g.call("head_z") * f))
	for side in ["l", "r"]:
		var m := 1.0 if side == "l" else -1.0
		var full := "left" if side == "l" else "right"
		var down := _arm_down(full + "UpperArm", full + "LowerArm", 1.0, 0.0)
		_rot(full + "Shoulder", Basis(Vector3.BACK, -g.call(side + "sh") * m * f))
		_rot(full + "UpperArm", Basis(Vector3.RIGHT, g.call(side + "ua_x") * f) * Basis(Vector3.BACK, -g.call(side + "ua_z") * m * f)
				* down * Basis(Vector3.UP, -g.call(side + "ua_y") * m))
		_rot(full + "LowerArm", Basis(Vector3.RIGHT, g.call(side + "la_x") * f) * Basis(Vector3.BACK, -g.call(side + "la_z") * m * f)
				* Basis(Vector3.UP, g.call(side + "la_y") * m))
		_rot(full + "Hand", Basis(Vector3.BACK, g.call(side + "hd_x") * m * f) * Basis(Vector3.RIGHT, g.call(side + "hd_z") * f))
		_rot(full + "UpperLeg", Basis(Vector3.RIGHT, g.call(side + "ul_x") * f) * Basis(Vector3.BACK, -(g.call(side + "ul_z") + leg_spread) * m * f))
		_rot(full + "LowerLeg", Basis(Vector3.RIGHT, -g.call(side + "ll_x") * f))
		_rot(full + "Foot", Basis(Vector3.RIGHT, g.call(side + "ft_x") * f))
		_curl_side(side.to_upper(), clampf(g.call(side + "grip"), 0.0, 1.0), f)


func _curl_side(side: String, grip: float, f: float) -> void:
	var sgn := 1.0 if side == "L" else -1.0
	for fname in FINGERS:
		var angs: Array = CURL[fname]
		for n in [1, 2, 3]:
			var key := "%s_%s%d" % [side, fname, n]
			if not _idx.has(key):
				continue
			var a: float = angs[n - 1] * grip
			if fname == "Thumb":
				_rot(key, Basis(Vector3.RIGHT, -a * f) * Basis(Vector3.BACK, a * 0.6 * sgn * f))
			else:
				_rot(key, Basis(Vector3.BACK, a * sgn * f))
