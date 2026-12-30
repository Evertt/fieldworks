mod backend;
mod bounce;
mod label;
mod links;
mod location;
mod notifications;
mod preview;
mod swipe;
mod vault;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "android")]
    let builder = builder.plugin(location::init());
    // Opens the links that leave the app (`links.rs`); the pages themselves can't call it.
    #[cfg(target_os = "android")]
    let builder = builder.plugin(
        tauri_plugin_opener::Builder::new()
            .open_js_links_on_click(false)
            .build(),
    );
    builder
        .plugin(links::init())
        .setup(|app| {
            let vault = vault::Vault::new(app.path().app_data_dir()?, &app.config().identifier)?;
            app.manage(std::sync::Arc::new(backend::Backend::new(vault)?));
            preview::clear(app.handle());
            bounce::enable(app.handle())?;
            notifications::init(app.handle());
            Ok(())
        })
        .register_asynchronous_uri_scheme_protocol("backend", backend::serve_file)
        .invoke_handler(tauri::generate_handler![
            backend::backend_fetch,
            backend::backend_cancel,
            backend::backend_cancel_all,
            notifications::notification_permission,
            notifications::ask_for_notifications,
            notifications::push_address,
            notifications::opened_notification,
            notifications::show_demo_notification,
            preview::preview_file,
            label::read_label,
            location::location_permission,
            location::approximate_position,
            swipe::allow_swipe_back
        ])
        .run(tauri::generate_context!())
        .expect("the app failed to start");
}
