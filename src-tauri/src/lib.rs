mod backend;
mod links;
mod preview;
mod vault;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(links::init())
        .setup(|app| {
            let vault = vault::Vault::new(app.path().app_data_dir()?)?;
            app.manage(std::sync::Arc::new(backend::Backend::new(vault)?));
            preview::clear(app.handle());
            Ok(())
        })
        .register_asynchronous_uri_scheme_protocol("backend", backend::serve_file)
        .invoke_handler(tauri::generate_handler![
            backend::backend_fetch,
            backend::backend_cancel,
            backend::backend_cancel_all,
            preview::preview_file
        ])
        .run(tauri::generate_context!())
        .expect("the app failed to start");
}
