import * as THREE from 'three';
import type { Accessory } from '../team';
import { box, cyl, mat, P, at } from './materials';
import { mergeGroup } from './bake';

export type Mount = 'hand' | 'head' | 'shoulder';

/** Where each accessory lives on the body. Hand items move to the desk while working. */
export const MOUNT: Record<Accessory, Mount> = {
  'crown mug': 'hand', clipboard: 'hand', 'tiny gavel': 'hand', calculator: 'hand', stopwatch: 'hand',
  megaphone: 'hand', 'bird on shoulder': 'shoulder', 'potted sprout': 'hand', 'magnifying glass': 'hand',
  wrench: 'hand', stylus: 'hand', 'bookmark flag': 'hand', 'paint palette': 'hand', checklist: 'hand',
  'bar-chart tablet': 'hand', rulebook: 'hand', telescope: 'hand', 'antenna headband': 'head',
  binoculars: 'hand', notepad: 'hand', 'swatch fan': 'hand', headset: 'head', notebook: 'hand', 'small trophy': 'hand',
  'flip book': 'hand', rose: 'hand',
};

function g(...parts: THREE.Object3D[]) {
  const grp = new THREE.Group();
  parts.forEach((p) => grp.add(p));
  return grp;
}

/**
 * Builds an accessory as a single merged mesh (one draw call) inside a group.
 * Origin is the grip point (or the base when resting on a desk).
 */
export function buildAccessory(a: Accessory): THREE.Group {
  const src = parts(a);
  const merged = mergeGroup(src);
  src.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); });
  return g(merged);
}

