use std::{fs, path::Path};

/// The server the bundled pages were built for, compiled in as `BACKEND` (src/backend.rs).
const BACKEND_FILE: &str = "../build-mobile/backend.txt";

fn main() {
    println!("cargo:rerun-if-changed={BACKEND_FILE}");
    let backend = fs::read_to_string(Path::new(BACKEND_FILE))
        .expect("no bundle yet: run `pnpm build:mobile` first (docs/agents/mobile.md)");
    println!("cargo:rustc-env=BACKEND={}", backend.trim());
    tauri_build::build();
}
