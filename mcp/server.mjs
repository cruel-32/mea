#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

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
      `Cannot reach MEA Studio at ${BRIDGE_URL}. Make sure "npm run dev" is running and http://localhost:5180/ is open. (${err.message})`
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
  version: '0.1.0',
});

// 1. Studio State
server.tool(
  'get_studio_state',
  'Get the current MEA Studio state: loaded rig, joint count, selected joint, current frame, keyframes, playback settings, and live Center of Mass / balance physics metrics.',
  {},
  async () => asText(await callStudio('get_studio_state', {}))
);

// 2. List Joints
server.tool(
  'list_joints',
  'List joints/bones in the currently loaded 3D rig (ID, name, parentId, mass, isRoot, isFoot). Optional search filter matches joint names.',
  {
    search: z.string().optional().describe('Optional case-insensitive substring filter for joint names'),
  },
  async ({ search }) => asText(await callStudio('list_joints', { search }))
);

// 3. Select Joint
server.tool(
  'select_joint',
  'Select a joint by its exact ID or name (partial/case-insensitive match supported, e.g. "Head", "Pelvis", "L_UpperLeg").',
  {
    joint: z.string().describe('Joint ID or joint name to select'),
  },
  async ({ joint }) => asText(await callStudio('select_joint', { joint }))
);

// 4. Set Joint Transform
server.tool(
  'set_joint_transform',
  'Set local rotation (Euler degrees), local position (meters), or segment mass (kg) on a joint. If Auto-Key is on (or saveKeyframe=true), updates the keyframe at the current frame.',
  {
    joint: z.string().describe('Joint ID or name (e.g. "J_Bip_L_UpperArm", "Pelvis", "head")'),
    rotationDeg: z
      .object({
        x: z.number().optional(),
        y: z.number().optional(),
        z: z.number().optional(),
      })
      .optional()
      .describe('Local Euler rotation in degrees'),
    position: z
      .object({
        x: z.number().optional(),
        y: z.number().optional(),
        z: z.number().optional(),
      })
      .optional()
      .describe('Local position in meters'),
    relative: z
      .boolean()
      .optional()
      .describe('If true, adds rotationDeg/position to current values instead of replacing'),
    mass: z.number().positive().optional().describe('Segment mass in kg for Center of Mass calculation'),
    saveKeyframe: z.boolean().optional().describe('Force saving a keyframe after applying transform'),
  },
  async (args) => asText(await callStudio('set_joint_transform', args))
);

// 5. Batch Pose Update
server.tool(
  'set_pose_batch',
  'Apply transforms to multiple joints in a single atomic call (ideal for creating full-body poses). Optionally seeks to a frame and saves a keyframe.',
  {
    frame: z.number().int().min(0).optional().describe('Optional frame to seek to before applying pose'),
    saveKeyframe: z.boolean().optional().describe('Whether to save a keyframe after applying (default true)'),
    joints: z
      .array(
        z.object({
          joint: z.string().describe('Joint ID or name'),
          rotationDeg: z
            .object({
              x: z.number().optional(),
              y: z.number().optional(),
              z: z.number().optional(),
            })
            .optional(),
          position: z
            .object({
              x: z.number().optional(),
              y: z.number().optional(),
              z: z.number().optional(),
            })
            .optional(),
        })
      )
      .describe('List of joint transform updates'),
  },
  async (args) => asText(await callStudio('set_pose_batch', args))
);

// 6. Reset Joint
server.tool(
  'reset_joint',
  'Reset a specific joint (or "all" joints) back to the default bind pose.',
  {
    joint: z.string().describe('Joint ID, joint name, or "all" to reset the entire rig'),
  },
  async ({ joint }) => asText(await callStudio('reset_joint', { joint }))
);

// 7. Seek Frame
server.tool(
  'set_frame',
  'Seek the animation timeline playhead to a specific frame number and evaluate the pose.',
  {
    frame: z.number().min(0).describe('Target frame number'),
  },
  async ({ frame }) => asText(await callStudio('set_frame', { frame }))
);

