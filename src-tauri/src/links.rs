//! Links that leave the app (a phone number, an email address, the way to a site) open in the
//! system's own apps: the webview itself does nothing with them.

use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime, Url,
};

/// Whether `url` is another app's rather than a page of this one. The pages have no web address of
/// their own on iOS (`tauri://localhost`), and one of localhost elsewhere.
fn leaves(url: &Url) -> bool {
    match url.scheme() {
        "tel" | "mailto" | "sms" => true,
        "https" | "http" => !url
            .host_str()
            .is_some_and(|host| host == "localhost" || host.ends_with(".localhost")),
        _ => false,
    }
}

fn internal(url: &Url) -> bool {
    url.as_str() == "about:blank"
        || (matches!(url.scheme(), "tauri" | "backend" | "http" | "https")
            && url.host_str().is_some_and(|host| host == "localhost" || host.ends_with(".localhost")))
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("links")
        .on_navigation(|_webview, url| {
            if !leaves(url) {
                return internal(url);
            }
            open(url);
            false
        })
        .build()
}

#[cfg(not(target_os = "ios"))]
fn open(url: &Url) {
    eprintln!("Only the iPhone app opens external {} links", url.scheme());
}

#[cfg(target_os = "ios")]
fn open(url: &Url) {
    use objc2::MainThreadMarker;
    use objc2_foundation::{NSDictionary, NSString, NSURL};
    use objc2_ui_kit::UIApplication;

    // The webview asks on the main thread.
    let (Some(main), Some(url)) = (
        MainThreadMarker::new(),
        NSURL::URLWithString(&NSString::from_str(url.as_str())),
    ) else {
        return;
    };
    // SAFETY: no options, so none of a wrong type.
    unsafe {
        UIApplication::sharedApplication(main).openURL_options_completionHandler(
            &url,
            &NSDictionary::new(),
            None,
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_the_apps_own_pages_from_links_that_leave_it() {
        let leaves = |url: &str| leaves(&url.parse().unwrap());
        assert!(!internal(&"data:text/html,test".parse().unwrap()));
        assert!(!internal(&"tauri://outside.example".parse().unwrap()));
        assert!(internal(&"https://tauri.localhost/my".parse().unwrap()));
        assert!(!leaves("https://tauri.localhost/my"));
        assert!(leaves("tel:0318-445210"));
        assert!(leaves("mailto:someone@customer.example"));
        assert!(leaves("https://www.google.com/maps/dir/?api=1"));
        assert!(!leaves("tauri://localhost/my"));
        assert!(!leaves("backend://localhost/files/1"));
        assert!(!leaves("http://backend.localhost/files/1"));
        assert!(!leaves("about:blank"));
    }
}
