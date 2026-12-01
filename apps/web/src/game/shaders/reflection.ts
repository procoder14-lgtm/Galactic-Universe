import * as THREE from 'three';

/**
 * Planar water reflection for the "Ultra Pro Max" level: the scene is rendered a second time from a camera mirrored
 * in the water plane (y = planeY), at reduced resolution, with an oblique near plane so nothing below the water leaks
 * into the reflection. The water shader samples `texture` through `matrix` (world → reflection texture coords).
 * The maths follows three/addons Reflector (MIT), adapted to a horizontal plane in world space.
 */
export class PlanarReflection {
  readonly target: THREE.WebGLRenderTarget;
  readonly matrix = new THREE.Matrix4();
  private cam = new THREE.PerspectiveCamera();
  private plane = new THREE.Plane();
  private clip = new THREE.Vector4();
  private q = new THREE.Vector4();
  private v = new THREE.Vector3();
  private look = new THREE.Vector3();
  private tgt = new THREE.Vector3();
  private rot = new THREE.Matrix4();
  private readonly normal = new THREE.Vector3(0, 1, 0);

  constructor(width: number, height: number, half: boolean, private scale = 0.5) {
    this.target = new THREE.WebGLRenderTarget(Math.max(1, width * scale), Math.max(1, height * scale), { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType });
    this.target.texture.generateMipmaps = false;
  }

  setSize(w: number, h: number) { this.target.setSize(Math.max(1, Math.round(w * this.scale)), Math.max(1, Math.round(h * this.scale))); }

  /** Render the reflection. Returns false when the camera is below the plane (nothing to reflect). */
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, planeY: number): boolean {
    const camPos = this.v.setFromMatrixPosition(camera.matrixWorld);
    if (camPos.y <= planeY + 0.05) return false;
    const onPlane = new THREE.Vector3(camPos.x, planeY, camPos.z);
    const c = this.cam;
    // Mirror the camera position and its look-at point in the plane.
    c.position.set(camPos.x, 2 * planeY - camPos.y, camPos.z);
    this.rot.extractRotation(camera.matrixWorld);
    this.look.set(0, 0, -1).applyMatrix4(this.rot).add(camPos);
    this.tgt.copy(this.look); this.tgt.y = 2 * planeY - this.tgt.y;
    c.up.set(0, 1, 0).applyMatrix4(this.rot).reflect(this.normal);
    c.lookAt(this.tgt);
    c.far = camera.far;
    c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix);
    c.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.matrix.multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Oblique near plane = the water plane (Lengyel), so geometry under the water is clipped away.
    this.plane.setFromNormalAndCoplanarPoint(this.normal, onPlane).applyMatrix4(c.matrixWorldInverse);
    const p = c.projectionMatrix.elements;
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    this.q.set((Math.sign(this.clip.x) + p[8]) / p[0], (Math.sign(this.clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    p[2] = this.clip.x; p[6] = this.clip.y; p[10] = this.clip.z + 1 - 0.003; p[14] = this.clip.w;

    const prevTarget = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.state.buffers.depth.setMask(true);
    renderer.clear();
    renderer.render(scene, c);
    renderer.setRenderTarget(prevTarget);
    renderer.shadowMap.autoUpdate = prevShadow;
    return true;
  }

  dispose() { this.target.dispose(); }
}
