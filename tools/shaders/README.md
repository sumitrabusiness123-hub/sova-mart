# Hero shader bundle

`assets/js/vendor/shaders-mesh.js` is a slim build of the MIT-licensed
[shaders](https://github.com/shader-effects-inc/shaders) library (Shader Effects Inc.):
only `createShader` and the `MeshGradient` effect, with the telemetry module replaced by a no-op.

It is loaded by `assets/js/hero-shader.js` only on desktop browsers that support WebGPU.

Rebuild after changing the library version:

    cd tools/shaders && npm install && npm run build
