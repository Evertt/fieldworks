//! A notification the app makes on the phone itself, a few seconds after it's asked for, to show what
//! one looks like (`src/routes/demo-notification.svelte`, in the demo's organization only). Nothing
//! comes from the server: that would need Apple's push, which a free team can't have. On iOS only.

use tauri::AppHandle;

/// Shows `title` and `body` after `seconds`, also over the open app. The first time iOS asks whether
/// it may: answers false when not. Tapping it opens the app, and tells its page (`demo-notification`).
#[tauri::command]
pub async fn show_demo_notification(
    app: AppHandle,
    title: String,
    body: String,
    seconds: f64,
) -> Result<bool, String> {
    #[cfg(target_os = "ios")]
    return ios::show(app, title, body, seconds).await;
    #[cfg(not(target_os = "ios"))]
    {
        let _ = (app, title, body, seconds);
        Ok(false)
    }
}

#[cfg(target_os = "ios")]
mod ios {
    use std::sync::{Mutex, OnceLock};

    use block2::{DynBlock, RcBlock};
    use objc2::rc::Retained;
    use objc2::runtime::{Bool, NSObject, NSObjectProtocol, ProtocolObject};
    use objc2::{define_class, msg_send, AnyThread};
    use objc2_foundation::{NSError, NSString};
    use objc2_user_notifications::{
        UNAuthorizationOptions, UNMutableNotificationContent, UNNotification,
        UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse,
        UNNotificationSound, UNTimeIntervalNotificationTrigger, UNUserNotificationCenter,
        UNUserNotificationCenterDelegate,
    };
    use tauri::{AppHandle, Emitter};
    use tokio::sync::oneshot;

    static APP: OnceLock<AppHandle> = OnceLock::new();

    define_class!(
        // SAFETY: `NSObject` asks nothing of its subclasses, and this one has no state.
        #[unsafe(super(NSObject))]
        #[name = "FieldworksDemoNotifications"]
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
                _response: &UNNotificationResponse,
                done: &DynBlock<dyn Fn()>,
            ) {
                if let Some(app) = APP.get() {
                    let _ = app.emit("demo-notification", ());
                }
                done.call(());
            }
        }
    );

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

    fn ask() -> oneshot::Receiver<bool> {
        let (tell, asked) = answer();
        let block = RcBlock::new(move |granted: Bool, _: *mut NSError| tell(granted.as_bool()));
        UNUserNotificationCenter::currentNotificationCenter()
            .requestAuthorizationWithOptions_completionHandler(
                UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
                &block,
            );
        asked
    }

    fn schedule(title: &str, body: &str, seconds: f64) -> oneshot::Receiver<Option<String>> {
        // The center keeps its delegate weakly, so this one is never let go.
        static DELEGATE: OnceLock<usize> = OnceLock::new();
        let center = UNUserNotificationCenter::currentNotificationCenter();
        DELEGATE.get_or_init(|| {
            // SAFETY: `NSObject`'s own `init`.
            let delegate: Retained<Delegate> = unsafe { msg_send![Delegate::alloc(), init] };
            center.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
            Retained::into_raw(delegate) as usize
        });

        let content = UNMutableNotificationContent::new();
        content.setTitle(&NSString::from_str(title));
        content.setBody(&NSString::from_str(body));
        content.setSound(Some(&UNNotificationSound::defaultSound()));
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
        center.addNotificationRequest_withCompletionHandler(&request, Some(&block));
        added
    }

    pub async fn show(
        app: AppHandle,
        title: String,
        body: String,
        seconds: f64,
    ) -> Result<bool, String> {
        let _ = APP.set(app);
        if !ask().await.map_err(|error| error.to_string())? {
            return Ok(false);
        }
        // (iOS refuses, by crashing, a wait of nothing.)
        let added = schedule(&title, &body, seconds.max(1.0));
        match added.await.map_err(|error| error.to_string())? {
            Some(error) => Err(error),
            None => Ok(true),
        }
    }
}
