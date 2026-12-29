# Development

```bash
npm ci
npm run tauri dev
cargo test --manifest-path src-tauri/Cargo.toml
```

## Releasing

1. Set the same version in `package.json` and `src-tauri/Cargo.toml`, commit and push.
2. On GitHub, publish a release with the tag `v<version>` and attach nothing.
3. The workflow adds the signed installer and `latest.json`.

The repository secret `TAURI_SIGNING_PRIVATE_KEY` must hold the update key. Keep a private copy of it. Never commit it.