// 8. Set Keyframe
server.tool(
  'set_keyframe',
  'Save or update a keyframe with the current rig pose at the current (or specified) frame.',
  {
    frame: z.number().int().min(0).optional().describe('Optional frame index (defaults to current frame)'),
  },
  async ({ frame }) => asText(await callStudio('set_keyframe', { frame }))
);

// 9. Delete Keyframe
server.tool(
  'delete_keyframe',
  'Delete the keyframe at the current (or specified) frame.',
  {
    frame: z.number().int().min(0).optional().describe('Optional frame index (defaults to current frame)'),
  },
  async ({ frame }) => asText(await callStudio('delete_keyframe', { frame }))
);

// 10. Playback & Timeline Control
server.tool(
  'control_playback',
  'Control animation playback: play, pause, loop, FPS, interpolation curve, or autoKey mode.',
  {
    playing: z.boolean().optional().describe('true to play, false to pause'),
    loop: z.boolean().optional().describe('Enable or disable looping'),
    fps: z.number().int().min(1).max(120).optional().describe('Frames per second (e.g. 24, 30, 60)'),
    interpolation: z
      .enum(['linear', 'easeInOut', 'smooth'])
      .optional()
      .describe('Interpolation mode between keyframes'),
    autoKey: z.boolean().optional().describe('Enable or disable Auto-Key'),
  },
  async (args) => asText(await callStudio('control_playback', args))
);

// 11. Physics Settings
server.tool(
  'configure_physics',
  'Toggle physics visualization overlays (CoM, balance/support polygon, trajectory/ballistic guide) or set gravity.',
  {
    showCoM: z.boolean().optional(),
    showGroundProjection: z.boolean().optional(),
    showSupportPolygon: z.boolean().optional(),
    showTrajectory: z.boolean().optional(),
    showBallisticGuide: z.boolean().optional(),
    gravity: z.number().min(0.5).max(30).optional().describe('Gravity in m/s^2 (Earth default: 9.81)'),
  },
  async (args) => asText(await callStudio('configure_physics', args))
);

// 12. Snap Ballistic Arc
server.tool(
  'snap_ballistic_arc',
  'Run physics-assisted ballistic gravity arc snapping on the root keyframes across the airborne or keyframed span.',
  {},
  async () => asText(await callStudio('snap_ballistic_arc', {}))
);

// 13. Switch Model / Clip / Preset
server.tool(
  'switch_model',
  'Switch between registered sample 3D models ("office", "dolphin", "leggings", "goblin", "mannequin"), select an animation clip by name or index, or apply a mannequin pose preset.',
  {
    model: z
      .enum(['office', 'dolphin', 'leggings', 'goblin', 'mannequin', 'sample'])
      .optional()
      .describe('Sample model ID to load'),
    clipName: z
      .string()
      .optional()
      .describe('Partial clip name to select (e.g. "High Kick", "Roundhouse", "attack", "walk")'),
    clipIndex: z.number().int().min(0).optional().describe('Zero-based clip index to select'),
    preset: z
      .enum(['tpose', 'idle', 'crouch', 'airborne', 'landing'])
      .optional()
      .describe('Pose preset (applies to built-in mannequin)'),
  },
  async (args) => asText(await callStudio('switch_model', args))
);

// 14. Viewport & UI Options
server.tool(
  'set_viewport_options',
  'Change gizmo transform mode (rotate/translate), transform space (local/world), or UI language (ko/en).',
  {
    transformMode: z.enum(['rotate', 'translate']).optional(),
    transformSpace: z.enum(['local', 'world']).optional(),
    language: z.enum(['ko', 'en']).optional(),
  },
  async (args) => asText(await callStudio('set_viewport_options', args))
);

// 15. Export Animated GLB
server.tool(
  'export_glb',
  'Bake the current 3D rig and its animation clip(s) into a standalone binary .glb file (e.g. office_animated.glb) and trigger browser download.',
  {
    scope: z
      .enum(['all', 'current'])
      .optional()
      .describe('"all" bakes all loaded clips (default); "current" bakes only the active clip'),
    filename: z
      .string()
      .optional()
      .describe('Optional output filename (e.g. "office_animated.glb")'),
  },
  async (args) => asText(await callStudio('export_glb', args))
);

const transport = new StdioServerTransport();
await server.connect(transport);
