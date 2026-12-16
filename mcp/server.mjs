#!/usr/bin/env node
import fs from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const PKG_VERSION = JSON.parse(
  fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')
).version;

const BRIDGE_URL = process.env.MEA_STUDIO_URL || 'http://localhost:5180';

async function callStudio(tool, args = {}) {
  const endpoint = `${BRIDGE_URL.replace(/\/$/, '')}/api/mcp/command`;
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool, args }),
    });
  } catch (err) {
    throw new Error(
      `Cannot reach MEA Studio at ${BRIDGE_URL}. Make sure MEA Studio is running and open. (${err.message})`
    );
  }

  const data = await res.json().catch(() => ({ ok: false, error: 'Invalid JSON response' }));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `MEA Studio returned HTTP ${res.status}`);
  }
  return data.result;
}

function asText(result) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(result, null, 2),
      },
    ],
  };
}

const server = new McpServer({
  name: 'mea-studio',
  version: PKG_VERSION,
});

// 1. get_skeleton
server.tool(
  'get_skeleton',
  'Get the complete skeleton bone hierarchy tree (IDs, names, parent-child structure, masses, root/foot flags) of the currently loaded 3D character.',
  {},
  async () => asText(await callStudio('get_skeleton', {}))
);

// 2. get_bone_transform
server.tool(
  'get_bone_transform',
  'Get local and world position, local Euler rotation (degrees), local quaternion, and segment mass of a specific bone.',
  {
    bone: z.string().describe('Bone ID or name (e.g. "J_Bip_C_Head", "Pelvis", "leftFoot")'),
  },
  async ({ bone }) => asText(await callStudio('get_bone_transform', { bone }))
);

// 3. set_bone_transform
server.tool(
  'set_bone_transform',
  'Set local rotation (Euler degrees), local position (meters), or mass (kg) on a bone. Supports relative adjustments and automatic keyframing.',
  {
    bone: z.string().describe('Bone ID or name'),
    rotationDeg: z
      .object({ x: z.number().optional(), y: z.number().optional(), z: z.number().optional() })
      .optional()
      .describe('Local Euler rotation in degrees'),
    position: z
      .object({ x: z.number().optional(), y: z.number().optional(), z: z.number().optional() })
      .optional()
      .describe('Local position in meters'),
    relative: z.boolean().optional().describe('Add to current transform instead of replacing'),
    mass: z.number().positive().optional().describe('Segment mass in kg'),
    saveKeyframe: z.boolean().optional().describe('Save keyframe after updating'),
  },
  async (args) => asText(await callStudio('set_bone_transform', args))
);

// 4. set_keyframe
server.tool(
  'set_keyframe',
  'Create or update a keyframe with the current rig pose at the current (or specified) frame.',
  {
    frame: z.number().int().min(0).optional().describe('Target frame index (defaults to current frame)'),
  },
  async ({ frame }) => asText(await callStudio('set_keyframe', { frame }))
);

// 5. set_keyframes_batch
server.tool(
  'set_keyframes_batch',
  'Create multiple keyframes in a single batch call. Each entry specifies a frame number and an array of bone transforms.',
  {
    keyframes: z
      .array(
        z.object({
          frame: z.number().int().min(0).describe('Frame number'),
          bones: z.array(
            z.object({
              bone: z.string().describe('Bone ID or name'),
              rotationDeg: z
                .object({ x: z.number().optional(), y: z.number().optional(), z: z.number().optional() })
                .optional(),
              position: z
                .object({ x: z.number().optional(), y: z.number().optional(), z: z.number().optional() })
                .optional(),
              relative: z.boolean().optional(),
            })
          ),
        })
      )
      .describe('Array of keyframes to create'),
  },
  async (args) => asText(await callStudio('set_keyframes_batch', args))
);

// 6. set_current_frame
server.tool(
  'set_current_frame',
  'Move the timeline playhead to a specific frame and evaluate the character pose.',
  {
    frame: z.number().min(0).describe('Target frame number'),
  },
  async ({ frame }) => asText(await callStudio('set_current_frame', { frame }))
);

// 7. capture_viewport
server.tool(
  'capture_viewport',
  'Capture the current 3D viewport as a PNG image so the AI can visually inspect the character pose, balance, and trajectory.',
  {
    maxWidth: z.number().int().min(128).max(1920).optional().describe('Max image width in pixels (default 768)'),
  },
  async ({ maxWidth }) => {
    const res = await callStudio('capture_viewport', { maxWidth });
    return {
      content: [
        {
          type: 'text',
          text: `Captured viewport at frame ${res.frame}`,
        },
        {
          type: 'image',
          data: res.imageBase64,
          mimeType: res.mimeType || 'image/png',
        },
      ],
    };
  }
);

