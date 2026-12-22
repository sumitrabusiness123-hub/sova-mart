// Builds a slim ESM build of shaders/js with only the MeshGradient effect and no telemetry.
import { build } from "esbuild";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

const core = resolve("node_modules/shaders/dist/core");
const mesh = readdirSync(core).find((f) => /^MeshGradient-.*\.js$/.test(f));

const slim = {
  name: "slim",
  setup(b) {
    b.onResolve({ filter: /core\/registry\.js$/ }, () => ({ path: "registry", namespace: "slim" }));
    b.onResolve({ filter: /core\/telemetry\/index\.js$/ }, () => ({ path: "telemetry", namespace: "slim" }));
    b.onLoad({ filter: /^registry$/, namespace: "slim" }, () => ({
      resolveDir: core,
      contents: `import { n as MeshGradient } from "./${mesh}";
        const all = [{ name: "MeshGradient", definition: MeshGradient }];
        export const getAllShaders = () => all;
        export const getShaderByName = (n) => all.find((s) => s.name === n);
        export const shaderRegistry = all;`,
    }));
    // No usage data leaves the visitor's browser.
    b.onLoad({ filter: /^telemetry$/, namespace: "slim" }, () => ({
      contents: `export const isExternalUser = () => false; export const startTelemetry = () => null;
        export const shouldCollectTelemetry = () => false; export class TelemetryCollector {}`,
    }));
  },
};

await build({
  stdin: { contents: `export { createShader } from "shaders/js/createShader-entry";`, resolveDir: process.cwd() },
  bundle: true, format: "esm", minify: true, target: "es2020", outfile: process.argv[2] || "out/shaders-mesh.js",
  plugins: [slim, { name: "entry", setup(b) { b.onResolve({ filter: /createShader-entry$/ }, () => ({ path: resolve("node_modules/shaders/dist/js/createShader.js") })); } }],
  banner: { js: "/* shaders@4.0.7 (MIT, Shader Effects Inc.) — slim build: createShader + MeshGradient, telemetry removed. */" },
  legalComments: "none", logLevel: "warning",
});
