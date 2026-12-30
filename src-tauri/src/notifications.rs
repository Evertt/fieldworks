//! Notifications on the phone: those the server sends through Apple (`src/lib/server/push/apple.ts`),
//! also while the app is closed, and the demo's, which the phone makes itself. Each may say which page
//! it's about (`path`), which a tap opens. On iOS only.

use tauri::AppHandle;

/// Whether the app may show notifications: `undecided` until it asked, `blocked` once refused, which
/// only the phone's settings undo, or `allowed`; `unsupported` where there are none.
#[tauri::command]
pub async fn notification_permission() -> Result<&'static str, String> {
    #[cfg(target_os = "ios")]
    return ios::permission().await;
    #[cfg(not(target_os = "ios"))]
    Ok("unsupported")
}

/// Asks whether it may, which iOS does the first time only, and answers whether it may.
#[tauri::command]
pub async fn ask_for_notifications() -> Result<bool, String> {
    #[cfg(target_os = "ios")]
    return ios::ask().await;
    #[cfg(not(target_os = "ios"))]
    Ok(false)
}

/// Where the server sends this phone's notifications for the app: its address at Apple's push service.
/// It may change, so ask each time the app starts.
#[tauri::command]
pub async fn push_address(app: AppHandle) -> Result<String, String> {
    #[cfg(target_os = "ios")]
    return ios::address(app).await;
    #[cfg(not(target_os = "ios"))]
    {
        let _ = app;
        Err("Only the iPhone app has push notifications".into())
    }
}

/// The page of the notification tapped last, once: the page asks when it's told of a tap
/// (`notification-opened`), and when it starts, as the tap may have started the app.
#[tauri::command]
pub fn opened_notification() -> Option<String> {
    #[cfg(target_os = "ios")]
    return ios::OPENED.lock().unwrap().take();
    #[cfg(not(target_os = "ios"))]
    None
}

/// Shows `title` and `body` after `seconds`, also over the open app, to show what a notification looks
/// like (`src/routes/demo-notification.svelte`, in the demo's organization only). Nothing comes from
/// the server. The first time iOS asks whether it may: answers false when not.
#[tauri::command]
pub async fn show_demo_notification(
    title: String,
    body: String,
    path: String,
    seconds: f64,
) -> Result<bool, String> {
    #[cfg(target_os = "ios")]
    return ios::show(title, body, path, seconds).await;
    #[cfg(not(target_os = "ios"))]
    {
        let _ = (title, body, path, seconds);
        Ok(false)
    }
}

/// Hears of notifications from now on. Called while the app starts: iOS tells of the tap that started
/// it only if someone listens by then.
pub fn init(app: &AppHandle) {
    #[cfg(target_os = "ios")]
    ios::init(app);
    #[cfg(not(target_os = "ios"))]
    let _ = app;
}

/// An address at Apple's push service. A build from Xcode is known to the sandbox only: its
/// entitlement is `development` (`src-tauri/Entitlements.ios.plist`), a released one's `production`.
#[cfg_attr(not(target_os = "ios"), allow(dead_code))]
fn address_of(token: &[u8], released: bool) -> String {
    let host = if released { "api" } else { "api.sandbox" };
    let token: String = token.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("https://{host}.push.apple.com/3/device/{token}")
}

#[cfg(target_os = "ios")]
mod ios {
    use std::{
        ptr::NonNull,
        sync::{Mutex, OnceLock},
        time::Duration,
    };

    use block2::{DynBlock, RcBlock};
    use objc2::rc::Retained;
    use objc2::runtime::{
        AnyClass, AnyObject, Bool, Imp, NSObject, NSObjectProtocol, ProtocolObject, Sel,
    };
    use objc2::{define_class, msg_send, sel, AnyThread, MainThreadMarker};
    use objc2_foundation::{NSData, NSDictionary, NSError, NSString};
    use objc2_ui_kit::UIApplication;
    use objc2_user_notifications::{
        UNAuthorizationOptions, UNAuthorizationStatus, UNMutableNotificationContent,
        UNNotification, UNNotificationPresentationOptions, UNNotificationRequest,
        UNNotificationResponse, UNNotificationSettings, UNNotificationSound,
        UNTimeIntervalNotificationTrigger, UNUserNotificationCenter,
        UNUserNotificationCenterDelegate,
    };
    use tauri::{AppHandle, Emitter};
    use tokio::sync::oneshot;

    static APP: OnceLock<AppHandle> = OnceLock::new();

