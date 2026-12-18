/* ============================================================================
   scripts/three-subset.mjs — source for site/assets/js/three.min.js

   The site vendors a SUBSET of three.js r149: only the classes its scripts use
   (grid-void.js, grid-game.js, install-button.js). Same release, same code paths,
   about 27% smaller than the full build (109 KB vs 148 KB gzipped).

   Rebuild (only needed when a script starts using a new THREE.* class, or to
   upgrade three.js):

       mkdir /tmp/three-build && cd /tmp/three-build
       npm init -y && npm i three@0.149.0 esbuild@0.24.0
       npx esbuild /path/to/repo/scripts/three-subset.mjs --bundle --minify \
         --format=iife --target=es2018 --legal-comments=none \
         --banner:js="/* three.js r149 — subset build for inlikeflynn.io (only the classes the site uses; see scripts/three-subset.mjs). three.js: Copyright 2010-2022 Three.js Authors, MIT License. *\/" \
         --outfile=/path/to/repo/site/assets/js/three.min.js

   Then regenerate the Subresource Integrity hash and replace it on every page:

       openssl dgst -sha384 -binary site/assets/js/three.min.js | openssl base64 -A

   To check which classes are in use:
       grep -ohE "THREE\.[A-Za-z0-9_]+" site/assets/js/grid-void.js site/assets/js/grid-game.js site/assets/js/install-button.js | sort -u
   ========================================================================== */
import {
  REVISION, AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, EdgesGeometry,
  Float32BufferAttribute, Fog, Group, IcosahedronGeometry, Line, LineBasicMaterial, LineSegments, LinearFilter,
  Mesh, MeshBasicMaterial, NoBlending, OctahedronGeometry, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
  Points, PointsMaterial, Raycaster, Scene, ShaderMaterial, Sprite, SpriteMaterial, TextureLoader, Vector2,
  Vector3, WebGLRenderTarget, WebGLRenderer
} from 'three';

window.THREE = {
  REVISION, AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, EdgesGeometry,
  Float32BufferAttribute, Fog, Group, IcosahedronGeometry, Line, LineBasicMaterial, LineSegments, LinearFilter,
  Mesh, MeshBasicMaterial, NoBlending, OctahedronGeometry, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
  Points, PointsMaterial, Raycaster, Scene, ShaderMaterial, Sprite, SpriteMaterial, TextureLoader, Vector2,
  Vector3, WebGLRenderTarget, WebGLRenderer
};