// 8. render_animation_frames
server.tool(
  'render_animation_frames',
  'Render multiple animation frames to PNG images (up to 12 frames per call) for visual review of motion flow.',
  {
    frames: z.array(z.number().int().min(0)).optional().describe('Explicit list of frame numbers to capture'),
    startFrame: z.number().int().min(0).optional().describe('Range start frame (if frames array omitted)'),
    endFrame: z.number().int().min(0).optional().describe('Range end frame (if frames array omitted)'),
    step: z.number().int().min(1).optional().describe('Frame interval step'),
    maxWidth: z.number().int().min(128).max(1280).optional().describe('Max image width in pixels (default 512)'),
  },
  async (args) => {
    const res = await callStudio('render_animation_frames', args);
    const content = [
      {
        type: 'text',
        text: `Rendered ${res.count} frames from clip "${res.clipName}": [${res.frames.map((f) => f.frame).join(', ')}]`,
      },
    ];
    for (const item of res.frames) {
      content.push({
        type: 'image',
        data: item.imageBase64,
        mimeType: item.mimeType || 'image/png',
      });
    }
    return { content };
  }
);

// 9. set_camera
server.tool(
  'set_camera',
  'Switch the 3D viewport camera to a preset angle ("front", "back", "left", "right", "top", "perspective") or custom position/target coordinates.',
  {
    preset: z.enum(['front', 'back', 'left', 'right', 'top', 'perspective']).optional(),
    position: z.object({ x: z.number(), y: z.number(), z: z.number() }).optional(),
    target: z.object({ x: z.number(), y: z.number(), z: z.number() }).optional(),
    distance: z.number().positive().optional().describe('Camera distance from character center (default 3.2m)'),
  },
  async (args) => asText(await callStudio('set_camera', args))
);

// 10. set_ik_target
server.tool(
  'set_ik_target',
  'Solve 2-Bone Inverse Kinematics (IK) to move a hand or foot (leftArm, rightArm, leftLeg, rightLeg, or specific bone name) to a 3D world target {x, y, z}.',
  {
    limb: z
      .string()
      .describe('Limb preset ("leftArm", "rightArm", "leftLeg", "rightLeg") or end-effector bone name'),
    target: z
      .object({ x: z.number(), y: z.number(), z: z.number() })
      .describe('Target world-space 3D position in meters'),
    iterations: z.number().int().min(1).max(60).optional().describe('IK solver iterations (default 18)'),
    saveKeyframe: z.boolean().optional().describe('Save keyframe after solving IK'),
  },
  async (args) => asText(await callStudio('set_ik_target', args))
);

// 11. get_center_of_mass
server.tool(
  'get_center_of_mass',
  'Get the real-time Center of Mass (CoM) 3D coordinates, ground projection, balance status (balanced/unbalanced/airborne), grounded feet count, support polygon, and total mass.',
  {},
  async () => asText(await callStudio('get_center_of_mass', {}))
);

// 12. mirror_animation
server.tool(
  'mirror_animation',
  'Mirror the current animation clip (or a single frame) left-to-right, swapping Left/Right bones and mirroring rotations and root X position.',
  {
    frame: z.number().int().min(0).optional().describe('Optional single frame to mirror (omit to mirror entire clip)'),
  },
  async ({ frame }) => asText(await callStudio('mirror_animation', { frame }))
);

// 13. set_interpolation
server.tool(
  'set_interpolation',
  'Change keyframe interpolation curve mode ("linear", "easeInOut", or "smooth").',
  {
    interpolation: z.enum(['linear', 'easeInOut', 'smooth']).describe('Interpolation curve mode'),
  },
  async ({ interpolation }) => asText(await callStudio('set_interpolation', { interpolation }))
);

// 14. import_animation
server.tool(
  'import_animation',
  'Import an external animation clip (JSON keyframes or simplified frame+bones pose list) into MEA Studio and activate it on the timeline.',
  {
    name: z.string().describe('Clip name'),
    fps: z.number().int().min(1).max(120).optional().describe('Frames per second (default 30)'),
    totalFrames: z.number().int().min(1).optional().describe('Total frame count'),
    interpolation: z.enum(['linear', 'easeInOut', 'smooth']).optional(),
    keyframes: z.array(z.any()).describe('Keyframes array (native MEA transforms or [{ frame, bones: [{ bone, rotationDeg, position }] }])'),
  },
  async (args) => asText(await callStudio('import_animation', args))
);

