export type Language = 'ko' | 'en';

export interface Translations {
  brandTag: string;
  // Toolbar
  rotate: string;
  move: string;
  local: string;
  world: string;
  com: string;
  balance: string;
  arcGuide: string;
  importGlb: string;
  sampleModel: string;
  clipSelector: string;
  noClips: string;
  mannequin: string;
  exportGlb: string;
  exportingGlb: string;
  exportJson: string;
  mcpBtn: string;
  updateBtn: string;
  presetTPose: string;
  presetIdle: string;
  presetCrouch: string;
  presetAirborne: string;

  // Outliner
  rigOutliner: string;
  jointsCount: (n: number) => string;
  noRigLoaded: string;
  sourceBuiltin: string;
  sourceGlb: string;

  // Inspector
  inspectorTitle: string;
  comAndBalance: string;
  statusBalanced: string;
  statusUnbalanced: string;
  statusAirborne: string;
  footContact: (n: number) => string;
  comX: string;
  comY: string;
  comZ: string;
  totalRigMass: string;
  gravityLabel: string;
  snapBallistic: string;
  computingPhysics: string;
  selectedJoint: string;
  reset: string;
  rootBadge: string;
  jointBadge: string;
  localRotation: string;
  localPosition: string;
  segmentMass: string;
  selectJointEmpty: string;

  // Timeline
  frameLabel: string;
  setKey: string;
  updateKey: string;
  autoKey: string;
  interpSmooth: string;
  interpEase: string;
  interpLinear: string;
  fpsLabel: (fps: number) => string;
  prevFrame: string;
  nextFrame: string;
  playPause: string;
  toggleLoop: string;
  deleteKey: string;

  // Viewport HUD
  hudSelectOrbit: string;
  hudPan: string;
  hudRotate: string;
  hudMove: string;
  hudKey: string;
  hudDropGlb: string;

  // Status Messages
  msgKeySaved: (f: number) => string;
  msgKeyDeleted: (f: number) => string;
  msgPresetApplied: (name: string) => string;
  msgBallisticApplied: (s: number, e: number) => string;
  msgBallisticNeedKeys: string;
  msgLoadingGlb: (name: string) => string;
  msgLoadedGlb: (name: string, joints: number) => string;
  msgFailedGlb: (err: string) => string;
  msgRestoredMannequin: string;
  msgExportedJson: string;
  msgExportingGlb: string;
  msgExportedGlb: (name: string, clips: number, sizeMb: string) => string;
  msgExportGlbFailed: (err: string) => string;

  // Beginner Help Tooltips
  help: {
    rotate: string;
    move: string;
    space: string;
    com: string;
    balance: string;
    arcGuide: string;
    importGlb: string;
    modelSwitch: string;
    clipSelect: string;
    exportGlb: string;
    exportJson: string;
    mcp: string;
    update: string;
    language: string;
    outliner: string;
    comAndBalance: string;
    gravity: string;
    snapBallistic: string;
    selectedJoint: string;
    segmentMass: string;
    setKey: string;
    autoKey: string;
    interpolation: string;
    fps: string;
  };
}

