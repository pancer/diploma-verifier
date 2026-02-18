const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

function loadEnv() {
  const explicitPath = process.env.DOTENV_CONFIG_PATH;
  const candidates = [
    explicitPath,
    path.resolve(__dirname, "..", ".env"),
    path.resolve(__dirname, "..", "..", ".env")
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      dotenv.config({ path: candidate });
      return candidate;
    }
  }

  dotenv.config();
  return null;
}

module.exports = { loadEnv };