// 15. export_animation
server.tool(
  'export_animation',
  'Export the rig and animation as a standalone animated GLB ("glb"), ASCII FBX ("fbx"), or portable JSON ("json").',
  {
    format: z.enum(['glb', 'fbx', 'json']).optional().describe('Export format (default "glb")'),
    scope: z.enum(['all', 'current']).optional().describe('For GLB: "all" clips (default) or "current" clip only'),
    filename: z.string().optional().describe('Optional output filename'),
  },
  async (args) => asText(await callStudio('export_animation', args))
);

// 16. undo
server.tool(
  'undo',
  'Undo the most recent pose, keyframe, IK, mirror, or physics edit in MEA Studio.',
  {},
  async () => asText(await callStudio('undo', {}))
);

// --- Additional Studio Convenience Tools ---

server.tool(
  'get_studio_state',
  'Get full MEA Studio overview: loaded rig, clips list, current frame, playback state, and live physics metrics.',
  {},
  async () => asText(await callStudio('get_studio_state', {}))
);

server.tool(
  'list_joints',
  'List/search flat bone list in the loaded rig.',
  { search: z.string().optional() },
  async ({ search }) => asText(await callStudio('list_joints', { search }))
);

server.tool(
  'select_joint',
  'Select a joint in the 3D viewport and Inspector.',
  { joint: z.string() },
  async ({ joint }) => asText(await callStudio('select_joint', { joint }))
);

server.tool(
  'set_pose_batch',
  'Apply transforms to multiple bones at the current or specified frame in one call.',
  {
    frame: z.number().int().min(0).optional(),
    saveKeyframe: z.boolean().optional(),
    joints: z.array(
      z.object({
        joint: z.string(),
        rotationDeg: z.object({ x: z.number().optional(), y: z.number().optional(), z: z.number().optional() }).optional(),
        position: z.object({ x: z.number().optional(), y: z.number().optional(), z: z.number().optional() }).optional(),
      })
    ),
  },
  async (args) => asText(await callStudio('set_pose_batch', args))
);

server.tool(
  'reset_joint',
  'Reset a specific bone or "all" bones to the default bind pose.',
  { joint: z.string() },
  async ({ joint }) => asText(await callStudio('reset_joint', { joint }))
);

server.tool(
  'delete_keyframe',
  'Delete keyframe at current or specified frame.',
  { frame: z.number().int().min(0).optional() },
  async ({ frame }) => asText(await callStudio('delete_keyframe', { frame }))
);

server.tool(
  'control_playback',
  'Control playback (play/pause, loop, FPS, interpolation, autoKey).',
  {
    playing: z.boolean().optional(),
    loop: z.boolean().optional(),
    fps: z.number().int().min(1).max(120).optional(),
    interpolation: z.enum(['linear', 'easeInOut', 'smooth']).optional(),
    autoKey: z.boolean().optional(),
  },
  async (args) => asText(await callStudio('control_playback', args))
);

server.tool(
  'configure_physics',
  'Toggle CoM/Balance/Arc overlays or set gravity.',
  {
    showCoM: z.boolean().optional(),
    showGroundProjection: z.boolean().optional(),
    showSupportPolygon: z.boolean().optional(),
    showTrajectory: z.boolean().optional(),
    showBallisticGuide: z.boolean().optional(),
    gravity: z.number().min(0.5).max(30).optional(),
  },
  async (args) => asText(await callStudio('configure_physics', args))
);

server.tool(
  'snap_ballistic_arc',
  'Snap root keyframes across airborne span to physical gravity parabola.',
  {},
  async () => asText(await callStudio('snap_ballistic_arc', {}))
);

server.tool(
  'switch_model',
  'Switch between registered sample models (office, dolphin, leggings, goblin, mannequin), select a clip, or apply a preset.',
  {
    model: z.enum(['office', 'dolphin', 'leggings', 'goblin', 'mannequin', 'sample']).optional(),
    clipName: z.string().optional(),
    clipIndex: z.number().int().min(0).optional(),
    preset: z.enum(['tpose', 'idle', 'crouch', 'airborne', 'landing']).optional(),
  },
  async (args) => asText(await callStudio('switch_model', args))
);

const transport = new StdioServerTransport();
await server.connect(transport);