export const TRANSLATIONS: Record<Language, Translations> = {
  ko: {
    brandTag: '물리 보조 3D 애니메이션',
    rotate: '회전',
    move: '이동',
    local: '로컬',
    world: '월드',
    com: '무게중심',
    balance: '균형',
    arcGuide: '궤적 가이드',
    importGlb: 'GLB 불러오기',
    sampleModel: '샘플 모델',
    clipSelector: '애니메이션 클립',
    noClips: '기본 포즈 (클립 없음)',
    mannequin: '마네킹',
    exportGlb: 'GLB 내보내기',
    exportingGlb: 'GLB 생성 중...',
    exportJson: 'JSON 저장',
    mcpBtn: 'MCP',
    updateBtn: '업데이트',
    presetTPose: 'T-포즈',
    presetIdle: '대기',
    presetCrouch: '웅크리기',
    presetAirborne: '점프',

    rigOutliner: '관절 목록 (리그)',
    jointsCount: (n) => `${n}개 관절`,
    noRigLoaded: '불러온 모델이 없습니다',
    sourceBuiltin: '기본 휴머노이드 마네킹',
    sourceGlb: 'GLB/GLTF 3D 모델',

    inspectorTitle: '속성 & 물리 분석',
    comAndBalance: '무게중심 & 균형 상태',
    statusBalanced: '균형 안정',
    statusUnbalanced: '균형 이탈',
    statusAirborne: '공중 체공',
    footContact: (n) => `발 접지 ${n}개`,
    comX: '중심 X',
    comY: '중심 Y (높이)',
    comZ: '중심 Z',
    totalRigMass: '전체 모델 질량',
    gravityLabel: '중력 가속도 (m/s²)',
    snapBallistic: '물리 포물선 자동 보정',
    computingPhysics: '물리 상태 계산 중...',
    selectedJoint: '선택된 관절',
    reset: '초기화',
    rootBadge: '루트',
    jointBadge: '관절',
    localRotation: '로컬 회전 (도°)',
    localPosition: '로컬 위치 (m)',
    segmentMass: '부위 질량 (kg)',
    selectJointEmpty:
      '3D 화면에서 파란 관절 구체를 클릭하거나 왼쪽 목록에서 관절을 선택하세요.',

    frameLabel: '프레임',
    setKey: '키 저장 [K]',
    updateKey: '키 덮어쓰기 [K]',
    autoKey: '자동 키',
    interpSmooth: '부드럽게 (Smooth)',
    interpEase: '가감속 (Ease)',
    interpLinear: '직선 (Linear)',
    fpsLabel: (fps) => `${fps} FPS`,
    prevFrame: '이전 프레임',
    nextFrame: '다음 프레임',
    playPause: '재생 / 일시정지 (Space)',
    toggleLoop: '반복 재생 켜기/끄기',
    deleteKey: '현재 프레임 키프레임 삭제',

    hudSelectOrbit: '좌클릭: 관절 선택 / 회전 시점',
    hudPan: '우클릭: 화면 이동',
    hudRotate: 'E: 회전',
    hudMove: 'W: 이동',
    hudKey: 'K: 키 저장',
    hudDropGlb: 'GLB 파일 드래그 가능',

    msgKeySaved: (f) => `${f}번 프레임에 키프레임을 저장했습니다.`,
    msgKeyDeleted: (f) => `${f}번 프레임의 키프레임을 삭제했습니다.`,
    msgPresetApplied: (name) => `"${name}" 기본 포즈를 적용했습니다.`,
    msgBallisticApplied: (s, e) =>
      `${s}~${e}번 프레임에 중력 포물선 보정을 적용했습니다.`,
    msgBallisticNeedKeys: '포물선 보정을 위해 키프레임을 2개 이상 만들어 주세요.',
    msgLoadingGlb: (name) => `${name} 모델을 불러오는 중...`,
    msgLoadedGlb: (name, joints) =>
      `${name} 로드 완료 (관절 ${joints}개 인식)`,
    msgFailedGlb: (err) => `GLB 불러오기 실패: ${err}`,
    msgRestoredMannequin: '기본 휴머노이드 마네킹과 점프 데모를 복원했습니다.',
    msgExportedJson: '애니메이션 데이터를 JSON으로 저장했습니다.',
    msgExportingGlb: '애니메이션이 포함된 GLB 파일을 생성하는 중...',
    msgExportedGlb: (name, clips, sizeMb) =>
      `${name} 저장 완료 (클립 ${clips}개 내장, ${sizeMb} MB)`,
    msgExportGlbFailed: (err) => `GLB 내보내기 실패: ${err}`,

    help: {
      rotate:
        '선택한 관절을 회전시키는 모드입니다. (단축키 E) 팔·다리·몸통의 각도를 바꿀 때 사용합니다.',
      move:
        '선택한 관절(주로 골반/루트)의 위치를 이동하는 모드입니다. (단축키 W) 캐릭터가 점프하거나 걸어갈 때 사용합니다.',
      space:
        '조작 기준 축을 바꿉니다. "로컬"은 관절 자체 방향 기준, "월드"는 바닥(전역 공간) 기준입니다.',
      com:
        '캐릭터 전체 무게중심(CoM)을 노란 구슬로 표시합니다. 물리적으로 자연스러운 포즈인지 한눈에 확인할 수 있습니다.',
      balance:
        '발이 바닥에 닿은 영역(지지 다각형)과 무게중심의 바닥 투영점을 표시해 캐릭터가 넘어질지 균형을 유지할지 알려줍니다.',
      arcGuide:
        '애니메이션 동안 무게중심이 이동하는 경로(하늘색)와 실제 중력 포물선(노란 점선)을 3D 화면에 표시합니다.',
      importGlb:
        '내 컴퓨터에 있는 3D 리깅 모델(.glb / .gltf)을 불러옵니다. 화면에 파일을 직접 끌어다 놓아도 됩니다.',
      modelSwitch:
        '등록된 샘플 3D 캐릭터(오피스, 돌핀, 레깅스, 고블린, 마네킹) 중 하나를 선택해 불러옵니다.',
      clipSelect:
        '현재 캐릭터에 연결된 애니메이션 클립(태권도 킥 모션, 고블린 내장 모션 등)을 선택해 바로 재생·편집합니다.',
      exportGlb:
        '현재 3D 캐릭터와 모든 애니메이션 클립을 하나로 베이킹(Baking)한 .glb 파일(예: office_animated.glb)로 내보냅니다. Godot·Blender·Unity에서 바로 사용할 수 있습니다.',
      exportJson:
        '현재 타임라인에 만든 모든 키프레임 애니메이션 데이터를 JSON 파일로 다운로드합니다.',
      mcp:
        '로컬 MCP 서버 연결 상태를 확인하고 AI 에이전트가 이 앱의 관절·포즈·타임라인을 직접 제어할 수 있는 설정 방법을 봅니다.',
      update:
        'GitHub 최신 릴리스 버전을 확인하고 새 버전이 있을 때 현재 OS(Windows/macOS)용 설치 파일을 원클릭으로 다운로드합니다.',
      language: '화면의 모든 메뉴와 도움말 언어를 한국어 / 영어로 전환합니다.',
      outliner:
        '캐릭터를 이루는 모든 뼈대(관절) 계층 목록입니다. 클릭해서 원하는 관절을 쉽게 선택할 수 있습니다.',
      comAndBalance:
        '현재 포즈의 무게중심 좌표와 균형 상태(균형 안정 / 균형 이탈 / 공중 체공)를 실시간으로 분석해 보여줍니다.',
      gravity:
        '포물선 계산에 쓰이는 중력 크기입니다. 지구 기본값은 9.81 m/s²이며, 낮추면 달처럼 둥실거리는 점프가 됩니다.',
      snapBallistic:
        '점프·체공 구간의 캐릭터 높이와 이동 경로를 실제 중력 법칙(포물선)에 맞게 자동으로 보정해 줍니다.',
      selectedJoint:
        '현재 선택된 관절의 회전 각도와 위치를 슬라이더나 숫자로 정밀하게 조절할 수 있습니다.',
      segmentMass:
        '이 관절 부위가 차지하는 무게(kg)입니다. 질량을 바꾸면 전체 무게중심(CoM) 위치가 실시간으로 다시 계산됩니다.',
      setKey:
        '현재 프레임에 캐릭터의 포즈를 기록(키프레임 저장)합니다. (단축키 K) 두 개 이상의 키를 만들면 사이 동작이 자동 연결됩니다.',
      autoKey:
        '켜두면 관절을 움직일 때마다 현재 프레임에 포즈가 자동으로 저장되어 초보자도 편리하게 작업할 수 있습니다.',
      interpolation:
        '키프레임과 키프레임 사이를 연결하는 속도 곡선입니다. "부드럽게"가 가장 자연스러운 움직임을 만듭니다.',
      fps: '초당 재생되는 프레임 수입니다. 보통 애니메이션은 24~30 FPS, 게임용은 60 FPS를 사용합니다.',
    },
  },
  en: {
    brandTag: 'Physics-Assisted 3D',
    rotate: 'Rotate',
    move: 'Move',
    local: 'Local',
    world: 'World',
    com: 'CoM',
    balance: 'Balance',
    arcGuide: 'Arc Guide',
    importGlb: 'Import GLB',
    sampleModel: 'Sample Model',
    clipSelector: 'Animation Clip',
    noClips: 'Base Pose (No Clips)',
    mannequin: 'Mannequin',
    exportGlb: 'Export GLB',
    exportingGlb: 'Exporting...',
    exportJson: 'Export JSON',
    mcpBtn: 'MCP',
    updateBtn: 'Update',
    presetTPose: 'T-Pose',
    presetIdle: 'Idle',
    presetCrouch: 'Crouch',
    presetAirborne: 'Airborne',

    rigOutliner: 'Rig Outliner',
    jointsCount: (n) => `${n} joints`,
    noRigLoaded: 'No rig loaded',
    sourceBuiltin: 'Built-in Humanoid',
    sourceGlb: 'GLB / GLTF Model',

    inspectorTitle: 'Inspector & Physics',
    comAndBalance: 'Center of Mass & Balance',
    statusBalanced: 'BALANCED',
    statusUnbalanced: 'OFF-BALANCE',
    statusAirborne: 'AIRBORNE',
    footContact: (n) => `${n} foot contact`,
    comX: 'CoM X',
    comY: 'CoM Y',
    comZ: 'CoM Z',
    totalRigMass: 'Total Rig Mass',
    gravityLabel: 'Gravity (m/s²)',
    snapBallistic: 'Snap CoM to Ballistic Arc',
    computingPhysics: 'Computing physics...',
    selectedJoint: 'Selected Joint',
    reset: 'Reset',
    rootBadge: 'Root',
    jointBadge: 'Joint',
    localRotation: 'Local Rotation (deg)',
    localPosition: 'Local Position (m)',
    segmentMass: 'Segment Mass (kg)',
    selectJointEmpty:
      'Click any joint sphere in the 3D viewport or select one from the Outliner.',

    frameLabel: 'Frame',
    setKey: 'Set Key [K]',
    updateKey: 'Update Key [K]',
    autoKey: 'Auto-Key',
    interpSmooth: 'Smooth (Hermite)',
    interpEase: 'Ease In-Out',
    interpLinear: 'Linear',
    fpsLabel: (fps) => `${fps} FPS`,
    prevFrame: 'Previous Frame',
    nextFrame: 'Next Frame',
    playPause: 'Play / Pause (Space)',
    toggleLoop: 'Toggle Loop',
    deleteKey: 'Delete Keyframe at Current Frame',

    hudSelectOrbit: 'LMB: Select Joint / Orbit',
    hudPan: 'RMB: Pan',
    hudRotate: 'E: Rotate',
    hudMove: 'W: Move',
    hudKey: 'K: Keyframe',
    hudDropGlb: 'Drop .GLB to load rig',

    msgKeySaved: (f) => `Keyframe saved at frame ${f}`,
    msgKeyDeleted: (f) => `Keyframe deleted at frame ${f}`,
    msgPresetApplied: (name) => `Applied "${name}" pose`,
    msgBallisticApplied: (s, e) =>
      `Ballistic gravity arc applied (frames ${s}–${e})`,
    msgBallisticNeedKeys: 'Add at least 2 keyframes to compute a ballistic arc',
    msgLoadingGlb: (name) => `Loading ${name}...`,
    msgLoadedGlb: (name, joints) => `Loaded GLB: ${name} (${joints} joints)`,
    msgFailedGlb: (err) => `Failed to load GLB: ${err}`,
    msgRestoredMannequin: 'Restored built-in humanoid & jump demo',
    msgExportedJson: 'Exported animation JSON',
    msgExportingGlb: 'Baking animations into GLB...',
    msgExportedGlb: (name, clips, sizeMb) =>
      `Exported ${name} (${clips} clips baked, ${sizeMb} MB)`,
    msgExportGlbFailed: (err) => `GLB export failed: ${err}`,

    help: {
      rotate:
        'Rotate the selected joint (Shortcut: E). Use this to bend arms, legs, spine, and head.',
      move:
        'Translate the selected joint (Shortcut: W). Best used on the Hips/Pelvis root to move or jump.',
      space:
        'Switch gizmo axes between Local (relative to the bone) and World (aligned to the floor).',
      com:
        'Shows the character Center of Mass (CoM) as a gold sphere to help judge weight and realism.',
      balance:
        'Displays the ground projection ring and support polygon between planted feet to check balance.',
      arcGuide:
        'Draws the actual CoM path across the timeline (cyan) alongside the ideal gravity parabola (amber dashed).',
      importGlb:
        'Load any rigged .glb or .gltf 3D model from your computer, or drag and drop it onto the viewport.',
      modelSwitch:
        'Choose from the registered sample 3D models (Office, Dolphin, Leggings, Goblin, or Built-in Mannequin).',
      clipSelect:
        'Select an animation clip attached to this model (Taekwondo kicks, embedded Goblin clips, etc.) to play and edit.',
      exportGlb:
        'Bakes the current 3D model and all animation clips into a standalone animated .glb file (e.g. office_animated.glb) ready for Godot, Blender, or Unity.',
      exportJson:
        'Download all timeline keyframes and physics metadata as a portable JSON file.',
      mcp:
        'View local MCP server bridge status and copy the JSON config to let an AI agent control poses, keyframes, and physics.',
      update:
        'Check GitHub Releases for newer versions and download the latest Windows/macOS installer in one click.',
      language: 'Switch all UI labels and beginner tooltips between Korean and English.',
      outliner:
        'Hierarchical list of all bones in the loaded rig. Click any bone to select it.',
      comAndBalance:
        'Real-time Center of Mass coordinates and equilibrium check (Balanced, Off-Balance, or Airborne).',
      gravity:
        'Gravitational acceleration used for the ballistic arc (Earth default is 9.81 m/s²).',
      snapBallistic:
        'Automatically adjusts root keyframes along a physically accurate gravity parabola during jumps.',
      selectedJoint:
        'Fine-tune the currently selected joint rotation and position using sliders or exact numbers.',
      segmentMass:
        'Mass weight (kg) assigned to this bone segment. Adjusting it recalculates the Center of Mass.',
      setKey:
        'Record the current pose at this frame (Shortcut: K). Add 2+ keys to animate between poses.',
      autoKey:
        'When enabled, any gizmo or slider edit automatically saves a keyframe at the current frame.',
      interpolation:
        'Easing curve between keyframes. Smooth (Hermite) gives natural acceleration and deceleration.',
      fps: 'Playback frame rate in frames per second (24/30 for animation, 60 for games).',
    },
  },
};
