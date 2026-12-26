//! The swipe from the left edge that goes back, on iOS: the webview's own, which the pages turn off
//! where there's nothing to go back to (`src/mobile/app-navigation.svelte`). Android's is the
//! system's, which Tauri has go back in the webview's history.

use tauri::WebviewWindow;

#[tauri::command]
pub fn allow_swipe_back(window: WebviewWindow, allowed: bool) -> Result<(), String> {
    #[cfg(target_os = "ios")]
    window
        .with_webview(move |webview| {
            // SAFETY: it's the window's `WKWebView`, on the main thread.
            unsafe { set(webview.inner().cast(), allowed) }
        })
        .map_err(|error| error.to_string())?;
    #[cfg(not(target_os = "ios"))]
    let _ = (window, allowed);
    Ok(())
}

/// The webview's gestures stay on, since it keeps a picture of the page it leaves (which shows under
/// the finger) only while they are; it's their recognizers that are switched. The one of the right
/// edge, which goes forward, is always off: no app does that.
#[cfg(target_os = "ios")]
unsafe fn set(view: *mut objc2::runtime::AnyObject, allowed: bool) {
    use std::sync::OnceLock;

    use objc2::{class, msg_send, rc::Retained, runtime::AnyObject};
    use objc2_foundation::NSArray;

    /// `UIRectEdgeLeft`.
    const LEFT: usize = 1 << 1;
    /// The addresses of the recognizers of the left edge that iOS has on by itself: it has more of
    /// them, which it keeps off (a swipe that starts anywhere on the page).
    static BACK: OnceLock<Vec<usize>> = OnceLock::new();

    let _: () = msg_send![view, setAllowsBackForwardNavigationGestures: true];
    let all: Option<Retained<NSArray<AnyObject>>> = msg_send![view, gestureRecognizers];
    let edges: Vec<_> = all
        .iter()
        .flat_map(|all| all.iter())
        .filter(|recognizer| {
            msg_send![&**recognizer, isKindOfClass: class!(UIScreenEdgePanGestureRecognizer)]
        })
        .collect();
    let address = |recognizer: &Retained<AnyObject>| Retained::as_ptr(recognizer) as usize;
    let back = BACK.get_or_init(|| {
        edges
            .iter()
            .filter(|recognizer| {
                let is_on: bool = msg_send![&***recognizer, isEnabled];
                let edge: usize = msg_send![&***recognizer, edges];
                is_on && edge == LEFT
            })
            .map(address)
            .collect()
    });
    for recognizer in &edges {
        let is_on = allowed && back.contains(&address(recognizer));
        let _: () = msg_send![&**recognizer, setEnabled: is_on];
    }
}
