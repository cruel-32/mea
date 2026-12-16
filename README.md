# MEA Studio — Motion & Equilibrium Animator

[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Open Source](https://img.shields.io/badge/Open%20Source-Yes-2563eb.svg)](https://github.com/cruel-32/mea)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Web-38bdf8.svg)](https://cruel-32.github.io/mea/)

**MEA Studio**는 무게중심(CoM)·균형·중력 포물선 보정, 애니메이션 내장 GLB 베이킹, 로컬 MCP AI 제어를 지원하는 **오픈소스 물리 보조 3D 키프레임 애니메이션 스튜디오**입니다.

- **공식 랜딩페이지 & 다운로드**: https://cruel-32.github.io/mea/
- **GitHub Releases (Windows / macOS)**: https://github.com/cruel-32/mea/releases/latest
- **발차기 타격감 공식 & MCP 제작 가이드**: [docs/HIT_FEEL_MCP_GUIDE.md](./docs/HIT_FEEL_MCP_GUIDE.md)

---

## 주요 기능

- **실시간 물리 & 균형 분석**
  - 관절별 질량 가중치 기반 무게중심(CoM) 실시간 계산 및 바닥 투영선 표시
  - 발 접지 기반 지지 다각형(Support Polygon) 및 균형 상태(`균형 안정` / `균형 이탈` / `공중 체공`) 판정
  - 체공 구간 중력 포물선(기본 `9.81 m/s²`) 가이드 및 **물리 포물선 자동 보정(Snap CoM to Ballistic Arc)**
- **GLB/GLTF 리깅 & 애니메이션 내장 GLB 베이킹**
  - `.glb`/`.gltf` 캐릭터 드래그 앤 드롭 로드 및 내장 애니메이션 자동 추출
  - 편집한 모든 클립을 단일 파일로 베이킹해 Godot·Blender·Unity 호환 `*_animated.glb`로 내보내기
- **기본 샘플 모델 & 모션 내장**
  - `sample/office.glb`, `sample/dolphin.glb`, `sample/leggings.glb` (VRoid 78본 + 태권도/스킬 모션 12종)
  - `sample/goblin.glb` (24본 + 내장 애니메이션 8종)
  - 기본 19관절 휴머노이드 마네킹(점프 데모)
- **초보자 친화 UI & 원클릭 업데이트**
  - 상단 **한국어 / EN** 즉시 전환 및 모든 메뉴 옆 `?` 도움말 툴팁 제공
  - GitHub Releases 최신 버전 자동 확인 및 OS별 설치 파일 원클릭 다운로드
- **로컬 MCP 서버 내장 (26개 AI 제어 도구)**
  - Antigravity, Claude Desktop, Cursor 등에서 자연어로 관절 포징, 일괄 포즈(`set_pose_batch`), 키프레임, 물리 보정, GLB 내보내기 제어 가능

---

## 빠른 시작 (소스에서 실행)

```bash
npm install
```

### 웹 앱으로 실행
```bash
npm run dev
# http://localhost:5180/
```

### 데스크톱 앱(Electron)으로 실행
```bash
# 개발 모드 (Vite + Electron)
npm run electron:dev

# 프로덕션 빌드 후 Electron 실행
npm run electron:start
```

### 데스크톱 설치 파일 빌드
```bash
# Windows (.exe 설치 파일 / 포터블)
npm run dist:win

# macOS (.dmg / .zip — macOS 환경 또는 GitHub Actions에서 실행)
npm run dist:mac
```

---

## 로컬 MCP 연동 (AI 원격 제어)

MEA Studio(웹 또는 Electron 데스크톱 앱)가 실행 중일 때 MCP 클라이언트에 아래 설정을 추가하면 AI가 3D 씬을 직접 제어할 수 있습니다. ([mcp/mcp-config.example.json](./mcp/mcp-config.example.json))

```json
{
  "mcpServers": {
    "mea-studio": {
      "command": "node",
      "args": ["c:/works/mea/mcp/server.mjs"],
      "env": {
        "MEA_STUDIO_URL": "http://localhost:5180"
      }
    }
  }
}
```

### 제공 MCP 도구 (26종)
`get_skeleton`, `get_bone_transform`, `set_bone_transform`, `set_keyframe`, `set_keyframes_batch`, `set_current_frame`, `capture_viewport`, `render_animation_frames`, `set_camera`, `set_ik_target`, `get_center_of_mass`, `mirror_animation`, `set_interpolation`, `import_animation`, `export_animation`, `undo`, `get_studio_state`, `list_joints`, `select_joint`, `set_pose_batch`, `reset_joint`, `delete_keyframe`, `control_playback`, `configure_physics`, `snap_ballistic_arc`, `switch_model`

---

## 라이선스

이 프로젝트는 **MIT License**로 공개된 오픈소스 소프트웨어입니다. 자세한 내용은 [LICENSE](./LICENSE)를 참고하세요.
