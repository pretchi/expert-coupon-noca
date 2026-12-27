import test from "node:test";
import assert from "node:assert/strict";

function browserKey(id) {
  return btoa(String(id)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

test("browser detail keys match Node base64url file names", () => {
  for (const id of ["sportapi-football:19444070", "openligadb-86690", "espn-401878299"]) {
    assert.equal(browserKey(id), Buffer.from(id, "utf8").toString("base64url"));
  }
});
