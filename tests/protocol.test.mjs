import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PROTOCOL_VERSION,
  createCommandEnvelope,
  validateCommandEnvelope,
  validateProjectBundle,
  validateSceneDocument,
} from "../packages/editor-protocol/src/index.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

test("example foundation-scene project and scene pass schema validation", () => {
  const manifestPath = path.join(repoRoot, "examples/foundation-scene/project.vgproj");
  const scenePath = path.join(
    repoRoot,
    "examples/foundation-scene/scenes/foundation.vgscene"
  );
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const scene = JSON.parse(fs.readFileSync(scenePath, "utf8"));

  assert.equal(validateProjectBundle({ manifest, scene }), null);
});

test("protocol validator accepts valid commands and rejects invalid payloads", () => {
  const valid = createCommandEnvelope({
    type: "scene.create_primitive",
    shape: "cube",
    name: "Test Cube",
    position: [0, 1, 0],
  });
  assert.equal(valid.protocolVersion, PROTOCOL_VERSION);
  assert.equal(validateCommandEnvelope(valid), null);

  const wrongVersion = { ...valid, protocolVersion: "2.0.0" };
  assert.match(validateCommandEnvelope(wrongVersion) ?? "", /Unsupported protocol version/);

  const zeroScale = createCommandEnvelope({
    type: "entity.set_transform",
    entityId: "entity-1",
    scale: [1, 0, 1],
  });
  assert.match(validateCommandEnvelope(zeroScale) ?? "", /scale components must be > 0.0001/);
});

test("scene validator rejects hierarchy cycles and path traversal", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "examples/foundation-scene/project.vgproj"), "utf8")
  );
  const scene = JSON.parse(
    fs.readFileSync(
      path.join(repoRoot, "examples/foundation-scene/scenes/foundation.vgscene"),
      "utf8"
    )
  );

  scene.entities[0].parentId = scene.entities[1].id;
  scene.entities[1].parentId = scene.entities[0].id;
  assert.match(validateSceneDocument(scene) ?? "", /Hierarchy cycle/);

  manifest.activeScene = "../outside.vgscene";
  assert.match(validateProjectBundle({ manifest, scene }) ?? "", /Unsafe or non-portable/);
});

test("protocol validator accepts viewport.set_quality and rejects invalid quality values", () => {
  const reduced = createCommandEnvelope({
    type: "viewport.set_quality",
    quality: "reduced",
  });
  assert.equal(validateCommandEnvelope(reduced), null);

  const invalid = {
    ...createCommandEnvelope({
      type: "viewport.set_quality",
      quality: "standard",
    }),
    quality: "ultra",
  };
  assert.match(validateCommandEnvelope(invalid) ?? "", /quality must be/);
});