    /// The page of the notification tapped last, until the pages take it.
    pub static OPENED: Mutex<Option<String>> = Mutex::new(None);

    type Token = Result<Vec<u8>, String>;

    /// Who waits for the phone's token at Apple's push service.
    static WAITING: Mutex<Vec<oneshot::Sender<Token>>> = Mutex::new(Vec::new());

    define_class!(
        // SAFETY: `NSObject` asks nothing of its subclasses, and this one has no state.
        #[unsafe(super(NSObject))]
        #[name = "FieldworksNotifications"]
        struct Delegate;

        unsafe impl NSObjectProtocol for Delegate {}

        unsafe impl UNUserNotificationCenterDelegate for Delegate {
            /// Over the open app too, which iOS otherwise leaves out.
            #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
            fn will_present(
                &self,
                _center: &UNUserNotificationCenter,
                _notification: &UNNotification,
                done: &DynBlock<dyn Fn(UNNotificationPresentationOptions)>,
            ) {
                done.call((UNNotificationPresentationOptions::Banner
                    | UNNotificationPresentationOptions::List
                    | UNNotificationPresentationOptions::Sound,));
            }

            #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
            fn did_receive(
                &self,
                _center: &UNUserNotificationCenter,
                response: &UNNotificationResponse,
                done: &DynBlock<dyn Fn()>,
            ) {
                let content = response.notification().request().content();
                let path = content
                    .userInfo()
                    .objectForKey(&*NSString::from_str("path"))
                    .and_then(|path| path.downcast::<NSString>().ok());
                if let Some(path) = path {
                    *OPENED.lock().unwrap() = Some(path.to_string());
                    if let Some(app) = APP.get() {
                        let _ = app.emit("notification-opened", ());
                    }
                }
                done.call(());
            }
        }
    );

    fn tell_waiting(token: Token) {
        for waiting in WAITING.lock().unwrap().drain(..) {
            let _ = waiting.send(token.clone());
        }
    }

    unsafe extern "C-unwind" fn registered(
        _: NonNull<AnyObject>,
        _: Sel,
        _: *mut UIApplication,
        token: &NSData,
    ) {
        tell_waiting(Ok(token.to_vec()));
    }

    unsafe extern "C-unwind" fn not_registered(
        _: NonNull<AnyObject>,
        _: Sel,
        _: *mut UIApplication,
        error: &NSError,
    ) {
        tell_waiting(Err(error.localizedDescription().to_string()));
    }

    /// Has the app's delegate, which is Tauri's (tao's), take the phone's token: iOS gives it to that
    /// one only, and Tauri passes nothing on.
    fn hear_of_tokens(delegate: &AnyClass) {
        type Heard<T> =
            unsafe extern "C-unwind" fn(NonNull<AnyObject>, Sel, *mut UIApplication, &T);
        // SAFETY: the functions take what iOS gives these methods: two objects, and answer nothing.
        let added = unsafe {
            let add = |selector: Sel, heard: Imp| {
                let class = (delegate as *const AnyClass).cast_mut();
                objc2::ffi::class_addMethod(class, selector, heard, c"v@:@@".as_ptr()).as_bool()
            };
            add(
                sel!(application:didRegisterForRemoteNotificationsWithDeviceToken:),
                std::mem::transmute::<Heard<NSData>, Imp>(registered),
            ) && add(
                sel!(application:didFailToRegisterForRemoteNotificationsWithError:),
                std::mem::transmute::<Heard<NSError>, Imp>(not_registered),
            )
        };
        if !added {
            eprintln!("Tauri takes the phone's push token itself now: use that instead");
        }
    }

    pub fn init(app: &AppHandle) {
        let _ = APP.set(app.clone());
        // SAFETY: `NSObject`'s own `init`.
        let delegate: Retained<Delegate> = unsafe { msg_send![Delegate::alloc(), init] };
        UNUserNotificationCenter::currentNotificationCenter()
            .setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
        // The center keeps its delegate weakly, so this one is never let go.
        let _ = Retained::into_raw(delegate);

        let main = MainThreadMarker::new().expect("an app starts on its main thread");
        // SAFETY: a plain property, on the main thread.
        let delegate: Option<Retained<AnyObject>> =
            unsafe { msg_send![&*UIApplication::sharedApplication(main), delegate] };
        if let Some(delegate) = delegate {
            hear_of_tokens(delegate.class());
        }
    }