function parts(a: Accessory): THREE.Group {
  switch (a) {
    case 'crown mug': {
      const mug = at(cyl(0.05, 0.045, 0.1, P.cream), 0, 0.05, 0);
      const handle = at(new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.009, 6, 12), mat(P.cream)), 0.055, 0.05, 0);
      const crown = new THREE.Group();
      crown.add(at(cyl(0.052, 0.052, 0.018, '#c9a227'), 0, 0, 0));
      for (let i = 0; i < 5; i++) {
        const a2 = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.03, 4), mat('#c9a227'));
        spike.position.set(Math.cos(a2) * 0.045, 0.022, Math.sin(a2) * 0.045);
        crown.add(spike);
      }
      crown.position.y = 0.075;
      return g(mug, handle, crown);
    }
    case 'clipboard':
      return g(at(box(0.16, 0.012, 0.2, P.woodLight), 0, 0.006, 0), at(box(0.13, 0.004, 0.15, P.paper), 0, 0.014, 0.01), at(box(0.06, 0.012, 0.025, P.steel), 0, 0.016, -0.085));
    case 'tiny gavel': {
      const head = at(cyl(0.025, 0.025, 0.1, P.woodDark, 10), 0, 0.03, 0);
      head.rotation.z = Math.PI / 2;
      return g(head, at(cyl(0.008, 0.008, 0.14, P.wood, 8), 0, 0.03, 0.07).rotateX(Math.PI / 2) as THREE.Object3D);
    }
    case 'calculator':
      return g(at(box(0.1, 0.02, 0.14, '#4a4540'), 0, 0.01, 0), at(box(0.075, 0.004, 0.035, '#9fae8c'), 0, 0.022, -0.04), at(box(0.075, 0.004, 0.06, '#d8cfc0'), 0, 0.022, 0.025));
    case 'stopwatch': {
      const body = at(cyl(0.045, 0.045, 0.022, P.cream, 20), 0, 0.03, 0);
      const face = at(cyl(0.036, 0.036, 0.004, '#f7f1e6', 20), 0, 0.042, 0);
      return g(body, face, at(cyl(0.008, 0.008, 0.02, P.steel, 8), 0, 0.03, -0.055).rotateX(Math.PI / 2) as THREE.Object3D);
    }
    case 'megaphone': {
      // closed cone, so it reads from every side without double-sided rendering
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.08, 0.18, 12, 1, false), mat(P.terra));
      cone.rotation.x = Math.PI / 2;
      cone.position.set(0, 0.05, 0.06);
      const bell = at(cyl(0.07, 0.07, 0.006, P.ink, 12), 0, 0.05, 0.151);
      bell.rotation.x = Math.PI / 2;
      return g(cone, bell, at(box(0.025, 0.06, 0.03, P.charcoal), 0, 0.02, -0.02));
    }
    case 'bird on shoulder': {
      const body = at(box(0.07, 0.06, 0.1, '#8fa3b5'), 0, 0.03, 0);
      const head = at(box(0.05, 0.05, 0.05, '#8fa3b5'), 0, 0.075, 0.04);
      const beak = at(box(0.015, 0.015, 0.03, P.brass), 0, 0.07, 0.075);
      const tail = at(box(0.05, 0.015, 0.06, '#6f8496'), 0, 0.04, -0.07);
      const eye = at(box(0.052, 0.01, 0.01, P.ink), 0, 0.085, 0.055);
      return g(body, head, beak, tail, eye);
    }
    case 'potted sprout': {
      const pot = at(cyl(0.045, 0.035, 0.07, P.pot, 12), 0, 0.035, 0);
      const stem = at(cyl(0.005, 0.005, 0.06, P.leafDark, 6), 0, 0.1, 0);
      const l1 = at(box(0.05, 0.008, 0.03, P.leaf), 0.022, 0.13, 0);
      l1.rotation.z = 0.4;
      const l2 = at(box(0.05, 0.008, 0.03, P.leaf), -0.022, 0.12, 0);
      l2.rotation.z = -0.4;
      return g(pot, stem, l1, l2);
    }
    case 'magnifying glass': {
      const ring = at(new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.01, 8, 20), mat(P.charcoal)), 0, 0.1, 0);
      const lens = at(cyl(0.04, 0.04, 0.004, '#c9d3d6', 20), 0, 0.1, 0);
      lens.rotation.x = Math.PI / 2;
      return g(ring, lens, at(cyl(0.01, 0.01, 0.08, P.woodDark, 8), 0, 0.025, 0));
    }
    case 'wrench':
      return g(at(box(0.025, 0.15, 0.012, P.steel), 0, 0.05, 0), at(box(0.06, 0.035, 0.012, P.steel), 0, 0.13, 0));
    case 'stylus':
      return g(at(cyl(0.007, 0.007, 0.14, P.charcoal, 8), 0, 0.05, 0), at(new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.02, 8), mat(P.cream)), 0, -0.03, 0).rotateX(Math.PI) as THREE.Object3D);
    case 'bookmark flag': {
      const pole = at(cyl(0.006, 0.006, 0.2, P.woodDark, 6), 0, 0.08, 0);
      const flag = at(box(0.006, 0.08, 0.07, '#55708f'), 0, 0.14, 0.035);
      const notch = at(box(0.007, 0.03, 0.03, '#efe6d8'), 0, 0.11, 0.062);
      notch.rotation.x = Math.PI / 4;
      return g(pole, flag, notch);
    }
    case 'paint palette': {
      const board = at(cyl(0.08, 0.08, 0.012, P.woodLight, 18), 0, 0.006, 0);
      board.scale.z = 0.75;
      const blobs = ['#b8664a', '#8a9a7b', '#c9a227', '#55708f'].map((c, i) => at(cyl(0.014, 0.014, 0.01, c, 8), Math.cos(i * 1.4) * 0.05, 0.016, Math.sin(i * 1.4) * 0.035));
      return g(board, ...blobs);
    }
    case 'checklist': {
      const sheet = at(box(0.13, 0.006, 0.17, P.paper), 0, 0.003, 0);
      const ticks = [0, 1, 2].map((i) => at(box(0.07, 0.004, 0.012, i < 2 ? P.sageDark : '#b9ad9c'), 0.01, 0.008, -0.05 + i * 0.045));
      const boxes = [0, 1, 2].map((i) => at(box(0.016, 0.004, 0.016, P.terra), -0.045, 0.008, -0.05 + i * 0.045));
      return g(sheet, ...ticks, ...boxes);
    }
    case 'bar-chart tablet': {
      const t = at(box(0.17, 0.012, 0.12, P.charcoal), 0, 0.006, 0);
      const s = at(box(0.15, 0.003, 0.1, '#e9dfcd'), 0, 0.013, 0);
      const bars = [0.03, 0.05, 0.04, 0.07].map((h, i) => at(box(0.02, 0.004, h, ['#8a9a7b', '#b8664a', '#c9a227', '#55708f'][i]), -0.045 + i * 0.03, 0.016, 0.04 - h / 2));
      return g(t, s, ...bars);
    }
    case 'rulebook':
      return g(at(box(0.13, 0.04, 0.17, '#5e6b52'), 0, 0.02, 0), at(box(0.125, 0.032, 0.005, P.paper), 0.003, 0.02, 0.084), at(box(0.02, 0.041, 0.171, '#c9a227'), -0.045, 0.02, 0));
    case 'telescope': {
      const tube = at(cyl(0.022, 0.03, 0.2, P.brass, 12), 0, 0.03, 0);
      tube.rotation.x = Math.PI / 2;
      const band = at(cyl(0.032, 0.032, 0.02, P.woodDark, 12), 0, 0.03, 0.06);
      band.rotation.x = Math.PI / 2;
      return g(tube, band);
    }
    case 'antenna headband': {
      const band = at(box(0.3, 0.025, 0.03, P.charcoal), 0, 0, 0);
      const stalks = [-0.08, 0.08].map((x) => at(cyl(0.006, 0.006, 0.12, P.charcoal, 6), x, 0.07, 0));
      const balls = [-0.08, 0.08].map((x) => at(new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mat(P.terra)), x, 0.135, 0));
      return g(band, ...stalks, ...balls);
    }
    case 'binoculars': {
      const l = at(cyl(0.025, 0.025, 0.1, P.charcoal, 12), -0.03, 0.03, 0);
      const r = at(cyl(0.025, 0.025, 0.1, P.charcoal, 12), 0.03, 0.03, 0);
      l.rotation.x = r.rotation.x = Math.PI / 2;
      return g(l, r, at(box(0.03, 0.02, 0.03, P.steel), 0, 0.03, 0));
    }
    case 'notepad':
      return g(at(box(0.1, 0.014, 0.14, '#d9c78f'), 0, 0.007, 0), at(box(0.1, 0.006, 0.015, P.terra), 0, 0.017, -0.063), at(cyl(0.005, 0.005, 0.12, P.charcoal, 6), 0.065, 0.012, 0).rotateX(Math.PI / 2) as THREE.Object3D);
    case 'swatch fan': {
      // a fan of paint chips pinned at one end with a brass rivet
      const chips = ['#b06a4f', '#c9a36b', '#8f9c80', '#66735a', '#d3b4a3', '#55708f'].map((c, i) => {
        const chip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.004, 0.16).translate(0, 0, 0.07), mat(c));
        chip.position.set(0, 0.004 + i * 0.0045, -0.05);
        chip.rotation.y = -0.55 + i * 0.22;
        return chip;
      });
      return g(...chips, at(cyl(0.01, 0.01, 0.036, P.brass, 8), 0, 0.016, -0.05));
    }
    case 'headset': {
      const band = at(box(0.32, 0.024, 0.045, P.charcoal), 0, 0.07, 0);
      const posts = [-0.158, 0.158].map((x) => at(box(0.022, 0.14, 0.04, P.charcoal), x, 0.0, 0));
      const cups = [-0.165, 0.165].map((x) => at(box(0.045, 0.085, 0.085, P.leather), x, -0.08, 0));
      const boom = at(box(0.012, 0.012, 0.13, P.charcoal), -0.17, -0.11, 0.07);
      boom.rotation.y = 0.35;
      const mic = at(box(0.026, 0.022, 0.03, P.ink), -0.14, -0.11, 0.135);
      return g(band, ...posts, ...cups, boom, mic);
    }
    case 'notebook': {
      const cover = at(box(0.11, 0.018, 0.15, P.sageDark), 0, 0.009, 0);
      const pages = at(box(0.104, 0.012, 0.145, P.paper), 0.004, 0.009, 0);
      const strap = at(box(0.008, 0.02, 0.152, P.ink), 0.04, 0.0095, 0);
      const pencil = at(cyl(0.005, 0.005, 0.13, P.folder, 6), -0.068, 0.006, 0);
      pencil.rotation.x = Math.PI / 2;
      return g(cover, pages, strap, pencil);
    }
    case 'flip book': {
      // a little stack of animation frames with a binder clip: the motion designer's prop
      const pages = [0, 1, 2, 3].map((i) => at(box(0.12, 0.006, 0.09, i % 2 ? P.paper : P.cream), (i - 1.5) * 0.004, 0.004 + i * 0.007, 0));
      const dot = at(box(0.025, 0.003, 0.025, P.terra), 0.02, 0.032, 0.01);
      return g(...pages, dot, at(box(0.04, 0.018, 0.02, P.charcoal), -0.04, 0.02, -0.04));
    }
    case 'rose': {
      // a single red rose on a slim stem: a quiet nod, nothing more
      const stem = at(cyl(0.006, 0.006, 0.16, P.leafDark, 5), 0, 0.08, 0);
      const leaf = at(box(0.03, 0.004, 0.016, P.leaf), 0.018, 0.07, 0);
      const bloom = at(new THREE.Mesh(new THREE.IcosahedronGeometry(0.028, 0), mat('#9e2f35')), 0, 0.175, 0);
      return g(stem, leaf, bloom);
    }
    case 'small trophy': {
      const base = at(box(0.07, 0.03, 0.07, P.woodDark), 0, 0.015, 0);
      const stem = at(cyl(0.008, 0.012, 0.04, P.brass, 8), 0, 0.05, 0);
      const cup = at(cyl(0.035, 0.016, 0.05, P.brass, 12), 0, 0.095, 0);
      const handles = [-0.04, 0.04].map((x) => at(box(0.012, 0.03, 0.008, P.brass), x, 0.1, 0));
      return g(base, stem, cup, ...handles);
    }
  }
}

export function buildFolder(): THREE.Group {
  const f = new THREE.Group();
  f.add(at(box(0.2, 0.15, 0.018, P.folder), 0, 0, 0));
  f.add(at(box(0.07, 0.025, 0.018, P.folder), -0.05, 0.085, 0));
  f.add(at(box(0.17, 0.12, 0.004, P.paper), 0, 0, 0.011));
  return g(mergeGroup(f));
}
