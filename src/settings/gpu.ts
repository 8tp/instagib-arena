// What this machine can draw, from the GPU's name and the device's memory.
// Names and classes come from Bunnyhop's gfx-auto.ts. Imports nothing: the
// landing page asks too.

export type GpuClass = 'software' | 'weak' | 'integrated' | 'capable' | 'unknown';
export type GfxTier = 'lowest' | 'low' | 'medium' | 'full';

// First match wins.
const GPU_CLASSES: ReadonlyArray<[RegExp, GpuClass]> = [
  [/swiftshader|basic render|llvmpipe|softpipe|software|\bwarp\b|mesa offscreen/i, 'software'],
  // Firefox's bucketed names and Safari's "Apple GPU" hide the card.
  [/,\s*or similar\s*$|^apple gpu$/i, 'unknown'],
  // Phones and cheap Chromebooks: Mali, PowerVR, Adreno up to the 600s.
  [/\bmali\b|mali-|powervr|imagination|adreno[^0-9]*[1-6]\d\d\b/i, 'weak'],
  // Celeron and Pentium graphics, and Intel HD from before 2015.
  [/\buhd graphics 60[05]\b|\bhd graphics (50[05]|[2-4]\d{3})\b/i, 'weak'],
  [/\bintel\b.*\b(uhd|iris|hd)\b|intel\(r\) (xe )?graphics|\barc\(tm\) graphics/i, 'integrated'],
  [/radeon\s*(\(tm\)|t|™)?\s*(graphics|vega|\d{3}m\b)|adreno|geforce (mx|gt)\b/i, 'integrated'],
  [/geforce|rtx|gtx|quadro|nvidia|radeon|\barc\b|apple m\d/i, 'capable'],
];

export function gpuClass(renderer: string): GpuClass {
  for (const [re, c] of GPU_CLASSES) if (re.test(renderer)) return c;
  return 'unknown';
}

export function tierFor(gpu: GpuClass, memoryGb?: number): GfxTier {
  if (gpu === 'software') return 'lowest';
  if (gpu === 'weak' || (gpu !== 'capable' && memoryGb !== undefined && memoryGb <= 4)) return 'low';
  return gpu === 'integrated' ? 'medium' : 'full';
}

function rendererName(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

const GPU_KEY = 'instagib-gpu';
let machine: GpuClass | null = null;

// This machine's GPU class. The context it takes to ask is made once per
// browser (again while it says "software": acceleration may be back on).
export function machineGpu(): GpuClass {
  if (machine) return machine;
  try {
    const known = localStorage.getItem(GPU_KEY) as GpuClass | null;
    if (known && known !== 'software') return (machine = known);
  } catch {
    // storage blocked: asked once per page
  }
  machine = gpuClass(rendererName());
  try {
    localStorage.setItem(GPU_KEY, machine);
  } catch {
    // as above
  }
  return machine;
}

export function machineTier(): GfxTier {
  return tierFor(machineGpu(), (navigator as Navigator & { deviceMemory?: number }).deviceMemory);
}
