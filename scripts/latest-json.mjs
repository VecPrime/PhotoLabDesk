// Renames the installer (no spaces) and writes the file installed apps check for updates.
import { readFileSync, writeFileSync, renameSync } from "node:fs";

const [tag, repo] = process.argv.slice(2);
const version = tag.replace(/^v/, "");
const dir = "src-tauri/target/release/bundle/nsis";
const name = `PhotoLabDesk_${version}_x64-setup.exe`;
renameSync(`${dir}/Photo Lab Desk_${version}_x64-setup.exe`, `${dir}/${name}`);
const signature = readFileSync(`${dir}/Photo Lab Desk_${version}_x64-setup.exe.sig`, "utf8");
writeFileSync("latest.json", JSON.stringify({
  version,
  pub_date: new Date().toISOString(),
  platforms: { "windows-x86_64": { signature, url: `https://github.com/${repo}/releases/download/${tag}/${name}` } },
}, null, 2));
