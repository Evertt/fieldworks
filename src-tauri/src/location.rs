//! Ask Android once before accessing WebView geolocation. On refusal WebView can
//! immediately request the permission again each time its activity resumes.
#[cfg(target_os = "android")]
use tauri::{plugin::PluginHandle, Manager, Wry};

#[cfg(target_os = "android")]
struct Permission(PluginHandle<Wry>);

#[cfg(target_os = "android")]
pub fn init() -> tauri::plugin::TauriPlugin<Wry> {
    tauri::plugin::Builder::new("location-permission")
        .setup(|app, api| {
            app.manage(Permission(api.register_android_plugin(
                "nl.devign.fieldworks",
                "LocationPermission",
            )?));
            Ok(())
        })
        .build()
}

#[cfg(target_os = "android")]
async fn call(app: tauri::AppHandle, command: &str) -> Result<serde_json::Value, ()> {
    app.state::<Permission>()
        .0
        .run_mobile_plugin_async(command, serde_json::json!({}))
        .await
        .map_err(|_| ())
}

#[tauri::command]
pub async fn location_permission(app: tauri::AppHandle) -> Result<&'static str, ()> {
    #[cfg(target_os = "android")]
    {
        let reply = call(app, "askLocation").await?;
        Ok(if reply["precise"] == "granted" {
            "precise"
        } else if reply["approximate"] == "granted" {
            "approximate"
        } else {
            "denied"
        })
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err(())
    }
}

#[tauri::command]
pub async fn approximate_position(app: tauri::AppHandle) -> Result<serde_json::Value, ()> {
    #[cfg(target_os = "android")]
    {
        call(app, "approximatePosition").await
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err(())
    }
}
