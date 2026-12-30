// Two tiny in-world effects. Each is one draw call, and both cost nothing when unused.
import { AdditiveBlending, Camera, CanvasTexture, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';
import { CPU_2D } from './textures';

function canvasTex(size: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d', CPU_2D)!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * Featured moment: a soft warm light at a desk when a bot finishes. One plane on the floor,
 * shown for about 2 seconds, then gone. Hidden (not drawn) the rest of the time.
 */
export class DoneGlow {
  readonly mesh: Mesh;
  private mat: MeshBasicMaterial;
  private start = -1;
  static readonly MS = 2000;

  constructor() {
    const tex = canvasTex(128, (g) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,214,150,0.85)');
      gr.addColorStop(0.45, 'rgba(255,196,120,0.35)');
      gr.addColorStop(1, 'rgba(255,190,110,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
    });
    this.mat = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, opacity: 0 });
    const geo = new PlaneGeometry(2.2, 2.2);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new Mesh(geo, this.mat);
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  /** Light up a desk at (x, z). */
  show(x: number, z: number, now: number) {
    this.mesh.position.set(x, 0.03, z);
    this.mesh.updateMatrix();
    this.mesh.updateMatrixWorld(true);
    this.start = now;
    this.mesh.visible = true;
  }

  /** Advance. Returns true while the glow still needs frames. */
  update(now: number): boolean {
    if (this.start < 0) return false;
    const k = (now - this.start) / DoneGlow.MS;
    if (k >= 1) { this.start = -1; this.mesh.visible = false; this.mat.opacity = 0; return false; }
    // quick ease in, slow fade out
    this.mat.opacity = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
    return true;
  }
}

/**
 * Waiting-on-Marco markers: a small amber speech bubble next to the head of every bot
 * that is waiting. One instanced mesh; count is the number of waiting bots.
 */
export class WaitMarkers {
  readonly mesh: InstancedMesh;
  private m = new Matrix4();
  private v = new Vector3();
  private right = new Vector3();
  private s = new Vector3(1, 1, 1);

  constructor(max: number) {
    const tex = canvasTex(128, (g) => {
      g.fillStyle = '#c9a227';
      g.beginPath();
      g.arc(64, 56, 46, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(40, 92); g.lineTo(30, 122); g.lineTo(66, 100);
      g.fill();
      g.strokeStyle = '#2e2723';
      g.lineWidth = 6;
      g.beginPath();
      g.arc(64, 56, 46, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#2e2723';
      g.font = '700 64px Satoshi, system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('?', 64, 60);
    });
    const mat = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
    this.mesh = new InstancedMesh(new PlaneGeometry(0.46, 0.46), mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  }

  /** Place one bubble per head, turned to face the camera. Call once per drawn frame. */
  sync(heads: Vector3[], camera: Camera) {
    this.mesh.count = heads.length;
    this.mesh.visible = heads.length > 0;
    if (!heads.length) return;
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    for (let i = 0; i < heads.length; i++) {
      this.v.copy(heads[i]).addScaledVector(this.right, 0.42);
      this.m.compose(this.v, camera.quaternion, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
