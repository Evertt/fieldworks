use std::fs;

/// What the bundled pages were built with, compiled in under these names (src/backend.rs): the
/// server they're for, and the app's number (`APP_API` in src/lib/mobile-app.ts).
const FILES: [(&str, &str); 2] = [
    ("BACKEND", "../build-mobile/backend.txt"),
    ("APP_API", "../build-mobile/app-api.txt"),
];

fn main() {
    for (name, file) in FILES {
        println!("cargo:rerun-if-changed={file}");
        let value = fs::read_to_string(file)
            .expect("no bundle yet: run `pnpm build:mobile` first (docs/agents/mobile.md)");
        println!("cargo:rustc-env={name}={}", value.trim());
    }
    tauri_build::build();
}
