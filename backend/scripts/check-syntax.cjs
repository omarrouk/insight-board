const { readdirSync } = require("node:fs");
const { join } = require("node:path");
const { execFileSync } = require("node:child_process");

function check(file) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}

check("server.js");
for (const dir of ["src", "tests", "scripts"]) {
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile() && /\.(?:c?js)$/.test(entry.name)) check(join(entry.parentPath, entry.name));
  }
}
