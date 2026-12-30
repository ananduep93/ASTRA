import * as T from "three";
import { stops } from "./route";

// Use a common tangent on both sides of a landmark. Limit its magnitude
// by the shorter leg so a long approach can't throw the next shot off course.
function path(key, start) {
  const points = [
    new T.Vector3(...start),
    ...stops.map((s) => new T.Vector3(...s[key])),
  ];
  const tangents = points.map((point, i) => {
    if (!i) return new T.Vector3();
    const incoming = point.clone().sub(points[i - 1]);
    if (i === points.length - 1) return incoming.multiplyScalar(0.24);
    const outgoing = points[i + 1].clone().sub(point);
    const limit = Math.min(incoming.length(), outgoing.length());
    return incoming
      .normalize()
      .add(outgoing.normalize())
      .multiplyScalar(limit * (i === 1 ? 0.57 : 0.25));
  });
  return (out, index, t) => {
    const s = t * t * (3 - 2 * t);
    out.lerpVectors(points[index], points[index + 1], s);
    out.addScaledVector(tangents[index], t * (1 - t) ** 2);
    out.addScaledVector(tangents[index + 1], -t * t * (1 - t));
  };
}
const eyePath = path("eye", [0, 2450, 180]);
const lookPath = path("focus", [0, 100, -50]);
const focus = new T.Vector3();
export function fly(camera, progress, ground, yaw, zoom) {
  const i = Math.min(Math.floor(progress), stops.length - 1);
  const fraction = progress - i;
  // Match velocity on either side of the valley overlook.
  const t =
    i === 0
      ? fraction + 0.12 * fraction * fraction * (1 - fraction)
      : i === 1
        ? fraction - 0.12 * fraction * (1 - fraction) ** 2
        : fraction;

  const eye = camera.position;
  eyePath(eye, i, t);
  lookPath(focus, i, t);
  // Bank gently over the forest. A fourth-order arch keeps both end
  // velocities intact, including when the visitor reverses direction.
  const arch = 16 * t * t * (1 - t) * (1 - t);
  if (i > 1) {
    const leg = Math.hypot(
      ...stops[i].focus.map((v, k) => v - stops[i - 1].focus[k]),
    );
    eye.y += Math.min(43, leg * 0.18) * arch;
    eye.x += Math.sin(i * 2.1) * Math.min(11, leg * 0.07) * arch;
  }
  const angle =
    yaw *
    Math.min(1, progress * 2) *
    (0.32 + 0.44 * T.MathUtils.smoothstep(progress, 1, 2));
  const dx = eye.x - focus.x,
    dz = eye.z - focus.z;
  eye.x = focus.x + dx * Math.cos(angle) + dz * Math.sin(angle);
  eye.z = focus.z + dz * Math.cos(angle) - dx * Math.sin(angle);
  eye.lerp(focus, zoom * 0.25 * Math.min(1, progress));
  const floor = ground(eye.x, eye.z) + 32;
  eye.y = (eye.y + floor + Math.hypot(eye.y - floor, 6)) * 0.5;
  if (camera.aspect < 0.8 && progress > 0)
    eye.lerp(
      focus,
      -Math.min(0.42, 0.8 - camera.aspect) * Math.min(progress, 1),
    );
  camera.lookAt(focus);
  camera.rotateZ(0.018 * arch * Math.sin(i * 2.1));
}
