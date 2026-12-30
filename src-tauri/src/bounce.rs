//! A page gives a little past its top and its end, and springs back, as every list on an iPhone does.
//! Wry turns that off (`setBounces(false)`); Android's web view stretches by itself.

use tauri::AppHandle;
#[cfg(target_os = "ios")]
use tauri::Manager;

pub fn enable(app: &AppHandle) -> tauri::Result<()> {
    #[cfg(target_os = "ios")]
    for window in app.webview_windows().values() {
        window.with_webview(|webview| {
            use objc2::{msg_send, runtime::AnyObject};
            let view: *mut AnyObject = webview.inner().cast();
            // SAFETY: it's the window's `WKWebView`, on the main thread.
            unsafe {
                let scroll: *mut AnyObject = msg_send![view, scrollView];
                let _: () = msg_send![scroll, setBounces: true];
                // A page that fits the screen too: it can be pulled down to refresh it.
                let _: () = msg_send![scroll, setAlwaysBounceVertical: true];
            }
        })?;
    }
    #[cfg(not(target_os = "ios"))]
    let _ = app;
    Ok(())
}
