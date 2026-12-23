mod backend;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let jar = app.path().app_data_dir()?.join("cookies.json");
            app.manage(std::sync::Arc::new(backend::Backend::new(jar)?));
            Ok(())
        })
        .register_asynchronous_uri_scheme_protocol("backend", backend::serve_file)
        .invoke_handler(tauri::generate_handler![
            backend::backend_fetch,
            backend::backend_cancel,
            backend::backend_cancel_all
        ])
        .run(tauri::generate_context!())
        .expect("the app failed to start");
}