    /// A block iOS calls once with what it's asked, and the way to wait for that.
    fn answer<T: Send + 'static>() -> (impl Fn(T), oneshot::Receiver<T>) {
        let (send, receive) = oneshot::channel();
        let send = Mutex::new(Some(send));
        let tell = move |value| {
            if let Some(send) = send.lock().unwrap().take() {
                let _ = send.send(value);
            }
        };
        (tell, receive)
    }

    fn request_permission() -> oneshot::Receiver<bool> {
        let (tell, asked) = answer();
        let block = RcBlock::new(move |granted: Bool, _: *mut NSError| tell(granted.as_bool()));
        UNUserNotificationCenter::currentNotificationCenter()
            .requestAuthorizationWithOptions_completionHandler(
                UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
                &block,
            );
        asked
    }

    pub async fn ask() -> Result<bool, String> {
        request_permission()
            .await
            .map_err(|error| error.to_string())
    }

    fn read_permission() -> oneshot::Receiver<UNAuthorizationStatus> {
        let (tell, asked) = answer();
        let block = RcBlock::new(move |settings: NonNull<UNNotificationSettings>| {
            // SAFETY: iOS gives settings that live as long as the call.
            tell(unsafe { settings.as_ref() }.authorizationStatus());
        });
        UNUserNotificationCenter::currentNotificationCenter()
            .getNotificationSettingsWithCompletionHandler(&block);
        asked
    }

    pub async fn permission() -> Result<&'static str, String> {
        let status = read_permission().await.map_err(|error| error.to_string())?;
        Ok(match status {
            UNAuthorizationStatus::NotDetermined => "undecided",
            UNAuthorizationStatus::Denied => "blocked",
            _ => "allowed",
        })
    }

    pub async fn address(app: AppHandle) -> Result<String, String> {
        let (send, token) = oneshot::channel();
        WAITING.lock().unwrap().push(send);
        app.run_on_main_thread(|| {
            let main = MainThreadMarker::new().expect("asked for the main thread");
            UIApplication::sharedApplication(main).registerForRemoteNotifications();
        })
        .map_err(|error| error.to_string())?;
        // Without a connection iOS says nothing until there is one.
        let token = tokio::time::timeout(Duration::from_secs(15), token)
            .await
            .map_err(|_| "Apple's push service didn't answer".to_string())?
            .map_err(|error| error.to_string())??;
        Ok(super::address_of(&token, !cfg!(debug_assertions)))
    }

    fn schedule(
        title: &str,
        body: &str,
        path: &str,
        seconds: f64,
    ) -> oneshot::Receiver<Option<String>> {
        let content = UNMutableNotificationContent::new();
        content.setTitle(&NSString::from_str(title));
        content.setBody(&NSString::from_str(body));
        content.setSound(Some(&UNNotificationSound::defaultSound()));
        let about = NSDictionary::from_slices(
            &[&*NSString::from_str("path")],
            &[&*NSString::from_str(path)],
        );
        // SAFETY: text by text, which iOS can keep.
        unsafe { content.setUserInfo(about.cast_unchecked()) };
        let trigger =
            UNTimeIntervalNotificationTrigger::triggerWithTimeInterval_repeats(seconds, false);
        // One at a time: asking again puts off the one still to come.
        let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
            &NSString::from_str("demo"),
            &content,
            Some(&trigger),
        );
        let (tell, added) = answer();
        let block = RcBlock::new(move |error: *mut NSError| {
            // SAFETY: iOS gives an error that lives as long as the call, or none.
            tell(unsafe { error.as_ref() }.map(|error| error.localizedDescription().to_string()));
        });
        UNUserNotificationCenter::currentNotificationCenter()
            .addNotificationRequest_withCompletionHandler(&request, Some(&block));
        added
    }

    pub async fn show(
        title: String,
        body: String,
        path: String,
        seconds: f64,
    ) -> Result<bool, String> {
        if !ask().await? {
            return Ok(false);
        }
        // (iOS refuses, by crashing, a wait of nothing.)
        let added = schedule(&title, &body, &path, seconds.max(1.0));
        match added.await.map_err(|error| error.to_string())? {
            Some(error) => Err(error),
            None => Ok(true),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::address_of;

    #[test]
    fn addresses_a_phone_at_the_push_service_that_knows_it() {
        let token = [0x00, 0x0f, 0xa1];
        assert_eq!(
            address_of(&token, true),
            "https://api.push.apple.com/3/device/000fa1"
        );
        assert_eq!(
            address_of(&token, false),
            "https://api.sandbox.push.apple.com/3/device/000fa1"
        );
    }
}
